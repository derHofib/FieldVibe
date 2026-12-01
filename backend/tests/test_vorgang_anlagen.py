"""Anlagen im Vorgang: Zuordnen/Entfernen mit Haupt-Anlage-Regel, direktes Anlegen (POST .../anlagen/neu),
Bearbeiten (PATCH) und die Anlagen-Karte am Auftrag."""
import uuid

import pytest
import pytest_asyncio
from sqlalchemy import select

from app.db.session import system_session
from app.models.anlage import Anlage
from app.models.standort import Standort
from app.models.vorgang import Vorgang
from app.models.vorgang_event import VorgangEvent
from tests.conftest import auth_headers, login
from tests.mcp_helfer import PASSWORT, custom_nutzer


@pytest_asyncio.fixture
async def make_standort():
    async def _make(*, mandant, kunde, bezeichnung="Tiefgarage", adresse=None, aktiv=True) -> Standort:
        async with system_session(grund="test") as session:
            standort = Standort(
                mandant_id=mandant.id,
                kunde_id=kunde.id,
                bezeichnung=bezeichnung,
                adresse=adresse if adresse is not None else {"strasse": "Garagenweg 3", "plz": "10115", "ort": "Berlin"},
                aktiv=aktiv,
            )
            session.add(standort)
            await session.flush()
            await session.refresh(standort)
            return standort

    return _make


async def _admin_token(client, make_user, mandant) -> str:
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    return await login(client, admin.email, "pw-123456")


async def _vorgang(vorgang_id) -> Vorgang:
    async with system_session(grund="test") as session:
        return await session.get(Vorgang, vorgang_id)


@pytest.mark.asyncio
async def test_liste_ist_nach_bezeichnung_sortiert_haupt_nur_kennzeichen(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    kunde = await make_kunde(mandant=mandant)
    haupt = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Zentrale")
    weitere = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Anbau")
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde, anlage_id=haupt.id)
    resp = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen", headers=auth_headers(token), json={"anlage_ids": [str(weitere.id)]}
    )
    assert resp.status_code == 201
    # POST liefert die volle Liste wie GET
    assert [(a["bezeichnung"], a["ist_haupt"]) for a in resp.json()] == [("Anbau", False), ("Zentrale", True)]

    liste = (await client.get(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=auth_headers(token))).json()
    assert [a["bezeichnung"] for a in liste] == ["Anbau", "Zentrale"]
    assert [a["erstellt_in_vorgang"] for a in liste] == [False, False]
    assert all(a["erstellt_in_vorgang_id"] is None for a in liste)


@pytest.mark.asyncio
async def test_zuordnen_ohne_haupt_anlage_macht_erste_zur_haupt_anlage(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    kunde = await make_kunde(mandant=mandant)
    erste = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="B-Anlage")
    zweite = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="A-Anlage")
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)

    resp = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen",
        headers=auth_headers(token),
        json={"anlage_ids": [str(erste.id), str(zweite.id)]},
    )
    assert resp.status_code == 201
    assert [(a["bezeichnung"], a["ist_haupt"]) for a in resp.json()] == [("A-Anlage", False), ("B-Anlage", True)]
    assert (await _vorgang(vorgang.id)).anlage_id == erste.id


@pytest.mark.asyncio
async def test_liste_natuerlich_sortiert_ohne_haupt_vorrang(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    kunde = await make_kunde(mandant=mandant)
    haupt = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Zentrale")
    ids = []
    for name in ("Stellplatz 10", "Stellplatz 9", "stellplatz 2", "Stellplatz 1"):
        ids.append(str((await make_anlage(mandant=mandant, kunde=kunde, bezeichnung=name)).id))
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde, anlage_id=haupt.id)
    await client.post(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=auth_headers(token), json={"anlage_ids": ids})
    liste = (await client.get(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=auth_headers(token))).json()
    assert [a["bezeichnung"] for a in liste] == ["Stellplatz 1", "stellplatz 2", "Stellplatz 9", "Stellplatz 10", "Zentrale"]


