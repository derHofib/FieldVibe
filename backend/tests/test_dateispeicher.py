"""Externer Dateispeicher: Einstellung, Pruefung, Umzug, Umschalten, Rueckweg, Notausgang.

Der "externe" Speicher ist ein zweiter Bucket auf demselben moto-Server wie der lokale; der Umzug
laeuft ueber die Service-Funktion direkt (im Betrieb ruft ihn die Worker-Schleife auf)."""
import dataclasses
import io
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import decrypt_secret
from app.db.session import system_session
from app.models.plattform_integration import PlattformIntegration
from app.models.speicher_umzug import SpeicherUmzug
from app.services import dateispeicher_service, speicher_umzug_service, storage_service
from tests.conftest import auth_headers, login
from tests.test_rechnung_festschreibung import _versendete_rechnung

_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00"
    b"\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)
_SECRET = "geheimes-s3-secret-123"
_503 = "Der Dateispeicher wird gerade umgezogen. Bitte in einer Minute erneut versuchen."


@pytest.fixture(autouse=True)
def _speicher_zuruecksetzen(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "speicher_sperr_wartezeit_sekunden", 0)
    monkeypatch.setattr(s, "speicher_nur_env", False)
    angelegte_keys: list[str] = []
    yield angelegte_keys
    storage_service._aktivieren(storage_service.env_ziel())
    storage_service._sperre_setzen(False)
    lokal = storage_service.env_ziel()
    client = storage_service.client_fuer(lokal)[0]
    for key in angelegte_keys:
        client.delete_object(Bucket=lokal.bucket, Key=key)


@pytest.fixture
def lokal_keys(_speicher_zuruecksetzen):
    return _speicher_zuruecksetzen


def _lokal_client():
    return storage_service.client_fuer(storage_service.env_ziel())[0]


def _bucket_anlegen(*, lock: bool = False) -> str:
    name = f"ext-{uuid.uuid4().hex[:12]}"
    if lock:
        _lokal_client().create_bucket(Bucket=name, ObjectLockEnabledForBucket=True)
    else:
        _lokal_client().create_bucket(Bucket=name)
    return name


def _objekte(bucket: str) -> dict[str, int]:
    client = _lokal_client()
    return {
        o["Key"]: o["Size"]
        for seite in client.get_paginator("list_objects_v2").paginate(Bucket=bucket)
        for o in seite.get("Contents", [])
    }


def _lokal_ablegen(lokal_keys: list[str], n: int = 3) -> dict[str, bytes]:
    praefix = f"dstest/{uuid.uuid4().hex[:8]}/"
    daten = {}
    for i in range(n):
        key = f"{praefix}datei-{i}.txt"
        inhalt = f"inhalt {i} {uuid.uuid4()}".encode()
        _lokal_client().put_object(
            Bucket=storage_service.env_ziel().bucket, Key=key, Body=inhalt,
            ContentType="text/plain", Metadata={"nr": str(i)},
        )
        lokal_keys.append(key)
        daten[key] = inhalt
    return daten


def _konfig_body(bucket: str, **extra) -> dict:
    s = get_settings()
    body = {
        "vorlage": "sonstiger",
        "endpoint_url": s.s3_endpoint_url,
        "public_url_base": None,
        "region": s.s3_region,
        "bucket": bucket,
        "access_key": s.s3_access_key,
        "secret": s.s3_secret_key,
        "addressing_style": "path",
        "verschluesselung": "aes256",
        "rechnungen_sperre": "off",
    }
    return {**body, **extra}


@pytest.fixture
async def admin(client, make_user):
    super_admin = await make_user(mandant=None, role="super_admin", password="pw-123456")
    return auth_headers(await login(client, super_admin.email, "pw-123456"))


async def _einrichten(client, admin, bucket: str, **extra) -> dict:
    antwort = await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket, **extra))
    assert antwort.status_code == 200, antwort.text
    pruefung = await client.post("/api/plattform/dateispeicher/pruefen", headers=admin)
    assert pruefung.status_code == 200, pruefung.text
    assert pruefung.json()["pruefung"]["ok"] is True, pruefung.json()["pruefung"]
    return pruefung.json()


async def _umzug(client, admin, richtung: str) -> uuid.UUID:
    antwort = await client.post("/api/plattform/dateispeicher/umzug", headers=admin, json={"richtung": richtung})
    assert antwort.status_code == 200, antwort.text
    return uuid.UUID(antwort.json()["umzug"]["id"])


