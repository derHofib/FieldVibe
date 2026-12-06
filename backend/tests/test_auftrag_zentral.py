"""Auftrag als zentrale Einheit (Migration 0131): Trigger (Auto-Auftrag, Nummern, Statusableitung), Sichtbarkeit,
Dokumente, Verlauf, Reihenfolge, PATCH auftrag_id=null, abrechenbare Vorgaenge je Auftrag."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select, text

from app.db.session import system_session
from app.models.auftrag import Auftrag
from app.models.email_log import EmailLog
from app.models.form_modul import FormSchema, FormSubmission
from app.models.telefonat import Telefonat
from app.models.vorgang import Vorgang
from app.models.vorgang_event import VorgangEvent
from tests.conftest import auth_headers, login
from tests.test_rechnungen_sammelrechnung import _zeit

PW = "pw-123456"


def _einsatz_body(kunde, **extra) -> dict:
    return {
        "kunde_id": str(kunde.id),
        "titel": "Einsatz",
        "abrechnungsart": "aufwand",
        "leistungstyp": "stoerung",
        **extra,
    }


async def _admin(client, make_mandant, make_user, **mandant_args):
    mandant = await make_mandant(**mandant_args)
    admin = await make_user(mandant=mandant, role="mandant_admin", password=PW)
    return mandant, admin, auth_headers(await login(client, admin.email, PW))


async def _vorgang_anlegen(client, headers, kunde, **extra) -> dict:
    resp = await client.post("/api/vorgaenge", headers=headers, json=_einsatz_body(kunde, **extra))
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _auftrag(client, headers, auftrag_id) -> dict:
    resp = await client.get(f"/api/auftraege/{auftrag_id}", headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


# --- Trigger -------------------------------------------------------------------


@pytest.mark.asyncio
async def test_vorgang_ohne_auftrag_legt_auftrag_an_nummern_je_mandant(client, make_mandant, make_user, make_kunde):
    m1, _, h1 = await _admin(client, make_mandant, make_user, name="Betrieb1")
    m2, _, h2 = await _admin(client, make_mandant, make_user, name="Betrieb2")
    k1, k2 = await make_kunde(mandant=m1), await make_kunde(mandant=m2)

    v1 = await _vorgang_anlegen(client, h1, k1, titel="Erster")
    v2 = await _vorgang_anlegen(client, h1, k1, titel="Zweiter")
    w1 = await _vorgang_anlegen(client, h2, k2, titel="Fremder Betrieb")

    assert v1["auftrag_id"] and v1["auftrag_id"] != v2["auftrag_id"]
    assert (v1["auftragsnummer"], v2["auftragsnummer"], w1["auftragsnummer"]) == ("A-00001", "A-00002", "A-00001")
    assert v1["einsatz_position"] == 1 and v1["auftrag_einsaetze_gesamt"] == 1
    auftrag = await _auftrag(client, h1, v1["auftrag_id"])
    assert auftrag["titel"] == "Erster" and auftrag["kunde_id"] == str(k1.id)
    assert auftrag["status"] == "offen" and auftrag["erster_einsatz_id"] == v1["id"]
    assert [e["id"] for e in auftrag["einsaetze"]] == [v1["id"]]


@pytest.mark.asyncio
async def test_bereits_vergebene_auftragsnummer_wird_uebersprungen(client, make_mandant, make_user, make_kunde):
    m, _, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    async with system_session(grund="test") as session:
        # Von Hand/Import schon belegt, der Zaehler steht noch auf 1.
        session.add(Auftrag(mandant_id=m.id, titel="Alt", auftragsnummer="A-00001"))
        await session.flush()
    v = await _vorgang_anlegen(client, h, k)
    assert v["auftragsnummer"] == "A-00002"


@pytest.mark.asyncio
async def test_folge_vorgang_landet_im_selben_auftrag(client, make_mandant, make_user, make_kunde):
    m, _, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    quelle = await _vorgang_anlegen(client, h, k)
    resp = await client.post(f"/api/vorgaenge/{quelle['id']}/folge-auftrag", headers=h, json={"leistungstyp": "wartung"})
    assert resp.status_code == 201, resp.text
    folge = resp.json()
    assert folge["auftrag_id"] == quelle["auftrag_id"]
    assert folge["einsatz_position"] == 2 and folge["auftrag_einsaetze_gesamt"] == 2
    assert [e["id"] for e in (await _auftrag(client, h, quelle["auftrag_id"]))["einsaetze"]] == [quelle["id"], folge["id"]]


@pytest.mark.asyncio
async def test_auftragsstatus_wird_aus_einsaetzen_abgeleitet(client, make_mandant, make_user, make_kunde):
    m, _, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e1 = await _vorgang_anlegen(client, h, k)
    aid = e1["auftrag_id"]
    e2 = await _vorgang_anlegen(client, h, k, auftrag_id=aid)

    async def status():
        return (await _auftrag(client, h, aid))["status"]

    assert await status() == "offen"
    for ziel, erwartet in (("in_arbeit", "in_arbeit"),):
        assert (await client.patch(f"/api/vorgaenge/{e1['id']}", headers=h, json={"status": ziel})).status_code == 200
        assert await status() == erwartet
    # Ein Einsatz abgeschlossen, der andere noch offen: in Arbeit.
    assert (await client.patch(f"/api/vorgaenge/{e1['id']}", headers=h, json={"status": "abgeschlossen"})).status_code == 200
    assert await status() == "in_arbeit"
    # Storniert zaehlt nicht mit: alle uebrigen abgeschlossen -> abgeschlossen.
    assert (await client.patch(f"/api/vorgaenge/{e2['id']}", headers=h, json={"status": "storniert"})).status_code == 200
    assert await status() == "abgeschlossen"
    # abgerechnet entsteht nur im Rechnungs-Workflow, hier direkt am Datensatz.
    async with system_session(grund="test") as session:
        v = await session.get(Vorgang, uuid.UUID(e1["id"]))
        v.status = "abgerechnet"
        await session.flush()
    assert await status() == "abgerechnet"
    # Neuer Einsatz im Auftrag: nicht mehr alles abgerechnet.
    await _vorgang_anlegen(client, h, k, auftrag_id=aid)
    assert await status() == "in_arbeit"


@pytest.mark.asyncio
async def test_auftragsstatus_storniert_bleibt_und_angebot_bleibt_bis_arbeit_beginnt(
    client, make_mandant, make_user, make_kunde
):
    m, _, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e1 = await _vorgang_anlegen(client, h, k)
    aid = e1["auftrag_id"]

    assert (await client.patch(f"/api/auftraege/{aid}", headers=h, json={"status": "angebot"})).json()["status"] == "angebot"
    e2 = await _vorgang_anlegen(client, h, k, auftrag_id=aid)
    assert (await _auftrag(client, h, aid))["status"] == "angebot"
    await client.patch(f"/api/vorgaenge/{e2['id']}", headers=h, json={"status": "in_arbeit"})
    assert (await _auftrag(client, h, aid))["status"] == "in_arbeit"

    assert (await client.patch(f"/api/auftraege/{aid}", headers=h, json={"status": "storniert"})).json()["status"] == "storniert"
    await client.patch(f"/api/vorgaenge/{e1['id']}", headers=h, json={"status": "abgeschlossen"})
    assert (await _auftrag(client, h, aid))["status"] == "storniert"
    # Wieder oeffnen: der Status folgt den Einsaetzen.
    assert (await client.patch(f"/api/auftraege/{aid}", headers=h, json={"status": "offen"})).json()["status"] == "in_arbeit"


@pytest.mark.asyncio
async def test_geloeschter_einsatz_zaehlt_im_status_nicht_mehr(client, make_mandant, make_user, make_kunde):
    m, _, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e1 = await _vorgang_anlegen(client, h, k)
    e2 = await _vorgang_anlegen(client, h, k, auftrag_id=e1["auftrag_id"])
    await client.patch(f"/api/vorgaenge/{e1['id']}", headers=h, json={"status": "abgeschlossen"})
    assert (await _auftrag(client, h, e1["auftrag_id"]))["status"] == "in_arbeit"
    assert (await client.delete(f"/api/vorgaenge/{e2['id']}", headers=h)).status_code == 204
    assert (await _auftrag(client, h, e1["auftrag_id"]))["status"] == "abgeschlossen"


@pytest.mark.asyncio
async def test_event_und_beleg_bekommen_auftrag_vom_vorgang(client, make_mandant, make_user, make_kunde, make_vorgang):
    m, _, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    v = await make_vorgang(mandant=m, kunde=k)
    assert v.auftrag_id is not None and v.einsatz_position == 1
    resp = await client.post(
        f"/api/vorgaenge/{v.id}/events", headers=h, json={"event_type": "kommentar", "body": "Hallo"}
    )
    assert resp.status_code == 201
    rechnung = await client.post(
        "/api/rechnungen", headers=h, json={"kunde_id": str(k.id), "vorgang_id": str(v.id), "betrag_netto": "100"}
    )
    assert rechnung.status_code == 201, rechnung.text
    assert rechnung.json()["auftrag_id"] == str(v.auftrag_id)
    async with system_session(grund="test") as session:
        event_auftrag = (
            await session.execute(select(VorgangEvent.auftrag_id).where(VorgangEvent.vorgang_id == v.id))
        ).scalars().all()
        assert event_auftrag and set(event_auftrag) == {v.auftrag_id}


@pytest.mark.asyncio
async def test_event_ohne_vorgang_nur_als_kommentar(client, make_mandant, make_user, make_kunde, make_vorgang):
    m, _, _ = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    v = await make_vorgang(mandant=m, kunde=k)
    with pytest.raises(Exception, match="vorgang_oder_kommentar"):
        async with system_session(grund="test") as session:
            session.add(
                VorgangEvent(mandant_id=m.id, vorgang_id=None, auftrag_id=v.auftrag_id, event_type="system", body="x")
            )
            await session.flush()


# --- Auftrag anlegen / PATCH auftrag_id=null --------------------------------------


@pytest.mark.asyncio
async def test_auftrag_mit_erstem_einsatz_anlegen(client, make_mandant, make_user, make_kunde):
    m, _, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    resp = await client.post(
        "/api/auftraege",
        headers=h,
        json={"titel": "Heizung tauschen", "erster_einsatz": _einsatz_body(k, titel="Aufmass")},
    )
    assert resp.status_code == 201, resp.text
    detail = resp.json()
    assert detail["auftragsnummer"] == "A-00001" and detail["kunde_id"] == str(k.id)
    assert detail["einsaetze_gesamt"] == 1 and detail["einsaetze"][0]["titel"] == "Aufmass"
    assert detail["einsaetze"][0]["einsatz_position"] == 1

    # auftrag_id im ersten Einsatz ist nicht setzbar
    bad = await client.post(
        "/api/auftraege",
        headers=h,
        json={"titel": "X", "erster_einsatz": _einsatz_body(k, auftrag_id=str(uuid.uuid4()))},
    )
    assert bad.status_code == 422


@pytest.mark.asyncio
async def test_patch_auftrag_id_null_macht_eigenen_auftrag(client, make_mandant, make_user, make_kunde):
    m, _, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e1 = await _vorgang_anlegen(client, h, k, titel="Bleibt")
    e2 = await _vorgang_anlegen(client, h, k, titel="Geht weg", auftrag_id=e1["auftrag_id"])

    resp = await client.patch(f"/api/vorgaenge/{e2['id']}", headers=h, json={"auftrag_id": None})
    assert resp.status_code == 200, resp.text
    neu = resp.json()
    assert neu["auftrag_id"] not in (None, e1["auftrag_id"])
    assert neu["auftragsnummer"] == "A-00002" and neu["einsatz_position"] == 1
    assert neu["auftrag_einsaetze_gesamt"] == 1
    assert (await _auftrag(client, h, neu["auftrag_id"]))["titel"] == "Geht weg"
    assert [e["id"] for e in (await _auftrag(client, h, e1["auftrag_id"]))["einsaetze"]] == [e1["id"]]

    # Umhaengen in einen anderen Auftrag: Position ans Ende
    zurueck = await client.patch(f"/api/vorgaenge/{e2['id']}", headers=h, json={"auftrag_id": e1["auftrag_id"]})
    assert zurueck.json()["einsatz_position"] == 2


# --- Mandantentrennung -----------------------------------------------------------


@pytest.mark.asyncio
async def test_fremder_auftrag_ist_404(client, make_mandant, make_user, make_kunde):
    m1, _, h1 = await _admin(client, make_mandant, make_user, name="Eins")
    m2, _, h2 = await _admin(client, make_mandant, make_user, name="Zwei")
    v = await _vorgang_anlegen(client, h1, await make_kunde(mandant=m1))
    aid = v["auftrag_id"]
    for methode, pfad, body in (
        ("get", f"/api/auftraege/{aid}", None),
        ("get", f"/api/auftraege/{aid}/dokumente", None),
        ("get", f"/api/auftraege/{aid}/verlauf", None),
        ("post", f"/api/auftraege/{aid}/kommentare", {"body": "x"}),
        ("put", f"/api/auftraege/{aid}/einsaetze/reihenfolge", {"vorgang_ids": [v["id"]]}),
    ):
        resp = await getattr(client, methode)(pfad, headers=h2, **({"json": body} if body else {}))
        assert resp.status_code == 404, (pfad, resp.text)
    assert (await client.get("/api/auftraege", headers=h2)).json() == []


# --- Sichtbarkeit ----------------------------------------------------------------


@pytest.mark.asyncio
async def test_techniker_sieht_nur_auftraege_mit_eigenem_einsatz_andere_nur_kurz(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_kunde_zuweisung
):
    m = await make_mandant()
    techniker = await make_user(mandant=m, role="techniker", password=PW)
    th = auth_headers(await login(client, techniker.email, PW))
    eigener_kunde, fremder_kunde = await make_kunde(mandant=m, name="Eigener"), await make_kunde(mandant=m, name="Fremder")
    await make_kunde_zuweisung(mandant=m, kunde=eigener_kunde, techniker=techniker)

    # Auftrag X: ein Einsatz beim zugewiesenen Kunden, einer beim fremden Kunden (nicht sichtbar -> nur_kurz)
    x1 = await make_vorgang(mandant=m, kunde=eigener_kunde, titel="Mein Einsatz")
    x2 = await make_vorgang(
        mandant=m, kunde=fremder_kunde, titel="Fremder Einsatz", auftrag_id=x1.auftrag_id, beschreibung="geheim"
    )
    # Auftrag Z: fremder Kunde, aber dem Techniker persoenlich zugewiesen
    z1 = await make_vorgang(mandant=m, kunde=fremder_kunde, titel="Zugewiesen", zugewiesener_user_id=techniker.id)
    # Auftrag Y: nichts davon
    y1 = await make_vorgang(mandant=m, kunde=fremder_kunde, titel="Unsichtbar")

    liste = (await client.get("/api/auftraege", headers=th)).json()
    assert {a["id"] for a in liste} == {str(x1.auftrag_id), str(z1.auftrag_id)}
    assert (await client.get(f"/api/auftraege/{y1.auftrag_id}", headers=th)).status_code == 404
    assert (await client.get(f"/api/auftraege/{y1.auftrag_id}/verlauf", headers=th)).status_code == 404

    detail = (await client.get(f"/api/auftraege/{x1.auftrag_id}", headers=th)).json()
    je_id = {e["id"]: e for e in detail["einsaetze"]}
    assert je_id[str(x1.id)]["nur_kurz"] is False
    assert je_id[str(x2.id)]["nur_kurz"] is True and je_id[str(x2.id)]["titel"] == "Fremder Einsatz"
    assert je_id[str(x2.id)]["zugewiesener_user_id"] is None and je_id[str(x2.id)]["faelligkeit_am"] is None
    assert detail["einsaetze_gesamt"] == 2

    # Das Ereignis am nur-Kurz-Einsatz taucht im Verlauf nicht auf.
    async with system_session(grund="test") as session:
        session.add(VorgangEvent(mandant_id=m.id, vorgang_id=x2.id, event_type="kommentar", body="intern fremd"))
        session.add(VorgangEvent(mandant_id=m.id, vorgang_id=x1.id, event_type="kommentar", body="meins"))
        await session.flush()
    verlauf = (await client.get(f"/api/auftraege/{x1.auftrag_id}/verlauf", headers=th)).json()
    assert [e["body"] for e in verlauf if e["event_type"] == "kommentar"] == ["meins"]


@pytest.mark.asyncio
async def test_eigenstaendiger_einsatz_ohne_recht_nicht_im_auftrag(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    m, _, ah = await _admin(client, make_mandant, make_user)
    mitarbeiter = await make_user(mandant=m, role="mitarbeiter", password=PW)
    mh = auth_headers(await login(client, mitarbeiter.email, PW))
    k = await make_kunde(mandant=m)
    e1 = await _vorgang_anlegen(client, ah, k)
    e2 = await _vorgang_anlegen(client, ah, k, auftrag_id=e1["auftrag_id"])
    assert (await client.post(f"/api/vorgaenge/{e2['id']}/eigenstaendig", headers=ah, json={"eigenstaendig": True})).status_code == 200

    assert len((await _auftrag(client, ah, e1["auftrag_id"]))["einsaetze"]) == 2
    ohne = await _auftrag(client, mh, e1["auftrag_id"])
    assert [e["id"] for e in ohne["einsaetze"]] == [e1["id"]] and ohne["einsaetze_gesamt"] == 1
    gelesen = (await client.get(f"/api/vorgaenge/{e2['id']}", headers=mh)).json()
    assert gelesen["auftrag_id"] is None and gelesen["auftragsnummer"] is None and gelesen["auftrag_einsaetze_gesamt"] == 0


# --- Liste und Filter ------------------------------------------------------------


@pytest.mark.asyncio
async def test_liste_filter_und_anreicherung(client, make_mandant, make_user, make_kunde):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k1, k2 = await make_kunde(mandant=m, name="Schreinerei Vogt"), await make_kunde(mandant=m, name="Elektro Nord")
    frueh = datetime.now(timezone.utc) + timedelta(days=1)
    spaet = datetime.now(timezone.utc) + timedelta(days=9)
    a = await _vorgang_anlegen(client, h, k1, titel="Dach decken", faelligkeit_am=spaet.isoformat(), prioritaet=2)
    a2 = await _vorgang_anlegen(
        client, h, k1, titel="Gerüst", auftrag_id=a["auftrag_id"], faelligkeit_am=frueh.isoformat(), prioritaet=5,
        leistungstyp="installation",
    )
    b = await _vorgang_anlegen(client, h, k2, titel="Steckdosen")
    await client.patch(f"/api/vorgaenge/{a2['id']}", headers=h, json={"zugewiesener_user_id": str(admin.id)})
    await client.patch(f"/api/vorgaenge/{b['id']}", headers=h, json={"status": "abgeschlossen"})

    alle = (await client.get("/api/auftraege", headers=h)).json()
    # Faelligkeit zuerst (A hat eine), dann ohne Faelligkeit
    assert [x["id"] for x in alle] == [a["auftrag_id"], b["auftrag_id"]]
    kopf = alle[0]
    assert kopf["einsaetze_gesamt"] == kopf["vorgaenge_gesamt"] == 2
    assert kopf["einsaetze_erledigt"] == 0 and kopf["prioritaet"] == 5
    assert kopf["faelligkeit_am"].startswith(frueh.date().isoformat())
    assert kopf["leistungstyp"] == "stoerung" and kopf["erster_einsatz_id"] == a["id"]
    assert [p["user_id"] for p in kopf["zustaendige"]] == [str(admin.id)]
    assert kopf["kunde_name"] == "Schreinerei Vogt"

    def ids(**params):
        return {x["id"] for x in params["liste"]}

    async def abfrage(**params):
        return {x["id"] for x in (await client.get("/api/auftraege", headers=h, params=params)).json()}

    assert await abfrage(q="A-00002") == {b["auftrag_id"]}
    assert await abfrage(q="gerüst") == {a["auftrag_id"]}          # Einsatz-Titel
    assert await abfrage(q=a2["vorgangsnummer"]) == {a["auftrag_id"]}  # Einsatz-Nummer
    assert await abfrage(q="elektro") == {b["auftrag_id"]}           # Kunde
    assert await abfrage(status="abgeschlossen,angebot") == {b["auftrag_id"]}
    assert await abfrage(nur_offen="true") == {a["auftrag_id"]}
    assert await abfrage(kunde_id=str(k2.id)) == {b["auftrag_id"]}
    assert await abfrage(mir_zugewiesen="true") == {a["auftrag_id"]}
    assert await abfrage(ueberfaellig="true") == set()
    assert len(await abfrage(limit=1)) == 1 and await abfrage(limit=1, offset=1) == {b["auftrag_id"]}


@pytest.mark.asyncio
async def test_liste_laeuft_und_naechster_termin(client, make_mandant, make_user, make_kunde, make_vorgang):
    from app.models.termin import Termin
    from app.models.zeiterfassung import Zeiterfassung

    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    v = await make_vorgang(mandant=m, kunde=k, titel="Mit Termin")
    start = datetime.now(timezone.utc) + timedelta(days=2)
    async with system_session(grund="test") as session:
        session.add(
            Termin(mandant_id=m.id, vorgang_id=v.id, techniker_id=admin.id, erstellt_von=admin.id, titel="T",
                   start_at=start, ende_at=start + timedelta(hours=2))
        )
        session.add(
            Zeiterfassung(mandant_id=m.id, vorgang_id=v.id, techniker_id=admin.id,
                          start_at=datetime.now(timezone.utc) - timedelta(minutes=5), kategorie="auftrag")
        )
        await session.flush()
    [eintrag] = (await client.get("/api/auftraege", headers=h)).json()
    assert eintrag["naechster_termin"]["vorgang_id"] == str(v.id)
    assert eintrag["naechster_termin"]["einsatz_titel"] == "Mit Termin"
    assert eintrag["laeuft"]["user_id"] == str(admin.id) and eintrag["laeuft"]["vorgang_id"] == str(v.id)
    einsatz = (await _auftrag(client, h, v.auftrag_id))["einsaetze"][0]
    assert einsatz["laeuft"] is True and einsatz["naechster_termin_start"] is not None


# --- Detail-Summen ---------------------------------------------------------------


@pytest.mark.asyncio
async def test_detail_summen(client, make_mandant, make_user, make_kunde, make_vorgang):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e1 = await make_vorgang(mandant=m, kunde=k, titel="E1")
    e2 = await make_vorgang(mandant=m, kunde=k, titel="E2", auftrag_id=e1.auftrag_id)
    async with system_session(grund="test") as session:
        await _zeit(session, mandant=m, vorgang=e1, techniker=admin, stunden=1.5)
        await _zeit(session, mandant=m, vorgang=e2, techniker=admin, stunden=0.5)
    angebot = await client.post(
        "/api/angebote",
        headers=h,
        json={"kunde_id": str(k.id), "vorgang_id": str(e1.id),
              "positionen": [{"beschreibung": "Heizkörper", "menge": "2", "einzelpreis": "100"}]},
    )
    assert angebot.status_code == 201, angebot.text
    for betrag, art in (("300", "rechnung"), ("50", "abschlag")):
        r = await client.post(
            "/api/rechnungen", headers=h,
            json={"kunde_id": str(k.id), "auftrag_id": str(e1.auftrag_id), "betrag_netto": betrag, "rechnungsart": art},
        )
        assert r.status_code == 201, r.text
        assert r.json()["auftrag_id"] == str(e1.auftrag_id)
        versendet = await client.patch(f"/api/rechnungen/{r.json()['id']}", headers=h, json={"status": "versendet"})
        assert versendet.status_code == 200, versendet.text
    # Ein Entwurf zählt noch nicht als abgerechnet (wie im Reiter Abrechnung).
    entwurf = await client.post(
        "/api/rechnungen", headers=h,
        json={"kunde_id": str(k.id), "auftrag_id": str(e1.auftrag_id),
              "positionen": [{"beschreibung": "Nachtrag", "menge": "1", "einzelpreis": "999"}]},
    )
    assert entwurf.status_code == 201, entwurf.text
    # fremder Auftrag in der Rechnung -> 400
    fremd = await client.post(
        "/api/rechnungen", headers=h, json={"kunde_id": str(k.id), "auftrag_id": str(uuid.uuid4()), "betrag_netto": "1"}
    )
    assert fremd.status_code == 400

    summen = (await _auftrag(client, h, e1.auftrag_id))["summen"]
    assert summen["zeit_minuten"] == 120
    assert summen["angebot_netto"] == "200.00"
    assert summen["abgerechnet_netto"] == "350.00"
    assert summen["offene_maengel"] == 0 and summen["anlagen"] == 0
    assert summen["dokumente"] == 4 and summen["verlauf"] == 0


# --- Dokumente -------------------------------------------------------------------


async def _dokumente_anlegen(client, h, m, admin, k, make_vorgang):
    e1 = await make_vorgang(mandant=m, kunde=k, titel="E1")
    e2 = await make_vorgang(mandant=m, kunde=k, titel="E2", auftrag_id=e1.auftrag_id)
    angebot = await client.post(
        "/api/angebote", headers=h,
        json={"kunde_id": str(k.id), "vorgang_id": str(e1.id), "positionen": [{"beschreibung": "P", "einzelpreis": "80"}]},
    )
    assert angebot.status_code == 201
    rechnung = await client.post(
        "/api/rechnungen", headers=h, json={"kunde_id": str(k.id), "vorgang_id": str(e2.id), "betrag_netto": "40"}
    )
    abschlag = await client.post(
        "/api/rechnungen", headers=h,
        json={"kunde_id": str(k.id), "vorgang_id": str(e1.id), "betrag_netto": "10", "rechnungsart": "abschlag"},
    )
    async with system_session(grund="test") as session:
        schema = FormSchema(mandant_id=m.id, name="Arbeitsschein", status="published")
        session.add(schema)
        await session.flush()
        session.add(FormSubmission(mandant_id=m.id, vorgang_id=e1.id, schema_id=schema.id, schema_version=1))
        session.add(VorgangEvent(mandant_id=m.id, vorgang_id=e1.id, event_type="foto", body="Heizung",
                                 payload={"key": "x/foto.jpg", "thumbnail_key": "x/foto_thumb.jpg"}))
        session.add(VorgangEvent(mandant_id=m.id, vorgang_id=e2.id, event_type="dokument",
                                 payload={"key": "x/plan.pdf", "dateiname": "plan.pdf"}))
        session.add(EmailLog(mandant_id=m.id, entity_type="vorgang", entity_id=e1.id, empfaenger="a@b.de",
                             betreff="Terminbestaetigung", inhalt="x", status="gesendet"))
        session.add(Telefonat(mandant_id=m.id, kunde_id=k.id, vorgang_id=e2.id, partner_name="Frau Vogt",
                              richtung="eingehend", ergebnis="erreicht", beginn=datetime.now(timezone.utc),
                              erfasst_von=admin.id))
        await session.flush()
    return e1, e2, rechnung.json(), abschlag.json(), angebot.json()


@pytest.mark.asyncio
async def test_dokumente_aller_quellen(client, make_mandant, make_user, make_kunde, make_vorgang):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e1, e2, rechnung, abschlag, angebot = await _dokumente_anlegen(client, h, m, admin, k, make_vorgang)

    resp = await client.get(f"/api/auftraege/{e1.auftrag_id}/dokumente", headers=h)
    assert resp.status_code == 200, resp.text
    docs = resp.json()
    je_art = {}
    for d in docs:
        je_art.setdefault(d["art"], []).append(d)
    assert set(je_art) == {"angebot", "rechnung", "abschlag", "formular", "foto", "datei", "mail", "telefonat"}
    assert je_art["angebot"][0]["link"] == f"/angebote/{angebot['id']}" and je_art["angebot"][0]["betrag_netto"] == "80.00"
    assert je_art["rechnung"][0]["link"] == f"/rechnungen/{rechnung['id']}"
    assert je_art["rechnung"][0]["vorgangsnummer"] == e2.vorgangsnummer
    assert je_art["abschlag"][0]["id"] == abschlag["id"]
    assert je_art["foto"][0]["vorschau_url"] and je_art["foto"][0]["download_url"]
    assert je_art["datei"][0]["titel"] == "plan.pdf"
    assert je_art["formular"][0]["titel"] == "Arbeitsschein" and je_art["formular"][0]["vorgangsnummer"] == e1.vorgangsnummer
    assert je_art["mail"][0]["titel"] == "Terminbestaetigung"
    assert je_art["telefonat"][0]["titel"] == "Frau Vogt"
    assert [d["datum"] for d in docs] == sorted((d["datum"] for d in docs), reverse=True)

    nur = await client.get(f"/api/auftraege/{e1.auftrag_id}/dokumente", headers=h, params={"art": "rechnung,abschlag"})
    assert {d["art"] for d in nur.json()} == {"rechnung", "abschlag"}
    einsatz = await client.get(f"/api/auftraege/{e1.auftrag_id}/dokumente", headers=h, params={"vorgang_id": str(e2.id)})
    assert {d["art"] for d in einsatz.json()} == {"rechnung", "datei", "telefonat"}
    assert (await client.get(f"/api/auftraege/{e1.auftrag_id}/dokumente", headers=h, params={"art": "bild"})).status_code == 422


@pytest.mark.asyncio
async def test_dokumente_belege_nur_mit_abrechnung_sehen(client, make_mandant, make_user, make_kunde, make_vorgang):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e1, *_ = await _dokumente_anlegen(client, h, m, admin, k, make_vorgang)
    # "mitarbeiter": Vorgaenge ja, Abrechnung nein
    mitarbeiter = await make_user(mandant=m, role="mitarbeiter", password=PW)
    mh = auth_headers(await login(client, mitarbeiter.email, PW))
    docs = (await client.get(f"/api/auftraege/{e1.auftrag_id}/dokumente", headers=mh)).json()
    assert {d["art"] for d in docs} == {"formular", "foto", "datei", "mail", "telefonat"}
    summen = (await _auftrag(client, mh, e1.auftrag_id))["summen"]
    assert summen["angebot_netto"] is None and summen["abgerechnet_netto"] == "0.00" and summen["dokumente"] == 5


# --- Verlauf und Kommentare ------------------------------------------------------


@pytest.mark.asyncio
async def test_verlauf_mit_auftragskommentar_paging_und_filter(client, make_mandant, make_user, make_kunde):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e1 = await _vorgang_anlegen(client, h, k, titel="E1")
    e2 = await _vorgang_anlegen(client, h, k, titel="E2", auftrag_id=e1["auftrag_id"])
    aid = e1["auftrag_id"]
    await client.post(f"/api/vorgaenge/{e1['id']}/events", headers=h, json={"event_type": "kommentar", "body": "am E1"})
    resp = await client.post(
        f"/api/auftraege/{aid}/kommentare", headers=h, json={"body": "  Rueckruf vereinbart  ", "kundensichtbar": True}
    )
    assert resp.status_code == 201, resp.text
    kommentar = resp.json()
    assert kommentar["vorgang_id"] is None and kommentar["vorgangsnummer"] is None
    assert kommentar["event_type"] == "kommentar" and kommentar["body"] == "Rueckruf vereinbart"
    assert kommentar["kundensichtbar"] is True and kommentar["author_user_id"] == str(admin.id)

    verlauf = (await client.get(f"/api/auftraege/{aid}/verlauf", headers=h)).json()
    assert verlauf[0]["id"] == kommentar["id"]  # neueste zuerst
    nummern = {e["body"]: e["vorgangsnummer"] for e in verlauf}
    assert nummern["am E1"] == e1["vorgangsnummer"] and nummern["Rueckruf vereinbart"] is None
    # "Vorgang angelegt" beider Einsaetze
    assert sum(1 for e in verlauf if e["event_type"] == "system") == 2

    seite1 = (await client.get(f"/api/auftraege/{aid}/verlauf", headers=h, params={"limit": 2})).json()
    seite2 = (await client.get(f"/api/auftraege/{aid}/verlauf", headers=h, params={"limit": 2, "vor_id": seite1[-1]["id"]})).json()
    assert [e["id"] for e in seite1 + seite2] == [e["id"] for e in verlauf][: len(seite1 + seite2)]
    assert seite2 and seite2[0]["id"] < seite1[-1]["id"]

    nur_e2 = (await client.get(f"/api/auftraege/{aid}/verlauf", headers=h, params={"vorgang_id": e2["id"]})).json()
    assert {e["vorgang_id"] for e in nur_e2} == {e2["id"]}
    nur_kommentare = (await client.get(f"/api/auftraege/{aid}/verlauf", headers=h, params={"typ": "kommentar"})).json()
    assert {e["event_type"] for e in nur_kommentare} == {"kommentar"} and len(nur_kommentare) == 2
    assert (await _auftrag(client, h, aid))["summen"]["verlauf"] == len(verlauf)

    assert (await client.post(f"/api/auftraege/{aid}/kommentare", headers=h, json={"body": "  "})).status_code == 422


@pytest.mark.asyncio
async def test_kommentar_braucht_recht_bearbeiten(client, make_mandant, make_user, make_kunde, make_vorgang):
    m, _, ah = await _admin(client, make_mandant, make_user)
    controller = await make_user(mandant=m, role="controller", password=PW)  # vorgaenge nur sehen
    ch = auth_headers(await login(client, controller.email, PW))
    v = await make_vorgang(mandant=m, kunde=await make_kunde(mandant=m))
    assert (await client.get(f"/api/auftraege/{v.auftrag_id}/verlauf", headers=ch)).status_code == 200
    assert (await client.post(f"/api/auftraege/{v.auftrag_id}/kommentare", headers=ch, json={"body": "x"})).status_code == 403
    assert (
        await client.put(f"/api/auftraege/{v.auftrag_id}/einsaetze/reihenfolge", headers=ch, json={"vorgang_ids": [str(v.id)]})
    ).status_code == 403


# --- Reihenfolge -----------------------------------------------------------------


@pytest.mark.asyncio
async def test_einsaetze_reihenfolge(client, make_mandant, make_user, make_kunde):
    m, _, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    e1 = await _vorgang_anlegen(client, h, k, titel="E1")
    aid = e1["auftrag_id"]
    e2 = await _vorgang_anlegen(client, h, k, titel="E2", auftrag_id=aid)
    e3 = await _vorgang_anlegen(client, h, k, titel="E3", auftrag_id=aid)
    assert [e["titel"] for e in (await _auftrag(client, h, aid))["einsaetze"]] == ["E1", "E2", "E3"]

    resp = await client.put(
        f"/api/auftraege/{aid}/einsaetze/reihenfolge", headers=h, json={"vorgang_ids": [e3["id"], e1["id"], e2["id"]]}
    )
    assert resp.status_code == 200, resp.text
    assert [e["titel"] for e in resp.json()["einsaetze"]] == ["E3", "E1", "E2"]
    assert [e["einsatz_position"] for e in resp.json()["einsaetze"]] == [1, 2, 3]

    # Teilmenge: nur die genannten tauschen die von ihnen belegten Positionen
    teil = await client.put(
        f"/api/auftraege/{aid}/einsaetze/reihenfolge", headers=h, json={"vorgang_ids": [e2["id"], e3["id"]]}
    )
    assert [e["titel"] for e in teil.json()["einsaetze"]] == ["E2", "E1", "E3"]

    assert (
        await client.put(f"/api/auftraege/{aid}/einsaetze/reihenfolge", headers=h, json={"vorgang_ids": [e1["id"], e1["id"]]})
    ).status_code == 422
    assert (
        await client.put(f"/api/auftraege/{aid}/einsaetze/reihenfolge", headers=h, json={"vorgang_ids": [str(uuid.uuid4())]})
    ).status_code == 404


# --- abrechenbare Vorgaenge je Auftrag -------------------------------------------


@pytest.mark.asyncio
async def test_abrechenbare_vorgaenge_per_auftrag_id(client, make_mandant, make_user, make_kunde, make_vorgang):
    m, admin, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m)
    a1 = await make_vorgang(mandant=m, kunde=k, vorgangsnummer="V-A1")
    a2 = await make_vorgang(mandant=m, kunde=k, vorgangsnummer="V-A2", auftrag_id=a1.auftrag_id)
    anderer = await make_vorgang(mandant=m, kunde=k, vorgangsnummer="V-B1")
    async with system_session(grund="test") as session:
        for v in (a1, a2, anderer):
            await _zeit(session, mandant=m, vorgang=v, techniker=admin, stunden=1)

    ohne = await client.get("/api/rechnungen/abrechenbare-vorgaenge", headers=h)
    assert ohne.status_code == 400
    je_auftrag = await client.get("/api/rechnungen/abrechenbare-vorgaenge", headers=h, params={"auftrag_id": str(a1.auftrag_id)})
    assert [v["vorgangsnummer"] for v in je_auftrag.json()] == ["V-A2", "V-A1"]
    beides = await client.get(
        "/api/rechnungen/abrechenbare-vorgaenge", headers=h, params={"auftrag_id": str(a1.auftrag_id), "kunde_id": str(k.id)}
    )
    assert len(beides.json()) == 2
    fremd = await client.get("/api/rechnungen/abrechenbare-vorgaenge", headers=h, params={"auftrag_id": str(uuid.uuid4())})
    assert fremd.status_code == 404


# --- Suche -----------------------------------------------------------------------


@pytest.mark.asyncio
async def test_suche_findet_auftrag_nach_nummer_und_liefert_auftrag_bei_vorgangstreffern(
    client, make_mandant, make_user, make_kunde
):
    m, _, h = await _admin(client, make_mandant, make_user)
    k = await make_kunde(mandant=m, name="Suchkunde")
    v = await _vorgang_anlegen(client, h, k, titel="Wallbox montieren")

    nach_nummer = (await client.get("/api/search", headers=h, params={"q": "A-00001"})).json()
    treffer = [t for t in nach_nummer["treffer"] if t["kategorie"] == "auftrag"]
    assert [t["id"] for t in treffer] == [v["auftrag_id"]] and treffer[0]["nummer"] == "A-00001"

    nach_titel = (await client.get("/api/search", headers=h, params={"q": "Wallbox"})).json()
    vorgang_treffer = [t for t in nach_titel["treffer"] if t["kategorie"] == "vorgang"]
    assert vorgang_treffer[0]["auftrag_id"] == v["auftrag_id"] and vorgang_treffer[0]["auftragsnummer"] == "A-00001"
    nach_kunde = (await client.get("/api/search", headers=h, params={"q": "Suchkunde"})).json()
    assert any(t["kategorie"] == "auftrag" for t in nach_kunde["treffer"])
