import asyncio
import hashlib
import logging
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

import boto3
from botocore.client import Config as BotoConfig
from botocore.exceptions import ClientError
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings

logger = logging.getLogger("app.storage")

_settings = get_settings()


class SpeicherUmzugLaeuft(Exception):
    """Schreibende Zugriffe sind kurz gesperrt, weil der Dateispeicher gerade umgeschaltet wird
    (siehe speicher_umzug_service). Die API antwortet mit 503, Hintergrundjobs versuchen es erneut."""


@dataclass(frozen=True)
class SpeicherZiel:
    endpoint_url: str
    public_url_base: str
    region: str
    access_key: str = field(repr=False)
    secret_key: str = field(repr=False)
    bucket: str
    addressing_style: Literal["path", "virtual"]
    verschluesselung: Literal["aes256", "aus"]
    rechnungen_sperre: Literal["off", "governance", "compliance"]
    extern: bool


def env_ziel() -> SpeicherZiel:
    return SpeicherZiel(
        endpoint_url=_settings.s3_endpoint_url,
        public_url_base=_settings.s3_public_url_base,
        region=_settings.s3_region,
        access_key=_settings.s3_access_key,
        secret_key=_settings.s3_secret_key,
        bucket=_settings.s3_bucket_fotos,
        addressing_style="path",
        verschluesselung="aes256",
        rechnungen_sperre=_settings.s3_rechnungen_retention,
        extern=False,
    )


def _make_client(ziel: SpeicherZiel, endpoint_url: str, *, kurze_timeouts: bool = False):
    # Kurze Timeouts nur fuer die Verbindungspruefung: ein falscher Host darf die Super-Admin-Karte
    # nicht minutenlang haengen lassen. Im Normalbetrieb gelten die botocore-Vorgaben (grosse Uploads).
    zusatz = (
        {"connect_timeout": 10, "read_timeout": 10, "retries": {"max_attempts": 2}} if kurze_timeouts else {}
    )
    return boto3.client(
        "s3",
        endpoint_url=endpoint_url,
        aws_access_key_id=ziel.access_key,
        aws_secret_access_key=ziel.secret_key,
        region_name=ziel.region,
        config=BotoConfig(signature_version="s3v4", s3={"addressing_style": ziel.addressing_style}, **zusatz),
    )


def client_fuer(ziel: SpeicherZiel, *, kurze_timeouts: bool = False):
    """(interner Client, oeffentlicher Client) fuer ein beliebiges Ziel -- fuer Pruefung und Umzug,
    unabhaengig vom aktiven Ziel."""
    return (
        _make_client(ziel, ziel.endpoint_url, kurze_timeouts=kurze_timeouts),
        _make_client(ziel, ziel.public_url_base, kurze_timeouts=kurze_timeouts),
    )


# Zwei Clients gegen denselben Speicher, bewusst mit unterschiedlichen Hosts: _internal_client
# spricht den Docker-Netzwerk-Hostnamen ("minio") fuer serverseitige PUT/HEAD-Aufrufe,
# _public_client signiert URLs gegen den Host, den der *Browser* erreicht (localhost in Dev, die
# echte Domain hinter Caddy) -- presigned URLs taugen nichts, wenn sie fuer einen Host signiert
# sind, den nur der Backend-Container aufloesen kann. Beide samt BUCKET werden ueber _aktivieren()
# neu gesetzt (Umschalten des Dateispeichers); Aufrufer greifen zur Aufrufzeit per Modulattribut zu.
_ZIEL: SpeicherZiel
_internal_client = None
_public_client = None
BUCKET: str = ""
_UPLOADS_GESPERRT = False


def _aktivieren(ziel: SpeicherZiel) -> None:
    global _ZIEL, _internal_client, _public_client, BUCKET
    _internal_client, _public_client = client_fuer(ziel)
    BUCKET = ziel.bucket
    _ZIEL = ziel


_aktivieren(env_ziel())


def aktuelles_ziel() -> SpeicherZiel:
    return _ZIEL


def uploads_gesperrt() -> bool:
    return _UPLOADS_GESPERRT


def _sperre_setzen(gesperrt: bool) -> None:
    global _UPLOADS_GESPERRT
    _UPLOADS_GESPERRT = gesperrt


def _schreiben_erlaubt() -> None:
    if _UPLOADS_GESPERRT:
        raise SpeicherUmzugLaeuft()


