"""Bautagebuch (Etappe C): Vorbefuellung, Nummern, Abschluss, Nachtrag, Unterschrift, PDF, Feld-Aktionen,
Behinderungen, Wetter (per Monkeypatch)."""
import base64
import io
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from PIL import Image

from app.core.zeit import in_lokal
from app.db.session import system_session
from app.models.vorgang_event import VorgangEvent
from app.models.zeiterfassung import Zeiterfassung
from app.models.standort import Standort
from app.services import bautagebuch_service, wetter_service
from tests.projekt_helfer import admin_kopf, custom_kopf, projekt_anlegen

PNG = base64.b64encode(
    (lambda b: (Image.new("RGB", (4, 4), "black").save(b, "PNG"), b.getvalue())[1])(io.BytesIO())
).decode()
_ECHTES_WETTER = wetter_service.tageswetter
UNTERSCHRIFT = {"name": "Max Bauherr", "bild_base64": f"data:image/png;base64,{PNG}"}


@pytest.fixture(autouse=True)
def wetter_stub(monkeypatch):
    """Kein Netz in Tests: Wetter kommt aus einer Attrappe; Aufrufe werden mitgezaehlt."""
    aufrufe = []

    async def attrappe(lat, lng, tag):
        aufrufe.append((lat, lng, tag))
        return {"temperatur": 12, "temperatur_min": 5, "lage": "Regen", "icon": "regen", "quelle": "auto"}

    monkeypatch.setattr(wetter_service, "tageswetter", attrappe)
    return aufrufe


async def _setup(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    async with system_session(grund="test") as s:
        standort = Standort(mandant_id=mandant.id, kunde_id=kunde.id, bezeichnung="Baustelle", adresse={"strasse": "A 1", "plz": "10115", "ort": "Berlin"}, geo_lat=52.5, geo_lng=13.4)
        s.add(standort)
        await s.flush()
        standort_id = standort.id
    p = await projekt_anlegen(client, h, "Neubau", kunde_id=str(kunde.id), standort_id=str(standort_id))
    e1 = await make_vorgang(mandant=mandant, kunde=kunde, titel="Rohinstallation")
    resp = await client.post(f"/api/projekte/{p['id']}/auftraege/zuordnen", headers=h, json={"auftrag_ids": [str(e1.auftrag_id)]})
    assert resp.status_code == 200, resp.text
    return mandant, admin, h, kunde, p, e1


async def _zeit_heute(mandant, vorgang, techniker, *, von_h=7, bis_h=15, text="Leitungen verlegt", tag=None):
    tag = tag or in_lokal(datetime.now(UTC)).date()
    start = datetime.combine(tag, datetime.min.time(), tzinfo=in_lokal(datetime.now(UTC)).tzinfo) + timedelta(hours=von_h)
    async with system_session(grund="test") as s:
        s.add(Zeiterfassung(mandant_id=mandant.id, vorgang_id=vorgang.id, techniker_id=techniker.id, start_at=start,
                            ende_at=start + timedelta(hours=bis_h - von_h), kategorie="auftrag", taetigkeit=text))


@pytest.mark.asyncio
async def test_anlegen_vorbefuellt_aus_zeiten_kommentaren_fotos_und_wetter(
    client, make_mandant, make_user, make_kunde, make_vorgang, wetter_stub
):
    mandant, admin, h, kunde, p, e1 = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    heute = in_lokal(datetime.now(UTC)).date()
    await _zeit_heute(mandant, e1, admin)
    async with system_session(grund="test") as s:
        s.add(VorgangEvent(mandant_id=mandant.id, vorgang_id=e1.id, event_type="foto", body="Verteiler", payload={"key": "x/f.jpg", "thumbnail_key": "x/f_t.jpg"}))

    resp = await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=h, json={"datum": str(heute)})
    assert resp.status_code == 201, resp.text
    e = resp.json()
    assert e["nummer"] == 1 and e["status"] == "entwurf" and e["datum"] == str(heute)
    assert [(x["name"], x["von"], x["bis"]) for x in e["personal"]] == [(admin.name, "07:00", "15:00")]
    assert e["beginn"].startswith("07:00") and e["ende"].startswith("15:00")
    assert e["leistungen"][0]["vorgang_id"] == str(e1.id) and "Rohinstallation" in e["leistungen"][0]["text"]
    assert "Leitungen verlegt" in e["leistungen"][0]["text"] and e["leistungen"][0]["dauer_min"] == 480
    assert [r["quelle"] for r in e["foto_refs"]] == ["vorgang_event"] and len(e["fotos"]) == 1
    assert e["wetter"]["lage"] == "Regen" and e["wetter"]["quelle"] == "auto"
    assert wetter_stub == [(52.5, 13.4, heute)]
    # foto_refs tragen die presigned URLs, auftraege zaehlt die aktiven Einsaetze je Auftrag
    assert e["foto_refs"][0]["url"].startswith("http") and e["foto_refs"][0]["vorschau_url"].startswith("http")
    assert [(a["auftrag_id"], a["einsaetze"]) for a in e["auftraege"]] == [(str(e1.auftrag_id), 1)]
    assert e["auftraege"][0]["titel"] and "auftragsnummer" in e["auftraege"][0]

    # Zweiter Eintrag am selben Datum: 409; naechster Tag bekommt Nummer 2
    assert (await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=h, json={"datum": str(heute)})).status_code == 409
    gestern = await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=h, json={"datum": str(heute - timedelta(days=1))})
    assert gestern.status_code == 201 and gestern.json()["nummer"] == 2 and gestern.json()["personal"] == []

    liste = (await client.get(f"/api/projekte/{p['id']}/bautagebuch", headers=h)).json()
    assert [x["datum"] for x in liste] == [str(heute), str(heute - timedelta(days=1))]
    assert liste[0]["personen_anzahl"] == 1 and liste[0]["hat_behinderung"] is False