async def _status(client, admin) -> dict:
    antwort = await client.get("/api/plattform/dateispeicher", headers=admin)
    assert antwort.status_code == 200, antwort.text
    return antwort.json()


async def _komplett_umschalten(client, admin, richtung: str) -> dict:
    umzug_id = await _umzug(client, admin, richtung)
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)
    assert (await _status(client, admin))["umzug"]["phase"] == "kopiert"
    antwort = await client.post("/api/plattform/dateispeicher/umschalten", headers=admin)
    assert antwort.status_code == 200, antwort.text
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)
    return await _status(client, admin)


async def _logo_hochladen(client, make_mandant, make_user):
    mandant = await make_mandant()
    nutzer = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    h = auth_headers(await login(client, nutzer.email, "pw-123456"))
    antwort = await client.post(
        "/api/mandant/einstellungen/logo", headers=h, files={"file": ("logo.png", io.BytesIO(_PNG), "image/png")}
    )
    return antwort, mandant, h


# --- Zugriff, Einstellung ----------------------------------------------------------------------

async def test_nur_super_admin(client, make_mandant, make_user):
    mandant = await make_mandant()
    nutzer = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    h = auth_headers(await login(client, nutzer.email, "pw-123456"))
    assert (await client.get("/api/plattform/dateispeicher", headers=h)).status_code == 403
    assert (await client.put("/api/plattform/dateispeicher/konfig", headers=h, json=_konfig_body("x"))).status_code == 403
    assert (await client.post("/api/plattform/dateispeicher/umzug", headers=h, json={"richtung": "nach_extern"})).status_code == 403
    assert (await client.get("/api/plattform/dateispeicher")).status_code in (401, 403)


async def test_status_ohne_einstellung_und_vorlagen(client, admin):
    status = await _status(client, admin)
    assert status["aktiv"] == "lokal"
    assert status["konfig"] is None and status["umzug"] is None and status["pruefung"] is None
    assert status["nur_env"] is False and status["uploads_gesperrt"] is False
    vorlagen = {v["schluessel"]: v for v in status["vorlagen"]}
    assert set(vorlagen) == {"ionos-berlin", "ionos-frankfurt", "hetzner-fsn1", "hetzner-nbg1", "hetzner-hel1", "sonstiger"}
    assert vorlagen["ionos-berlin"]["endpoint_url"] == "https://s3.eu-central-3.ionoscloud.com"
    assert vorlagen["ionos-berlin"]["region"] == "eu-central-3"
    assert vorlagen["ionos-frankfurt"]["region"] == "de"
    assert vorlagen["hetzner-fsn1"]["addressing_style"] == "virtual"
    assert vorlagen["hetzner-fsn1"]["verschluesselung"] == "aus"
    assert vorlagen["sonstiger"]["endpoint_url"] == ""


async def test_konfig_speichern_secret_nur_verschluesselt(client, admin):
    bucket = _bucket_anlegen()
    antwort = await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket))
    assert antwort.status_code == 200
    assert _SECRET not in antwort.text and get_settings().s3_secret_key not in antwort.text
    konfig = antwort.json()["konfig"]
    assert konfig["hat_secret"] is True and konfig["bucket"] == bucket
    assert konfig["public_url_base"] == konfig["endpoint_url"]
    assert "secret" not in konfig and "secret_key" not in konfig

    async with system_session(grund="test") as session:
        zeile = (await session.execute(select(PlattformIntegration).where(PlattformIntegration.typ == "objektspeicher"))).scalar_one()
        assert zeile.secret_ref != get_settings().s3_secret_key
        assert decrypt_secret(zeile.secret_ref) == get_settings().s3_secret_key

    # Ohne neues Secret bleibt das gespeicherte; Speichern ist wiederholbar (eine Zeile).
    ohne = await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket, secret=None, access_key="neuer-key"))
    assert ohne.status_code == 200
    assert ohne.json()["konfig"]["access_key"] == "neuer-key" and ohne.json()["konfig"]["hat_secret"] is True
    async with system_session(grund="test") as session:
        assert len((await session.execute(select(PlattformIntegration).where(PlattformIntegration.typ == "objektspeicher"))).scalars().all()) == 1


async def test_konfig_ohne_secret_beim_ersten_mal_und_ungueltige_url(client, admin):
    assert (await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body("b", secret=None))).status_code == 400
    assert (await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body("b", endpoint_url="s3.example.de"))).status_code == 400


