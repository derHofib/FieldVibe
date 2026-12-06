"""Rechnung: Titelzeilen (Migration 0136), Umsortieren, freie Positionen im Editor ändern,
Prüfung vor dem Versand und Positionssuche für den Beleg-Editor."""
from decimal import Decimal
from io import BytesIO
from uuid import uuid4

import pytest
from pypdf import PdfReader
from sqlalchemy.exc import IntegrityError

from app.db.session import system_session
from app.models.material import Material
from app.models.rechnung import RechnungPosition
from app.services import e_invoice_service, pdf_service, steuer_service
from tests.conftest import auth_headers, login
from tests.test_leistungsverzeichnis import _make_lv, _make_lv_position
from tests.test_rechnung_pdf_layout import _kunde, _mandant, _rechnung

_FIRMENDATEN_E_RECHNUNG = {
    "e_rechnung_aktiv": True,
    "adresse": {"strasse": "Musterstr. 1", "plz": "12345", "ort": "Musterstadt"},
    "ust_idnr": "DE123456789",
}
_ADRESSE = {"strasse": "Kundenweg 2", "plz": "54321", "ort": "Kundenstadt"}


async def _entwurf(client, h, kunde_id) -> dict:
    resp = await client.post(
        "/api/rechnungen", headers=h, json={"kunde_id": str(kunde_id), "leistungsdatum": "2026-08-10"}
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _add(client, h, rid, **body) -> dict:
    resp = await client.post(f"/api/rechnungen/{rid}/positionen", headers=h, json=body)
    assert resp.status_code == 200, resp.text
    return resp.json()


async def _gegliedert(client, h, kunde_id) -> dict:
    """Titel 1 (Wallbox 2 x 100 + Kabel 10 x 2,50), Titel 2 (Montage 3 Std x 60)."""
    r = await _entwurf(client, h, kunde_id)
    rid = r["id"]
    await _add(client, h, rid, beschreibung="Ladeinfrastruktur", zeilentyp="titel", menge="5", einzelpreis="99")
    await _add(client, h, rid, beschreibung="Wallbox", menge="2", einheit="Stk", einzelpreis="100")
    await _add(client, h, rid, beschreibung="Kabel", menge="10", einheit="m", einzelpreis="2.50")
    await _add(client, h, rid, beschreibung="Montage", zeilentyp="titel")
    return await _add(client, h, rid, beschreibung="Montage Wallbox", menge="3", einheit="Std", einzelpreis="60")


async def _admin(client, make_mandant, make_user, make_kunde, **kunde_kw):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant, **kunde_kw)
    h = auth_headers(await login(client, admin.email, "pw-123456"))
    return mandant, kunde, h


@pytest.mark.asyncio
async def test_titel_zaehlen_nicht_in_summen(client, make_mandant, make_user, make_kunde):
    _, kunde, h = await _admin(client, make_mandant, make_user, make_kunde)
    r = await _gegliedert(client, h, kunde.id)

    titel = [p for p in r["positionen"] if p["zeilentyp"] == "titel"]
    # Menge/Preis eines Titels werden verworfen, auch wenn der Client sie schickt.
    assert all(p["menge"] == "0.00" and p["einzelpreis"] == "0.00" and p["gesamt"] == "0.00" for p in titel)
    assert [p["ordnungszahl"] for p in r["positionen"]] == ["1", "1.1", "1.2", "2", "2.1"]
    assert [p["zwischensumme"] for p in titel] == ["225.00", "180.00"]
    assert r["betrag_netto"] == "405.00"
    assert r["betrag_steuer"] == "76.95"
    # Eine Steuergruppe: der Titel bildet keine eigene (leere) Gruppe.
    assert len(r["steuergruppen"]) == 1

    # SQL-Gegenstueck (Liste/Summenzeile) rechnet gleich.
    liste = (await client.get("/api/rechnungen", headers=h)).json()
    assert liste["summe_netto"] == "405.00"
    assert liste["eintraege"][0]["betrag_brutto"] == "481.95"


