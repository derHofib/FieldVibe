"""Umzug der Dateien zwischen lokalem (MinIO aus der .env) und externem Objektspeicher.

Laeuft im Worker (app/worker.py, Schleife speicher_umzug_schleife); die API legt nur die Zeile in
speicher_umzuege an und setzt phase/abbruch_angefordert. Phasen:

- kopieren: Quelle listen, fehlende/abweichende Objekte ins Ziel kopieren (fortsetzbar: Objekte mit
  gleicher Groesse im Ziel werden uebersprungen) -> kopiert | fehler | abgebrochen
- umschalten (vom Super-Admin angestossen): Uploads kurz sperren, nachkopieren, Ziel spiegeln,
  Inhalt pruefen, dann aktiv umstellen -> fertig | fehler
- lokal_loeschen: den lokalen Bucket leeren (nur bei aktivem externen Speicher)

Alle boto3-Aufrufe laufen im Threadpool, damit der Event-Loop des Workers frei bleibt."""
from __future__ import annotations

import asyncio
import hashlib
import logging
import random
import time
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from types import SimpleNamespace
from uuid import UUID

from botocore.exceptions import ClientError
from sqlalchemy import or_, select
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.db.session import system_session
from app.models.rechnung import Rechnung
from app.models.speicher_umzug import SpeicherUmzug
from app.services import dateispeicher_service, storage_service
from app.services.aufbewahrung_service import aufbewahrung_fuer
from app.services.storage_service import SpeicherZiel
from app.services.worker_lock import speicher_umzug_lock

logger = logging.getLogger("app.speicher_umzug")

# Wird beim Spiegeln/Pruefen nie kopiert: Reste der Verbindungspruefung (siehe dateispeicher_pruefung).
_TESTPRAEFIX = "fieldvibe-verbindungstest/"
_PARALLEL = 4
_CHUNK = 200
_VERSUCHE = 3
_RETRY_PAUSE_SEKUNDEN = 0.5
_FORTSCHRITT_ALLE_SEKUNDEN = 2.0
_FORTSCHRITT_ALLE_DATEIEN = 50
_STICHPROBE = 20
_FEHLER_KEYS_MAX = 20
_SCHLEIFE_SEKUNDEN = 10


@dataclass
class _KopierErgebnis:
    abgebrochen: bool = False
    fehler_keys: list[str] = field(default_factory=list)
    fehler_anzahl: int = 0


# --- Zugriff auf speicher_umzuege -------------------------------------------------------------

async def _umzug_lesen(umzug_id: UUID) -> SpeicherUmzug:
    async with system_session(grund="speicher-umzug: lesen", drosselung_s=600) as session:
        umzug = await session.get(SpeicherUmzug, umzug_id)
        if umzug is None:
            raise RuntimeError(f"Umzug {umzug_id} nicht gefunden")
        return umzug


async def _umzug_setzen(umzug_id: UUID, **felder) -> bool:
    """Schreibt Felder und liefert abbruch_angefordert zurueck (ein Roundtrip fuer beides)."""
    async with system_session(grund="speicher-umzug: fortschritt", drosselung_s=600) as session:
        umzug = await session.get(SpeicherUmzug, umzug_id)
        for name, wert in felder.items():
            setattr(umzug, name, wert)
        umzug.aktualisiert_am = datetime.now(timezone.utc)
        return umzug.abbruch_angefordert


async def _beenden(umzug_id: UUID, phase: str, **felder) -> None:
    await _umzug_setzen(umzug_id, phase=phase, fertig_am=datetime.now(timezone.utc), **felder)


def _fehlertext(keys: list[str], anzahl: int, kopf: str) -> str:
    zeilen = [kopf, *keys[:_FEHLER_KEYS_MAX]]
    if anzahl > _FEHLER_KEYS_MAX:
        zeilen.append(f"... und {anzahl - _FEHLER_KEYS_MAX} weitere")
    return "\n".join(zeilen)


# --- Quelle, Ziel, Fristen ---------------------------------------------------------------------

