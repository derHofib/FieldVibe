"""Anlagen im Arbeitsschein: je_anlage-Gruppen beim Start, Snapshot beim Abschliessen, Endpunkt
GET /api/form-submissions/{id}/anlagen (live vs. festgeschrieben) und der Abschnitt "Anlagen" im PDF."""
import io
import uuid

import pytest
from pypdf import PdfReader

from app.db.session import system_session
from app.models.anlage import Anlage
from app.models.anlagen_feld_definition import AnlagenFeldDefinition
from app.models.standort import Standort
from app.models.vorgang_anlage import VorgangAnlage
from tests.conftest import auth_headers, login


async def _schema(client, token, **felder) -> dict:
    schema = (
        await client.post("/api/form-schemas", headers=auth_headers(token), json={"name": "Arbeitsschein", **felder})
    ).json()
    await client.patch(f"/api/form-schemas/{schema['id']}", headers=auth_headers(token), json={"status": "published"})
    return schema


async def _start(client, token, vorgang, schema) -> dict:
    resp = await client.post(
        "/api/form-submissions",
        headers=auth_headers(token),
        params={"vorgang_id": str(vorgang.id)},
        json={"schema_id": schema["id"]},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _felddefinitionen(mandant, anlagentyp, namen, feld_typ="text") -> None:
    async with system_session(grund="test") as session:
        for position, name in enumerate(namen):
            session.add(
                AnlagenFeldDefinition(mandant_id=mandant.id, anlagentyp=anlagentyp, feld_name=name, feld_typ=feld_typ, reihenfolge=position)
            )


@pytest.fixture
async def umgebung(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    token = await login(client, admin.email, "pw-123456")
    kunde = await make_kunde(mandant=mandant, name="Musterkunde")
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde, leistungstyp="installation")
    return mandant, token, kunde, vorgang


async def _anlegen(client, token, vorgang, **felder) -> dict:
    resp = await client.post(f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json=felder)
    assert resp.status_code == 201, resp.text
    return resp.json()


@pytest.mark.asyncio
async def test_neue_vorlage_hat_anlagen_anhaengen_standardmaessig_an(client, umgebung):
    _, token, *_ = umgebung
    schema = await _schema(client, token)
    assert schema["anlagen_anhaengen"] is True
    assert schema["anlagen_typfelder"] is True
    aus = await _schema(client, token, anlagen_anhaengen=False, anlagen_typfelder=False)
    assert aus["anlagen_anhaengen"] is False
    geaendert = await client.patch(
        f"/api/form-schemas/{aus['id']}", headers=auth_headers(token), json={"anlagen_anhaengen": True}
    )
    assert geaendert.json()["anlagen_anhaengen"] is True
    assert geaendert.json()["anlagen_typfelder"] is False


@pytest.mark.asyncio
async def test_gruppe_je_anlage_lesen_und_aendern(client, umgebung):
    _, token, *_ = umgebung
    schema = await _schema(client, token)
    gruppe = (
        await client.post(
            f"/api/form-schemas/{schema['id']}/groups", headers=auth_headers(token), json={"key": "messwerte", "je_anlage": True}
        )
    ).json()
    assert gruppe["je_anlage"] is True
    ohne = (await client.post(f"/api/form-schemas/{schema['id']}/groups", headers=auth_headers(token), json={"key": "rest"})).json()
    assert ohne["je_anlage"] is False
    geaendert = await client.patch(
        f"/api/form-schemas/{schema['id']}/groups/{gruppe['id']}", headers=auth_headers(token), json={"je_anlage": False}
    )
    assert geaendert.json()["je_anlage"] is False
    detail = (await client.get(f"/api/form-schemas/{schema['id']}", headers=auth_headers(token))).json()
    assert {g["key"]: g["je_anlage"] for g in detail["groups"]} == {"messwerte": False, "rest": False}


@pytest.mark.asyncio
async def test_start_legt_je_anlage_zeilen_an_und_befuellt_aus_der_anlage(client, umgebung):
    _, token, _, vorgang = umgebung
    erste = await _anlegen(client, token, vorgang, bezeichnung="Wallbox 1", seriennummer="SN-1", hersteller="ABB")
    zweite = await _anlegen(client, token, vorgang, bezeichnung="Wallbox 2", seriennummer="SN-2", hersteller="Alfen")
    schema = await _schema(client, token)
    sid = schema["id"]
    await client.post(f"/api/form-schemas/{sid}/groups", headers=auth_headers(token), json={"key": "messwerte", "je_anlage": True})
    await client.post(f"/api/form-schemas/{sid}/groups", headers=auth_headers(token), json={"key": "sonst"})
    for key, quelle, gruppe in (
        ("bezeichnung", "anlage.bezeichnung", "messwerte"),
        ("seriennummer", "anlage.seriennummer", "messwerte"),
        ("isolation", None, "messwerte"),
        ("bemerkung", "anlage.bezeichnung", "sonst"),
    ):
        body = {"key": key, "feld_typ": "text", "group_key": gruppe}
        if quelle:
            body["datenquelle"] = quelle
        assert (await client.post(f"/api/form-schemas/{sid}/fields", headers=auth_headers(token), json=body)).status_code == 201
    # Einzelfeld mit Datenquelle bleibt aus der Haupt-Anlage befuellt.
    await client.post(
        f"/api/form-schemas/{sid}/fields",
        headers=auth_headers(token),
        json={"key": "haupt_anlage", "feld_typ": "text", "datenquelle": "anlage.bezeichnung"},
    )

    submission = await _start(client, token, vorgang, schema)
    zeilen = submission["values"]["messwerte"]
    assert zeilen == [
        {"_anlage_id": erste["id"], "bezeichnung": "Wallbox 1", "seriennummer": "SN-1"},
        {"_anlage_id": zweite["id"], "bezeichnung": "Wallbox 2", "seriennummer": "SN-2"},
    ]
    assert "sonst" not in submission["values"]
    assert submission["values"]["haupt_anlage"] == "Wallbox 1"


@pytest.mark.asyncio
async def test_datenquelle_faellt_auf_einzige_zugeordnete_anlage_zurueck(client, umgebung, make_anlage):
    mandant, token, kunde, vorgang = umgebung
    einzige = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Einzige")
    async with system_session(grund="test") as session:
        session.add(VorgangAnlage(mandant_id=mandant.id, vorgang_id=vorgang.id, anlage_id=einzige.id))
    schema = await _schema(client, token)
    await client.post(
        f"/api/form-schemas/{schema['id']}/fields",
        headers=auth_headers(token),
        json={"key": "anlage", "feld_typ": "text", "datenquelle": "anlage.bezeichnung"},
    )
    assert (await _start(client, token, vorgang, schema))["values"]["anlage"] == "Einzige"

    # Mit zwei Anlagen und ohne Haupt-Anlage wird nicht geraten.
    zweite = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Zweite")
    async with system_session(grund="test") as session:
        session.add(VorgangAnlage(mandant_id=mandant.id, vorgang_id=vorgang.id, anlage_id=zweite.id))
    assert "anlage" not in (await _start(client, token, vorgang, schema))["values"]


@pytest.mark.asyncio
async def test_endpunkt_live_mit_typfeldern_standort_und_ausschluss(client, umgebung, make_kunde):
    mandant, token, kunde, vorgang = umgebung
    await _felddefinitionen(mandant, "Ladestation", ["Ladeleistung", "Zaehlernummer"])
    async with system_session(grund="test") as session:
        standort = Standort(mandant_id=mandant.id, kunde_id=kunde.id, bezeichnung="Tiefgarage", adresse={"strasse": "Garagenweg 3", "plz": "10115", "ort": "Berlin"})
        session.add(standort)
        await session.flush()
        standort_id = standort.id
    erste = await _anlegen(
        client, token, vorgang, bezeichnung="Wallbox 1", anlagentyp="Ladestation", hersteller="ABB", modell="Terra",
        seriennummer="SN-1", standort_id=str(standort_id), stammdaten={"Ladeleistung": "11 kW"},
    )
    zweite = await _anlegen(client, token, vorgang, bezeichnung="Anbau", anlagentyp="Sonstiges")
    schema = await _schema(client, token)
    submission = await _start(client, token, vorgang, schema)

    antwort = (await client.get(f"/api/form-submissions/{submission['id']}/anlagen", headers=auth_headers(token))).json()
    assert antwort["festgeschrieben"] is False
    assert antwort["stand"] is None
    anbau, wallbox = antwort["anlagen"]
    assert wallbox["id"] == erste["id"]
    assert (wallbox["bezeichnung"], wallbox["anlagentyp"], wallbox["hersteller"], wallbox["modell"], wallbox["seriennummer"]) == (
        "Wallbox 1", "Ladestation", "ABB", "Terra", "SN-1"
    )
    assert wallbox["standort_bezeichnung"] == "Tiefgarage"
    assert wallbox["standort_adresse"] == "Garagenweg 3, 10115 Berlin"
    # Reihenfolge und Labels aus den Felddefinitionen; fehlende Werte als null
    assert wallbox["typfelder"] == [{"label": "Ladeleistung", "wert": "11 kW"}, {"label": "Zaehlernummer", "wert": None}]
    assert wallbox["ausgeschlossen"] is False
    assert anbau["typfelder"] == []

    # Ausschluss kommt aus values["_anlagen_ausgeschlossen"] und ist per Values-Speichern setzbar
    patch = await client.patch(
        f"/api/form-submissions/{submission['id']}",
        headers=auth_headers(token),
        json={"values": {"_anlagen_ausgeschlossen": [zweite["id"]]}},
    )
    assert patch.status_code == 200
    antwort = (await client.get(f"/api/form-submissions/{submission['id']}/anlagen", headers=auth_headers(token))).json()
    assert [(a["bezeichnung"], a["ausgeschlossen"]) for a in antwort["anlagen"]] == [("Anbau", True), ("Wallbox 1", False)]

    # Live: nachtraeglich erfasste Seriennummer erscheint sofort.
    await client.patch(f"/api/vorgaenge/{vorgang.id}/anlagen/{erste['id']}", headers=auth_headers(token), json={"seriennummer": "SN-NEU"})
    antwort = (await client.get(f"/api/form-submissions/{submission['id']}/anlagen", headers=auth_headers(token))).json()
    assert antwort["anlagen"][1]["seriennummer"] == "SN-NEU"


@pytest.mark.asyncio
async def test_typfelder_nur_wenn_schema_es_vorsieht(client, umgebung):
    mandant, token, _, vorgang = umgebung
    await _felddefinitionen(mandant, "Ladestation", ["Ladeleistung"])
    await _anlegen(client, token, vorgang, bezeichnung="Wallbox", anlagentyp="Ladestation", stammdaten={"Ladeleistung": "11"})
    schema = await _schema(client, token, anlagen_typfelder=False)
    submission = await _start(client, token, vorgang, schema)
    antwort = (await client.get(f"/api/form-submissions/{submission['id']}/anlagen", headers=auth_headers(token))).json()
    assert antwort["anlagen"][0]["typfelder"] == []


@pytest.mark.asyncio
async def test_abschliessen_schreibt_snapshot_fest_spaetere_aenderung_wirkt_nicht(client, umgebung):
    mandant, token, _, vorgang = umgebung
    erste = await _anlegen(client, token, vorgang, bezeichnung="Wallbox 1", seriennummer="SN-VOR")
    zweite = await _anlegen(client, token, vorgang, bezeichnung="Wallbox 2")
    schema = await _schema(client, token)
    submission = await _start(client, token, vorgang, schema)
    await client.patch(
        f"/api/form-submissions/{submission['id']}",
        headers=auth_headers(token),
        json={"values": {"_anlagen_ausgeschlossen": [zweite["id"]]}},
    )

    fertig = await client.post(f"/api/form-submissions/{submission['id']}/abschliessen", headers=auth_headers(token))
    assert fertig.status_code == 200, fertig.text
    values = fertig.json()["values"]
    assert values["_anlagen_ausgeschlossen"] == [zweite["id"]]
    assert values["_anlagen_stand"]
    assert [(a["bezeichnung"], a["seriennummer"], a["ausgeschlossen"]) for a in values["_anlagen"]] == [
        ("Wallbox 1", "SN-VOR", False),
        ("Wallbox 2", None, True),
    ]

    # Anlage aendert sich spaeter -- der unterschriebene Schein bleibt stehen.
    async with system_session(grund="test") as session:
        anlage = await session.get(Anlage, uuid.UUID(erste["id"]))
        anlage.seriennummer = "SN-NACH"
        anlage.bezeichnung = "Umbenannt"
    antwort = (await client.get(f"/api/form-submissions/{submission['id']}/anlagen", headers=auth_headers(token))).json()
    assert antwort["festgeschrieben"] is True
    assert antwort["stand"] == values["_anlagen_stand"]
    assert [(a["bezeichnung"], a["seriennummer"]) for a in antwort["anlagen"]] == [("Wallbox 1", "SN-VOR"), ("Wallbox 2", None)]
    assert antwort["anlagen"][1]["ausgeschlossen"] is True


@pytest.mark.asyncio
async def test_snapshot_schluessel_lassen_sich_nicht_per_values_speichern_setzen(client, umgebung):
    _, token, _, vorgang = umgebung
    schema = await _schema(client, token)
    submission = await _start(client, token, vorgang, schema)
    resp = await client.patch(
        f"/api/form-submissions/{submission['id']}",
        headers=auth_headers(token),
        json={"values": {"_anlagen": [{"id": "x"}], "_anlagen_stand": "2020-01-01T00:00:00+00:00"}},
    )
    assert resp.status_code == 200
    assert "_anlagen" not in resp.json()["values"]
    assert "_anlagen_stand" not in resp.json()["values"]
    live = (await client.get(f"/api/form-submissions/{submission['id']}/anlagen", headers=auth_headers(token))).json()
    assert live["festgeschrieben"] is False

    kaputt = await client.patch(
        f"/api/form-submissions/{submission['id']}",
        headers=auth_headers(token),
        json={"values": {"_anlagen_ausgeschlossen": "keine-liste"}},
    )
    assert kaputt.status_code == 422


@pytest.mark.asyncio
async def test_sonderschluessel_stoeren_pflichtfeldpruefung_und_logik_nicht(client, umgebung):
    _, token, _, vorgang = umgebung
    await _anlegen(client, token, vorgang, bezeichnung="Wallbox")
    schema = await _schema(client, token)
    sid = schema["id"]
    await client.post(f"/api/form-schemas/{sid}/fields", headers=auth_headers(token), json={"key": "zustand", "feld_typ": "text", "pflichtfeld": True})
    await client.post(
        f"/api/form-schemas/{sid}/rules",
        headers=auth_headers(token),
        json={"target_key": "zustand", "effect": "require", "condition": {"==": [{"var": "zustand"}, "x"]}},
    )
    submission = await _start(client, token, vorgang, schema)
    await client.patch(
        f"/api/form-submissions/{submission['id']}",
        headers=auth_headers(token),
        json={"values": {"zustand": "gut", "_anlagen_ausgeschlossen": ["irgendeine-id"]}},
    )
    fertig = await client.post(f"/api/form-submissions/{submission['id']}/abschliessen", headers=auth_headers(token))
    assert fertig.status_code == 200, fertig.text


@pytest.mark.asyncio
async def test_endpunkt_fremder_mandant_404(client, umgebung, make_mandant, make_user):
    _, token, _, vorgang = umgebung
    schema = await _schema(client, token)
    submission = await _start(client, token, vorgang, schema)
    fremder = await make_mandant(name="Fremder")
    admin = await make_user(mandant=fremder, role="mandant_admin", password="pw-123456")
    token_fremd = await login(client, admin.email, "pw-123456")
    resp = await client.get(f"/api/form-submissions/{submission['id']}/anlagen", headers=auth_headers(token_fremd))
    assert resp.status_code == 404


async def _pdf_text(client, token, submission_id) -> tuple[str, int]:
    resp = await client.get(f"/api/form-submissions/{submission_id}/pdf", headers=auth_headers(token))
    assert resp.status_code == 200, resp.text
    assert resp.content.startswith(b"%PDF")
    leser = PdfReader(io.BytesIO(resp.content))
    return "\n".join(seite.extract_text() for seite in leser.pages), len(leser.pages)


async def _druckansicht(client, token, schema) -> None:
    await client.post(
        f"/api/form-schemas/{schema['id']}/fields", headers=auth_headers(token), json={"key": "kommentar", "feld_typ": "text", "label": {"de": "Kommentar"}}
    )
    ansicht = (
        await client.post(f"/api/form-schemas/{schema['id']}/views", headers=auth_headers(token), json={"type": "print", "name": "Ausdruck"})
    ).json()
    await client.put(
        f"/api/form-schemas/{schema['id']}/views/{ansicht['id']}/layouts",
        headers=auth_headers(token),
        json=[{"field_key": "kommentar", "x_mm": 0, "y_mm": 0}],
    )


@pytest.mark.asyncio
async def test_pdf_enthaelt_anlagen_abschnitt_live_und_mit_stand_nach_abschluss(client, umgebung):
    mandant, token, kunde, vorgang = umgebung
    await _felddefinitionen(mandant, "Ladestation", ["Ladeleistung"])
    await _anlegen(
        client, token, vorgang, bezeichnung="Wallbox Stellplatz 1", anlagentyp="Ladestation", hersteller="ABB", modell="Terra AC",
        seriennummer="SN-4711", stammdaten={"Ladeleistung": "11 kW"},
    )
    ausgeblendet = await _anlegen(client, token, vorgang, bezeichnung="Nicht im Schein")
    schema = await _schema(client, token)
    await _druckansicht(client, token, schema)
    submission = await _start(client, token, vorgang, schema)
    await client.patch(
        f"/api/form-submissions/{submission['id']}",
        headers=auth_headers(token),
        json={"values": {"kommentar": "ok", "_anlagen_ausgeschlossen": [ausgeblendet["id"]]}},
    )

    text, _ = await _pdf_text(client, token, submission["id"])
    assert "Anlagen" in text
    assert "Musterkunde" in text
    assert "Wallbox Stellplatz 1" in text
    assert "SN-4711" in text
    assert "Ladeleistung" in text and "11 kW" in text
    assert "Nicht im Schein" not in text
    assert "Stand der Anlagendaten" not in text  # offen: live, kein Stand

    await client.post(f"/api/form-submissions/{submission['id']}/abschliessen", headers=auth_headers(token))
    text, _ = await _pdf_text(client, token, submission["id"])
    assert "Wallbox Stellplatz 1" in text
    assert "Stand der Anlagendaten:" in text


@pytest.mark.asyncio
async def test_pdf_ohne_anlagen_anhaengen_oder_ohne_anlagen_hat_keinen_abschnitt(client, umgebung):
    _, token, _, vorgang = umgebung
    await _anlegen(client, token, vorgang, bezeichnung="Wallbox Geheim")
    aus = await _schema(client, token, anlagen_anhaengen=False)
    await _druckansicht(client, token, aus)
    sub = await _start(client, token, vorgang, aus)
    text, _ = await _pdf_text(client, token, sub["id"])
    assert "Wallbox Geheim" not in text

    # Alles ausgeschlossen -> kein leerer Abschnitt
    an = await _schema(client, token)
    await _druckansicht(client, token, an)
    sub2 = await _start(client, token, vorgang, an)
    anlagen = (await client.get(f"/api/form-submissions/{sub2['id']}/anlagen", headers=auth_headers(token))).json()["anlagen"]
    await client.patch(
        f"/api/form-submissions/{sub2['id']}",
        headers=auth_headers(token),
        json={"values": {"_anlagen_ausgeschlossen": [a["id"] for a in anlagen]}},
    )
    text, _ = await _pdf_text(client, token, sub2["id"])
    assert "Wallbox Geheim" not in text


@pytest.mark.asyncio
async def test_pdf_mit_vielen_anlagen_und_langen_typfeldern_bricht_um(client, umgebung):
    mandant, token, _, vorgang = umgebung
    await _felddefinitionen(mandant, "Ladestation", [f"Feld {i}" for i in range(12)])
    for i in range(25):
        await _anlegen(
            client, token, vorgang, bezeichnung=f"Wallbox Stellplatz {i} mit sehr langer Bezeichnung fuer den Umbruch", anlagentyp="Ladestation",
            hersteller="Hersteller mit langem Namen", modell="Modell", seriennummer=f"SN-{i:04d}",
            stammdaten={f"Feld {j}": "Wert " * 4 for j in range(12)},
        )
    schema = await _schema(client, token)
    await _druckansicht(client, token, schema)
    submission = await _start(client, token, vorgang, schema)
    text, seiten = await _pdf_text(client, token, submission["id"])
    assert seiten > 2
    assert "SN-0024" in text


@pytest.mark.asyncio
async def test_datum_typfeld_wird_als_deutsches_datum_ausgegeben_gespeichert_bleibt_iso(client, umgebung):
    mandant, token, _, vorgang = umgebung
    await _felddefinitionen(mandant, "Ladestation", ["Eichfrist"], feld_typ="datum")
    anlage = await _anlegen(
        client, token, vorgang, bezeichnung="Wallbox 1", anlagentyp="Ladestation", stammdaten={"Eichfrist": "2027-03-05"}
    )
    schema = await _schema(client, token)
    await _druckansicht(client, token, schema)
    submission = await _start(client, token, vorgang, schema)
    antwort = (await client.get(f"/api/form-submissions/{submission['id']}/anlagen", headers=auth_headers(token))).json()
    assert antwort["anlagen"][0]["typfelder"] == [{"label": "Eichfrist", "wert": "05.03.2027"}]
    async with system_session(grund="test") as session:
        assert (await session.get(Anlage, uuid.UUID(anlage["id"]))).stammdaten["Eichfrist"] == "2027-03-05"
    text, _ = await _pdf_text(client, token, submission["id"])
    assert "05.03.2027" in text
    assert "2027-03-05" not in text
    assert "Ausgef\u00fcllt am" in text


@pytest.mark.asyncio
async def test_pdf_typfelder_als_spalten_bis_sieben_spalten_sonst_zeile(client, umgebung):
    mandant, token, _, vorgang = umgebung
    await _felddefinitionen(mandant, "Ladestation", ["Leistung", "Zaehler", "Kabel"])
    await _felddefinitionen(mandant, "Pumpe", [f"F{i}" for i in range(1, 9)])
    await _anlegen(client, token, vorgang, bezeichnung="Wallbox 1", anlagentyp="Ladestation", stammdaten={"Leistung": "11 kW", "Zaehler": "Z-9", "Kabel": "5 m"})
    schema = await _schema(client, token)
    await _druckansicht(client, token, schema)
    submission = await _start(client, token, vorgang, schema)
    text, _ = await _pdf_text(client, token, submission["id"])
    # Spaltenkoepfe statt "Label: Wert"-Zeile
    assert "Leistung" in text and "Leistung: 11 kW" not in text

    await _anlegen(client, token, vorgang, bezeichnung="Pumpe 1", anlagentyp="Pumpe", stammdaten={"F1": "a"})
    submission2 = await _start(client, token, vorgang, schema)
    text, _ = await _pdf_text(client, token, submission2["id"])
    # 3 + 8 verschiedene Labels -> 15 Spalten selbst quer zu eng: Zeilenform
    assert "Leistung: 11 kW" in text


@pytest.mark.asyncio
async def test_anlagen_im_schein_natuerlich_sortiert(client, umgebung):
    _, token, _, vorgang = umgebung
    # Rein natuerliche Sortierung, die Haupt-Anlage (erste angelegte) hat keinen Vorrang.
    for name in ("Zentrale", "Stellplatz 10", "Stellplatz 9", "Stellplatz 2"):
        await _anlegen(client, token, vorgang, bezeichnung=name)
    schema = await _schema(client, token)
    submission = await _start(client, token, vorgang, schema)
    antwort = (await client.get(f"/api/form-submissions/{submission['id']}/anlagen", headers=auth_headers(token))).json()
    assert [a["bezeichnung"] for a in antwort["anlagen"]] == ["Stellplatz 2", "Stellplatz 9", "Stellplatz 10", "Zentrale"]


@pytest.mark.asyncio
async def test_pdf_acht_spalten_im_querformat_mit_typfeld_spalten(client, umgebung):
    mandant, token, _, vorgang = umgebung
    await _felddefinitionen(mandant, "Ladestation", ["Leistung", "Zaehler", "Kabel", "Eichfrist"])
    await _anlegen(
        client, token, vorgang, bezeichnung="Wallbox 1", anlagentyp="Ladestation",
        stammdaten={"Leistung": "11 kW", "Zaehler": "Z-9", "Kabel": "5 m", "Eichfrist": "x"},
    )
    schema = await _schema(client, token)
    await _druckansicht(client, token, schema)
    submission = await _start(client, token, vorgang, schema)
    resp = await client.get(f"/api/form-submissions/{submission['id']}/pdf", headers=auth_headers(token))
    leser = PdfReader(io.BytesIO(resp.content))
    letzte = leser.pages[-1]
    assert float(letzte.mediabox.width) > float(letzte.mediabox.height)
    text = letzte.extract_text()
    assert "Eichfrist" in text and "Leistung: 11 kW" not in text
    assert float(leser.pages[0].mediabox.width) < float(leser.pages[0].mediabox.height)


@pytest.mark.asyncio
async def test_pdf_langes_typfeld_wort_bricht_nicht_mitten_im_wort(client, umgebung):
    mandant, token, _, vorgang = umgebung
    await _felddefinitionen(mandant, "Ladestation", ["Zaehlernummer", "Leistung"])
    await _anlegen(
        client, token, vorgang, bezeichnung="Wallbox 1", anlagentyp="Ladestation", seriennummer="SN-1",
        stammdaten={"Zaehlernummer": "1EMH001234567", "Leistung": "11 kW"},
    )
    schema = await _schema(client, token)
    await _druckansicht(client, token, schema)
    submission = await _start(client, token, vorgang, schema)
    text, _ = await _pdf_text(client, token, submission["id"])
    assert "1EMH001234567" in text