async def test_generische_route_lehnt_objektspeicher_ab(client, admin):
    await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(_bucket_anlegen()))
    liste = await client.get("/api/plattform/integrationen", headers=admin)
    assert liste.status_code == 200 and liste.json() == []
    anlegen = await client.post("/api/plattform/integrationen", headers=admin, json={"typ": "objektspeicher", "config": {}, "secret": "x"})
    assert anlegen.status_code == 400
    async with system_session(grund="test") as session:
        zeile_id = (await session.execute(select(PlattformIntegration.id).where(PlattformIntegration.typ == "objektspeicher"))).scalar_one()
    assert (await client.patch(f"/api/plattform/integrationen/{zeile_id}", headers=admin, json={"aktiv": False})).status_code == 404
    assert (await client.delete(f"/api/plattform/integrationen/{zeile_id}", headers=admin)).status_code == 404


# --- Pruefen -----------------------------------------------------------------------------------

async def test_pruefen_ok_mit_object_lock_bucket(client, admin):
    bucket = _bucket_anlegen(lock=True)
    await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket, rechnungen_sperre="governance"))
    antwort = await client.post("/api/plattform/dateispeicher/pruefen", headers=admin)
    assert antwort.status_code == 200
    pruefung = antwort.json()["pruefung"]
    assert pruefung["ok"] is True
    schritte = {s["schluessel"]: s for s in pruefung["schritte"]}
    assert list(schritte) == [
        "verbindung", "schreiben", "lesen", "link", "versionierung", "object_lock", "aufraeumregel", "cors", "loeschen",
    ]
    assert schritte["object_lock"]["ok"] is True and schritte["versionierung"]["ok"] is True
    # Das Testobjekt ist mit allen Versionen weg.
    versionen = _lokal_client().list_object_versions(Bucket=bucket, Prefix="fieldvibe-verbindungstest/")
    assert not versionen.get("Versions") and not versionen.get("DeleteMarkers")
    regeln = _lokal_client().get_bucket_lifecycle_configuration(Bucket=bucket)["Rules"]
    assert regeln[0]["NoncurrentVersionExpiration"]["NoncurrentDays"] == 30
    assert regeln[0]["AbortIncompleteMultipartUpload"]["DaysAfterInitiation"] == 7


async def test_pruefen_ohne_lock_ist_warnung_bzw_fehler(client, admin):
    bucket = _bucket_anlegen()
    await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket))
    pruefung = (await client.post("/api/plattform/dateispeicher/pruefen", headers=admin)).json()["pruefung"]
    lock = next(s for s in pruefung["schritte"] if s["schluessel"] == "object_lock")
    assert pruefung["ok"] is True and lock["ok"] is False and lock["warnung"] is True

    await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket, rechnungen_sperre="governance"))
    pruefung = (await client.post("/api/plattform/dateispeicher/pruefen", headers=admin)).json()["pruefung"]
    lock = next(s for s in pruefung["schritte"] if s["schluessel"] == "object_lock")
    assert pruefung["ok"] is False and lock["ok"] is False and lock["warnung"] is False


async def test_pruefen_unbekannter_bucket_und_ohne_konfig(client, admin):
    assert (await client.post("/api/plattform/dateispeicher/pruefen", headers=admin)).status_code == 409
    await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body("gibt-es-nicht-" + uuid.uuid4().hex[:8]))
    pruefung = (await client.post("/api/plattform/dateispeicher/pruefen", headers=admin)).json()["pruefung"]
    assert pruefung["ok"] is False
    assert pruefung["schritte"][0]["schluessel"] == "verbindung" and pruefung["schritte"][0]["ok"] is False


async def test_konfig_aenderung_setzt_pruefung_zurueck_nur_sperre_nicht(client, admin):
    bucket = _bucket_anlegen(lock=True)
    await _einrichten(client, admin, bucket)
    nur_sperre = await client.put(
        "/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket, secret=None, rechnungen_sperre="governance")
    )
    assert nur_sperre.json()["pruefung"] is not None
    anders = await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket, secret=None, region="eu-west-1"))
    assert anders.json()["pruefung"] is None


# --- 409-Regeln --------------------------------------------------------------------------------

