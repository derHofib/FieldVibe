import uuid

import pytest

from tests.conftest import auth_headers, login


@pytest.mark.asyncio
async def test_techniker_can_create_vorgang(
    client, make_mandant, make_user, make_kunde, make_kunde_zuweisung
):
    mandant = await make_mandant()
    techniker = await make_user(mandant=mandant, role="techniker", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    await make_kunde_zuweisung(mandant=mandant, kunde=kunde, techniker=techniker)
    token = await login(client, techniker.email, "pw-123456")

    resp = await client.post(
        "/api/vorgaenge",
        headers=auth_headers(token),
        json={
            "kunde_id": str(kunde.id),
            "titel": "Sicherung ausgelöst",
            "abrechnungsart": "aufwand",
            "leistungstyp": "stoerung",
        },
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["vorgangsnummer"] == "V-00001"
    assert body["status"] == "neu"

    # Anlegen erzeugt automatisch ein System-Event im Chat.
    events = await client.get(
        f"/api/vorgaenge/{body['id']}/events", headers=auth_headers(token)
    )
    assert events.status_code == 200
    assert len(events.json()) == 1
    assert events.json()[0]["is_system"] is True


@pytest.mark.asyncio
async def test_vorgang_adresse_optional_beim_anlegen_und_bearbeitbar(
    client, make_mandant, make_user, make_kunde, make_kunde_zuweisung
):
    mandant = await make_mandant()
    techniker = await make_user(mandant=mandant, role="techniker", password="pw-123456")
    disponent = await make_user(mandant=mandant, role="disponent", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    await make_kunde_zuweisung(mandant=mandant, kunde=kunde, techniker=techniker)
    techniker_token = await login(client, techniker.email, "pw-123456")
    disponent_token = await login(client, disponent.email, "pw-123456")

    # Ohne Adresse anlegen ("nicht Pflicht") funktioniert weiterhin.
    resp = await client.post(
        "/api/vorgaenge",
        headers=auth_headers(techniker_token),
        json={
            "kunde_id": str(kunde.id),
            "titel": "Wartung ohne Standort",
            "abrechnungsart": "aufwand",
            "leistungstyp": "wartung",
        },
    )
    assert resp.status_code == 201
    assert resp.json()["adresse"] is None

    # Mit Adresse anlegen, fuer einen einmaligen Auftrag ohne Standort.
    resp = await client.post(
        "/api/vorgaenge",
        headers=auth_headers(techniker_token),
        json={
            "kunde_id": str(kunde.id),
            "titel": "Einmaliger Auftrag",
            "abrechnungsart": "aufwand",
            "leistungstyp": "stoerung",
            "adresse": {"strasse": "Musterweg 1", "plz": "12345", "ort": "Musterstadt"},
        },
    )
    assert resp.status_code == 201
    vorgang_id = resp.json()["id"]
    assert resp.json()["adresse"] == {
        "strasse": "Musterweg 1",
        "plz": "12345",
        "ort": "Musterstadt",
    }

    # Nachtraeglich per PATCH aendern.
    resp = await client.patch(
        f"/api/vorgaenge/{vorgang_id}",
        headers=auth_headers(disponent_token),
        json={"adresse": {"strasse": "Andere Str. 2", "plz": "54321", "ort": "Anderswo"}},
    )
    assert resp.status_code == 200
    assert resp.json()["adresse"] == {
        "strasse": "Andere Str. 2",
        "plz": "54321",
        "ort": "Anderswo",
    }


@pytest.mark.asyncio
async def test_create_vorgang_mit_client_uuid_ist_idempotent(
    client, make_mandant, make_user, make_kunde, make_kunde_zuweisung
):
    """Simuliert einen Offline-Outbox-Sync-Retry: derselbe client_uuid darf
    nie einen zweiten Vorgang anlegen, egal wie oft der Request wiederholt
    wird (z.B. weil die App zwischen Senden und Antwort beendet wurde)."""
    mandant = await make_mandant()
    techniker = await make_user(mandant=mandant, role="techniker", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    await make_kunde_zuweisung(mandant=mandant, kunde=kunde, techniker=techniker)
    token = await login(client, techniker.email, "pw-123456")
    client_uuid = str(uuid.uuid4())

    payload = {
        "kunde_id": str(kunde.id),
        "titel": "Offline angelegt",
        "abrechnungsart": "aufwand",
        "leistungstyp": "stoerung",
        "client_uuid": client_uuid,
    }

    first = await client.post("/api/vorgaenge", headers=auth_headers(token), json=payload)
    assert first.status_code == 201
    vorgang_id = first.json()["id"]

    retry = await client.post("/api/vorgaenge", headers=auth_headers(token), json=payload)
    assert retry.status_code == 200
    assert retry.json()["id"] == vorgang_id

    list_resp = await client.get("/api/vorgaenge", headers=auth_headers(token))
    assert len([v for v in list_resp.json() if v["id"] == vorgang_id]) == 1


@pytest.mark.asyncio
async def test_abrechnungsart_und_leistungstyp_sind_unabhaengig(
    client, make_mandant, make_user, make_kunde
):
    """Jede Kombination aus abrechnungsart x leistungstyp muss zulässig sein."""
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.post(
        "/api/vorgaenge",
        headers=auth_headers(token),
        json={
            "kunde_id": str(kunde.id),
            "titel": "DGUV-Prüfung im Gewährleistungsfall",
            "abrechnungsart": "gewaehrleistung",
            "leistungstyp": "pruefung",
        },
    )
    assert resp.status_code == 201


@pytest.mark.asyncio
async def test_anlage_muss_zum_kunden_gehoeren(
    client, make_mandant, make_user, make_kunde, make_anlage
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde1 = await make_kunde(mandant=mandant, name="Kunde 1")
    kunde2 = await make_kunde(mandant=mandant, name="Kunde 2")
    anlage_von_kunde1 = await make_anlage(mandant=mandant, kunde=kunde1)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.post(
        "/api/vorgaenge",
        headers=auth_headers(token),
        json={
            "kunde_id": str(kunde2.id),
            "anlage_id": str(anlage_von_kunde1.id),
            "titel": "Inkonsistent",
            "abrechnungsart": "aufwand",
            "leistungstyp": "stoerung",
        },
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_vertrag_muss_zum_kunden_gehoeren(
    client, make_mandant, make_user, make_kunde, make_vertrag
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde1 = await make_kunde(mandant=mandant, name="Kunde 1")
    kunde2 = await make_kunde(mandant=mandant, name="Kunde 2")
    vertrag_von_kunde1 = await make_vertrag(mandant=mandant, kunde=kunde1)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.post(
        "/api/vorgaenge",
        headers=auth_headers(token),
        json={
            "kunde_id": str(kunde2.id),
            "vertrag_id": str(vertrag_von_kunde1.id),
            "titel": "Inkonsistent",
            "abrechnungsart": "aufwand",
            "leistungstyp": "stoerung",
        },
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_vorgang_update_lehnt_vertrag_fremden_kunden_ab(
    client, make_mandant, make_user, make_kunde, make_vertrag, make_vorgang
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant, name="Vorgangskunde")
    fremder_kunde = await make_kunde(mandant=mandant, name="Fremder Kunde")
    fremder_vertrag = await make_vertrag(mandant=mandant, kunde=fremder_kunde)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"vertrag_id": str(fremder_vertrag.id)},
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_vorgang_kundenwechsel_entfernt_nicht_mehr_passenden_vertrag(
    client, make_mandant, make_user, make_kunde, make_vertrag, make_vorgang
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant, name="Alter Kunde")
    anderer_kunde = await make_kunde(mandant=mandant, name="Neuer Kunde")
    vertrag = await make_vertrag(mandant=mandant, kunde=kunde)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde, vertrag_id=vertrag.id)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"kunde_id": str(anderer_kunde.id)},
    )
    assert resp.status_code == 200
    assert resp.json()["vertrag_id"] is None


@pytest.mark.asyncio
async def test_status_change_erzeugt_event_und_setzt_abgeschlossen_am(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"status": "abgeschlossen"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "abgeschlossen"
    assert body["abgeschlossen_am"] is not None

    events = await client.get(
        f"/api/vorgaenge/{vorgang.id}/events", headers=auth_headers(token)
    )
    status_events = [e for e in events.json() if e["event_type"] == "status_change"]
    assert len(status_events) == 1
    assert status_events[0]["payload"] == {"von": "neu", "nach": "abgeschlossen"}


@pytest.mark.asyncio
async def test_status_abgerechnet_kann_nicht_per_patch_gesetzt_werden(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"status": "abgerechnet"},
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_abgeschlossener_vorgang_kann_nicht_mehr_geaendert_werden(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)
    token = await login(client, admin.email, "pw-123456")

    await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"status": "abgeschlossen"},
    )

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"titel": "Nachtraeglich geaendert"},
    )
    assert resp.status_code == 409


@pytest.mark.asyncio
async def test_feed_sortiert_nach_last_activity_at(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    older = await make_vorgang(mandant=mandant, kunde=kunde, titel="Älter")
    newer = await make_vorgang(mandant=mandant, kunde=kunde, titel="Neuer")
    token = await login(client, admin.email, "pw-123456")

    # Ein neues Event auf "older" muss last_activity_at anheben und es an
    # die Spitze des Feeds befördern (DB-Trigger, siehe Migration 0002).
    await client.post(
        f"/api/vorgaenge/{older.id}/events",
        headers=auth_headers(token),
        json={"event_type": "kommentar", "body": "Rückruf nötig"},
    )

    resp = await client.get("/api/vorgaenge", headers=auth_headers(token))
    ids_in_order = [v["id"] for v in resp.json()]
    assert ids_in_order.index(str(older.id)) < ids_in_order.index(str(newer.id))


@pytest.mark.asyncio
async def test_vorgang_filter_by_status_and_leistungstyp(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    await make_vorgang(mandant=mandant, kunde=kunde, leistungstyp="pruefung", status="geplant")
    await make_vorgang(mandant=mandant, kunde=kunde, leistungstyp="stoerung", status="neu")
    token = await login(client, admin.email, "pw-123456")

    resp = await client.get(
        "/api/vorgaenge",
        headers=auth_headers(token),
        params={"leistungstyp": "pruefung"},
    )
    assert resp.status_code == 200
    assert all(v["leistungstyp"] == "pruefung" for v in resp.json())


@pytest.mark.asyncio
async def test_vorgang_kann_an_anderen_kunden_gebunden_werden(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde1 = await make_kunde(mandant=mandant, name="Kunde 1")
    kunde2 = await make_kunde(mandant=mandant, name="Kunde 2")
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde1)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"kunde_id": str(kunde2.id)},
    )
    assert resp.status_code == 200
    assert resp.json()["kunde_id"] == str(kunde2.id)

    # Der Vorgang taucht danach nur noch bei Kunde 2 auf, nicht mehr bei Kunde 1.
    profil1 = await client.get(f"/api/kunden/{kunde1.id}/profil", headers=auth_headers(token))
    assert profil1.json()["vorgaenge"] == []
    profil2 = await client.get(f"/api/kunden/{kunde2.id}/profil", headers=auth_headers(token))
    assert [v["id"] for v in profil2.json()["vorgaenge"]] == [str(vorgang.id)]

    events_resp = await client.get(
        f"/api/vorgaenge/{vorgang.id}/events", headers=auth_headers(token)
    )
    kunde_events = [e for e in events_resp.json() if "Kunde geändert" in (e["body"] or "")]
    assert len(kunde_events) == 1


@pytest.mark.asyncio
async def test_vorgang_kann_an_anlage_fixiert_werden(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    anlage = await make_anlage(mandant=mandant, kunde=kunde)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"anlage_id": str(anlage.id)},
    )
    assert resp.status_code == 200
    assert resp.json()["anlage_id"] == str(anlage.id)

    profil = await client.get(f"/api/anlagen/{anlage.id}/profil", headers=auth_headers(token))
    assert [v["id"] for v in profil.json()["vorgaenge"]] == [str(vorgang.id)]