async def _quelle_ziel(richtung: str) -> tuple[SpeicherZiel, SpeicherZiel]:
    extern = await dateispeicher_service.gespeichertes_ziel()
    if extern is None:
        raise RuntimeError("Die Einstellung des externen Speichers ist nicht (mehr) vollstaendig.")
    lokal = storage_service.env_ziel()
    return (lokal, extern) if richtung == "nach_extern" else (extern, lokal)


async def _fristen_laden() -> dict[str, date]:
    """Archiv-PDF/-XML versendeter Rechnungen -> Fristende (GoBD-Sperre beim Kopieren, wie in
    storage_service.upload_bytes). Mandantenuebergreifend, deshalb System-Session."""
    async with system_session(grund="speicher-umzug: aufbewahrungsfristen lesen", drosselung_s=600) as session:
        zeilen = (
            await session.execute(
                select(
                    Rechnung.status, Rechnung.versendet_am, Rechnung.created_at,
                    Rechnung.pdf_object_key, Rechnung.xml_object_key,
                ).where(or_(Rechnung.pdf_object_key.is_not(None), Rechnung.xml_object_key.is_not(None)))
            )
        ).all()
    fristen: dict[str, date] = {}
    for z in zeilen:
        aufbewahrung = aufbewahrung_fuer(
            "rechnung", SimpleNamespace(status=z.status, versendet_am=z.versendet_am, created_at=z.created_at)
        )
        if aufbewahrung is None:
            continue
        for key in (z.pdf_object_key, z.xml_object_key):
            if key:
                fristen[key] = aufbewahrung.fristende
    return fristen


# --- boto3 (synchron, im Threadpool) -----------------------------------------------------------

def _liste_aktuell(client, bucket: str) -> dict[str, int]:
    ergebnis: dict[str, int] = {}
    for seite in client.get_paginator("list_objects_v2").paginate(Bucket=bucket):
        for objekt in seite.get("Contents", []):
            if not objekt["Key"].startswith(_TESTPRAEFIX):
                ergebnis[objekt["Key"]] = objekt["Size"]
    return ergebnis


def _kopiere_objekt(quelle_client, quelle: SpeicherZiel, ziel_client, ziel: SpeicherZiel, key: str, frist: date | None) -> None:
    objekt = quelle_client.get_object(Bucket=quelle.bucket, Key=key)
    extra: dict = {"Metadata": objekt.get("Metadata", {})}
    for feld in ("ContentType", "CacheControl", "ContentDisposition", "ContentEncoding", "ContentLanguage"):
        if objekt.get(feld):
            extra[feld] = objekt[feld]
    extra.update(storage_service.sse_args(ziel))
    extra.update(storage_service.sperr_args(ziel, frist))
    try:
        ziel_client.upload_fileobj(objekt["Body"], ziel.bucket, key, ExtraArgs=extra)
    finally:
        objekt["Body"].close()


def _sha256(client, bucket: str, key: str) -> str:
    digest = hashlib.sha256()
    koerper = client.get_object(Bucket=bucket, Key=key)["Body"]
    try:
        for chunk in koerper.iter_chunks(chunk_size=1024 * 1024):
            digest.update(chunk)
    finally:
        koerper.close()
    return digest.hexdigest()


def _loesche_keys(client, bucket: str, keys: list[str]) -> int:
    """Einfaches Loeschen (in versionierten Buckets ein Loeschmarker). Liefert die Zahl der Fehler."""
    fehler = 0
    for i in range(0, len(keys), 1000):
        antwort = client.delete_objects(
            Bucket=bucket, Delete={"Objects": [{"Key": k} for k in keys[i : i + 1000]], "Quiet": True}
        )
        fehler += len(antwort.get("Errors", []))
    return fehler


# --- Kopieren ----------------------------------------------------------------------------------