@pytest.mark.asyncio
async def test_titel_ohne_betrag_per_check(make_mandant, make_kunde, make_user, client):
    mandant, kunde, h = await _admin(client, make_mandant, make_user, make_kunde)
    r = await _entwurf(client, h, kunde.id)
    with pytest.raises(IntegrityError):
        async with system_session(grund="test") as session:
            session.add(
                RechnungPosition(
                    mandant_id=mandant.id,
                    rechnung_id=r["id"],
                    position=1,
                    beschreibung="Titel mit Geld",
                    zeilentyp="titel",
                    menge=Decimal("1"),
                    einzelpreis=Decimal("10"),
                )
            )
            await session.flush()


@pytest.mark.asyncio
async def test_position_aendern_und_umsortieren(client, make_mandant, make_user, make_kunde):
    _, kunde, h = await _admin(client, make_mandant, make_user, make_kunde)
    r = await _gegliedert(client, h, kunde.id)
    rid = r["id"]
    t1, wallbox, kabel, t2, montage = r["positionen"]

    # Freie Position: Menge und Einheit sind jetzt im Entwurf änderbar.
    resp = await client.patch(
        f"/api/rechnungen/{rid}/positionen/{kabel['id']}", headers=h, json={"menge": "12", "einheit": "lfm"}
    )
    assert resp.status_code == 200, resp.text
    kabel_neu = next(p for p in resp.json()["positionen"] if p["id"] == kabel["id"])
    assert (kabel_neu["menge"], kabel_neu["einheit"], kabel_neu["gesamt"]) == ("12.00", "lfm", "30.00")

    # Titel: nur Bezeichnung und Ebene.
    assert (
        await client.patch(f"/api/rechnungen/{rid}/positionen/{t2['id']}", headers=h, json={"einzelpreis": "5"})
    ).status_code == 422
    resp = await client.patch(
        f"/api/rechnungen/{rid}/positionen/{t2['id']}", headers=h, json={"beschreibung": "Montage + IBN", "ebene": 2}
    )
    assert resp.status_code == 200
    # Ebene nur an Titeln.
    assert (
        await client.patch(f"/api/rechnungen/{rid}/positionen/{kabel['id']}", headers=h, json={"ebene": 2})
    ).status_code == 422

    # Übernommene Position (mit Quelle): Menge bleibt gesperrt.
    mit_quelle = await _add(client, h, rid, beschreibung="Material", quelle="material", menge="1", einzelpreis="5")
    mq = mit_quelle["positionen"][-1]
    assert (
        await client.patch(f"/api/rechnungen/{rid}/positionen/{mq['id']}", headers=h, json={"menge": "2"})
    ).status_code == 409

    ids = [montage["id"], t1["id"], wallbox["id"], kabel["id"], t2["id"], mq["id"]]
    resp = await client.post(f"/api/rechnungen/{rid}/positionen/neu-ordnen", headers=h, json={"position_ids": ids})
    assert resp.status_code == 200, resp.text
    assert [p["id"] for p in resp.json()["positionen"]] == ids
    assert resp.json()["positionen"][0]["ordnungszahl"] == "1"
    # Unvollständige Liste wird abgelehnt.
    assert (
        await client.post(f"/api/rechnungen/{rid}/positionen/neu-ordnen", headers=h, json={"position_ids": ids[:-1]})
    ).status_code == 422


@pytest.mark.asyncio
async def test_xrechnung_ohne_titelzeilen(client, make_mandant, make_user, make_kunde):
    _, kunde, h = await _admin(
        client, make_mandant, make_user, make_kunde, typ="gewerbe", adresse=_ADRESSE, ust_idnr="DE987654321"
    )
    assert (
        await client.patch("/api/mandant/einstellungen", headers=h, json={"firmendaten": _FIRMENDATEN_E_RECHNUNG})
    ).status_code == 200
    r = await _gegliedert(client, h, kunde.id)
    resp = await client.patch(f"/api/rechnungen/{r['id']}", headers=h, json={"status": "versendet"})
    assert resp.status_code == 200, resp.text

    xml = (await client.get(f"/api/rechnungen/{r['id']}/xml", headers=h)).content
    assert xml.count(b"<ram:IncludedSupplyChainTradeLineItem>") == 3
    assert b"Ladeinfrastruktur" not in xml
    assert b"<ram:LineTotalAmount>405.00</ram:LineTotalAmount>" in xml