@pytest.mark.asyncio
async def test_haupt_anlage_entfernen_laesst_alphabetisch_erste_weitere_nachruecken(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    kunde = await make_kunde(mandant=mandant)
    haupt = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Haupt")
    a_zwei = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Zeta")
    a_eins = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Alpha")
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde, anlage_id=haupt.id)
    await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen",
        headers=auth_headers(token),
        json={"anlage_ids": [str(a_zwei.id), str(a_eins.id)]},
    )

    resp = await client.delete(f"/api/vorgaenge/{vorgang.id}/anlagen/{haupt.id}", headers=auth_headers(token))
    assert resp.status_code == 204
    liste = (await client.get(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=auth_headers(token))).json()
    assert [(a["bezeichnung"], a["ist_haupt"]) for a in liste] == [("Alpha", True), ("Zeta", False)]
    assert (await _vorgang(vorgang.id)).anlage_id == a_eins.id
    # Die entfernte Anlage selbst bleibt bestehen.
    async with system_session(grund="test") as session:
        assert (await session.get(Anlage, haupt.id)).geloescht_am is None

    # Letzte Anlage entfernen -> keine Haupt-Anlage mehr.
    for anlage in (a_eins, a_zwei):
        assert (
            await client.delete(f"/api/vorgaenge/{vorgang.id}/anlagen/{anlage.id}", headers=auth_headers(token))
        ).status_code == 204
    assert (await _vorgang(vorgang.id)).anlage_id is None
    assert (await client.get(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=auth_headers(token))).json() == []


@pytest.mark.asyncio
async def test_unbekannte_anlage_entfernen_ist_404(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    resp = await client.delete(f"/api/vorgaenge/{vorgang.id}/anlagen/{uuid.uuid4()}", headers=auth_headers(token))
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_anlegen_im_vorgang_uebernimmt_kunde_standort_adresse(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_standort
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    kunde = await make_kunde(mandant=mandant, adresse={"strasse": "Kundenstr. 1", "ort": "Hamburg"})
    standort = await make_standort(mandant=mandant, kunde=kunde)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde, standort_id=standort.id)

    resp = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu",
        headers=auth_headers(token),
        json={
            "bezeichnung": "Wallbox Stellplatz 1",
            "anlagentyp": "Ladestation",
            "hersteller": "ABB",
            "modell": "Terra AC",
            "seriennummer": "SN-1",
            "stammdaten": {"Ladeleistung": "11"},
        },
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["kunde_id"] == str(kunde.id)
    assert body["standort_id"] == str(standort.id)
    assert body["adresse"]["strasse"] == "Garagenweg 3"
    assert body["objekttyp"] == "kundenanlage"
    assert body["aktiv"] is True
    assert body["erstellt_in_vorgang_id"] == str(vorgang.id)
    assert body["erstellt_in_vorgang"] is True
    assert body["ist_haupt"] is True
    assert body["stammdaten"] == {"Ladeleistung": "11"}
    assert (await _vorgang(vorgang.id)).anlage_id == uuid.UUID(body["id"])

    # Verlauf-Event am Vorgang
    async with system_session(grund="test") as session:
        events = (
            await session.execute(
                select(VorgangEvent).where(VorgangEvent.vorgang_id == vorgang.id, VorgangEvent.event_type == "anlage_angelegt")
            )
        ).scalars().all()
    assert len(events) == 1
    assert events[0].payload["anlage_id"] == body["id"]
    assert events[0].payload["bezeichnung"] == "Wallbox Stellplatz 1"
    assert events[0].payload["anlagentyp"] == "Ladestation"
    verlauf = await client.get(f"/api/vorgaenge/{vorgang.id}/events", headers=auth_headers(token))
    assert "anlage_angelegt" in [e["event_type"] for e in verlauf.json()]


@pytest.mark.asyncio
async def test_adresse_faellt_auf_vorgang_dann_kunde_zurueck(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    kunde = await make_kunde(mandant=mandant, adresse={"strasse": "Kundenstr. 1", "ort": "Hamburg"})
    ohne_adresse = await make_vorgang(mandant=mandant, kunde=kunde)
    mit_adresse = await make_vorgang(mandant=mandant, kunde=kunde, adresse={"strasse": "Baustelle 7", "ort": "Kiel"})

    a = await client.post(
        f"/api/vorgaenge/{ohne_adresse.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "X"}
    )
    b = await client.post(
        f"/api/vorgaenge/{mit_adresse.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "Y"}
    )
    assert a.json()["adresse"]["strasse"] == "Kundenstr. 1"
    assert b.json()["adresse"]["strasse"] == "Baustelle 7"


@pytest.mark.asyncio
async def test_zweite_neue_anlage_wird_weitere_anlage_haupt_bleibt(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    erste = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "Wallbox 1"}
    )
    zweite = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "Wallbox 2"}
    )
    assert erste.json()["ist_haupt"] is True
    assert zweite.json()["ist_haupt"] is False
    liste = (await client.get(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=auth_headers(token))).json()
    assert [(a["bezeichnung"], a["ist_haupt"], a["erstellt_in_vorgang"]) for a in liste] == [
        ("Wallbox 1", True, True),
        ("Wallbox 2", False, True),
    ]