async def test_umzug_regeln(client, admin, lokal_keys):
    umzug = lambda richtung: client.post("/api/plattform/dateispeicher/umzug", headers=admin, json={"richtung": richtung})  # noqa: E731
    assert (await umzug("nach_extern")).status_code == 409  # keine Einstellung
    bucket = _bucket_anlegen()
    await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket))
    ohne_pruefung = await umzug("nach_extern")
    assert ohne_pruefung.status_code == 409 and "prüfen" in ohne_pruefung.json()["detail"]
    assert (await umzug("nach_lokal")).status_code == 409  # lokal ist schon aktiv
    await client.post("/api/plattform/dateispeicher/pruefen", headers=admin)
    assert (await umzug("nach_extern")).status_code == 200
    assert (await umzug("nach_extern")).status_code == 409  # laeuft schon
    assert (await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket))).status_code == 409
    assert (await client.post("/api/plattform/dateispeicher/umschalten", headers=admin)).status_code == 409  # noch nicht kopiert
    assert (await client.post("/api/plattform/dateispeicher/lokal-loeschen", headers=admin, json={"bestaetigung": "LÖSCHEN"})).status_code == 409
    abbruch = await client.post("/api/plattform/dateispeicher/umzug/abbrechen", headers=admin)
    assert abbruch.status_code == 200
    assert (await client.post("/api/plattform/dateispeicher/umzug/abbrechen", headers=admin)).status_code in (200, 409)


async def test_konfig_bei_aktivem_extern_nur_zugang_aenderbar(client, admin, lokal_keys):
    bucket = _bucket_anlegen()
    await _einrichten(client, admin, bucket)
    status = await _komplett_umschalten(client, admin, "nach_extern")
    assert status["aktiv"] == "extern"
    anderer_bucket = await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(_bucket_anlegen()))
    assert anderer_bucket.status_code == 409
    assert (await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket, region="eu-west-1"))).status_code == 409
    erlaubt = await client.put("/api/plattform/dateispeicher/konfig", headers=admin, json=_konfig_body(bucket, secret=None, rechnungen_sperre="governance"))
    assert erlaubt.status_code == 200 and erlaubt.json()["aktiv"] == "extern"
    assert storage_service.aktuelles_ziel().rechnungen_sperre == "governance"


# --- Umzug -------------------------------------------------------------------------------------

async def test_umzug_kopiert_alles_und_ist_fortsetzbar(client, admin, lokal_keys, monkeypatch):
    daten = _lokal_ablegen(lokal_keys, 3)
    # Reste der Verbindungspruefung werden nie kopiert.
    _lokal_client().put_object(Bucket=storage_service.env_ziel().bucket, Key="fieldvibe-verbindungstest/rest.txt", Body=b"x")
    lokal_keys.append("fieldvibe-verbindungstest/rest.txt")
    bucket = _bucket_anlegen()
    await _einrichten(client, admin, bucket)
    umzug_id = await _umzug(client, admin, "nach_extern")
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)

    umzug = (await _status(client, admin))["umzug"]
    assert umzug["phase"] == "kopiert" and umzug["fehler_anzahl"] == 0
    assert umzug["dateien_gesamt"] == umzug["dateien_kopiert"] >= 3
    assert umzug["bytes_gesamt"] == umzug["bytes_kopiert"] >= sum(len(v) for v in daten.values())
    im_ziel = _objekte(bucket)
    assert all(key in im_ziel for key in daten)
    assert not any(k.startswith("fieldvibe-verbindungstest/") for k in im_ziel)
    kopf = _lokal_client().head_object(Bucket=bucket, Key=next(iter(daten)))
    assert kopf["ContentType"] == "text/plain" and kopf["Metadata"] == {"nr": "0"}
    assert (await _status(client, admin))["aktiv"] == "lokal"  # kopieren schaltet nichts um

    # Fortsetzen: ein Objekt fehlt im Ziel, neu kommt eines dazu -> nur diese beiden werden kopiert.
    fehlt = next(iter(daten))
    _lokal_client().delete_object(Bucket=bucket, Key=fehlt)
    neu = _lokal_ablegen(lokal_keys, 1)
    async with system_session(grund="test") as session:
        (await session.get(SpeicherUmzug, umzug_id)).phase = "kopieren"
    kopiert: list[str] = []
    original = speicher_umzug_service._kopiere_objekt
    monkeypatch.setattr(
        speicher_umzug_service, "_kopiere_objekt",
        lambda qc, q, zc, z, key, frist: (kopiert.append(key), original(qc, q, zc, z, key, frist))[1],
    )
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)
    assert sorted(kopiert) == sorted([fehlt, *neu])
    assert (await _status(client, admin))["umzug"]["phase"] == "kopiert"