@pytest.mark.asyncio
async def test_wetterfehler_ergibt_null_und_ohne_koordinaten_kein_abruf(
    client, make_mandant, make_user, make_kunde, make_vorgang, monkeypatch, wetter_stub
):
    mandant, _, h, _, p, _ = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    async def kaputt(lat, lng, tag):
        return None
    monkeypatch.setattr(wetter_service, "tageswetter", kaputt)
    e = (await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=h, json={"datum": "2025-03-03"})).json()
    assert e["wetter"] is None
    # Hand-Eingabe
    resp = await client.patch(f"/api/projekte/{p['id']}/bautagebuch/{e['id']}", headers=h, json={"wetter": {"temperatur": 3, "lage": "Frost"}})
    assert resp.status_code == 200 and resp.json()["wetter"]["quelle"] == "hand"

    # Projekt ohne Standort: gar kein Abruf
    ohne = await projekt_anlegen(client, h, "Ohne Standort")
    async def verboten(lat, lng, tag):
        raise AssertionError("ohne Koordinaten darf kein Abruf stattfinden")
    monkeypatch.setattr(wetter_service, "tageswetter", verboten)
    e2 = (await client.post(f"/api/projekte/{ohne['id']}/bautagebuch", headers=h, json={"datum": "2025-03-04"})).json()
    assert e2["wetter"] is None