@pytest.mark.asyncio
async def test_anlegen_ist_idempotent_mit_client_id(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    client_id = str(uuid.uuid4())
    payload = {"id": client_id, "bezeichnung": "Offline-Wallbox"}

    erste = await client.post(f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json=payload)
    assert erste.status_code == 201
    assert erste.json()["id"] == client_id
    zweite = await client.post(f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json=payload)
    assert zweite.status_code == 200
    assert zweite.json()["id"] == client_id
    liste = (await client.get(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=auth_headers(token))).json()
    assert len(liste) == 1

    # Dieselbe ID in einem anderen Vorgang gehoert nicht dazu -> 409
    anderer = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    fremd = await client.post(f"/api/vorgaenge/{anderer.id}/anlagen/neu", headers=auth_headers(token), json=payload)
    assert fremd.status_code == 409


@pytest.mark.asyncio
async def test_wiederholung_nach_abschluss_liefert_dieselbe_anlage(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    client_id = str(uuid.uuid4())
    payload = {"id": client_id, "bezeichnung": "Offline-Wallbox"}
    await client.post(f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json=payload)
    async with system_session(grund="test") as session:
        (await session.get(Vorgang, vorgang.id)).status = "abgeschlossen"

    wieder = await client.post(f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json=payload)
    assert wieder.status_code == 200
    assert wieder.json()["id"] == client_id


@pytest.mark.asyncio
async def test_standort_nur_wenn_vorgang_keinen_hat_und_am_vorgang_setzbar(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_standort
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    kunde = await make_kunde(mandant=mandant)
    standort = await make_standort(mandant=mandant, kunde=kunde, bezeichnung="Halle 1")
    anderer = await make_standort(mandant=mandant, kunde=kunde, bezeichnung="Halle 2")
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)

    # Ohne Haken: Anlage bekommt den Standort, der Vorgang nicht.
    ohne = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu",
        headers=auth_headers(token),
        json={"bezeichnung": "A", "standort_id": str(standort.id)},
    )
    assert ohne.status_code == 201
    assert ohne.json()["standort_id"] == str(standort.id)
    assert (await _vorgang(vorgang.id)).standort_id is None

    # Mit Haken: der Standort wandert an den Vorgang.
    mit = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu",
        headers=auth_headers(token),
        json={"bezeichnung": "B", "standort_id": str(standort.id), "standort_am_vorgang_setzen": True},
    )
    assert mit.status_code == 201
    assert (await _vorgang(vorgang.id)).standort_id == standort.id

    # Jetzt hat der Vorgang einen Standort: ein anderer ist nicht mehr erlaubt, derselbe schon.
    falsch = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu",
        headers=auth_headers(token),
        json={"bezeichnung": "C", "standort_id": str(anderer.id)},
    )
    assert falsch.status_code == 400
    gleich = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu",
        headers=auth_headers(token),
        json={"bezeichnung": "D", "standort_id": str(standort.id)},
    )
    assert gleich.status_code == 201
    # Ohne Angabe uebernimmt die Anlage den Standort des Vorgangs.
    ohne_angabe = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "E"}
    )
    assert ohne_angabe.json()["standort_id"] == str(standort.id)


@pytest.mark.asyncio
async def test_standort_eines_anderen_kunden_wird_abgelehnt(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_standort
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    kunde = await make_kunde(mandant=mandant)
    fremd = await make_standort(mandant=mandant, kunde=await make_kunde(mandant=mandant, name="Anderer"))
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)
    resp = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu",
        headers=auth_headers(token),
        json={"bezeichnung": "A", "standort_id": str(fremd.id)},
    )
    assert resp.status_code == 400
    ohne_id = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu",
        headers=auth_headers(token),
        json={"bezeichnung": "A", "standort_am_vorgang_setzen": True},
    )
    assert ohne_id.status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize("status_wert", ["abgeschlossen", "abgerechnet", "storniert"])
async def test_anlegen_im_abgeschlossenen_vorgang_ist_409(
    client, make_mandant, make_user, make_kunde, make_vorgang, status_wert
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant), status=status_wert)
    resp = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "A"}
    )
    assert resp.status_code == 409
    assert resp.json()["detail"] == "Vorgang ist abgeschlossen"


