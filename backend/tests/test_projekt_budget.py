"""Projektbudget (Etappe B): Berechnung, Ampel, Rechte, Eingangsrechnungs-Zuordnung, Kostensatz, Kennzahlen 'Projekte'."""
import uuid
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import update

from app.db.session import system_session
from app.models.auftrag import Auftrag
from app.models.rechnung import Rechnung
from app.services.projekt_budget_service import AMPEL_TOLERANZ, _ampel
from tests.projekt_helfer import admin_kopf, custom_kopf, projekt_anlegen
from tests.test_rechnungen_sammelrechnung import _zeit


async def _setup(client, make_mandant, make_user, make_kunde, make_vorgang, *, kostensatz="50"):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    if kostensatz is not None:
        resp = await client.patch("/api/mandant/einstellungen", headers=h, json={"kostensatz_stunde": kostensatz})
        assert resp.status_code == 200, resp.text
    kunde = await make_kunde(mandant=mandant)
    p = await projekt_anlegen(client, h, "Budgetprojekt", kunde_id=str(kunde.id))
    e1 = await make_vorgang(mandant=mandant, kunde=kunde, titel="E1")
    resp = await client.post(f"/api/projekte/{p['id']}/auftraege/zuordnen", headers=h, json={"auftrag_ids": [str(e1.auftrag_id)]})
    assert resp.status_code == 200, resp.text
    return mandant, admin, h, kunde, p, e1


async def _budget(client, h, projekt_id):
    resp = await client.get(f"/api/projekte/{projekt_id}/budget", headers=h)
    assert resp.status_code == 200, resp.text
    return resp.json()