@pytest.mark.asyncio
async def test_wetter_service_parst_open_meteo_antwort(monkeypatch):
    class Antwort:
        def raise_for_status(self): ...
        def json(self):
            return {"daily": {"weather_code": [63], "temperature_2m_max": [11.6], "temperature_2m_min": [4.2], "precipitation_sum": [7.35], "wind_speed_10m_max": [28.4]}}

    angefragt = {}

    class Client:
        def __init__(self, **kw):
            angefragt["timeout"] = kw.get("timeout")
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        async def get(self, url, params=None):
            angefragt.update(url=url, params=params)
            return Antwort()

    monkeypatch.setattr(wetter_service.httpx, "AsyncClient", Client)
    monkeypatch.setattr(wetter_service, "tageswetter", _ECHTES_WETTER)
    w = await wetter_service.tageswetter(52.5, 13.4, date.today())
    assert w["temperatur"] == 12 and w["temperatur_min"] == 4 and w["lage"] == "Regen" and w["icon"] == "regen"
    assert w["niederschlag_mm"] in (7.3, 7.4) and w["wind_kmh"] == 28 and w["quelle"] == "auto"
    assert angefragt["url"] == "https://api.open-meteo.com/v1/forecast" and angefragt["timeout"] <= 5
    assert angefragt["params"]["start_date"] == angefragt["params"]["end_date"] == date.today().isoformat()
    # Altes Datum -> Archiv-API (fester Host)
    await wetter_service.tageswetter(52.5, 13.4, date(2020, 1, 1))
    assert angefragt["url"] == "https://archive-api.open-meteo.com/v1/archive"

    class Kaputt(Client):
        async def get(self, url, params=None):
            raise RuntimeError("Netz weg")

    monkeypatch.setattr(wetter_service.httpx, "AsyncClient", Kaputt)
    assert await wetter_service.tageswetter(52.5, 13.4, date.today()) is None
    assert await wetter_service.tageswetter(None, 13.4, date.today()) is None


@pytest.mark.asyncio
async def test_wettercode_zuordnung():
    assert wetter_service.lage_und_icon(0) == ("klar", "sonne")
    assert wetter_service.lage_und_icon(95)[1] == "gewitter"
    assert wetter_service.lage_und_icon(73)[1] == "schnee"
    assert wetter_service.lage_und_icon(None)[0] == "unbekannt"


@pytest.mark.asyncio
async def test_erneut_vorbefuellen_ueberschreibt_nur_leere_felder(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, _, p, e1 = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    heute = str(in_lokal(datetime.now(UTC)).date())
    e = (await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=h, json={"datum": heute})).json()
    assert e["personal"] == []
    await client.patch(f"/api/projekte/{p['id']}/bautagebuch/{e['id']}", headers=h, json={"anordnungen": "Eigene Notiz", "leistungen": [{"text": "Meine Leistung"}]})
    await _zeit_heute(mandant, e1, admin)

    neu = (await client.post(f"/api/projekte/{p['id']}/bautagebuch/{e['id']}/vorbefuellen", headers=h)).json()
    assert [x["name"] for x in neu["personal"]] == [admin.name]  # war leer -> gefuellt
    assert [x["text"] for x in neu["leistungen"]] == ["Meine Leistung"]  # vom Nutzer, bleibt
    assert neu["anordnungen"] == "Eigene Notiz"