async def ziel_aktualisieren() -> None:
    """Liest die Einstellung aus der Datenbank und aktiviert das passende Ziel im eigenen Prozess.
    DB-Fehler: Ziel und Sperre bleiben, wie sie sind -- ein kurzer DB-Ausfall darf den Speicher
    nicht umschalten."""
    from app.services import dateispeicher_service

    if _settings.speicher_nur_env:
        _sperre_setzen(False)
        if _ZIEL != env_ziel():
            _aktivieren(env_ziel())
        return
    try:
        extern, gesperrt = await dateispeicher_service.aktives_ziel_lesen()
    except Exception:
        logger.exception("Dateispeicher: Einstellung nicht lesbar, bisheriges Ziel bleibt")
        return
    ziel = extern or env_ziel()
    if ziel != _ZIEL:
        logger.info("Dateispeicher: wechsle auf %s", "extern" if ziel.extern else "lokal")
        _aktivieren(ziel)
    _sperre_setzen(gesperrt)


async def speicher_aktualisieren_schleife() -> None:
    while True:
        await asyncio.sleep(_settings.speicher_aktualisieren_sekunden)
        await ziel_aktualisieren()


async def ensure_bucket() -> None:
    def _ensure() -> None:
        try:
            _internal_client.head_bucket(Bucket=BUCKET)
        except ClientError as exc:
            if _ZIEL.extern:
                # Einen fremden Bucket legt die App nie an: Object Lock, Region und Rechte
                # gehoeren zur Einrichtung beim Anbieter.
                raise RuntimeError(
                    f"Externer Bucket {BUCKET!r} nicht erreichbar: {exc.response.get('Error', {}).get('Code')}"
                ) from exc
            # Object Lock laesst sich nur beim Anlegen des Buckets einschalten
            # (das aktiviert zugleich die Versionierung). Ein bestehender Bucket
            # bleibt unveraendert -- siehe docs/gobd/OBJECT_LOCK.md.
            if _settings.s3_object_lock:
                _internal_client.create_bucket(Bucket=BUCKET, ObjectLockEnabledForBucket=True)
            else:
                _internal_client.create_bucket(Bucket=BUCKET)

    await run_in_threadpool(_ensure)


def mandant_prefix(mandant_id: uuid.UUID) -> str:
    return f"mandanten/{mandant_id}/"


def key_gehoert_zu_mandant(key: str, mandant_id: uuid.UUID) -> bool | None:
    """True/False fuer Schluessel im Mandanten-Schema (mandanten/<id>/...). None bei
    Altobjekten (vorgaenge/<id>/..., rechnungen/<id>/... ohne Mandantenpraefix): deren
    Zuordnung steht nur in der Datenbank (unter RLS), nicht im Schluessel. Altobjekte
    werden bewusst nicht umgezogen."""
    if key.startswith("mandanten/"):
        return key.startswith(mandant_prefix(mandant_id))
    return None


def _endung(filename: str) -> str:
    return filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"


def new_object_key(mandant_id: uuid.UUID, vorgang_id: uuid.UUID, filename: str) -> str:
    return f"{mandant_prefix(mandant_id)}vorgaenge/{vorgang_id}/{uuid.uuid4()}.{_endung(filename)}"


def new_kunde_logo_key(mandant_id: uuid.UUID, kunde_id: uuid.UUID, filename: str) -> str:
    return f"{mandant_prefix(mandant_id)}kunden/{kunde_id}/logo/{uuid.uuid4()}.{_endung(filename)}"


def new_mandant_logo_key(mandant_id: uuid.UUID, filename: str) -> str:
    return f"{mandant_prefix(mandant_id)}logo/{uuid.uuid4()}.{_endung(filename)}"


def new_board_hintergrund_key(mandant_id: uuid.UUID, board_id: uuid.UUID, filename: str) -> str:
    return f"{mandant_prefix(mandant_id)}boards/{board_id}/hintergrund/{uuid.uuid4()}.{_endung(filename)}"


def new_board_anhang_key(mandant_id: uuid.UUID, board_id: uuid.UUID, filename: str) -> str:
    return f"{mandant_prefix(mandant_id)}boards/{board_id}/anhang/{uuid.uuid4()}.{_endung(filename)}"


def new_projekt_datei_key(mandant_id: uuid.UUID, projekt_id: uuid.UUID, filename: str) -> str:
    return f"{mandant_prefix(mandant_id)}projekte/{projekt_id}/{uuid.uuid4()}.{_endung(filename)}"


def new_rechnung_pdf_key(mandant_id: uuid.UUID, rechnung_id: uuid.UUID) -> str:
    return f"{mandant_prefix(mandant_id)}rechnungen/{rechnung_id}/versendet-{uuid.uuid4()}.pdf"


