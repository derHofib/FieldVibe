"""Angebot gehoert zum Auftrag: Anlage mit auftrag_id, Auftragsstatus angebot/offen, Annahme legt den Einsatz im
selben Auftrag an (auch ueber das Kundenportal)."""
import uuid

from sqlalchemy import func, select

from app.db.session import system_session
from app.models.angebot import Angebot
from app.models.auftrag import Auftrag
from app.models.vorgang import Vorgang
from tests.conftest import auth_headers, login
from tests.test_kundenportal import _kunden_login, _make_zugang

PW = "pw-123456"
POSITION = [{"beschreibung": "Montage", "einzelpreis": "100.00"}]


async def _admin(client, make_mandant, make_user):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password=PW)
    return mandant, auth_headers(await login(client, admin.email, PW))


async def _auftrag_anlegen(client, headers, kunde, **erster) -> dict:
    body = {"titel": "Akte", "kunde_id": str(kunde.id)}
    if erster is not None and erster:
        body["erster_einsatz"] = {"kunde_id": str(kunde.id), "titel": "E1", "leistungstyp": "wartung", "abrechnungsart": "aufwand", **erster}
    resp = await client.post("/api/auftraege", headers=headers, json=body)
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _auftrag(id_) -> Auftrag:
    async with system_session(grund="test") as s:
        return await s.get(Auftrag, uuid.UUID(str(id_)))