@pytest.mark.asyncio
async def test_bezeichnung_ist_pflicht_und_darf_nicht_leer_sein(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    for body in ({}, {"bezeichnung": ""}, {"bezeichnung": "   "}):
        resp = await client.post(f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json=body)
        assert resp.status_code == 422


@pytest.mark.asyncio
async def test_doppelter_qr_code_ist_409(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    erste = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu",
        headers=auth_headers(token),
        json={"bezeichnung": "A", "qr_code": "QR-1"},
    )
    assert erste.status_code == 201
    zweite = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu",
        headers=auth_headers(token),
        json={"bezeichnung": "B", "qr_code": "QR-1"},
    )
    assert zweite.status_code == 409


@pytest.mark.asyncio
async def test_nutzer_mit_vorgaenge_bearbeiten_ohne_kunden_erstellen_darf_anlegen(
    client, make_mandant, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    techniker = await custom_nutzer(mandant, "Techniker", {"vorgaenge": ("sehen", "bearbeiten")})
    token = await login(client, techniker.email, PASSWORT)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))

    # Die klassische Anlagen-Route bleibt ihm verwehrt ...
    klassisch = await client.post(
        "/api/anlagen",
        headers=auth_headers(token),
        json={"kunde_id": str(vorgang.kunde_id), "bezeichnung": "Direkt"},
    )
    assert klassisch.status_code == 403
    # ... im Vorgang darf er anlegen.
    resp = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "Wallbox"}
    )
    assert resp.status_code == 201


@pytest.mark.asyncio
async def test_ohne_vorgaenge_bearbeiten_ist_anlegen_403(client, make_mandant, make_kunde, make_vorgang):
    mandant = await make_mandant()
    leser = await custom_nutzer(mandant, "Leser", {"vorgaenge": ("sehen",)})
    token = await login(client, leser.email, PASSWORT)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    resp = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "A"}
    )
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_fremder_mandant_sieht_vorgang_nicht_404(client, make_mandant, make_user, make_kunde, make_vorgang):
    eigener = await make_mandant(name="Eigener")
    fremder = await make_mandant(name="Fremder")
    vorgang = await make_vorgang(mandant=fremder, kunde=await make_kunde(mandant=fremder))
    token = await _admin_token(client, make_user, eigener)
    neu = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "A"}
    )
    assert neu.status_code == 404
    assert (await client.get(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=auth_headers(token))).status_code == 404
    # Eine fremde Anlage laesst sich weder per ID-Wiederholung "adoptieren" noch aendern.
    async with system_session(grund="test") as session:
        fremde_anlage = Anlage(
            mandant_id=fremder.id, kunde_id=vorgang.kunde_id, bezeichnung="Fremd", adresse={}, erstellt_in_vorgang_id=vorgang.id
        )
        session.add(fremde_anlage)
        await session.flush()
        fremde_id = fremde_anlage.id
    eigener_vorgang = await make_vorgang(mandant=eigener, kunde=await make_kunde(mandant=eigener))
    kollision = await client.post(
        f"/api/vorgaenge/{eigener_vorgang.id}/anlagen/neu",
        headers=auth_headers(token),
        json={"id": str(fremde_id), "bezeichnung": "Kollision"},
    )
    assert kollision.status_code == 409
    patch = await client.patch(
        f"/api/vorgaenge/{vorgang.id}/anlagen/{fremde_id}", headers=auth_headers(token), json={"notiz": "x"}
    )
    assert patch.status_code == 404


@pytest.mark.asyncio
async def test_patch_im_vorgang_angelegte_anlage_mit_vorgaenge_bearbeiten(
    client, make_mandant, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    techniker = await custom_nutzer(mandant, "Techniker", {"vorgaenge": ("sehen", "bearbeiten")})
    token = await login(client, techniker.email, PASSWORT)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    angelegt = (
        await client.post(
            f"/api/vorgaenge/{vorgang.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "Wallbox"}
        )
    ).json()

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}/anlagen/{angelegt['id']}",
        headers=auth_headers(token),
        json={"seriennummer": "SN-NACH", "stammdaten": {"Ladeleistung": "22"}},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["seriennummer"] == "SN-NACH"
    assert resp.json()["stammdaten"] == {"Ladeleistung": "22"}
    assert resp.json()["ist_haupt"] is True

    # Nach Abschluss des Vorgangs reicht vorgaenge.bearbeiten nicht mehr.
    async with system_session(grund="test") as session:
        (await session.get(Vorgang, vorgang.id)).status = "abgeschlossen"
    gesperrt = await client.patch(
        f"/api/vorgaenge/{vorgang.id}/anlagen/{angelegt['id']}", headers=auth_headers(token), json={"notiz": "x"}
    )
    assert gesperrt.status_code == 403