def test_pdf_rechnung_mit_titeln_und_zwischensumme():
    rechnung = _rechnung(betrag_netto=Decimal("0"))

    def pos(nr, text, menge="0", preis="0", titel=False):
        return RechnungPosition(
            id=uuid4(), position=nr, beschreibung=text, menge=Decimal(menge), einheit="" if titel else "Stk",
            einzelpreis=Decimal(preis), zeilentyp="titel" if titel else "position", ebene=1,
            steuer_kategorie="S", steuer_satz=Decimal("19.00"),
        )

    positionen = [
        pos(1, "Ladeinfrastruktur", titel=True),
        pos(2, "Wallbox", "2", "100"),
        pos(3, "Montage", titel=True),
        pos(4, "Montage Wallbox", "3", "60"),
    ]
    pdf = pdf_service.generate_rechnung_pdf(_mandant(), rechnung, _kunde(), positionen)
    text = "\n".join(p.extract_text() for p in PdfReader(BytesIO(pdf)).pages)
    assert "1.1" in text and "2.1" in text
    assert text.count("Zwischensumme") == 2
    assert "380,00" in text  # Netto
    # Steuergruppen und E-Rechnungszeilen ohne Titel.
    assert steuer_service.netto_summe(steuer_service.steuer_gruppen(rechnung, positionen)) == Decimal("380.00")
    rechnung.rechnungsnummer = "R-1"
    doc = e_invoice_service.baue_cii_dokument(
        _mandant(), rechnung, _kunde(), positionen, Decimal("380.00"), Decimal("452.20")
    )
    assert len(list(doc.trade.items.children)) == 2


@pytest.mark.asyncio
async def test_gutschrift_und_storno_mit_titeln(client, make_mandant, make_user, make_kunde):
    _, kunde, h = await _admin(client, make_mandant, make_user, make_kunde)
    r = await _gegliedert(client, h, kunde.id)
    assert (await client.patch(f"/api/rechnungen/{r['id']}", headers=h, json={"status": "versendet"})).status_code == 200

    g = await client.post(f"/api/rechnungen/{r['id']}/gutschrift", headers=h, json={"alle": True, "grund": "Kulanz"})
    assert g.status_code == 201, g.text
    assert [p["beschreibung"] for p in g.json()["positionen"]] == ["Wallbox", "Kabel", "Montage Wallbox"]
    assert g.json()["betrag_netto"] == "-405.00"

    r2 = await _gegliedert(client, h, kunde.id)
    assert (await client.patch(f"/api/rechnungen/{r2['id']}", headers=h, json={"status": "versendet"})).status_code == 200
    s = await client.post(f"/api/rechnungen/{r2['id']}/storno", headers=h)
    assert s.status_code == 201, s.text
    assert [p["zeilentyp"] for p in s.json()["positionen"]] == ["titel", "position", "position", "titel", "position"]
    assert s.json()["betrag_netto"] == "-405.00"


@pytest.mark.asyncio
async def test_pruefung_ohne_e_rechnung_bereit(client, make_mandant, make_user, make_kunde):
    _, kunde, h = await _admin(client, make_mandant, make_user, make_kunde, adresse=_ADRESSE)
    r = await _gegliedert(client, h, kunde.id)
    p = (await client.get(f"/api/rechnungen/{r['id']}/pruefung", headers=h)).json()
    assert p["bereit"] is True
    assert p["e_rechnung_profil"] is None
    assert {x["schluessel"]: x["ok"] for x in p["punkte"]} == {
        "empfaenger": True,
        "positionen": True,
        "leistungsdatum": True,
    }

    # Leerer Entwurf ohne E-Rechnung: Hinweis, aber keine Sperre (wie PATCH versendet).
    leer = await client.post("/api/rechnungen", headers=h, json={"kunde_id": str(kunde.id)})
    p = (await client.get(f"/api/rechnungen/{leer.json()['id']}/pruefung", headers=h)).json()
    punkte = {x["schluessel"]: x for x in p["punkte"]}
    assert p["bereit"] is True
    assert punkte["positionen"]["ok"] is False and punkte["positionen"]["pflicht"] is False