async def _angebot_anlegen(client, headers, kunde, **extra) -> dict:
    resp = await client.post(
        "/api/angebote", headers=headers, json={"kunde_id": str(kunde.id), "positionen": POSITION, **extra}
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _status(client, headers, angebot_id, status, pfad="/api/angebote"):
    resp = await client.patch(f"{pfad}/{angebot_id}", headers=headers, json={"status": status})
    assert resp.status_code == 200, resp.text
    return resp.json()


async def test_angebot_direkt_am_auftrag_setzt_status_angebot_und_annahme_legt_einsatz_im_selben_auftrag(
    client, make_mandant, make_user, make_kunde
):
    mandant, kopf = await _admin(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    auftrag = await _auftrag_anlegen(client, kopf, kunde)
    assert auftrag["status"] == "offen" and auftrag["einsaetze"] == []

    angebot = await _angebot_anlegen(client, kopf, kunde, auftrag_id=auftrag["id"])
    assert angebot["auftrag_id"] == auftrag["id"] and angebot["vorgang_id"] is None
    assert (await _auftrag(auftrag["id"])).status == "angebot"

    await _status(client, kopf, angebot["id"], "versendet")
    assert (await _auftrag(auftrag["id"])).status == "angebot"
    angenommen = await _status(client, kopf, angebot["id"], "angenommen")
    assert (await _auftrag(auftrag["id"])).status == "offen"

    async with system_session(grund="test") as s:
        einsatz = await s.get(Vorgang, uuid.UUID(angenommen["auftrag_vorgang_id"]))
        anzahl = await s.scalar(select(func.count()).select_from(Auftrag).where(Auftrag.mandant_id == mandant.id))
    assert str(einsatz.auftrag_id) == auftrag["id"] and anzahl == 1


async def test_angebot_am_einsatz_uebernimmt_auftrag_und_beauftragung_bleibt_im_auftrag(
    client, make_mandant, make_user, make_kunde
):
    mandant, kopf = await _admin(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    auftrag = await _auftrag_anlegen(client, kopf, kunde, titel="Besichtigung")
    einsatz_id = auftrag["einsaetze"][0]["id"]

    angebot = await _angebot_anlegen(client, kopf, kunde, vorgang_id=einsatz_id)
    assert angebot["auftrag_id"] == auftrag["id"]
    assert (await _auftrag(auftrag["id"])).status == "angebot"

    await _status(client, kopf, angebot["id"], "versendet")
    angenommen = await _status(client, kopf, angebot["id"], "angenommen")
    # Der Einsatz des Angebots ist selbst der Auftrags-Einsatz; es entsteht kein weiterer Auftrag.
    assert angenommen["auftrag_vorgang_id"] == einsatz_id
    async with system_session(grund="test") as s:
        anzahl = await s.scalar(select(func.count()).select_from(Auftrag).where(Auftrag.mandant_id == mandant.id))
    assert anzahl == 1 and (await _auftrag(auftrag["id"])).status == "offen"


async def test_laufender_einsatz_haelt_auftragsstatus(client, make_mandant, make_user, make_kunde):
    mandant, kopf = await _admin(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    auftrag = await _auftrag_anlegen(client, kopf, kunde, titel="Läuft")
    patch = await client.patch(f"/api/vorgaenge/{auftrag['einsaetze'][0]['id']}", headers=kopf, json={"status": "in_arbeit"})
    assert patch.status_code == 200, patch.text
    await _angebot_anlegen(client, kopf, kunde, auftrag_id=auftrag["id"])
    assert (await _auftrag(auftrag["id"])).status == "in_arbeit"


async def test_annahme_ohne_auftrag_setzt_auto_auftrag_am_angebot(client, make_mandant, make_user, make_kunde):
    mandant, kopf = await _admin(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    angebot = await _angebot_anlegen(client, kopf, kunde)
    assert angebot["auftrag_id"] is None
    await _status(client, kopf, angebot["id"], "versendet")
    angenommen = await _status(client, kopf, angebot["id"], "angenommen")
    assert angenommen["auftrag_id"] is not None
    async with system_session(grund="test") as s:
        einsatz = await s.get(Vorgang, uuid.UUID(angenommen["auftrag_vorgang_id"]))
    assert str(einsatz.auftrag_id) == angenommen["auftrag_id"]
    assert (await _auftrag(angenommen["auftrag_id"])).status == "offen"


async def test_ablehnung_oeffnet_auftrag_nur_ohne_weitere_offene_angebote(client, make_mandant, make_user, make_kunde):
    mandant, kopf = await _admin(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    auftrag = await _auftrag_anlegen(client, kopf, kunde)
    a1 = await _angebot_anlegen(client, kopf, kunde, auftrag_id=auftrag["id"])
    a2 = await _angebot_anlegen(client, kopf, kunde, auftrag_id=auftrag["id"])
    for a in (a1, a2):
        await _status(client, kopf, a["id"], "versendet")
    await _status(client, kopf, a1["id"], "abgelehnt")
    assert (await _auftrag(auftrag["id"])).status == "angebot"
    await _status(client, kopf, a2["id"], "abgelehnt")
    assert (await _auftrag(auftrag["id"])).status == "offen"


async def test_kundenportal_annahme_setzt_auftrag_beauftragt(client, make_mandant, make_user, make_kunde):
    mandant, kopf = await _admin(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    await _make_zugang(mandant, kunde, email="ang-auftrag@example.de")
    auftrag = await _auftrag_anlegen(client, kopf, kunde)
    angebot = await _angebot_anlegen(client, kopf, kunde, auftrag_id=auftrag["id"])
    await _status(client, kopf, angebot["id"], "versendet")
    portal = auth_headers((await _kunden_login(client, "ang-auftrag@example.de", "kunden-pw-123"))["access_token"])
    angenommen = await _status(client, portal, angebot["id"], "angenommen", pfad="/api/kundenportal/angebote")
    assert (await _auftrag(auftrag["id"])).status == "offen"
    async with system_session(grund="test") as s:
        gespeichert = await s.get(Angebot, uuid.UUID(angebot["id"]))
        einsatz = await s.get(Vorgang, gespeichert.auftrag_vorgang_id)
    assert str(einsatz.auftrag_id) == auftrag["id"]


async def test_angebot_auftrag_id_pruefungen(client, make_mandant, make_user, make_kunde):
    mandant, kopf = await _admin(client, make_mandant, make_user)
    anderer, kopf2 = await _admin(client, make_mandant, make_user)
    kunde, kunde2 = await make_kunde(mandant=mandant), await make_kunde(mandant=anderer)
    auftrag = await _auftrag_anlegen(client, kopf, kunde, titel="E")
    fremd = await _auftrag_anlegen(client, kopf2, kunde2)
    zweiter = await _auftrag_anlegen(client, kopf, kunde, titel="Anderer")

    resp = await client.post("/api/angebote", headers=kopf, json={"kunde_id": str(kunde.id), "auftrag_id": fremd["id"]})
    assert resp.status_code == 404
    resp = await client.post(
        "/api/angebote",
        headers=kopf,
        json={"kunde_id": str(kunde.id), "auftrag_id": auftrag["id"], "vorgang_id": zweiter["einsaetze"][0]["id"]},
    )
    assert resp.status_code == 422