async def test_umzug_abbruch(client, admin, lokal_keys):
    _lokal_ablegen(lokal_keys, 2)
    await _einrichten(client, admin, _bucket_anlegen())
    umzug_id = await _umzug(client, admin, "nach_extern")
    assert (await client.post("/api/plattform/dateispeicher/umzug/abbrechen", headers=admin)).status_code == 200
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)
    umzug = (await _status(client, admin))["umzug"]
    assert umzug["phase"] == "abgebrochen" and umzug["fertig_am"] is not None
    # Danach ist ein neuer Umzug moeglich.
    assert (await client.post("/api/plattform/dateispeicher/umzug", headers=admin, json={"richtung": "nach_extern"})).status_code == 200


async def test_umzug_fehler_je_objekt_wird_gemeldet(client, admin, lokal_keys, monkeypatch):
    daten = _lokal_ablegen(lokal_keys, 2)
    await _einrichten(client, admin, _bucket_anlegen())
    kaputt = next(iter(daten))
    original = speicher_umzug_service._kopiere_objekt

    def _kopiere(qc, q, zc, z, key, frist):
        if key == kaputt:
            raise RuntimeError("kaputt")
        return original(qc, q, zc, z, key, frist)

    monkeypatch.setattr(speicher_umzug_service, "_kopiere_objekt", _kopiere)
    monkeypatch.setattr(speicher_umzug_service, "_RETRY_PAUSE_SEKUNDEN", 0)
    await speicher_umzug_service.fuehre_umzug_aus(await _umzug(client, admin, "nach_extern"))
    umzug = (await _status(client, admin))["umzug"]
    assert umzug["phase"] == "fehler" and umzug["fehler_anzahl"] == 1 and kaputt in umzug["fehler_text"]


# --- Umschalten --------------------------------------------------------------------------------

async def test_umschalten_aktiviert_ziel(client, admin, lokal_keys, make_mandant, make_user):
    daten = _lokal_ablegen(lokal_keys, 2)
    bucket = _bucket_anlegen()
    lokal_bucket = storage_service.env_ziel().bucket
    await _einrichten(client, admin, bucket)
    status = await _komplett_umschalten(client, admin, "nach_extern")

    assert status["aktiv"] == "extern" and status["umzug"]["phase"] == "fertig"
    assert status["uploads_gesperrt"] is False and storage_service.uploads_gesperrt() is False
    assert status["umgeschaltet_am"] is not None
    umgeschaltet = datetime.fromisoformat(status["umgeschaltet_am"])
    assert datetime.fromisoformat(status["lokal_loeschbar_ab"]) == umgeschaltet + timedelta(days=14)
    assert storage_service.BUCKET == bucket and storage_service.aktuelles_ziel().extern is True
    assert all(key in _objekte(bucket) for key in daten)

    # Neue Uploads landen im neuen Bucket, Links werden dafuer signiert.
    antwort, mandant, _ = await _logo_hochladen(client, make_mandant, make_user)
    assert antwort.status_code == 200, antwort.text
    key = f"mandanten/{mandant.id}/logo/"
    assert any(k.startswith(key) for k in _objekte(bucket))
    assert not any(k.startswith(key) for k in _objekte(lokal_bucket))
    assert f"/{bucket}/" in storage_service.presigned_get_url("irgendein/key.png")
    lokal_keys.extend(k for k in _objekte(lokal_bucket) if k.startswith(key))


async def test_waehrend_der_sperre_antworten_uploads_mit_503(client, admin, make_mandant, make_user):
    storage_service._sperre_setzen(True)
    antwort, _, _ = await _logo_hochladen(client, make_mandant, make_user)
    assert antwort.status_code == 503
    assert antwort.json()["detail"] == _503
    with pytest.raises(storage_service.SpeicherUmzugLaeuft):
        await storage_service.delete_object("a/b")
    with pytest.raises(storage_service.SpeicherUmzugLaeuft):
        await storage_service.delete_prefix("mandanten/x/")
    with pytest.raises(storage_service.SpeicherUmzugLaeuft):
        await storage_service.upload_file("a/b", io.BytesIO(b"x"), "text/plain")
    assert (await client.get("/api/plattform/dateispeicher", headers=admin)).status_code == 200