@pytest.mark.asyncio
async def test_patch_bestandsanlage_braucht_kunden_bearbeiten(
    client, make_mandant, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    kunde = await make_kunde(mandant=mandant)
    bestand = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Bestand")
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde, anlage_id=bestand.id)
    techniker = await custom_nutzer(mandant, "Techniker", {"vorgaenge": ("sehen", "bearbeiten")})
    buero = await custom_nutzer(mandant, "Buero", {"vorgaenge": ("sehen", "bearbeiten"), "kunden": ("sehen", "bearbeiten")})

    token_t = await login(client, techniker.email, PASSWORT)
    verboten = await client.patch(
        f"/api/vorgaenge/{vorgang.id}/anlagen/{bestand.id}", headers=auth_headers(token_t), json={"seriennummer": "X"}
    )
    assert verboten.status_code == 403

    token_b = await login(client, buero.email, PASSWORT)
    erlaubt = await client.patch(
        f"/api/vorgaenge/{vorgang.id}/anlagen/{bestand.id}", headers=auth_headers(token_b), json={"seriennummer": "X"}
    )
    assert erlaubt.status_code == 200
    assert erlaubt.json()["seriennummer"] == "X"


@pytest.mark.asyncio
async def test_patch_anlage_die_nicht_am_vorgang_haengt_ist_404(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    kunde = await make_kunde(mandant=mandant)
    nicht_zugeordnet = await make_anlage(mandant=mandant, kunde=kunde)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)
    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}/anlagen/{nicht_zugeordnet.id}", headers=auth_headers(token), json={"notiz": "x"}
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_auftrag_anlagen_dedupliziert_mit_vorgaengen(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    token = await _admin_token(client, make_user, mandant)
    kunde = await make_kunde(mandant=mandant)
    auftrag = (
        await client.post(
            "/api/auftraege", headers=auth_headers(token), json={"titel": "Wallboxen", "kunde_id": str(kunde.id)}
        )
    ).json()
    gemeinsam = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Zaehlerschrank")
    v1 = await make_vorgang(mandant=mandant, kunde=kunde, titel="Montage", vorgangsnummer="V-A1", auftrag_id=uuid.UUID(auftrag["id"]), anlage_id=gemeinsam.id)
    v2 = await make_vorgang(mandant=mandant, kunde=kunde, titel="Pruefung", vorgangsnummer="V-A2", auftrag_id=uuid.UUID(auftrag["id"]))
    ohne_auftrag = await make_vorgang(mandant=mandant, kunde=kunde, vorgangsnummer="V-X")
    await client.post(f"/api/vorgaenge/{v2.id}/anlagen", headers=auth_headers(token), json={"anlage_ids": [str(gemeinsam.id)]})
    neu = await client.post(f"/api/vorgaenge/{v1.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "Wallbox 1"})
    assert neu.status_code == 201
    await client.post(f"/api/vorgaenge/{ohne_auftrag.id}/anlagen/neu", headers=auth_headers(token), json={"bezeichnung": "Nicht dabei"})

    resp = await client.get(f"/api/auftraege/{auftrag['id']}/anlagen", headers=auth_headers(token))
    assert resp.status_code == 200
    liste = resp.json()
    assert [a["bezeichnung"] for a in liste] == ["Wallbox 1", "Zaehlerschrank"]
    wallbox, schrank = liste
    assert [v["vorgangsnummer"] for v in wallbox["vorgaenge"]] == ["V-A1"]
    assert wallbox["erstellt_in_vorgang_id"] == str(v1.id)
    assert sorted(v["vorgangsnummer"] for v in schrank["vorgaenge"]) == ["V-A1", "V-A2"]
    assert set(wallbox["vorgaenge"][0]) == {"id", "vorgangsnummer", "titel"}


@pytest.mark.asyncio
async def test_auftrag_anlagen_fremder_mandant_404(client, make_mandant, make_user, make_kunde):
    eigener = await make_mandant(name="Eigener")
    fremder = await make_mandant(name="Fremder")
    token_fremd = await _admin_token(client, make_user, fremder)
    auftrag = (await client.post("/api/auftraege", headers=auth_headers(token_fremd), json={"titel": "X"})).json()
    token = await _admin_token(client, make_user, eigener)
    assert (await client.get(f"/api/auftraege/{auftrag['id']}/anlagen", headers=auth_headers(token))).status_code == 404
