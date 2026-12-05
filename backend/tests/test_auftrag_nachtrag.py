"""Auftrag zentral, Nachtrag: Feed (auftrag_id, Termin), Dispo (Auftragsnummer), Verlauf-Autor, leere Auftraege."""
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.db.session import system_session
from app.models.auftrag import Auftrag
from app.models.vorgang_event import VorgangEvent
from tests.conftest import auth_headers, login
from tests.test_auftrag_zentral import PW, _admin, _vorgang_anlegen


async def _auftrag_geloescht(id_) -> bool:
    async with system_session(grund="test") as s:
        return (await s.get(Auftrag, uuid.UUID(str(id_)))).geloescht_am is not None


async def _termin(client, headers, vorgang_id, techniker_id, start) -> dict:
    resp = await client.post(
        "/api/termine", headers=headers,
        json={"vorgang_id": str(vorgang_id), "techniker_id": str(techniker_id), "titel": "Termin",
              "start_at": start.isoformat(), "ende_at": (start + timedelta(hours=2)).isoformat()},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["termin"]


async def test_feed_liefert_auftrag_id_und_naechsten_termin(client, make_mandant, make_user, make_kunde):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e = await _vorgang_anlegen(client, h, k)
    ohne = await _vorgang_anlegen(client, h, k, titel="Ohne Termin")
    start = datetime.now(timezone.utc) + timedelta(days=1)
    spaeter = await _termin(client, h, e["id"], admin.id, start + timedelta(days=3))
    frueher = await _termin(client, h, e["id"], admin.id, start)
    items = {i["id"]: i for i in (await client.get("/api/feed", headers=h)).json()["items"]}
    karte = items[e["id"]]
    assert karte["auftrag_id"] == e["auftrag_id"] and karte["auftragsnummer"].startswith("A-")
    assert datetime.fromisoformat(karte["termin_start"]) == datetime.fromisoformat(frueher["start_at"])
    assert datetime.fromisoformat(karte["termin_ende"]) == datetime.fromisoformat(frueher["ende_at"])
    assert items[ohne["id"]]["termin_start"] is None and items[ohne["id"]]["termin_ende"] is None
    assert spaeter["id"] != frueher["id"]


async def test_feed_termin_nur_nicht_abgesagte_und_nicht_vergangene(client, make_mandant, make_user, make_kunde):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e = await _vorgang_anlegen(client, h, k)
    gestern = await _termin(client, h, e["id"], admin.id, datetime.now(timezone.utc) - timedelta(days=2))
    abgesagt = await _termin(client, h, e["id"], admin.id, datetime.now(timezone.utc) + timedelta(days=1))
    assert (await client.patch(f"/api/termine/{abgesagt['id']}", headers=h, json={"status": "abgesagt"})).status_code == 200
    karte = next(i for i in (await client.get("/api/feed", headers=h)).json()["items"] if i["id"] == e["id"])
    assert karte["termin_start"] is None and gestern["id"]


async def test_eigenstaendig_ohne_recht_blendet_auftragsbezug_in_feed_und_dispo_aus(
    client, make_mandant, make_user, make_kunde
):
    m, admin, ah = await _admin(client, make_mandant, make_user)
    mitarbeiter = await make_user(mandant=m, role="mitarbeiter", password=PW)
    mh = auth_headers(await login(client, mitarbeiter.email, PW))
    k = await make_kunde(mandant=m)
    normal = await _vorgang_anlegen(client, ah, k, titel="Normal", zugewiesener_user_id=str(mitarbeiter.id))
    eigen = await _vorgang_anlegen(client, ah, k, titel="Eigen", zugewiesener_user_id=str(mitarbeiter.id))
    assert (await client.post(f"/api/vorgaenge/{eigen['id']}/eigenstaendig", headers=ah, json={"eigenstaendig": True})).status_code == 200
    start = datetime.now(timezone.utc) + timedelta(days=1)
    t_normal = await _termin(client, ah, normal["id"], mitarbeiter.id, start)
    t_eigen = await _termin(client, ah, eigen["id"], mitarbeiter.id, start + timedelta(hours=3))

    karten = {i["id"]: i for i in (await client.get("/api/feed", headers=mh)).json()["items"]}
    assert karten[normal["id"]]["auftrag_id"] == normal["auftrag_id"]
    assert karten[eigen["id"]]["auftrag_id"] is None and karten[eigen["id"]]["auftragsnummer"] is None
    termine = {t["id"]: t for t in (await client.get("/api/termine", headers=mh)).json()}
    assert termine[t_normal["id"]]["auftragsnummer"].startswith("A-") and termine[t_normal["id"]]["auftrag_id"] == normal["auftrag_id"]
    assert termine[t_eigen["id"]]["auftragsnummer"] is None and termine[t_eigen["id"]]["auftrag_id"] is None
    admin_termine = {t["id"]: t for t in (await client.get("/api/termine", headers=ah)).json()}
    assert admin_termine[t_eigen["id"]]["auftragsnummer"].startswith("A-")
    einzeln = (await client.get(f"/api/termine/{t_normal['id']}", headers=mh)).json()
    assert einzeln["auftragsnummer"] == termine[t_normal["id"]]["auftragsnummer"]


async def test_verlauf_traegt_autor_name(client, make_mandant, make_user, make_kunde):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e = await _vorgang_anlegen(client, h, k)
    kommentar = await client.post(f"/api/auftraege/{e['auftrag_id']}/kommentare", headers=h, json={"body": "Hallo"})
    assert kommentar.status_code == 201 and kommentar.json()["autor_name"] == admin.name
    async with system_session(grund="test") as s:
        s.add(VorgangEvent(mandant_id=m.id, vorgang_id=uuid.UUID(e["id"]), event_type="system", is_system=True, body="sys"))
    verlauf = (await client.get(f"/api/auftraege/{e['auftrag_id']}/verlauf", headers=h)).json()
    je_body = {v["body"]: v for v in verlauf}
    assert je_body["Hallo"]["autor_name"] == admin.name and je_body["sys"]["autor_name"] is None


async def test_umhaengen_loescht_leeren_auto_auftrag_und_nimmt_verlauf_mit(client, make_mandant, make_user, make_kunde):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    ziel = await _vorgang_anlegen(client, h, k, titel="Ziel")
    allein = await _vorgang_anlegen(client, h, k, titel="Allein")
    kommentar = await client.post(f"/api/vorgaenge/{allein['id']}/events", headers=h, json={"event_type": "kommentar", "body": "Notiz"})
    assert kommentar.status_code == 201, kommentar.text

    resp = await client.patch(f"/api/vorgaenge/{allein['id']}", headers=h, json={"auftrag_id": ziel["auftrag_id"]})
    assert resp.status_code == 200, resp.text
    assert await _auftrag_geloescht(allein["auftrag_id"]) and not await _auftrag_geloescht(ziel["auftrag_id"])
    verlauf = (await client.get(f"/api/auftraege/{ziel['auftrag_id']}/verlauf", headers=h)).json()
    assert "Notiz" in [v["body"] for v in verlauf]
    assert (await client.get(f"/api/auftraege/{allein['auftrag_id']}", headers=h)).status_code == 404


async def test_umhaengen_behaelt_auftrag_mit_inhalt_oder_anderem_titel(client, make_mandant, make_user, make_kunde):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    ziel = await _vorgang_anlegen(client, h, k, titel="Ziel")
    mit_angebot = await _vorgang_anlegen(client, h, k, titel="Mit Angebot")
    mit_kommentar = await _vorgang_anlegen(client, h, k, titel="Mit Kommentar")
    umbenannt = await _vorgang_anlegen(client, h, k, titel="Umbenannt")
    handgemacht = (await client.post("/api/auftraege", headers=h, json={"titel": "Handgemacht", "kunde_id": str(k.id)})).json()
    hand_einsatz = await _vorgang_anlegen(client, h, k, titel="Handgemacht", auftrag_id=handgemacht["id"])

    ang = await client.post(
        "/api/angebote", headers=h,
        json={"kunde_id": str(k.id), "auftrag_id": mit_angebot["auftrag_id"], "positionen": [{"beschreibung": "x", "einzelpreis": "1"}]},
    )
    assert ang.status_code == 201
    assert (await client.post(f"/api/auftraege/{mit_kommentar['auftrag_id']}/kommentare", headers=h, json={"body": "k"})).status_code == 201
    assert (await client.patch(f"/api/auftraege/{umbenannt['auftrag_id']}", headers=h, json={"titel": "Anderer Titel"})).status_code == 200
    # Titel des Einsatzes passt nicht mehr zu dem des Auftrags: nicht mehr erkennbar als automatisch angelegt.
    for v in (mit_angebot, mit_kommentar, umbenannt, hand_einsatz):
        resp = await client.patch(f"/api/vorgaenge/{v['id']}", headers=h, json={"auftrag_id": ziel["auftrag_id"]})
        assert resp.status_code == 200, resp.text
    assert not await _auftrag_geloescht(mit_angebot["auftrag_id"])
    assert not await _auftrag_geloescht(mit_kommentar["auftrag_id"])
    assert not await _auftrag_geloescht(umbenannt["auftrag_id"])
    # Hand angelegter Auftrag mit gleichem Titel ohne Einsatz-Rest: gilt als leer und automatisch (Titel gleich).
    assert await _auftrag_geloescht(handgemacht["id"])


async def test_nur_offen_zeigt_leeren_auftrag_nur_bei_offen_oder_angebot(client, make_mandant, make_user, make_kunde):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    leer_offen = (await client.post("/api/auftraege", headers=h, json={"titel": "Leer offen", "kunde_id": str(k.id)})).json()
    leer_angebot = (await client.post("/api/auftraege", headers=h, json={"titel": "Leer Angebot", "kunde_id": str(k.id)})).json()
    leer_arbeit = (await client.post("/api/auftraege", headers=h, json={"titel": "Leer in Arbeit", "kunde_id": str(k.id)})).json()
    mit_einsatz = await _vorgang_anlegen(client, h, k, titel="Mit Einsatz")
    async with system_session(grund="test") as s:
        (await s.get(Auftrag, uuid.UUID(leer_angebot["id"]))).status = "angebot"
        (await s.get(Auftrag, uuid.UUID(leer_arbeit["id"]))).status = "in_arbeit"
    offen = {a["id"] for a in (await client.get("/api/auftraege?nur_offen=true", headers=h)).json()}
    assert offen == {leer_offen["id"], leer_angebot["id"], mit_einsatz["auftrag_id"]}
    alle = {a["id"] for a in (await client.get("/api/auftraege", headers=h)).json()}
    assert leer_arbeit["id"] in alle


async def test_kennzahlen_zaehlen_offene_auftraege(client, make_mandant, make_user, make_kunde):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    await _vorgang_anlegen(client, h, k, titel="A")
    e2 = await _vorgang_anlegen(client, h, k, titel="B")
    leer = (await client.post("/api/auftraege", headers=h, json={"titel": "Leer", "kunde_id": str(k.id)})).json()
    kennzahlen = (await client.get("/api/statistik/vorgang-kennzahlen", headers=h)).json()
    assert kennzahlen["offene_auftraege_gesamt"] == 3 and kennzahlen["offene_vorgaenge_gesamt"] == 2
    assert (await client.patch(f"/api/auftraege/{e2['auftrag_id']}", headers=h, json={"status": "storniert"})).status_code == 200
    assert (await client.get("/api/statistik/vorgang-kennzahlen", headers=h)).json()["offene_auftraege_gesamt"] == 2
    assert leer["id"]


async def test_zurueckhaengen_holt_aufgeraeumten_auto_auftrag_zurueck(client, make_mandant, make_user, make_kunde):
    """Rueckgaengig eines Umhaengens (MCP) haengt den Einsatz in den alten Auftrag zurueck, auch wenn der leer war."""
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    ziel = await _vorgang_anlegen(client, h, k, titel="Ziel")
    allein = await _vorgang_anlegen(client, h, k, titel="Allein")
    assert (await client.patch(f"/api/vorgaenge/{allein['id']}", headers=h, json={"auftrag_id": ziel["auftrag_id"]})).status_code == 200
    assert await _auftrag_geloescht(allein["auftrag_id"])
    zurueck = await client.patch(f"/api/vorgaenge/{allein['id']}", headers=h, json={"auftrag_id": allein["auftrag_id"]})
    assert zurueck.status_code == 200, zurueck.text
    assert not await _auftrag_geloescht(allein["auftrag_id"])
    # Der leere Ziel-Auftrag "Ziel" bleibt: er hat noch seinen eigenen Einsatz.
    assert not await _auftrag_geloescht(ziel["auftrag_id"])