async def _kopiere_alle(umzug_id: UUID, quelle: SpeicherZiel, ziel: SpeicherZiel) -> _KopierErgebnis:
    quelle_client = storage_service.client_fuer(quelle)[0]
    ziel_client = storage_service.client_fuer(ziel)[0]
    in_quelle = await run_in_threadpool(_liste_aktuell, quelle_client, quelle.bucket)
    im_ziel = await run_in_threadpool(_liste_aktuell, ziel_client, ziel.bucket)
    fristen = await _fristen_laden() if ziel.rechnungen_sperre != "off" else {}

    erledigt_dateien = sum(1 for k, g in in_quelle.items() if im_ziel.get(k) == g)
    erledigt_bytes = sum(g for k, g in in_quelle.items() if im_ziel.get(k) == g)
    offen = [(k, g) for k, g in in_quelle.items() if im_ziel.get(k) != g]
    await _umzug_setzen(
        umzug_id, dateien_gesamt=len(in_quelle), bytes_gesamt=sum(in_quelle.values()),
        dateien_kopiert=erledigt_dateien, bytes_kopiert=erledigt_bytes, fehler_anzahl=0, fehler_text=None,
    )

    ergebnis = _KopierErgebnis()
    stand = {"dateien": erledigt_dateien, "bytes": erledigt_bytes, "seit": 0, "zeit": time.monotonic()}
    sperre = asyncio.Lock()
    semaphor = asyncio.Semaphore(_PARALLEL)

    async def _fortschritt(erzwingen: bool = False) -> None:
        async with sperre:
            if not erzwingen and stand["seit"] < _FORTSCHRITT_ALLE_DATEIEN and time.monotonic() - stand["zeit"] < _FORTSCHRITT_ALLE_SEKUNDEN:
                return
            stand["seit"], stand["zeit"] = 0, time.monotonic()
            if await _umzug_setzen(
                umzug_id, dateien_kopiert=stand["dateien"], bytes_kopiert=stand["bytes"],
                fehler_anzahl=ergebnis.fehler_anzahl,
            ):
                ergebnis.abgebrochen = True

    async def _einer(key: str, groesse: int) -> None:
        async with semaphor:
            if ergebnis.abgebrochen:
                return
            letzter_fehler: Exception | None = None
            for versuch in range(1, _VERSUCHE + 1):
                try:
                    await run_in_threadpool(
                        _kopiere_objekt, quelle_client, quelle, ziel_client, ziel, key, fristen.get(key)
                    )
                    letzter_fehler = None
                    break
                except Exception as exc:  # noqa: BLE001 -- jeder S3-Fehler zaehlt als Fehlversuch dieses Objekts
                    letzter_fehler = exc
                    if versuch < _VERSUCHE:
                        await asyncio.sleep(_RETRY_PAUSE_SEKUNDEN * versuch)
            if letzter_fehler is None:
                stand["dateien"] += 1
                stand["bytes"] += groesse
            else:
                ergebnis.fehler_anzahl += 1
                ergebnis.fehler_keys.append(key)
                logger.warning("Umzug: %s nicht kopiert: %s", key, letzter_fehler)
            stand["seit"] += 1
        await _fortschritt()

    for anfang in range(0, len(offen), _CHUNK):
        if ergebnis.abgebrochen:
            break
        await asyncio.gather(*(_einer(k, g) for k, g in offen[anfang : anfang + _CHUNK]))
    await _fortschritt(erzwingen=True)
    if ergebnis.fehler_anzahl:
        await _umzug_setzen(
            umzug_id,
            fehler_text=_fehlertext(
                ergebnis.fehler_keys, ergebnis.fehler_anzahl, f"{ergebnis.fehler_anzahl} Datei(en) konnten nicht kopiert werden:"
            ),
        )
    return ergebnis


async def _phase_kopieren(umzug: SpeicherUmzug) -> None:
    quelle, ziel = await _quelle_ziel(umzug.richtung)
    ergebnis = await _kopiere_alle(umzug.id, quelle, ziel)
    if ergebnis.abgebrochen:
        await _beenden(umzug.id, "abgebrochen")
    elif ergebnis.fehler_anzahl:
        await _beenden(umzug.id, "fehler")
    else:
        await _umzug_setzen(umzug.id, phase="kopiert")


# --- Umschalten --------------------------------------------------------------------------------