@pytest.mark.asyncio
async def test_abschliessen_friert_ein_nachtrag_und_unterschrift(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, _, p, _ = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    e = (await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=h, json={"datum": "2025-05-05"})).json()
    basis = f"/api/projekte/{p['id']}/bautagebuch/{e['id']}"
    assert (await client.patch(basis, headers=h, json={"anordnungen": "Sperrung Nord"})).status_code == 200
    # Nachtrag vor dem Abschluss nicht moeglich
    assert (await client.post(f"{basis}/nachtrag", headers=h, json={"text": "zu frueh"})).status_code == 409

    resp = await client.post(f"{basis}/abschliessen", headers=h)
    assert resp.status_code == 200
    zu = resp.json()
    assert zu["status"] == "abgeschlossen" and zu["abgeschlossen_von"] == str(admin.id) and zu["abgeschlossen_am"]
    assert zu["abgeschlossen_von_name"] == admin.name

    # Eingefroren: PATCH, Vorbefuellen, erneutes Abschliessen -> 409
    assert (await client.patch(basis, headers=h, json={"anordnungen": "geaendert"})).status_code == 409
    assert (await client.post(f"{basis}/vorbefuellen", headers=h)).status_code == 409
    assert (await client.post(f"{basis}/abschliessen", headers=h)).status_code == 409
    assert (await client.get(basis, headers=h)).json()["anordnungen"] == "Sperrung Nord"

    nach = (await client.post(f"{basis}/nachtrag", headers=h, json={"text": "Bauherr nachträglich informiert"})).json()
    assert nach["nachtraege"][0]["text"] == "Bauherr nachträglich informiert" and nach["nachtraege"][0]["von"] == admin.name
    assert nach["anordnungen"] == "Sperrung Nord"

    sign = await client.post(f"{basis}/unterschrift", headers=h, json=UNTERSCHRIFT)
    assert sign.status_code == 200 and sign.json()["unterschrift"]["name"] == "Max Bauherr" and sign.json()["unterschrift"]["am"]
    assert (await client.post(f"{basis}/unterschrift", headers=h, json=UNTERSCHRIFT)).status_code == 409
    for kaputt in ({"name": "X", "bild_base64": "data:image/png;base64,%%%"}, {"name": "X", "bild_base64": "data:image/jpeg;base64," + PNG}, {"name": "X", "bild_base64": "data:image/png;base64," + base64.b64encode(b"kein png").decode()}):
        assert (await client.post(f"{basis}/unterschrift", headers=h, json=kaputt)).status_code == 422


@pytest.mark.asyncio
async def test_abschliessen_und_unterschrift_brauchen_das_zusatzrecht(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, _, h, _, p, _ = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    e = (await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=h, json={"datum": "2025-06-06"})).json()
    basis = f"/api/projekte/{p['id']}/bautagebuch/{e['id']}"
    _, bearbeiter = await custom_kopf(client, mandant, {"projekte": {"sehen", "bearbeiten"}})
    assert (await client.post(f"{basis}/abschliessen", headers=bearbeiter)).status_code == 403
    assert (await client.post(f"{basis}/unterschrift", headers=bearbeiter, json=UNTERSCHRIFT)).status_code == 403
    assert (await client.patch(basis, headers=bearbeiter, json={"anordnungen": "ok"})).status_code == 200
    _, leser = await custom_kopf(client, mandant, {"projekte": {"sehen"}})
    assert (await client.get(basis, headers=leser)).status_code == 200
    assert (await client.patch(basis, headers=leser, json={"anordnungen": "x"})).status_code == 403
    assert (await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=leser, json={"datum": "2025-06-07"})).status_code == 403
    _, abschliesser = await custom_kopf(client, mandant, {"projekte": {"sehen", "bautagebuch_abschliessen"}})
    assert (await client.post(f"{basis}/abschliessen", headers=abschliesser)).status_code == 200