@pytest.mark.asyncio
async def test_budget_berechnung_kostenarten_und_ampel(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, kunde, p, e1 = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    auftrag_id = str(e1.auftrag_id)

    # Plan 1000; Auftragswert = Netto der Rechnung (kein angenommenes Angebot): 2000, davon versendet.
    assert (await client.patch(f"/api/auftraege/{auftrag_id}", headers=h, json={"kosten_plan": "1000"})).status_code == 200
    rechnung = (await client.post("/api/rechnungen", headers=h, json={"kunde_id": str(kunde.id), "vorgang_id": str(e1.id), "betrag_netto": "2000"})).json()
    async with system_session(grund="test") as s:
        await s.execute(update(Rechnung).where(Rechnung.id == uuid.UUID(rechnung["id"])).values(status="versendet"))
        await _zeit(s, mandant=mandant, vorgang=e1, techniker=admin, stunden=2)

    b = await _budget(client, h, p["id"])
    k = b["kennzahlen"]
    assert (k["beauftragt"], k["kosten_plan"], k["abgerechnet"], k["offen"]) == ("2000.00", "1000.00", "2000.00", "0.00")
    assert b["kostenarten"]["lohn"] == {"betrag": "100.00", "stunden": 2.0}
    assert k["kosten_ist"] == "100.00" and k["ergebnis_prognose"] == "1000.00"
    assert b["auftraege"][0]["ampel"] == "im_plan" and b["auftraege"][0]["kosten_plan"] == "1000.00"
    assert b["kostensatz_stunde"] == "50.00" and b["kostensatz_fehlt"] is False

    # Eingangsrechnungen: Wareneinkauf am Auftrag = Material, ohne Kategorie nur am Projekt = Fremdleistung
    for body in (
        {"lieferant_name": "Grosshandel", "rechnungsnummer_lieferant": "R1", "rechnungsdatum": str(date.today()), "betrag_netto": "300", "kategorie": "wareneinkauf", "auftrag_id": auftrag_id},
        {"lieferant_name": "Subunternehmer", "rechnungsnummer_lieferant": "R2", "rechnungsdatum": str(date.today()), "betrag_netto": "200", "projekt_id": p["id"]},
    ):
        resp = await client.post("/api/eingangsrechnungen", headers=h, json=body)
        assert resp.status_code == 201, resp.text
    b = await _budget(client, h, p["id"])
    assert b["kostenarten"]["material"]["betrag"] == "300.00" and b["kostenarten"]["fremdleistung"]["betrag"] == "200.00"
    assert b["kennzahlen"]["kosten_ist"] == "600.00"
    # 600 von 1000 bei 0 % Fortschritt: ueber Plan
    assert b["auftraege"][0]["ampel"] == "ueber_plan"
    assert b["auftraege"][0]["kosten_ist"] == "400.00"  # Projektkosten ohne Auftrag zaehlen nicht dem Auftrag

    # Projektreserve geht in den Plan ein
    assert (await client.patch(f"/api/projekte/{p['id']}", headers=h, json={"budget_reserve": "250"})).status_code == 200
    b = await _budget(client, h, p["id"])
    assert b["kennzahlen"]["kosten_plan"] == "1250.00" and b["budget_reserve"] == "250.00"
    assert b["verlauf"] == [] or b["verlauf"][0]["plan_kumuliert"] is not None


@pytest.mark.asyncio
async def test_budget_nachtraege_getrennt(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, kunde, p, e1 = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    e2 = await make_vorgang(mandant=mandant, kunde=kunde, titel="Nachtrag-Einsatz")
    await client.post(f"/api/projekte/{p['id']}/auftraege/zuordnen", headers=h, json={"auftrag_ids": [str(e2.auftrag_id)]})
    assert (await client.patch(f"/api/auftraege/{e2.auftrag_id}", headers=h, json={"ist_nachtrag": True})).status_code == 200
    for vorgang, netto in ((e1, "1000"), (e2, "400")):
        assert (await client.post("/api/rechnungen", headers=h, json={"kunde_id": str(kunde.id), "vorgang_id": str(vorgang.id), "betrag_netto": netto})).status_code == 201

    k = (await _budget(client, h, p["id"]))["kennzahlen"]
    assert (k["beauftragt"], k["nachtrag_beauftragt"], k["nachtrag_offen"]) == ("1000.00", "400.00", "0.00")

    # Noch nicht beauftragter Nachtrag (Status angebot) bleibt "offen" und zaehlt nicht zum Erloes
    async with system_session(grund="test") as s:
        await s.execute(update(Auftrag).where(Auftrag.id == e2.auftrag_id).values(status="angebot"))
    k = (await _budget(client, h, p["id"]))["kennzahlen"]
    assert (k["nachtrag_beauftragt"], k["nachtrag_offen"], k["ergebnis_prognose"]) == ("0.00", "400.00", "1000.00")


def test_ampel_logik():
    def a(status):
        return Auftrag(status=status)

    assert _ampel(a("angebot"), Decimal(1000), Decimal(5000), 0.0) == "angebot"
    assert _ampel(a("abgeschlossen"), Decimal(1000), Decimal(5000), 1.0) == "fertig"
    assert _ampel(a("offen"), Decimal(0), Decimal(100), 0.5) == "offen"
    assert _ampel(a("offen"), Decimal(1000), Decimal(500), 0.5) == "im_plan"
    # Toleranz: Verbrauch darf dem Fortschritt um 15 Prozentpunkte vorauslaufen
    assert _ampel(a("offen"), Decimal(1000), Decimal(640), 0.5) == "im_plan"
    assert _ampel(a("offen"), Decimal(1000), Decimal(660), 0.5) == "ueber_plan"
    assert AMPEL_TOLERANZ == 0.15


@pytest.mark.asyncio
async def test_budget_rechte_und_mandantentrennung(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, kunde, p, e1 = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang, kostensatz=None)
    assert (await _budget(client, h, p["id"]))["kostensatz_fehlt"] is True

    _, ohne = await custom_kopf(client, mandant, {"projekte": {"sehen", "bearbeiten"}, "vorgaenge": {"sehen", "bearbeiten"}})
    assert (await client.get(f"/api/projekte/{p['id']}/budget", headers=ohne)).status_code == 403
    # Kosten-Felder nur mit Recht
    assert (await client.patch(f"/api/auftraege/{e1.auftrag_id}", headers=ohne, json={"kosten_plan": "10"})).status_code == 403
    assert (await client.patch(f"/api/auftraege/{e1.auftrag_id}", headers=ohne, json={"titel": "Neuer Titel"})).status_code == 200
    assert (await client.patch(f"/api/projekte/{p['id']}", headers=ohne, json={"budget_reserve": "5"})).status_code == 403
    # Lesbar ohne Kostenfelder
    auftraege = (await client.get(f"/api/projekte/{p['id']}/auftraege", headers=ohne)).json()["auftraege"]
    assert auftraege and "kosten_plan" not in auftraege[0]
    _, nur_budget = await custom_kopf(client, mandant, {"projekte": {"budget_sehen"}})
    assert (await client.get(f"/api/projekte/{p['id']}/budget", headers=nur_budget)).status_code == 403

    _, _, h2 = await admin_kopf(client, make_mandant, make_user)
    assert (await client.get(f"/api/projekte/{p['id']}/budget", headers=h2)).status_code == 404


@pytest.mark.asyncio
async def test_eingangsrechnung_folgt_dem_einsatz_und_fremde_ziele_werden_abgelehnt(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant, admin, h, kunde, p, e1 = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    resp = await client.post(
        "/api/eingangsrechnungen",
        headers=h,
        json={"lieferant_name": "L", "rechnungsnummer_lieferant": "X1", "rechnungsdatum": str(date.today()), "betrag_netto": "50", "vorgang_id": str(e1.id)},
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["auftrag_id"] == str(e1.auftrag_id) and resp.json()["projekt_id"] == p["id"]

    _, _, h2 = await admin_kopf(client, make_mandant, make_user)
    fremd = await projekt_anlegen(client, h2, "Fremd")
    resp = await client.post(
        "/api/eingangsrechnungen",
        headers=h,
        json={"lieferant_name": "L", "rechnungsnummer_lieferant": "X2", "rechnungsdatum": str(date.today()), "betrag_netto": "5", "projekt_id": fremd["id"]},
    )
    assert resp.status_code in (400, 404, 422)


@pytest.mark.asyncio
async def test_kennzahlen_quelle_projekte(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, kunde, p, e1 = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    async with system_session(grund="test") as s:
        await _zeit(s, mandant=mandant, vorgang=e1, techniker=admin, stunden=4)
    assert (await client.post("/api/rechnungen", headers=h, json={"kunde_id": str(kunde.id), "vorgang_id": str(e1.id), "betrag_netto": "1000"})).status_code == 201

    katalog = {k["schluessel"]: k for k in (await client.get("/api/kennzahlen/katalog", headers=h)).json()}
    assert {"projekte.kosten_ist", "projekte.ergebnis", "projekte.nachtraege"} <= set(katalog)
    assert katalog["projekte.kosten_ist"]["bereich"] == "projekte" and katalog["projekte.kosten_ist"]["art"] == "stand"

    gesamt = (await client.get("/api/kennzahlen/daten", headers=h, params={"kennzahl": "projekte.kosten_ist"})).json()
    assert gesamt["gesamt"] == 200.0
    je_projekt = (await client.get("/api/kennzahlen/daten", headers=h, params={"kennzahl": "projekte.ergebnis", "gruppierung": "projekt"})).json()
    assert [(z["label"], z["wert"]) for z in je_projekt["zeilen"]] == [(f"{p['projektnummer']} Budgetprojekt", 800.0)]

    # Ohne budget_sehen: nicht im Katalog, Daten 403
    _, ohne = await custom_kopf(client, mandant, {"statistik": {"sehen"}, "projekte": {"sehen"}})
    ohne_katalog = {k["schluessel"] for k in (await client.get("/api/kennzahlen/katalog", headers=ohne)).json()}
    assert not {k for k in ohne_katalog if k.startswith("projekte.")}
    assert (await client.get("/api/kennzahlen/daten", headers=ohne, params={"kennzahl": "projekte.kosten_ist"})).status_code == 403


@pytest.mark.asyncio
async def test_offener_nachtrag_zaehlt_netto_des_neuesten_offenen_angebots(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, kunde, p, e1 = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    e2 = await make_vorgang(mandant=mandant, kunde=kunde, titel="Nachtrag-Einsatz")
    await client.post(f"/api/projekte/{p['id']}/auftraege/zuordnen", headers=h, json={"auftrag_ids": [str(e2.auftrag_id)]})
    assert (await client.patch(f"/api/auftraege/{e2.auftrag_id}", headers=h, json={"ist_nachtrag": True})).status_code == 200
    async with system_session(grund="test") as s:
        await s.execute(update(Auftrag).where(Auftrag.id == e2.auftrag_id).values(status="angebot"))

    async def angebot(preis, status):
        body = {"kunde_id": str(kunde.id), "auftrag_id": str(e2.auftrag_id), "positionen": [{"beschreibung": "Mehrleistung", "einzelpreis": preis}]}
        a = (await client.post("/api/angebote", headers=h, json=body)).json()
        if status != "entwurf":
            assert (await client.patch(f"/api/angebote/{a['id']}", headers=h, json={"status": status})).status_code == 200
        return a

    await angebot("6200.00", "versendet")
    # Variante als Entwurf und abgelehntes Angebot zaehlen nicht dazu
    await angebot("9000.00", "entwurf")
    abgelehnt = await angebot("1000.00", "versendet")
    assert (await client.patch(f"/api/angebote/{abgelehnt['id']}", headers=h, json={"status": "abgelehnt"})).status_code == 200

    k = (await _budget(client, h, p["id"]))["kennzahlen"]
    assert k["nachtrag_offen"] == "6200.00" and k["nachtrag_beauftragt"] == "0.00"