async def test_sperre_wird_aus_der_datenbank_gelesen(client, admin):
    await _einrichten(client, admin, _bucket_anlegen())
    await dateispeicher_service.zustand_setzen("test", uploads_gesperrt=True)
    await storage_service.ziel_aktualisieren()
    assert storage_service.uploads_gesperrt() is True
    await dateispeicher_service.zustand_setzen("test", uploads_gesperrt=False)
    await storage_service.ziel_aktualisieren()
    assert storage_service.uploads_gesperrt() is False


async def test_aufraeumen_behandelt_sperre_als_retry(make_mandant, make_kunde):
    from datetime import datetime as _dt

    from app.db.session import tenant_session
    from app.models.s3_loeschauftrag import S3Loeschauftrag
    from app.services import papierkorb_service, s3_aufraeumen_service
    from tests.test_purge_s3 import _hintergrund_fertig, _vorgang_mit_dateien

    mandant = await make_mandant()
    kunde = await make_kunde(mandant=mandant)
    v, keys = await _vorgang_mit_dateien(mandant, kunde, titel="x")
    storage_service._sperre_setzen(True)
    async with tenant_session(mandant_id=mandant.id) as session:
        await papierkorb_service.purge(session, entity_typ="vorgang", entity_id=v.id)
    await _hintergrund_fertig()
    assert await s3_aufraeumen_service.verarbeite() == {"erledigt": 0, "fehlgeschlagen": 0}
    async with system_session(grund="test") as session:
        auftraege = (await session.execute(select(S3Loeschauftrag))).scalars().all()
        assert auftraege and all(a.status == "offen" and a.versuche == 0 for a in auftraege)
        for a in auftraege:
            a.naechster_versuch_am = _dt.now(timezone.utc)
    storage_service._sperre_setzen(False)
    assert (await s3_aufraeumen_service.verarbeite())["erledigt"] == len(auftraege)


async def test_spiegeln_loescht_verwaiste_ziel_objekte(client, admin, lokal_keys):
    daten = _lokal_ablegen(lokal_keys, 3)
    bucket = _bucket_anlegen()
    await _einrichten(client, admin, bucket)
    umzug_id = await _umzug(client, admin, "nach_extern")
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)
    geloescht = next(iter(daten))
    _lokal_client().delete_object(Bucket=storage_service.env_ziel().bucket, Key=geloescht)
    lokal_keys.remove(geloescht)
    _lokal_client().put_object(Bucket=bucket, Key="dstest/nur-im-ziel.txt", Body=b"x")
    assert (await client.post("/api/plattform/dateispeicher/umschalten", headers=admin)).status_code == 200
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)
    status = await _status(client, admin)
    assert status["aktiv"] == "extern" and status["umzug"]["phase"] == "fertig"
    im_ziel = _objekte(bucket)
    assert geloescht not in im_ziel and "dstest/nur-im-ziel.txt" not in im_ziel
    assert all(k in im_ziel for k in daten if k != geloescht)


async def test_pruefung_fehlschlag_laesst_lokal_aktiv_und_hebt_sperre_auf(client, admin, lokal_keys, monkeypatch):
    _lokal_ablegen(lokal_keys, 2)
    bucket = _bucket_anlegen()
    await _einrichten(client, admin, bucket)
    umzug_id = await _umzug(client, admin, "nach_extern")
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)
    gesehen: list[bool] = []

    async def _unterschied(q, z):
        gesehen.append(storage_service.uploads_gesperrt())
        return "Pruefsumme weicht ab: test"

    monkeypatch.setattr(speicher_umzug_service, "_unterschied", _unterschied)
    assert (await client.post("/api/plattform/dateispeicher/umschalten", headers=admin)).status_code == 200
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)
    status = await _status(client, admin)
    assert gesehen == [True]  # waehrend der Pruefung war gesperrt
    assert status["aktiv"] == "lokal" and status["umzug"]["phase"] == "fehler"
    assert "Prüfsumme" in status["umzug"]["fehler_text"] or "Pruefsumme" in status["umzug"]["fehler_text"]
    assert status["uploads_gesperrt"] is False and storage_service.uploads_gesperrt() is False
    assert storage_service.BUCKET == storage_service.env_ziel().bucket