def new_rechnung_xml_key(mandant_id: uuid.UUID, rechnung_id: uuid.UUID) -> str:
    return f"{mandant_prefix(mandant_id)}rechnungen/{rechnung_id}/versendet-{uuid.uuid4()}.xml"


def new_eingangsrechnung_beleg_key(mandant_id: uuid.UUID, eingangsrechnung_id: uuid.UUID, filename: str) -> str:
    return f"{mandant_prefix(mandant_id)}eingangsrechnungen/{eingangsrechnung_id}/beleg/{uuid.uuid4()}.{_endung(filename)}"


def new_eingangsrechnung_xml_key(mandant_id: uuid.UUID, eingangsrechnung_id: uuid.UUID) -> str:
    return f"{mandant_prefix(mandant_id)}eingangsrechnungen/{eingangsrechnung_id}/xml/{uuid.uuid4()}.xml"


def new_mail_attachment_key(mandant_id: uuid.UUID, message_id: uuid.UUID, filename: str) -> str:
    return f"{mandant_prefix(mandant_id)}mail-nachrichten/{message_id}/{uuid.uuid4()}.{_endung(filename)}"


def new_mail_outbox_key(mandant_id: uuid.UUID | None, outbox_id: uuid.UUID, index: int) -> str:
    # Nur Mandant/Outbox-ID/Index im Schluessel: Dateinamen koennen personenbezogen sein
    # und stehen ohnehin in der Outbox-Zeile.
    return f"mail-outbox/{mandant_id or 'plattform'}/{outbox_id}/{index}"


def new_dsgvo_dokument_key(typ: str, filename: str) -> str:
    suffix = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    return f"dsgvo/{typ}/{uuid.uuid4()}.{suffix}"


def new_partner_nachweis_key(mandant_id: uuid.UUID, partner_id: uuid.UUID, filename: str) -> str:
    return f"{mandant_prefix(mandant_id)}partner-nachweise/{partner_id}/{uuid.uuid4()}.{_endung(filename)}"


def new_plan_symbol_key(mandant_id: uuid.UUID, filename: str) -> str:
    suffix = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    return f"mandanten/{mandant_id}/plan-symbole/{uuid.uuid4()}.{suffix}"


def new_fehlerbericht_screenshot_key(mandant_id: uuid.UUID, bericht_id: uuid.UUID, art: str) -> str:
    return f"mandanten/{mandant_id}/fehlerberichte/{bericht_id}/{art}-{uuid.uuid4()}"


def new_import_quelle_key(mandant_id: uuid.UUID, lauf_id: uuid.UUID) -> str:
    # Bewusst ohne Dateiname/Endung: der Name stammt vom Nutzer und darf nie Teil des Keys werden.
    return f"mandanten/{mandant_id}/datenimport/{lauf_id}/quelle-{uuid.uuid4()}.bin"


def new_import_fehlerbericht_key(mandant_id: uuid.UUID, lauf_id: uuid.UUID) -> str:
    return f"mandanten/{mandant_id}/datenimport/{lauf_id}/fehlerbericht-{uuid.uuid4()}.csv"


def sse_args(ziel: SpeicherZiel) -> dict:
    # SSE-S3 (serverseitig, vom Anbieter verwalteter Schluessel) verschluesselt Kundenfotos/
    # Unterschriften/Rechnungs-PDFs/Belege "at rest". Lokal braucht MinIO dafuer einen statischen
    # Master-Key (MINIO_KMS_SECRET_KEY, siehe .env.example) -- ohne den lehnt es JEDEN Upload ab.
    # Anbieter ohne SSE-S3 (z. B. Hetzner) lehnen den Header ab: dort "aus".
    return {"ServerSideEncryption": "AES256"} if ziel.verschluesselung == "aes256" else {}


def sperr_args(ziel: SpeicherZiel, aufbewahren_bis: date | None) -> dict:
    if aufbewahren_bis is None or ziel.rechnungen_sperre == "off":
        return {}
    # Objekt-Aufbewahrung (WORM) bis Ende des Fristtags; nur mit Object-Lock-Bucket moeglich.
    return {
        "ObjectLockMode": ziel.rechnungen_sperre.upper(),
        "ObjectLockRetainUntilDate": datetime.combine(
            aufbewahren_bis + timedelta(days=1), time.min, tzinfo=timezone.utc
        ),
    }


async def upload_bytes(
    key: str, data: bytes, content_type: str, *, aufbewahren_bis: date | None = None
) -> None:
    _schreiben_erlaubt()
    await run_in_threadpool(
        _internal_client.put_object,
        Bucket=BUCKET,
        Key=key,
        Body=data,
        ContentType=content_type,
        **sse_args(_ZIEL),
        **sperr_args(_ZIEL, aufbewahren_bis),
    )