@pytest.mark.asyncio
async def test_pruefung_xrechnung_ohne_leitweg_sperrt(client, make_mandant, make_user, make_kunde):
    _, kunde, h = await _admin(
        client, make_mandant, make_user, make_kunde,
        typ="oeffentlich", adresse=_ADRESSE, e_rechnung_format="xrechnung",
    )
    assert (
        await client.patch("/api/mandant/einstellungen", headers=h, json={"firmendaten": _FIRMENDATEN_E_RECHNUNG})
    ).status_code == 200
    r = await _gegliedert(client, h, kunde.id)
    p = (await client.get(f"/api/rechnungen/{r['id']}/pruefung", headers=h)).json()
    punkte = {x["schluessel"]: x for x in p["punkte"]}
    assert p["bereit"] is False
    assert p["e_rechnung_profil"] == "xrechnung"
    assert punkte["leitweg_id"]["ok"] is False
    assert punkte["leitweg_id"]["titel"] == "Leitweg-ID fehlt"
    assert punkte["empfaenger"]["ok"] is True
    # Dieselbe Sperre wie beim Versand.
    assert (await client.patch(f"/api/rechnungen/{r['id']}", headers=h, json={"status": "versendet"})).status_code == 422


@pytest.mark.asyncio
async def test_positionssuche_lv_material_zuletzt(client, make_mandant, make_user, make_kunde):
    mandant, kunde, h = await _admin(client, make_mandant, make_user, make_kunde)
    andere = await make_kunde(mandant=mandant, name="Andere")
    lv = await _make_lv(mandant, None, name="Elektro 2026")
    await _make_lv_position(mandant, lv, bezeichnung="Wallbox 11 kW montieren", einheit="Stk",
                            einzelpreis=Decimal("1190.00"), ist_stundensatz=False)
    fremd_lv = await _make_lv(mandant, andere, name="Nur Andere")
    await _make_lv_position(mandant, fremd_lv, bezeichnung="Wallbox Sonderpreis", einheit="Stk",
                            einzelpreis=Decimal("1.00"), ist_stundensatz=False)
    async with system_session(grund="test") as session:
        session.add(Material(mandant_id=mandant.id, bezeichnung="Wallbox-Standfuß", einheit="Stk",
                             einzelpreis=Decimal("214.00"), artikelnummer="M-20418"))
    r = await _entwurf(client, h, kunde.id)
    await _add(client, h, r["id"], beschreibung="Wallbox-Zuleitung je Meter", einheit="m", einzelpreis="14.50")

    resp = await client.get("/api/rechnungen/positionssuche", headers=h, params={"q": "wallb", "kunde_id": str(kunde.id)})
    assert resp.status_code == 200, resp.text
    treffer = [(t["art"], t["bezeichnung"]) for t in resp.json()]
    assert ("lv", "Wallbox 11 kW montieren") in treffer
    assert ("lv", "Wallbox Sonderpreis") not in treffer  # LV eines anderen Kunden
    assert ("material", "Wallbox-Standfuß") in treffer
    assert ("zuletzt", "Wallbox-Zuleitung je Meter") in treffer
    lv_treffer = next(t for t in resp.json() if t["art"] == "lv")
    assert lv_treffer["kennung"] == "Elektro 2026" and lv_treffer["einzelpreis"] == "1190.00"

    # Platzhalter im Suchtext werden nicht als Muster ausgewertet.
    assert (await client.get("/api/rechnungen/positionssuche", headers=h, params={"q": "%%"})).json() == []
    assert (await client.get("/api/rechnungen/positionssuche", headers=h, params={"q": "w"})).status_code == 422


@pytest.mark.asyncio
async def test_positionssuche_mandantentrennung(client, make_mandant, make_user, make_kunde):
    mandant_a, _, _ = await _admin(client, make_mandant, make_user, make_kunde)
    lv = await _make_lv(mandant_a, None)
    await _make_lv_position(mandant_a, lv, bezeichnung="Geheime Wallbox", einheit="Stk",
                            einzelpreis=Decimal("1.00"), ist_stundensatz=False)
    _, _, h_b = await _admin(client, make_mandant, make_user, make_kunde)
    resp = await client.get("/api/rechnungen/positionssuche", headers=h_b, params={"q": "Wallbox"})
    assert resp.status_code == 200
    assert resp.json() == []