async def test_unerwarteter_fehler_hebt_sperre_auf(client, admin, lokal_keys, monkeypatch):
    await _einrichten(client, admin, _bucket_anlegen())
    umzug_id = await _umzug(client, admin, "nach_extern")
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)

    async def _kaputt(*a, **k):
        raise RuntimeError("boom")

    monkeypatch.setattr(speicher_umzug_service, "_kopiere_alle", _kaputt)
    await client.post("/api/plattform/dateispeicher/umschalten", headers=admin)
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)
    status = await _status(client, admin)
    assert status["umzug"]["phase"] == "fehler" and status["aktiv"] == "lokal"
    assert status["uploads_gesperrt"] is False and storage_service.uploads_gesperrt() is False


# --- Rueckweg, lokal loeschen ------------------------------------------------------------------

async def test_rueckweg_nach_lokal(client, admin, lokal_keys, make_mandant, make_user):
    bucket = _bucket_anlegen()
    await _einrichten(client, admin, bucket)
    await _komplett_umschalten(client, admin, "nach_extern")
    antwort, mandant, _ = await _logo_hochladen(client, make_mandant, make_user)
    assert antwort.status_code == 200
    praefix = f"mandanten/{mandant.id}/logo/"
    assert (await client.post("/api/plattform/dateispeicher/umzug", headers=admin, json={"richtung": "nach_extern"})).status_code == 409

    status = await _komplett_umschalten(client, admin, "nach_lokal")
    assert status["aktiv"] == "lokal" and status["umzug"]["phase"] == "fertig"
    assert status["umgeschaltet_am"] is None and status["lokal_loeschbar_ab"] is None
    assert storage_service.BUCKET == storage_service.env_ziel().bucket
    lokal = [k for k in _objekte(storage_service.env_ziel().bucket) if k.startswith(praefix)]
    assert len(lokal) == 1
    lokal_keys.extend(lokal)
    assert _objekte(bucket)  # der externe Bestand bleibt unangetastet


async def test_lokal_loeschen_erst_nach_14_tagen(client, admin, lokal_keys):
    daten = _lokal_ablegen(lokal_keys, 2)
    bucket = _bucket_anlegen()
    lokal_bucket = storage_service.env_ziel().bucket
    loeschen = lambda text="LÖSCHEN": client.post("/api/plattform/dateispeicher/lokal-loeschen", headers=admin, json={"bestaetigung": text})  # noqa: E731
    assert (await loeschen()).status_code == 409  # noch lokal aktiv
    await _einrichten(client, admin, bucket)
    await _komplett_umschalten(client, admin, "nach_extern")

    assert (await loeschen("loeschen")).status_code == 400
    frueh = await loeschen()
    assert frueh.status_code == 409 and "14 Tage" in frueh.json()["detail"]

    vor_15_tagen = (datetime.now(timezone.utc) - timedelta(days=15)).isoformat()
    await dateispeicher_service.zustand_setzen("test", umgeschaltet_am=vor_15_tagen)
    antwort = await loeschen()
    assert antwort.status_code == 200, antwort.text
    umzug_id = uuid.UUID(antwort.json()["umzug"]["id"])
    assert antwort.json()["umzug"]["richtung"] == "lokal_loeschen"
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)

    status = await _status(client, admin)
    assert status["umzug"]["phase"] == "fertig" and status["lokal_geloescht_am"] is not None
    assert _objekte(lokal_bucket) == {}
    assert all(k in _objekte(bucket) for k in daten)
    assert status["aktiv"] == "extern"
    assert (await loeschen()).status_code == 409  # nur einmal


async def test_lokal_loeschen_verweigert_wenn_extern_nicht_aktiv(client, admin, lokal_keys):
    _lokal_ablegen(lokal_keys, 1)
    await _einrichten(client, admin, _bucket_anlegen())
    async with system_session(grund="test") as session:
        umzug = SpeicherUmzug(richtung="lokal_loeschen", phase="kopieren")
        session.add(umzug)
        await session.flush()
        umzug_id = umzug.id
    await speicher_umzug_service.fuehre_umzug_aus(umzug_id)
    async with system_session(grund="test") as session:
        assert (await session.get(SpeicherUmzug, umzug_id)).phase == "fehler"
    assert _objekte(storage_service.env_ziel().bucket)  # nichts geloescht


# --- Notausgang, Verschluesselung, Retention ---------------------------------------------------