@pytest.mark.asyncio
async def test_pdf_einzeln_und_zeitraum(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, _, p, _ = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    basis = f"/api/projekte/{p['id']}/bautagebuch"
    e1 = (await client.post(basis, headers=h, json={"datum": "2025-07-01"})).json()
    await client.post(basis, headers=h, json={"datum": "2025-07-02"})
    await client.patch(f"{basis}/{e1['id']}", headers=h, json={"personal": [{"art": "frei", "name": "Fremdfirma Müller", "anzahl": 3}], "leistungen": [{"text": "Estrich Überprüfung ≈ 5 €"}], "anordnungen": "Ω-Test"})
    await client.post(f"{basis}/{e1['id']}/abschliessen", headers=h)
    await client.post(f"{basis}/{e1['id']}/unterschrift", headers=h, json=UNTERSCHRIFT)

    einzel = await client.get(f"{basis}/{e1['id']}/pdf", headers=h)
    assert einzel.status_code == 200 and einzel.headers["content-type"] == "application/pdf" and einzel.content.startswith(b"%PDF")
    zeitraum = await client.get(f"{basis}/pdf?von=2025-07-01&bis=2025-07-31", headers=h)
    assert zeitraum.status_code == 200 and zeitraum.content.startswith(b"%PDF") and len(zeitraum.content) > len(einzel.content) * 0.9
    leer = await client.get(f"{basis}/pdf?von=2030-01-01&bis=2030-01-31", headers=h)
    assert leer.status_code == 200 and leer.content.startswith(b"%PDF")
    assert (await client.get(f"{basis}/pdf?von=2025-08-01&bis=2025-07-01", headers=h)).status_code == 422


@pytest.mark.asyncio
async def test_heute_foto_und_notiz_aus_der_feld_app(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, _, p, _ = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    basis = f"/api/projekte/{p['id']}/bautagebuch"
    bild = io.BytesIO()
    Image.new("RGB", (8, 8), "blue").save(bild, "JPEG")

    # Eintrag von heute wird bei Bedarf angelegt
    resp = await client.post(f"{basis}/heute/foto", headers=h, files={"datei": ("riss.jpg", io.BytesIO(bild.getvalue()), "image/jpeg")})
    assert resp.status_code == 201, resp.text
    e = resp.json()
    assert e["foto_refs"][0]["quelle"] == "projekt_datei" and e["fotos"][0]["url"].startswith("http")
    dateien = (await client.get(f"/api/projekte/{p['id']}/dateien?ordner=Fotos", headers=h)).json()["dateien"]
    assert [d["dateiname"] for d in dateien] == ["riss.jpg"]

    notiz = (await client.post(f"{basis}/heute/notiz", headers=h, json={"text": "Beton geliefert"})).json()
    assert notiz["id"] == e["id"] and notiz["leistungen"][-1] == {"text": "Beton geliefert", "person": admin.name}
    anordnung = (await client.post(f"{basis}/heute/notiz", headers=h, json={"text": "Kran bestellt", "art": "anordnung"})).json()
    assert anordnung["anordnungen"] == "Kran bestellt"
    zwei = (await client.post(f"{basis}/heute/notiz", headers=h, json={"text": "Zweiter Hinweis", "art": "anordnung"})).json()
    assert zwei["anordnungen"] == "Kran bestellt\nZweiter Hinweis"
    assert len((await client.get(basis, headers=h)).json()) == 1

    # Kein Bild -> abgelehnt; abgeschlossener Eintrag nimmt nichts mehr an
    assert (await client.post(f"{basis}/heute/foto", headers=h, files={"datei": ("x.pdf", io.BytesIO(b"%PDF"), "application/pdf")})).status_code == 400
    await client.post(f"{basis}/{e['id']}/abschliessen", headers=h)
    assert (await client.post(f"{basis}/heute/notiz", headers=h, json={"text": "zu spät"})).status_code == 409


@pytest.mark.asyncio
async def test_feld_nutzer_mit_mitarbeit_darf_notiz_foto_behinderung_aber_nicht_abschliessen(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant, admin, h, _, p, _ = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    basis = f"/api/projekte/{p['id']}/bautagebuch"
    techniker, kopf = await custom_kopf(client, mandant, {"projekte": {"zeitplan_sehen"}}, name="Monteur")
    assert (await client.post(f"{basis}/heute/notiz", headers=kopf, json={"text": "x"})).status_code == 403  # keine Mitarbeit

    resp = await client.post(f"/api/projekte/{p['id']}/team", headers=h, json={"user_id": str(techniker.id), "rolle": "Monteur"})
    assert resp.status_code == 201
    notiz = await client.post(f"{basis}/heute/notiz", headers=kopf, json={"text": "Steckdosen gesetzt"})
    assert notiz.status_code == 200 and notiz.json()["leistungen"][-1]["person"] == "Monteur"
    assert (await client.post(f"/api/projekte/{p['id']}/behinderungen", headers=kopf, json={"beginn": str(date.today()), "ursache": "Material fehlt"})).status_code == 201
    eid = notiz.json()["id"]
    assert (await client.get(f"{basis}/{eid}", headers=kopf)).status_code == 200
    assert (await client.post(f"{basis}/{eid}/abschliessen", headers=kopf)).status_code == 403
    assert (await client.patch(f"{basis}/{eid}", headers=kopf, json={"anordnungen": "x"})).status_code == 403


@pytest.mark.asyncio
async def test_behinderungen_crud_offen_filter_und_tageseintrag(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, _, p, _ = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    pfad = f"/api/projekte/{p['id']}/behinderungen"
    resp = await client.post(pfad, headers=h, json={"beginn": "2025-04-01", "ursache": "Lieferverzug Fenster", "angezeigt_an": "Bauherr"})
    assert resp.status_code == 201, resp.text
    offen = resp.json()
    erledigt = (await client.post(pfad, headers=h, json={"beginn": "2025-03-01", "ende": "2025-03-05", "ursache": "Frost"})).json()
    assert (await client.post(pfad, headers=h, json={"beginn": "2025-03-05", "ende": "2025-03-01", "ursache": "x"})).status_code == 422

    assert [b["id"] for b in (await client.get(f"{pfad}?offen=true", headers=h)).json()] == [offen["id"]]
    assert [b["id"] for b in (await client.get(f"{pfad}?offen=false", headers=h)).json()] == [erledigt["id"]]
    assert len((await client.get(pfad, headers=h)).json()) == 2

    # Tageseintrag zeigt die an dem Datum offenen Behinderungen
    basis = f"/api/projekte/{p['id']}/bautagebuch"
    tag = (await client.post(basis, headers=h, json={"datum": "2025-04-10"})).json()
    assert [b["id"] for b in tag["behinderungen"]] == [offen["id"]]
    assert tag["behinderungen"][0]["ursache"] == "Lieferverzug Fenster" and tag["behinderungen"][0]["angezeigt_an"] == "Bauherr"
    assert tag["auftraege"] == []
    vorher = (await client.post(basis, headers=h, json={"datum": "2025-03-03"})).json()
    assert [b["id"] for b in vorher["behinderungen"]] == [erledigt["id"]]
    assert {x["id"]: x["hat_behinderung"] for x in (await client.get(basis, headers=h)).json()} == {tag["id"]: True, vorher["id"]: True}

    resp = await client.patch(f"{pfad}/{offen['id']}", headers=h, json={"ende": "2025-04-12", "folgen": "3 Tage Verzug"})
    assert resp.status_code == 200 and resp.json()["ende"] == "2025-04-12"
    assert (await client.get(f"{pfad}?offen=true", headers=h)).json() == []
    assert (await client.patch(f"{pfad}/{offen['id']}", headers=h, json={"ende": "2025-03-01"})).status_code == 422
    # Aufgabe aus fremdem Projekt
    assert (await client.patch(f"{pfad}/{offen['id']}", headers=h, json={"aufgabe_id": str(uuid.uuid4())})).status_code == 422
    assert (await client.delete(f"{pfad}/{offen['id']}", headers=h)).status_code == 204
    assert (await client.delete(f"{pfad}/{offen['id']}", headers=h)).status_code == 404


@pytest.mark.asyncio
async def test_bautagebuch_mandantentrennung(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, _, p, _ = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    e = (await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=h, json={"datum": "2025-02-02"})).json()
    _, _, h2 = await admin_kopf(client, make_mandant, make_user)
    fremd = await projekt_anlegen(client, h2, "Fremd")
    # Fremder Mandant: weder ueber das fremde noch ueber das eigene Projekt erreichbar
    assert (await client.get(f"/api/projekte/{p['id']}/bautagebuch/{e['id']}", headers=h2)).status_code == 404
    assert (await client.get(f"/api/projekte/{fremd['id']}/bautagebuch/{e['id']}", headers=h2)).status_code == 404
    assert (await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=h2, json={"datum": "2025-02-03"})).status_code == 404
    assert (await client.get(f"/api/projekte/{p['id']}/behinderungen", headers=h2)).status_code == 404
    # Foto-Referenzen auf fremde Dateien werden abgelehnt
    resp = await client.patch(f"/api/projekte/{p['id']}/bautagebuch/{e['id']}", headers=h, json={"foto_refs": [{"quelle": "projekt_datei", "id": str(uuid.uuid4())}]})
    assert resp.status_code == 422
    resp = await client.patch(f"/api/projekte/{p['id']}/bautagebuch/{e['id']}", headers=h, json={"foto_refs": [{"quelle": "vorgang_event", "id": "999999"}]})
    assert resp.status_code == 422


def _lokal_heute() -> date:
    return in_lokal(datetime.now(UTC)).date()


@pytest.mark.asyncio
async def test_feld_erfassung_datum_und_client_uuid_idempotent(client, make_mandant, make_user, make_kunde, make_vorgang):
    _, _, h, _, p, _ = await _setup(client, make_mandant, make_user, make_kunde, make_vorgang)
    basis = f"/api/projekte/{p['id']}/bautagebuch"
    gestern = (_lokal_heute() - timedelta(days=1)).isoformat()
    bild = io.BytesIO()
    Image.new("RGB", (8, 8), "blue").save(bild, "JPEG")
    foto_uuid, notiz_uuid, beh_uuid = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())

    def foto(**form):
        return client.post(f"{basis}/heute/foto", headers=h, data=form, files={"datei": ("riss.jpg", io.BytesIO(bild.getvalue()), "image/jpeg")})

    # Aufnahmetag gestern: landet im Eintrag von gestern, doppelter Versand = 200 ohne zweite Datei
    erst = await foto(datum=gestern, client_uuid=foto_uuid)
    assert erst.status_code == 201 and erst.json()["datum"] == gestern
    zweit = await foto(datum=gestern, client_uuid=foto_uuid)
    assert zweit.status_code == 200 and zweit.json()["id"] == erst.json()["id"] and len(zweit.json()["foto_refs"]) == 1
    dateien = (await client.get(f"/api/projekte/{p['id']}/dateien?ordner=Fotos", headers=h)).json()["dateien"]
    assert len(dateien) == 1

    n1 = await client.post(f"{basis}/heute/notiz", headers=h, json={"text": "Beton", "datum": gestern, "client_uuid": notiz_uuid})
    n2 = await client.post(f"{basis}/heute/notiz", headers=h, json={"text": "Beton", "datum": gestern, "client_uuid": notiz_uuid})
    assert n1.status_code == n2.status_code == 200
    assert n1.json()["id"] == n2.json()["id"] and len(n2.json()["leistungen"]) == 1

    body = {"beginn": gestern, "ursache": "Lieferverzug", "client_uuid": beh_uuid}
    b1 = await client.post(f"{basis.replace('/bautagebuch', '')}/behinderungen", headers=h, json=body)
    b2 = await client.post(f"{basis.replace('/bautagebuch', '')}/behinderungen", headers=h, json=body)
    assert b1.status_code == 201 and b2.status_code == 200 and b1.json()["id"] == b2.json()["id"]
    liste = (await client.get(f"{basis.replace('/bautagebuch', '')}/behinderungen", headers=h)).json()
    assert len(liste) == 1

    # Fenster: Zukunft und mehr als 7 Tage zurueck werden abgelehnt
    for tage in (1, -8):
        d = (_lokal_heute() + timedelta(days=tage)).isoformat()
        assert (await client.post(f"{basis}/heute/notiz", headers=h, json={"text": "x", "datum": d})).status_code == 422
        assert (await foto(datum=d)).status_code == 422
    # Ohne client_uuid bleibt das alte Verhalten (kein Dedup)
    assert (await client.post(f"{basis}/heute/notiz", headers=h, json={"text": "a"})).status_code == 200
