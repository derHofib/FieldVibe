"""Etappe B "Vom Auftrag zur Rechnung": Abrechnungsstand je Auftrag, Rechnung aus Auftrag (Assistent),
Arbeitsliste "Abrechenbar" und Kennzahlen der Rechnungsliste."""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import update

from app.db.session import system_session
from app.models.angebot import Angebot
from app.models.vorgang import Vorgang
from tests.conftest import auth_headers, login
from tests.test_rechnungen_sammelrechnung import _zeit
from tests.test_rechnungen_vorgang_uebernahme import _material
from tests.test_rechnungsarten import _angebot

PW = "pw-123456"


async def _status(vorgang, status: str) -> None:
    async with system_session(grund="test") as session:
        await session.execute(
            update(Vorgang)
            .where(Vorgang.id == vorgang.id)
            .values(status=status, abgeschlossen_am=datetime.now(timezone.utc) if status == "abgeschlossen" else None)
        )


async def _setup(client, make_mandant, make_user, make_kunde, make_vorgang):
    """Auftrag mit zwei Einsaetzen: V-A fertig (2 Std. + Material 3 x 10 EUR), V-B in Arbeit (1 Std.)."""
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password=PW)
    kunde = await make_kunde(mandant=mandant)
    va = await make_vorgang(mandant=mandant, kunde=kunde, titel="Alpha", vorgangsnummer="V-A")
    vb = await make_vorgang(mandant=mandant, kunde=kunde, titel="Beta", vorgangsnummer="V-B", auftrag_id=va.auftrag_id)
    async with system_session(grund="test") as session:
        await _zeit(session, mandant=mandant, vorgang=va, techniker=admin, stunden=2)
        await _zeit(session, mandant=mandant, vorgang=vb, techniker=admin, stunden=1)
    await _material(mandant, va, admin, bezeichnung="Dübel", menge="3", preis="10.00")
    await _status(va, "abgeschlossen")
    await _status(vb, "in_arbeit")
    h = auth_headers(await login(client, admin.email, PW))
    return mandant, admin, kunde, va, vb, h


@pytest.mark.asyncio
async def test_abrechnung_des_auftrags(client, make_mandant, make_user, make_kunde, make_vorgang):
    _, _, kunde, va, vb, h = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    resp = await client.get(f"/api/auftraege/{va.auftrag_id}/abrechnung", headers=h)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["auftragswert_netto"] is None and body["belege"] == []
    einsaetze = {e["vorgangsnummer"]: e for e in body["einsaetze"]}
    assert einsaetze["V-A"]["fertig"] is True and einsaetze["V-B"]["fertig"] is False
    assert Decimal(einsaetze["V-A"]["material_netto"]) == Decimal("30.00")
    assert Decimal(einsaetze["V-A"]["stunden_ohne_satz"]) == Decimal("2.00")
    assert Decimal(body["offene_posten_netto"]) == Decimal("30.00")
    assert Decimal(body["offene_stunden_ohne_satz"]) == Decimal("3.00")
    # Ohne Angebot ist nichts "im Angebot".
    assert all(not p["im_angebot"] for e in body["einsaetze"] for p in e["posten"])


@pytest.mark.asyncio
async def test_rechnung_aus_auftrag_nach_aufwand(client, make_mandant, make_user, make_kunde, make_vorgang):
    _, _, kunde, va, vb, h = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    resp = await client.post(
        "/api/rechnungen/aus-auftrag",
        headers=h,
        json={"auftrag_id": str(va.auftrag_id), "vorgang_ids": [str(va.id)], "stundensatz": "60"},
    )
    assert resp.status_code == 201, resp.text
    rechnung = resp.json()
    assert rechnung["status"] == "entwurf" and rechnung["auftrag_id"] == str(va.auftrag_id)
    assert rechnung["kunde_id"] == str(kunde.id)
    assert {p["quelle"] for p in rechnung["positionen"]} == {"zeit", "material"}
    assert Decimal(rechnung["betrag_netto"]) == Decimal("150.00")

    # Danach ist V-A nicht mehr offen, V-B schon.
    body = (await client.get(f"/api/auftraege/{va.auftrag_id}/abrechnung", headers=h)).json()
    einsaetze = {e["vorgangsnummer"]: e for e in body["einsaetze"]}
    assert einsaetze["V-A"]["posten"] == []
    assert len(einsaetze["V-B"]["posten"]) == 1
    assert Decimal(body["entwurf_netto"]) == Decimal("150.00") and Decimal(body["abgerechnet_netto"]) == 0
    assert [b["art"] for b in body["belege"]] == ["rechnung"]