async def test_speicher_nur_env_ignoriert_die_datenbank(client, admin, lokal_keys, monkeypatch):
    bucket = _bucket_anlegen()
    await _einrichten(client, admin, bucket)
    await _komplett_umschalten(client, admin, "nach_extern")
    assert storage_service.BUCKET == bucket

    monkeypatch.setattr(get_settings(), "speicher_nur_env", True)
    await dateispeicher_service.zustand_setzen("test", uploads_gesperrt=True)
    await storage_service.ziel_aktualisieren()
    assert storage_service.BUCKET == storage_service.env_ziel().bucket
    assert storage_service.aktuelles_ziel().extern is False
    assert storage_service.uploads_gesperrt() is False

    status = await _status(client, admin)
    assert status["nur_env"] is True and status["aktiv"] == "lokal"
    for pfad, body in (
        ("/konfig", _konfig_body(bucket)), ("/pruefen", None), ("/umzug", {"richtung": "nach_lokal"}),
        ("/umschalten", None), ("/lokal-loeschen", {"bestaetigung": "LÖSCHEN"}),
    ):
        antwort = await client.request("PUT" if pfad == "/konfig" else "POST", f"/api/plattform/dateispeicher{pfad}", headers=admin, json=body)
        assert antwort.status_code == 409, pfad


async def test_db_fehler_behaelt_das_ziel(client, admin, monkeypatch):
    await _einrichten(client, admin, _bucket_anlegen())
    vorher = storage_service.aktuelles_ziel()

    async def _kaputt():
        raise ConnectionError("db weg")

    monkeypatch.setattr(dateispeicher_service, "aktives_ziel_lesen", _kaputt)
    await storage_service.ziel_aktualisieren()
    assert storage_service.aktuelles_ziel() == vorher


async def test_verschluesselung_aus_sendet_kein_sse(monkeypatch):
    spion = MagicMock()
    monkeypatch.setattr(storage_service, "_internal_client", spion)
    monkeypatch.setattr(
        storage_service, "_ZIEL", dataclasses.replace(storage_service._ZIEL, verschluesselung="aus")
    )
    await storage_service.upload_bytes("a/b.txt", b"x", "text/plain")
    assert "ServerSideEncryption" not in spion.put_object.call_args.kwargs

    monkeypatch.setattr(
        storage_service, "_ZIEL", dataclasses.replace(storage_service._ZIEL, verschluesselung="aes256")
    )
    await storage_service.upload_bytes("a/b.txt", b"x", "text/plain")
    assert spion.put_object.call_args.kwargs["ServerSideEncryption"] == "AES256"


async def test_ensure_bucket_legt_extern_nichts_an(monkeypatch):
    ziel = dataclasses.replace(storage_service.env_ziel(), bucket="gibt-es-nicht-" + uuid.uuid4().hex[:8], extern=True)
    storage_service._aktivieren(ziel)
    with pytest.raises(RuntimeError):
        await storage_service.ensure_bucket()
    assert "gibt-es-nicht" not in {b["Name"] for b in _lokal_client().list_buckets()["Buckets"]}


async def test_rechnungsarchiv_bekommt_beim_kopieren_retention(client, admin, make_mandant, make_user, make_kunde, lokal_keys):
    _, _, _, rechnung_id = await _versendete_rechnung(client, make_mandant, make_user, make_kunde)
    from app.models.rechnung import Rechnung

    async with system_session(grund="test") as session:
        rechnung = await session.get(Rechnung, rechnung_id)
        pdf_key = rechnung.pdf_object_key
    lokal_keys.append(pdf_key)
    assert "ObjectLockMode" not in _lokal_client().head_object(Bucket=storage_service.env_ziel().bucket, Key=pdf_key)

    bucket = _bucket_anlegen(lock=True)
    await _einrichten(client, admin, bucket, rechnungen_sperre="governance")
    await speicher_umzug_service.fuehre_umzug_aus(await _umzug(client, admin, "nach_extern"))
    assert (await _status(client, admin))["umzug"]["phase"] == "kopiert"
    kopf = _lokal_client().head_object(Bucket=bucket, Key=pdf_key)
    assert kopf["ObjectLockMode"] == "GOVERNANCE"
    assert kopf["ObjectLockRetainUntilDate"].year > datetime.now(timezone.utc).year + 7


async def test_speicher_status_fuer_das_backup(client, admin, lokal_keys, monkeypatch):
    from app import speicher_status

    assert await speicher_status._ermitteln() == "lokal"
    await _einrichten(client, admin, _bucket_anlegen())
    await _komplett_umschalten(client, admin, "nach_extern")
    assert await speicher_status._ermitteln() == "extern"
    monkeypatch.setattr(get_settings(), "speicher_nur_env", True)
    assert await speicher_status._ermitteln() == "lokal"