async def _spiegeln(quelle: SpeicherZiel, ziel: SpeicherZiel) -> int:
    """Entfernt Objekte im Ziel, die es in der Quelle nicht (mehr) gibt (z. B. nach dem ersten Kopieren
    geloescht). Fehler -- etwa bei gesperrten Objekten -- werden gezaehlt, nicht geworfen."""
    quelle_client = storage_service.client_fuer(quelle)[0]
    ziel_client = storage_service.client_fuer(ziel)[0]
    in_quelle = await run_in_threadpool(_liste_aktuell, quelle_client, quelle.bucket)
    im_ziel = await run_in_threadpool(_liste_aktuell, ziel_client, ziel.bucket)
    verwaist = [k for k in im_ziel if k not in in_quelle]
    if not verwaist:
        return 0
    try:
        return await run_in_threadpool(_loesche_keys, ziel_client, ziel.bucket, verwaist)
    except ClientError:
        return len(verwaist)


async def _unterschied(quelle: SpeicherZiel, ziel: SpeicherZiel) -> str | None:
    """None, wenn beide Seiten gleich sind (Keys, Groessen, SHA-256 einer Stichprobe), sonst der Grund."""
    quelle_client = storage_service.client_fuer(quelle)[0]
    ziel_client = storage_service.client_fuer(ziel)[0]
    in_quelle = await run_in_threadpool(_liste_aktuell, quelle_client, quelle.bucket)
    im_ziel = await run_in_threadpool(_liste_aktuell, ziel_client, ziel.bucket)
    fehlen = [k for k in in_quelle if k not in im_ziel]
    if fehlen:
        return f"{len(fehlen)} Datei(en) fehlen im Ziel, z. B. {fehlen[0]}"
    ueberzaehlig = [k for k in im_ziel if k not in in_quelle]
    if ueberzaehlig:
        return f"{len(ueberzaehlig)} Datei(en) im Ziel gibt es in der Quelle nicht, z. B. {ueberzaehlig[0]}"
    abweichend = [k for k, g in in_quelle.items() if im_ziel[k] != g]
    if abweichend:
        return f"{len(abweichend)} Datei(en) haben im Ziel eine andere Größe, z. B. {abweichend[0]}"
    for key in random.sample(list(in_quelle), min(_STICHPROBE, len(in_quelle))):
        a = await run_in_threadpool(_sha256, quelle_client, quelle.bucket, key)
        b = await run_in_threadpool(_sha256, ziel_client, ziel.bucket, key)
        if a != b:
            return f"Prüfsumme weicht ab: {key}"
    return None


def _sperr_wartezeit() -> float:
    s = get_settings()
    if s.speicher_sperr_wartezeit_sekunden is not None:
        return s.speicher_sperr_wartezeit_sekunden
    return s.speicher_aktualisieren_sekunden + 5


async def _phase_umschalten(umzug: SpeicherUmzug) -> None:
    quelle, ziel = await _quelle_ziel(umzug.richtung)
    nach_extern = umzug.richtung == "nach_extern"
    umgeschaltet = False
    # Die Sperre wird IMMER wieder aufgehoben (finally), auch bei Fehlern und Abbruch des Tasks:
    # ein dauerhaft gesperrter Speicher waere ein Ausfall der ganzen App.
    try:
        await dateispeicher_service.zustand_setzen("upload-sperre setzen", uploads_gesperrt=True)
        await storage_service.ziel_aktualisieren()
        # Backend- und Worker-Prozesse lesen die Sperre erst im naechsten Aktualisierungstakt.
        await asyncio.sleep(_sperr_wartezeit())

        ergebnis = await _kopiere_alle(umzug.id, quelle, ziel)
        if ergebnis.abgebrochen:
            await _beenden(umzug.id, "abgebrochen")
            return
        if ergebnis.fehler_anzahl:
            await _beenden(umzug.id, "fehler")
            return
        nicht_geloescht = await _spiegeln(quelle, ziel)
        grund = await _unterschied(quelle, ziel)
        if grund is not None:
            await _beenden(umzug.id, "fehler", fehler_text=f"Prüfung nach dem Kopieren fehlgeschlagen: {grund}")
            return
        zustand = {
            "aktiv": "extern" if nach_extern else "lokal",
            "umgeschaltet_am": dateispeicher_service.jetzt_iso() if nach_extern else None,
            "uploads_gesperrt": False,
        }
        if not nach_extern:
            zustand["lokal_geloescht_am"] = None
        await dateispeicher_service.zustand_setzen("umgeschaltet", **zustand)
        umgeschaltet = True
        extra = {}
        if nicht_geloescht:
            extra = {
                "fehler_anzahl": nicht_geloescht,
                "fehler_text": f"{nicht_geloescht} verwaiste Datei(en) im Ziel ließen sich nicht entfernen (gesperrt?).",
            }
        await _beenden(umzug.id, "fertig", **extra)
    finally:
        if not umgeschaltet:
            await dateispeicher_service.zustand_setzen("upload-sperre aufheben", uploads_gesperrt=False)
        await storage_service.ziel_aktualisieren()