@pytest.mark.asyncio
async def test_rechnung_aus_auftrag_nur_auswahl(client, make_mandant, make_user, make_kunde, make_vorgang):
    _, _, _, va, _, h = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    resp = await client.post(
        "/api/rechnungen/aus-auftrag",
        headers=h,
        json={"auftrag_id": str(va.auftrag_id), "auswahl": [{"vorgang_id": str(va.id), "quelle": "zeit"}], "stundensatz": "50"},
    )
    assert resp.status_code == 201, resp.text
    assert [p["quelle"] for p in resp.json()["positionen"]] == ["zeit"]


@pytest.mark.asyncio
async def test_rechnung_aus_auftrag_fehlerfaelle(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, _, kunde, va, _, h = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    fremd = await make_vorgang(mandant=mandant, kunde=kunde, titel="Anderer Auftrag")
    resp = await client.post(
        "/api/rechnungen/aus-auftrag", headers=h, json={"auftrag_id": str(va.auftrag_id), "vorgang_ids": [str(fremd.id)]}
    )
    assert resp.status_code == 400 and "gehört nicht zum Auftrag" in resp.json()["detail"]
    resp = await client.post("/api/rechnungen/aus-auftrag", headers=h, json={"auftrag_id": str(va.auftrag_id)})
    assert resp.status_code == 400 and "Keine Einsätze" in resp.json()["detail"]
    resp = await client.post(
        "/api/rechnungen/aus-auftrag",
        headers=h,
        json={"auftrag_id": str(va.auftrag_id), "rechnungsart": "abschlag", "abschlag_prozent": "30"},
    )
    assert resp.status_code == 400 and "kein angenommenes Angebot" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_abschlag_und_schluss_mit_mehraufwand(client, make_mandant, make_user, make_kunde, make_vorgang):
    _, _, kunde, va, vb, h = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    angebot = await _angebot(client, h, kunde, vorgang_id=str(va.id))
    assert angebot["auftrag_id"] == str(va.auftrag_id)

    resp = await client.post(
        "/api/rechnungen/aus-auftrag",
        headers=h,
        json={"auftrag_id": str(va.auftrag_id), "rechnungsart": "abschlag", "abschlag_prozent": "50"},
    )
    assert resp.status_code == 201, resp.text
    abschlag = resp.json()
    assert abschlag["rechnungsart"] == "abschlag" and Decimal(abschlag["betrag_netto"]) == Decimal("750.00")
    resp = await client.patch(f"/api/rechnungen/{abschlag['id']}", headers=h, json={"status": "versendet"})
    assert resp.status_code == 200, resp.text

    body = (await client.get(f"/api/auftraege/{va.auftrag_id}/abrechnung", headers=h)).json()
    assert Decimal(body["auftragswert_netto"]) == Decimal("1500.00")
    assert Decimal(body["abgerechnet_netto"]) == Decimal("750.00")
    assert Decimal(body["noch_abzurechnen_netto"]) == Decimal("750.00")
    assert body["angebot_status"] == "angenommen"
    posten_a = {p["quelle"]: p for p in next(e for e in body["einsaetze"] if e["vorgangsnummer"] == "V-A")["posten"]}
    # Das Angebot hat eine Lohnposition (Montage), aber kein Material "Dübel".
    assert posten_a["zeit"]["im_angebot"] is True and posten_a["material"]["im_angebot"] is False

    resp = await client.post(
        "/api/rechnungen/aus-auftrag",
        headers=h,
        json={
            "auftrag_id": str(va.auftrag_id),
            "rechnungsart": "schluss",
            "auswahl": [{"vorgang_id": str(va.id), "quelle": "material", "material_id": posten_a["material"]["material_id"]}],
        },
    )
    assert resp.status_code == 201, resp.text
    schluss = resp.json()
    assert schluss["rechnungsart"] == "schluss"
    beschreibungen = [p["beschreibung"] for p in schluss["positionen"]]
    assert "Dübel" in beschreibungen and "Montage" in beschreibungen
    body = (await client.get(f"/api/auftraege/{va.auftrag_id}/abrechnung", headers=h)).json()
    assert body["schluss_entwurf_id"] == schluss["id"]


@pytest.mark.asyncio
async def test_abrechnung_braucht_recht_und_trennt_mandanten(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant, _, _, va, _, _ = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    techniker = await make_user(mandant=mandant, role="techniker", password=PW)
    ht = auth_headers(await login(client, techniker.email, PW))
    # Techniker ohne Abrechnungsrecht bzw. ohne Sicht auf den Auftrag: kein Zugriff.
    assert (await client.get(f"/api/auftraege/{va.auftrag_id}/abrechnung", headers=ht)).status_code in (403, 404)

    anderer = await make_mandant(name="Fremdbetrieb")
    fremd_admin = await make_user(mandant=anderer, role="mandant_admin", password=PW)
    hf = auth_headers(await login(client, fremd_admin.email, PW))
    assert (await client.get(f"/api/auftraege/{va.auftrag_id}/abrechnung", headers=hf)).status_code == 404
    resp = await client.post(
        "/api/rechnungen/aus-auftrag", headers=hf, json={"auftrag_id": str(va.auftrag_id), "vorgang_ids": [str(va.id)]}
    )
    assert resp.status_code == 404
    assert (await client.get("/api/rechnungen/abrechenbare-auftraege", headers=hf)).json() == []


@pytest.mark.asyncio
async def test_abrechenbare_auftraege(client, make_mandant, make_user, make_kunde, make_vorgang):
    _, _, _, va, vb, h = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    resp = await client.get("/api/rechnungen/abrechenbare-auftraege", headers=h)
    assert resp.status_code == 200, resp.text
    [eintrag] = resp.json()
    assert eintrag["auftrag_id"] == str(va.auftrag_id)
    # Nur der fertige Einsatz zaehlt, der laufende (V-B) nicht.
    assert eintrag["einsaetze_fertig"] == 1
    assert Decimal(eintrag["netto"]) == Decimal("30.00") and Decimal(eintrag["stunden_ohne_satz"]) == Decimal("2.00")

    await client.post(
        "/api/rechnungen/aus-auftrag", headers=h, json={"auftrag_id": str(va.auftrag_id), "vorgang_ids": [str(va.id)]}
    )
    assert (await client.get("/api/rechnungen/abrechenbare-auftraege", headers=h)).json() == []


@pytest.mark.asyncio
async def test_kennzahlen(client, make_mandant, make_user, make_kunde):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password=PW)
    kunde = await make_kunde(mandant=mandant)
    h = auth_headers(await login(client, admin.email, PW))

    async def rechnung(betrag: str, **extra) -> dict:
        resp = await client.post(
            "/api/rechnungen",
            headers=h,
            json={"kunde_id": str(kunde.id), "positionen": [{"beschreibung": "X", "menge": "1", "einzelpreis": betrag}], **extra},
        )
        assert resp.status_code == 201, resp.text
        return resp.json()

    await rechnung("100.00")
    offen = await rechnung("200.00")
    ueber = await rechnung("300.00", faellig_am=(date.today() - timedelta(days=5)).isoformat())
    bezahlt = await rechnung("50.00")
    for r in (offen, ueber, bezahlt):
        assert (await client.patch(f"/api/rechnungen/{r['id']}", headers=h, json={"status": "versendet"})).status_code == 200
    assert (await client.patch(f"/api/rechnungen/{bezahlt['id']}", headers=h, json={"status": "bezahlt"})).status_code == 200

    resp = await client.get("/api/rechnungen/kennzahlen", headers=h)
    assert resp.status_code == 200, resp.text
    k = resp.json()
    assert k["entwuerfe"]["anzahl"] == 1 and Decimal(k["entwuerfe"]["betrag"]) == Decimal("119.00")
    assert k["offen"]["anzahl"] == 2 and Decimal(k["offen"]["betrag"]) == Decimal("595.00")
    assert k["ueberfaellig"]["anzahl"] == 1 and k["ueberfaellig_aelteste_tage"] == 5
    assert k["bezahlt_monat"]["anzahl"] == 1 and Decimal(k["bezahlt_monat"]["betrag"]) == Decimal("59.50")

    # Die Kachel "Bezahlt im Monat" filtert die Liste ueber bezahlt_von.
    monatsanfang = date.today().replace(day=1).isoformat()
    liste = (await client.get(f"/api/rechnungen?bezahlt_von={monatsanfang}", headers=h)).json()
    assert [r["id"] for r in liste["eintraege"]] == [bezahlt["id"]]

    anderer = await make_mandant(name="Fremdbetrieb")
    fremd_admin = await make_user(mandant=anderer, role="mandant_admin", password=PW)
    hf = auth_headers(await login(client, fremd_admin.email, PW))
    assert (await client.get("/api/rechnungen/kennzahlen", headers=hf)).json()["offen"]["anzahl"] == 0


@pytest.mark.asyncio
async def test_angebote_seitenweise_und_kennzahlen(client, make_mandant, make_user, make_kunde):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password=PW)
    kunde = await make_kunde(mandant=mandant, name="Bäckerei Hofmann")
    h = auth_headers(await login(client, admin.email, PW))
    await _angebot(client, h, kunde, angenommen=False)
    await _angebot(client, h, kunde, angenommen=False)
    alt = await _angebot(client, h, kunde, angenommen=False)
    assert (await client.patch(f"/api/angebote/{alt['id']}", headers=h, json={"status": "versendet"})).status_code == 200
    await _angebot(client, h, kunde)
    async with system_session(grund="test") as session:
        await session.execute(
            update(Angebot)
            .where(Angebot.id == alt["id"])
            .values(versendet_am=datetime.now(timezone.utc) - timedelta(days=8))
        )

    seite = (await client.get("/api/angebote", headers=h, params={"limit": 2})).json()
    assert len(seite) == 2
    rest = (await client.get("/api/angebote", headers=h, params={"limit": 2, "offset": 2})).json()
    assert len(rest) == 2 and not {a["id"] for a in seite} & {a["id"] for a in rest}
    assert len((await client.get("/api/angebote", headers=h)).json()) == 4
    assert len((await client.get("/api/angebote", headers=h, params={"q": "hofmann"})).json()) == 4
    assert [a["id"] for a in (await client.get("/api/angebote", headers=h, params={"ohne_antwort": True})).json()] == [alt["id"]]

    k = (await client.get("/api/angebote/kennzahlen", headers=h)).json()
    assert k["entwuerfe"]["anzahl"] == 2 and Decimal(k["entwuerfe"]["netto"]) == Decimal("3000.00")
    assert k["versendet"]["anzahl"] == 1 and k["ohne_antwort"]["anzahl"] == 1 and k["angenommen"]["anzahl"] == 1


@pytest.mark.asyncio
async def test_rechnungsliste_zeigt_auftragsnummer(client, make_mandant, make_user, make_kunde, make_vorgang):
    _, _, kunde, va, vb, h = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    resp = await client.post(
        "/api/rechnungen/aus-auftrag",
        headers=h,
        json={"auftrag_id": str(va.auftrag_id), "vorgang_ids": [str(va.id)], "stundensatz": "60"},
    )
    assert resp.status_code == 201, resp.text
    ohne = await client.post(
        "/api/rechnungen",
        headers=h,
        json={"kunde_id": str(kunde.id), "positionen": [{"beschreibung": "X", "menge": "1", "einzelpreis": "10"}]},
    )
    assert ohne.status_code == 201, ohne.text
    auftrag = (await client.get(f"/api/auftraege/{va.auftrag_id}", headers=h)).json()

    eintraege = {r["id"]: r for r in (await client.get("/api/rechnungen", headers=h)).json()["eintraege"]}
    assert eintraege[resp.json()["id"]]["auftragsnummer"] == auftrag["auftragsnummer"]
    assert eintraege[ohne.json()["id"]]["auftragsnummer"] is None