async def upload_file(key: str, fileobj, content_type: str) -> None:
    """Grosse Dateien (Export-ZIP): Multipart-Upload aus einer Datei, ohne sie in den Speicher zu laden."""
    _schreiben_erlaubt()
    await run_in_threadpool(
        _internal_client.upload_fileobj,
        fileobj,
        BUCKET,
        key,
        ExtraArgs={"ContentType": content_type, **sse_args(_ZIEL)},
    )


async def download_bytes(key: str) -> bytes:
    def _get() -> bytes:
        obj = _internal_client.get_object(Bucket=BUCKET, Key=key)
        return obj["Body"].read()

    return await run_in_threadpool(_get)


def _sha256_stream(key: str) -> str:
    obj = _internal_client.get_object(Bucket=BUCKET, Key=key)
    digest = hashlib.sha256()
    for chunk in obj["Body"].iter_chunks(chunk_size=1024 * 1024):
        digest.update(chunk)
    return digest.hexdigest()


async def sha256_object(key: str) -> str:
    """SHA-256 eines Objekts, gestreamt (kein Komplett-Download in den Speicher)."""
    return await run_in_threadpool(_sha256_stream, key)


async def delete_object(key: str) -> None:
    _schreiben_erlaubt()
    await run_in_threadpool(_internal_client.delete_object, Bucket=BUCKET, Key=key)


def _loesche_ziele(ziele: list[dict]) -> None:
    for i in range(0, len(ziele), 1000):
        antwort = _internal_client.delete_objects(Bucket=BUCKET, Delete={"Objects": ziele[i : i + 1000], "Quiet": True})
        if antwort.get("Errors"):
            erster = antwort["Errors"][0]
            raise RuntimeError(f"{len(antwort['Errors'])} Objekt(e) nicht geloescht: {erster.get('Code')} {erster.get('Key')}")


def _delete_prefix(prefix: str) -> int:
    # Versionen und Loeschmarker einzeln entfernen: in einem versionierten (Object-Lock-)Bucket legt
    # ein einfaches DELETE nur einen Marker an, das Objekt bliebe liegen.
    anzahl = 0
    try:
        paginator = _internal_client.get_paginator("list_object_versions")
        for seite in paginator.paginate(Bucket=BUCKET, Prefix=prefix):
            ziele = []
            for eintrag in [*seite.get("Versions", []), *seite.get("DeleteMarkers", [])]:
                ziel = {"Key": eintrag["Key"]}
                if eintrag.get("VersionId") not in (None, "null"):
                    ziel["VersionId"] = eintrag["VersionId"]
                ziele.append(ziel)
            _loesche_ziele(ziele)
            anzahl += len(ziele)
        return anzahl
    except ClientError as exc:
        # Aeltere Service-Accounts duerfen Versionen nicht auflisten (nur ListBucket/DeleteObject, siehe
        # scripts/minio-service-account.sh): dann gilt der unversionierte Weg.
        if exc.response.get("Error", {}).get("Code") not in ("AccessDenied", "NotImplemented"):
            raise
    anzahl = 0
    for seite in _internal_client.get_paginator("list_objects_v2").paginate(Bucket=BUCKET, Prefix=prefix):
        ziele = [{"Key": o["Key"]} for o in seite.get("Contents", [])]
        _loesche_ziele(ziele)
        anzahl += len(ziele)
    return anzahl


async def delete_prefix(prefix: str) -> int:
    """Loescht alle Objekte unterhalb von prefix. Verweigert zu allgemeine Praefixe
    (mindestens zwei Pfadebenen, Schraegstrich am Ende): ein Fehler in der
    Praefixbildung darf nie einen ganzen Bereich leeren."""
    if not prefix.endswith("/") or prefix.count("/") < 2 or prefix.startswith("/"):
        raise ValueError(f"Unzulaessiger Praefix fuer das Loeschen: {prefix!r}")
    _schreiben_erlaubt()
    return await run_in_threadpool(_delete_prefix, prefix)


def presigned_get_url(key: str, expires_seconds: int = 3600, *, dateiname: str | None = None) -> str:
    # Pure signing computation, no network I/O -- safe to call directly
    # from an async route without a threadpool hop.
    params = {"Bucket": BUCKET, "Key": key}
    if dateiname:
        params["ResponseContentDisposition"] = f'attachment; filename="{dateiname}"'
    return _public_client.generate_presigned_url("get_object", Params=params, ExpiresIn=expires_seconds)