# --- Lokal loeschen ----------------------------------------------------------------------------

def _zaehle_versionen(client, bucket: str) -> tuple[int, int]:
    anzahl = groesse = 0
    try:
        for seite in client.get_paginator("list_object_versions").paginate(Bucket=bucket):
            for v in seite.get("Versions", []):
                anzahl += 1
                groesse += v.get("Size", 0)
            anzahl += len(seite.get("DeleteMarkers", []))
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") not in ("AccessDenied", "NotImplemented"):
            raise
        for seite in client.get_paginator("list_objects_v2").paginate(Bucket=bucket):
            for o in seite.get("Contents", []):
                anzahl += 1
                groesse += o["Size"]
    return anzahl, groesse


def _leere_seite(client, bucket: str) -> tuple[int, int, int, list[str]]:
    """Loescht bis zu 1000 Eintraege (Versionen, Loeschmarker). (geloescht, bytes, fehler, fehler_keys)."""
    try:
        seite = client.list_object_versions(Bucket=bucket, MaxKeys=1000)
        eintraege = [*seite.get("Versions", []), *seite.get("DeleteMarkers", [])]
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") not in ("AccessDenied", "NotImplemented"):
            raise
        seite = client.list_objects_v2(Bucket=bucket, MaxKeys=1000)
        eintraege = list(seite.get("Contents", []))
    if not eintraege:
        return 0, 0, 0, []
    ziele = []
    for e in eintraege:
        z = {"Key": e["Key"]}
        if e.get("VersionId") not in (None, "null"):
            z["VersionId"] = e["VersionId"]
        ziele.append(z)
    antwort = client.delete_objects(Bucket=bucket, Delete={"Objects": ziele, "Quiet": True})
    fehler = antwort.get("Errors", [])
    groesse = sum(e.get("Size", 0) for e in eintraege)
    return len(ziele) - len(fehler), groesse, len(fehler), [f["Key"] for f in fehler]