@pytest.mark.asyncio
async def test_kundenwechsel_entfernt_nicht_mehr_passende_anlage(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde1 = await make_kunde(mandant=mandant, name="Kunde 1")
    kunde2 = await make_kunde(mandant=mandant, name="Kunde 2")
    anlage_von_kunde1 = await make_anlage(mandant=mandant, kunde=kunde1)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde1, anlage_id=anlage_von_kunde1.id)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"kunde_id": str(kunde2.id)},
    )
    assert resp.status_code == 200
    assert resp.json()["kunde_id"] == str(kunde2.id)
    assert resp.json()["anlage_id"] is None


@pytest.mark.asyncio
async def test_kunde_und_anlage_gemeinsam_wechseln(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde1 = await make_kunde(mandant=mandant, name="Kunde 1")
    kunde2 = await make_kunde(mandant=mandant, name="Kunde 2")
    anlage_von_kunde2 = await make_anlage(mandant=mandant, kunde=kunde2)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde1)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"kunde_id": str(kunde2.id), "anlage_id": str(anlage_von_kunde2.id)},
    )
    assert resp.status_code == 200
    assert resp.json()["kunde_id"] == str(kunde2.id)
    assert resp.json()["anlage_id"] == str(anlage_von_kunde2.id)


@pytest.mark.asyncio
async def test_neue_anlage_muss_zum_neuen_kunden_gehoeren(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde1 = await make_kunde(mandant=mandant, name="Kunde 1")
    kunde2 = await make_kunde(mandant=mandant, name="Kunde 2")
    anlage_von_kunde1 = await make_anlage(mandant=mandant, kunde=kunde1)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde1)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"kunde_id": str(kunde2.id), "anlage_id": str(anlage_von_kunde1.id)},
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_techniker_kann_vorgang_nicht_zu_nicht_zugewiesenem_kunden_binden(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_kunde_zuweisung
):
    mandant = await make_mandant()
    techniker = await make_user(mandant=mandant, role="techniker", password="pw-123456")
    kunde_eigen = await make_kunde(mandant=mandant, name="Eigener Kunde")
    kunde_fremd = await make_kunde(mandant=mandant, name="Fremder Kunde")
    await make_kunde_zuweisung(mandant=mandant, kunde=kunde_eigen, techniker=techniker)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde_eigen)
    token = await login(client, techniker.email, "pw-123456")

    resp = await client.patch(
        f"/api/vorgaenge/{vorgang.id}",
        headers=auth_headers(token),
        json={"kunde_id": str(kunde_fremd.id)},
    )
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_vorgang_kann_mit_weiteren_anlagen_angelegt_werden(
    client, make_mandant, make_user, make_kunde, make_anlage
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    haupt_anlage = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Hauptverteilung")
    weitere_1 = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Unterverteilung 1")
    weitere_2 = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Unterverteilung 2")
    token = await login(client, admin.email, "pw-123456")

    resp = await client.post(
        "/api/vorgaenge",
        headers=auth_headers(token),
        json={
            "kunde_id": str(kunde.id),
            "anlage_id": str(haupt_anlage.id),
            "titel": "Wartung am Standort",
            "abrechnungsart": "aufwand",
            "leistungstyp": "wartung",
            "weitere_anlage_ids": [str(weitere_1.id), str(weitere_2.id), str(haupt_anlage.id)],
        },
    )
    assert resp.status_code == 201
    vorgang_id = resp.json()["id"]

    anlagen_resp = await client.get(
        f"/api/vorgaenge/{vorgang_id}/anlagen", headers=auth_headers(token)
    )
    assert anlagen_resp.status_code == 200
    liste = anlagen_resp.json()
    # Haupt-Anlage zuerst, nicht dubliziert, obwohl sie auch in weitere_anlage_ids stand; danach die weiteren
    # nach Bezeichnung.
    assert [a["bezeichnung"] for a in liste] == ["Hauptverteilung", "Unterverteilung 1", "Unterverteilung 2"]
    assert [a["ist_haupt"] for a in liste] == [True, False, False]


@pytest.mark.asyncio
async def test_weitere_anlage_muss_zum_kunden_gehoeren(
    client, make_mandant, make_user, make_kunde, make_anlage
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde1 = await make_kunde(mandant=mandant, name="Kunde 1")
    kunde2 = await make_kunde(mandant=mandant, name="Kunde 2")
    anlage_fremd = await make_anlage(mandant=mandant, kunde=kunde2)
    token = await login(client, admin.email, "pw-123456")

    resp = await client.post(
        "/api/vorgaenge",
        headers=auth_headers(token),
        json={
            "kunde_id": str(kunde1.id),
            "titel": "Sollte scheitern",
            "abrechnungsart": "aufwand",
            "leistungstyp": "wartung",
            "weitere_anlage_ids": [str(anlage_fremd.id)],
        },
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_vorgang_anlage_kann_nachtraeglich_hinzugefuegt_und_entfernt_werden(
    client, make_mandant, make_user, make_kunde, make_vorgang, make_anlage
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    kunde = await make_kunde(mandant=mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)
    anlage = await make_anlage(mandant=mandant, kunde=kunde)
    token = await login(client, admin.email, "pw-123456")

    add_resp = await client.post(
        f"/api/vorgaenge/{vorgang.id}/anlagen",
        headers=auth_headers(token),
        json={"anlage_ids": [str(anlage.id)]},
    )
    assert add_resp.status_code == 201
    assert len(add_resp.json()) == 1

    remove_resp = await client.delete(
        f"/api/vorgaenge/{vorgang.id}/anlagen/{anlage.id}", headers=auth_headers(token)
    )
    assert remove_resp.status_code == 204

    list_resp = await client.get(
        f"/api/vorgaenge/{vorgang.id}/anlagen", headers=auth_headers(token)
    )
    assert list_resp.json() == []


@pytest.mark.asyncio
async def test_vorgang_projekt_id_zuweisung_und_filter(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    token = await login(client, admin.email, "pw-123456")
    kunde = await make_kunde(mandant=mandant)

    projekt = (
        await client.post("/api/projekte", headers=auth_headers(token), json={"name": "Rollout 2026"})
    ).json()
    vorgang_im_projekt = await make_vorgang(mandant=mandant, kunde=kunde, projekt_id=projekt["id"])
    vorgang_ohne_projekt = await make_vorgang(mandant=mandant, kunde=kunde)

    unbekannt = await client.patch(
        f"/api/vorgaenge/{vorgang_ohne_projekt.id}",
        headers=auth_headers(token),
        json={"projekt_id": str(uuid.uuid4())},
    )
    assert unbekannt.status_code == 400

    gefiltert = await client.get(
        "/api/vorgaenge", headers=auth_headers(token), params={"projekt_id": projekt["id"]}
    )
    assert [v["id"] for v in gefiltert.json()] == [str(vorgang_im_projekt.id)]


@pytest.mark.asyncio
async def test_vorgang_abhaengigkeiten_crud_und_zyklus_ablehnung(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant = await make_mandant()
    admin = await make_user(mandant=mandant, role="mandant_admin", password="pw-123456")
    token = await login(client, admin.email, "pw-123456")
    kunde = await make_kunde(mandant=mandant)
    a = await make_vorgang(mandant=mandant, kunde=kunde, titel="A")
    b = await make_vorgang(mandant=mandant, kunde=kunde, titel="B")
    c = await make_vorgang(mandant=mandant, kunde=kunde, titel="C")

    # A haengt ab von B (B muss zuerst fertig werden).
    resp = await client.post(
        f"/api/vorgaenge/{a.id}/abhaengigkeiten",
        headers=auth_headers(token),
        json={"blockiert_von_id": str(b.id)},
    )
    assert resp.status_code == 201

    # Doppelt anlegen -> Konflikt.
    doppelt = await client.post(
        f"/api/vorgaenge/{a.id}/abhaengigkeiten",
        headers=auth_headers(token),
        json={"blockiert_von_id": str(b.id)},
    )
    assert doppelt.status_code == 409

    # Selbst-Referenz -> abgelehnt.
    selbst = await client.post(
        f"/api/vorgaenge/{a.id}/abhaengigkeiten",
        headers=auth_headers(token),
        json={"blockiert_von_id": str(a.id)},
    )
    assert selbst.status_code == 400

    # B haengt ab von C -- unproblematisch (Kette C -> B -> A).
    kette = await client.post(
        f"/api/vorgaenge/{b.id}/abhaengigkeiten",
        headers=auth_headers(token),
        json={"blockiert_von_id": str(c.id)},
    )
    assert kette.status_code == 201

    # C haengt ab von A wuerde den Zyklus A->B->C->A schliessen -> abgelehnt.
    zyklus = await client.post(
        f"/api/vorgaenge/{c.id}/abhaengigkeiten",
        headers=auth_headers(token),
        json={"blockiert_von_id": str(a.id)},
    )
    assert zyklus.status_code == 400

    liste = (
        await client.get(f"/api/vorgaenge/{a.id}/abhaengigkeiten", headers=auth_headers(token))
    ).json()
    assert [x["blockiert_von_id"] for x in liste["blockiert_von"]] == [str(b.id)]
    assert liste["blockiert"] == []

    loeschen = await client.delete(
        f"/api/vorgaenge/{a.id}/abhaengigkeiten/{b.id}", headers=auth_headers(token)
    )
    assert loeschen.status_code == 204

    nach_loeschen = (
        await client.get(f"/api/vorgaenge/{a.id}/abhaengigkeiten", headers=auth_headers(token))
    ).json()
    assert nach_loeschen["blockiert_von"] == []