async def _phase_lokal_loeschen(umzug: SpeicherUmzug) -> None:
    lokal = storage_service.env_ziel()
    extern = await dateispeicher_service.gespeichertes_ziel()
    async with system_session(grund="speicher-umzug: zustand lesen", drosselung_s=600) as session:
        zeile = await dateispeicher_service.zeile_holen(session)
        zustand = dateispeicher_service.zustand_aus(zeile.config if zeile is not None else {})
    # Letzte Sicherung gegen das Leeren des Speichers, aus dem die App gerade liest.
    if get_settings().speicher_nur_env or zustand["aktiv"] != "extern" or extern is None:
        await _beenden(umzug.id, "fehler", fehler_text="Der externe Speicher ist nicht aktiv; der lokale wird nicht geleert.")
        return
    if (extern.endpoint_url.rstrip("/"), extern.bucket) == (lokal.endpoint_url.rstrip("/"), lokal.bucket):
        await _beenden(umzug.id, "fehler", fehler_text="Lokaler und externer Speicher sind derselbe Bucket; nichts gelöscht.")
        return

    client = storage_service.client_fuer(lokal)[0]
    gesamt, groesse = await run_in_threadpool(_zaehle_versionen, client, lokal.bucket)
    await _umzug_setzen(
        umzug.id, dateien_gesamt=gesamt, bytes_gesamt=groesse, dateien_kopiert=0, bytes_kopiert=0,
        fehler_anzahl=0, fehler_text=None,
    )
    geloescht = bytes_ = 0
    # Nicht loeschbare Eintraege (gesperrte Rechnungen) tauchen in jeder neuen Auflistung wieder auf;
    # als Menge gezaehlt werden sie nur einmal gemeldet.
    gesperrt: set[str] = set()
    letzter = time.monotonic()
    abgebrochen = False
    while True:
        n, b, _, keys = await run_in_threadpool(_leere_seite, client, lokal.bucket)
        geloescht += n
        bytes_ += b
        gesperrt.update(keys)
        if n == 0:
            # Leer, oder nur noch nicht loeschbare Eintraege uebrig.
            break
        if time.monotonic() - letzter >= _FORTSCHRITT_ALLE_SEKUNDEN:
            letzter = time.monotonic()
            if await _umzug_setzen(umzug.id, dateien_kopiert=geloescht, bytes_kopiert=bytes_, fehler_anzahl=len(gesperrt)):
                abgebrochen = True
                break
    fehler = len(gesperrt)
    fehler_keys = sorted(gesperrt)
    await _umzug_setzen(umzug.id, dateien_kopiert=geloescht, bytes_kopiert=bytes_, fehler_anzahl=fehler)
    if abgebrochen:
        await _beenden(umzug.id, "abgebrochen")
    elif fehler:
        await _beenden(
            umzug.id, "fehler",
            fehler_text=_fehlertext(fehler_keys, fehler, f"{fehler} Objekt(e) ließen sich nicht löschen (z. B. gesperrte Rechnungen):"),
        )
    else:
        await dateispeicher_service.zustand_setzen("lokal geloescht", lokal_geloescht_am=dateispeicher_service.jetzt_iso())
        await _beenden(umzug.id, "fertig")


# --- Einstieg ----------------------------------------------------------------------------------

async def fuehre_umzug_aus(umzug_id: UUID) -> None:
    """Arbeitet die aktuelle Phase eines Umzugs ab. Fehler landen in fehler_text, nie als Exception."""
    umzug = await _umzug_lesen(umzug_id)
    try:
        if umzug.phase == "kopieren" and umzug.richtung == "lokal_loeschen":
            await _phase_lokal_loeschen(umzug)
        elif umzug.phase == "kopieren":
            await _phase_kopieren(umzug)
        elif umzug.phase == "umschalten":
            await _phase_umschalten(umzug)
    except Exception as exc:  # noqa: BLE001
        logger.exception("Speicher-Umzug %s fehlgeschlagen", umzug_id)
        await _beenden(umzug_id, "fehler", fehler_text=f"Unerwarteter Fehler: {type(exc).__name__}: {exc}"[:500])


async def verarbeite_offene() -> bool:
    """Ein offener Umzug (kopieren/umschalten), falls dieser Worker den Advisory-Lock bekommt."""
    async with speicher_umzug_lock() as erlangt:
        if not erlangt:
            return False
        async with system_session(grund="speicher-umzug: offene suchen", drosselung_s=3600) as session:
            umzug_id = (
                await session.execute(
                    select(SpeicherUmzug.id)
                    .where(SpeicherUmzug.phase.in_(("kopieren", "umschalten")))
                    .order_by(SpeicherUmzug.gestartet_am)
                    .limit(1)
                )
            ).scalar_one_or_none()
        if umzug_id is None:
            return False
        await fuehre_umzug_aus(umzug_id)
        return True


async def speicher_umzug_schleife() -> None:
    while True:
        await asyncio.sleep(_SCHLEIFE_SEKUNDEN)
        try:
            while await verarbeite_offene():
                pass
        except Exception:
            logger.exception("Speicher-Umzug-Durchlauf fehlgeschlagen")
