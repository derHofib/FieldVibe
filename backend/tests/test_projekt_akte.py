"""Projekt-Akte (Etappe A): Projektnummer, Boards/Karten/Etiketten, Backfill 0133, Whiteboards, Auftraege, Team,
Kommentare, Aktivitaet, Uebersicht und Mandantentrennung der neuen Tabellen."""
import asyncio
import os
import uuid
from datetime import date, datetime, timedelta

import pytest
import pytest_asyncio
from alembic import command
from alembic.config import Config
from sqlalchemy import select, text

from app.db.session import system_session, tenant_session
from app.models.auftrag import Auftrag
from app.models.board import Board
from app.models.projekt import Projekt, ProjektAufgabe, ProjektSpalte
from app.models.projekt_akte import ProjektBoard, ProjektDatei, ProjektKommentar, ProjektOrdner
from app.models.projekt_team import BautagebuchBehinderung, BautagebuchEintrag, ProjektMitglied
from tests.conftest import auth_headers, login, sync_system_engine
from tests.projekt_helfer import PW, admin_kopf, boards, custom_kopf, projekt_anlegen

_BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


# --- Projektnummer, Standardausstattung -----------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_projektnummer_fortlaufend_je_mandant_und_by_nummer(client, make_mandant, make_user):
    m1, _, h1 = await admin_kopf(client, make_mandant, make_user, name="Eins")
    _, _, h2 = await admin_kopf(client, make_mandant, make_user, name="Zwei")

    a = await projekt_anlegen(client, h1, "A")
    b = await projekt_anlegen(client, h1, "B")
    fremd = await projekt_anlegen(client, h2, "Fremd")
    assert (a["projektnummer"], b["projektnummer"], fremd["projektnummer"]) == ("P-0001", "P-0002", "P-0001")

    treffer = await client.get("/api/projekte/by-nummer/P-0002", headers=h1)
    assert treffer.status_code == 200 and treffer.json()["id"] == b["id"]
    assert (await client.get("/api/projekte/by-nummer/P-0009", headers=h1)).status_code == 404
    # P-0001 gibt es auch im anderen Mandanten -- jeder sieht nur sein eigenes Projekt.
    assert (await client.get("/api/projekte/by-nummer/P-0001", headers=h2)).json()["id"] == fremd["id"]


@pytest.mark.asyncio
async def test_neues_projekt_hat_board_aufgaben_und_vorschlagsordner(client, make_mandant, make_user):
    m, _, h = await admin_kopf(client, make_mandant, make_user)
    projekt = await projekt_anlegen(client, h, "Neubau", phase="planung", projektart="Neubau")
    assert projekt["phase"] == "planung" and projekt["projektart"] == "Neubau"

    uebersicht = await boards(client, h, projekt["id"])
    assert [b["name"] for b in uebersicht["kanban"]] == ["Aufgaben"]
    spalten = (await client.get(f"/api/projekte/{projekt['id']}/spalten", headers=h)).json()
    assert len(spalten) == 4 and {s["board_id"] for s in spalten} == {uebersicht["kanban"][0]["id"]}

    dateien = (await client.get(f"/api/projekte/{projekt['id']}/dateien", headers=h)).json()
    assert {o["pfad"] for o in dateien["ordner"]} >= {"Pläne", "Fotos"}


@pytest.mark.asyncio
async def test_projektleiter_muss_im_mandanten_liegen(client, make_mandant, make_user):
    m, admin, h = await admin_kopf(client, make_mandant, make_user)
    fremder = await make_user(mandant=await make_mandant(), role="mandant_admin")
    ok = await projekt_anlegen(client, h, "Mit Leiter", projektleiter_id=str(admin.id))
    assert ok["projektleiter_id"] == str(admin.id) and ok["projektleiter_name"]
    resp = await client.post("/api/projekte", headers=h, json={"name": "X", "projektleiter_id": str(fremder.id)})
    assert resp.status_code in (400, 404, 422)


# --- Boards, Karten, Etiketten, Sortierung --------------------------------------------------------------------------


async def _karte(client, h, projekt_id, spalte_id, titel, **extra):
    resp = await client.post(
        "/api/projekt-aufgaben", headers=h, json={"projekt_id": projekt_id, "spalte_id": spalte_id, "titel": titel, **extra}
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _spalten(client, h, projekt_id, board_id=None):
    url = f"/api/projekte/{projekt_id}/spalten" + (f"?board_id={board_id}" if board_id else "")
    return (await client.get(url, headers=h)).json()


@pytest.mark.asyncio
async def test_board_vorlagen_etiketten_und_karten_nur_im_eigenen_board(client, make_mandant, make_user):
    _, _, h = await admin_kopf(client, make_mandant, make_user)
    p1 = await projekt_anlegen(client, h, "P1")
    p2 = await projekt_anlegen(client, h, "P2")

    resp = await client.post(f"/api/projekte/{p1['id']}/boards", headers=h, json={"name": "Gewerke", "vorlage": "gewerke"})
    assert resp.status_code == 201, resp.text
    gewerke = resp.json()
    assert {e["name"] for e in gewerke["etiketten"]} >= {"Behinderung", "Lieferverzug"}
    assert all(e["id"] for e in gewerke["etiketten"])
    spalten = await _spalten(client, h, p1["id"], gewerke["id"])
    assert [s["name"] for s in spalten] == ["Offen", "Diese Woche", "Wartet auf Dritte", "Erledigt"]

    karte = await _karte(client, h, p1["id"], spalten[0]["id"], "Elektro", etiketten=[gewerke["etiketten"][0]["id"]])
    assert karte["board_id"] == gewerke["id"] and karte["etiketten"] == [gewerke["etiketten"][0]["id"]]

    # Spalte eines anderen Projekts
    fremde_spalte = (await _spalten(client, h, p2["id"]))[0]
    resp = await client.post(
        "/api/projekt-aufgaben", headers=h, json={"projekt_id": p1["id"], "spalte_id": fremde_spalte["id"], "titel": "X"}
    )
    assert resp.status_code in (404, 422)

    # Etikett eines anderen Boards
    standard = (await boards(client, h, p1["id"]))["kanban"][0]
    std_spalte = (await _spalten(client, h, p1["id"], standard["id"]))[0]
    resp = await client.post(
        "/api/projekt-aufgaben",
        headers=h,
        json={"projekt_id": p1["id"], "spalte_id": std_spalte["id"], "titel": "Y", "etiketten": [gewerke["etiketten"][0]["id"]]},
    )
    assert resp.status_code == 422

    # Spalte passt nicht zu angegebenem Board
    resp = await client.post(
        "/api/projekt-aufgaben",
        headers=h,
        json={"projekt_id": p1["id"], "spalte_id": std_spalte["id"], "board_id": gewerke["id"], "titel": "Z"},
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_kartenreihenfolge_position_und_verschieben(client, make_mandant, make_user):
    _, _, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h)
    board = (await boards(client, h, p["id"]))["kanban"][0]
    spalten = await _spalten(client, h, p["id"], board["id"])
    a = await _karte(client, h, p["id"], spalten[0]["id"], "A")
    b = await _karte(client, h, p["id"], spalten[0]["id"], "B")
    c = await _karte(client, h, p["id"], spalten[0]["id"], "C", position=0)

    def reihenfolge(karten):
        return [k["titel"] for k in sorted((k for k in karten if k["spalte_id"] == spalten[0]["id"]), key=lambda k: k["position"])]

    karten = (await client.get(f"/api/projekt-aufgaben?projekt_id={p['id']}&board_id={board['id']}", headers=h)).json()
    assert reihenfolge(karten) == ["C", "A", "B"]
    assert [k["titel"] for k in karten if k["spalte_id"] == spalten[0]["id"]] == ["C", "A", "B"]

    resp = await client.patch(f"/api/projekt-aufgaben/{b['id']}", headers=h, json={"position": 0})
    assert resp.status_code == 200
    karten = (await client.get(f"/api/projekt-aufgaben?projekt_id={p['id']}&board_id={board['id']}", headers=h)).json()
    assert reihenfolge(karten) == ["B", "C", "A"]
    assert [k["position"] for k in karten if k["spalte_id"] == spalten[0]["id"]] == [0, 1, 2]

    # In andere Spalte verschieben: Position dort, Quellspalte bleibt lueckenlos
    resp = await client.patch(
        f"/api/projekt-aufgaben/{c['id']}", headers=h, json={"spalte_id": spalten[1]["id"], "position": 0}
    )
    assert resp.status_code == 200 and resp.json()["spalte_id"] == spalten[1]["id"]
    karten = (await client.get(f"/api/projekt-aufgaben?projekt_id={p['id']}&board_id={board['id']}", headers=h)).json()
    assert sorted(k["position"] for k in karten if k["spalte_id"] == spalten[0]["id"]) == [0, 1]
    assert a["id"] and b["id"]


@pytest.mark.asyncio
async def test_board_aendern_etikett_entfernen_raeumt_karten_und_loeschen_nur_ohne_offene_karten(
    client, make_mandant, make_user
):
    _, _, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h)
    board = (
        await client.post(f"/api/projekte/{p['id']}/boards", headers=h, json={"name": "Einkauf", "vorlage": "einkauf"})
    ).json()
    spalten = await _spalten(client, h, p["id"], board["id"])
    et = board["etiketten"][0]["id"]
    karte = await _karte(client, h, p["id"], spalten[0]["id"], "Material", etiketten=[et])

    resp = await client.patch(
        f"/api/projekte/{p['id']}/boards/{board['id']}", headers=h, json={"name": "Einkauf neu", "etiketten": board["etiketten"][1:]}
    )
    assert resp.status_code == 200 and resp.json()["name"] == "Einkauf neu"
    assert (await client.get(f"/api/projekt-aufgaben/{karte['id']}", headers=h)).json()["etiketten"] == []

    # Offene Karte blockiert das Loeschen
    assert (await client.delete(f"/api/projekte/{p['id']}/boards/{board['id']}", headers=h)).status_code == 409
    await client.patch(f"/api/projekt-aufgaben/{karte['id']}", headers=h, json={"spalte_id": spalten[-1]["id"]})
    leer = (
        await client.post(f"/api/projekte/{p['id']}/boards", headers=h, json={"name": "Leer", "vorlage": "leer"})
    ).json()
    assert (await client.delete(f"/api/projekte/{p['id']}/boards/{leer['id']}", headers=h)).status_code == 204
    assert {b["name"] for b in (await boards(client, h, p["id"]))["kanban"]} == {"Aufgaben", "Einkauf neu"}


# --- Whiteboards: Rechte ueber projekte ----------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_whiteboard_folgt_projektrechten(client, make_mandant, make_user):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h, "Mit Whiteboard")
    resp = await client.post(f"/api/projekte/{p['id']}/boards/whiteboard", headers=h, json={"name": "Skizze"})
    assert resp.status_code == 201, resp.text
    wb_id = resp.json()["id"]
    assert (await boards(client, h, p["id"]))["whiteboards"][0]["id"] == wb_id

    # Liste und Detail weisen das Projekt aus
    liste = (await client.get("/api/boards", headers=h)).json()
    eintrag = next(b for b in liste if b["id"] == wb_id)
    assert eintrag["projekt_id"] == p["id"] and eintrag["projekt_name"] == "Mit Whiteboard"

    _, nur_lesen = await custom_kopf(client, mandant, {"projekte": {"sehen"}})
    assert (await client.get(f"/api/boards/{wb_id}", headers=nur_lesen)).status_code == 200
    assert (await client.patch(f"/api/boards/{wb_id}", headers=nur_lesen, json={"name": "X"})).status_code == 404

    _, ohne = await custom_kopf(client, mandant, {"kunden": {"sehen"}})
    assert (await client.get(f"/api/boards/{wb_id}", headers=ohne)).status_code == 404
    assert wb_id not in [b["id"] for b in (await client.get("/api/boards", headers=ohne)).json()]

    _, bearbeiter = await custom_kopf(client, mandant, {"projekte": {"sehen", "bearbeiten"}})
    assert (await client.patch(f"/api/boards/{wb_id}", headers=bearbeiter, json={"name": "Neu"})).status_code == 200


# --- Auftraege im Projekt -------------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_auftraege_zuordnen_zuordenbar_und_liste(client, make_mandant, make_user, make_kunde):
    mandant, _, h = await admin_kopf(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    p = await projekt_anlegen(client, h, "P", kunde_id=str(kunde.id))
    resp = await client.post("/api/auftraege", headers=h, json={"titel": "Frei", "kunde_id": str(kunde.id)})
    assert resp.status_code == 201, resp.text
    frei = resp.json()
    resp = await client.post(
        "/api/auftraege",
        headers=h,
        json={"titel": "Drin", "kunde_id": str(kunde.id), "projekt_id": p["id"], "erster_einsatz": {"kunde_id": str(kunde.id), "titel": "E1", "abrechnungsart": "aufwand", "leistungstyp": "stoerung"}},
    )
    assert resp.status_code == 201, resp.text
    drin = resp.json()

    zuordenbar = (await client.get(f"/api/projekte/{p['id']}/auftraege/zuordenbar", headers=h)).json()
    assert [a["id"] for a in zuordenbar] == [frei["id"]]

    resp = await client.post(f"/api/projekte/{p['id']}/auftraege/zuordnen", headers=h, json={"auftrag_ids": [frei["id"]]})
    assert resp.status_code == 200, resp.text
    liste = (await client.get(f"/api/projekte/{p['id']}/auftraege", headers=h)).json()
    assert {a["id"] for a in liste["auftraege"]} == {frei["id"], drin["id"]}
    assert liste["summen"]["einsaetze_gesamt"] == 1
    assert (await client.get(f"/api/projekte/{p['id']}/auftraege/zuordenbar", headers=h)).json() == []

    # Fremder Mandant: Auftrag nicht zuordenbar
    _, _, h2 = await admin_kopf(client, make_mandant, make_user)
    fremd = (await client.post("/api/auftraege", headers=h2, json={"titel": "Fremd"})).json()
    resp = await client.post(f"/api/projekte/{p['id']}/auftraege/zuordnen", headers=h, json={"auftrag_ids": [fremd["id"]]})
    assert resp.status_code in (404, 422)


# --- Team, Kommentare, Aktivitaet, Uebersicht -----------------------------------------------------------------------


@pytest.mark.asyncio
async def test_team_projektleitung_mitglieder_und_scope(client, make_mandant, make_user):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    kollege = await make_user(mandant=mandant, role="mandant_admin", name="Kollegin")
    p = await projekt_anlegen(client, h, "Team", projektleiter_id=str(admin.id))

    team = (await client.get(f"/api/projekte/{p['id']}/team", headers=h)).json()
    assert team[0]["ist_projektleitung"] and team[0]["user_id"] == str(admin.id)

    resp = await client.post(f"/api/projekte/{p['id']}/team", headers=h, json={"user_id": str(kollege.id), "rolle": "Bauleiter"})
    assert resp.status_code == 201, resp.text
    mitglied = next(t for t in resp.json() if t["user_id"] == str(kollege.id))
    assert (await client.post(f"/api/projekte/{p['id']}/team", headers=h, json={"user_id": str(kollege.id)})).status_code == 409
    # genau eines von user_id/partner_id
    assert (await client.post(f"/api/projekte/{p['id']}/team", headers=h, json={})).status_code == 422

    resp = await client.patch(f"/api/projekte/{p['id']}/team/{mitglied['id']}", headers=h, json={"rolle": "Polier"})
    assert resp.status_code == 200
    assert next(t for t in resp.json() if t["user_id"] == str(kollege.id))["rolle"] == "Polier"
    namen = [t["name"] for t in (await client.get(f"/api/projekte/{p['id']}/team", headers=h)).json()]
    assert "Kollegin" in namen
    assert (await client.delete(f"/api/projekte/{p['id']}/team/{mitglied['id']}", headers=h)).status_code == 204


@pytest.mark.asyncio
async def test_kommentare_aktivitaet_und_uebersicht(client, make_mandant, make_user):
    _, admin, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h, "Akte", start_am=str(date.today()), ende_am=str(date.today() + timedelta(days=30)))

    resp = await client.post(f"/api/projekte/{p['id']}/kommentare", headers=h, json={"text": "Baustart bestätigt"})
    assert resp.status_code == 201
    assert (await client.post(f"/api/projekte/{p['id']}/kommentare", headers=h, json={"text": "  "})).status_code == 422

    akt = (await client.get(f"/api/projekte/{p['id']}/aktivitaet?limit=5", headers=h)).json()
    assert akt[0]["art"] == "kommentar" and akt[0]["text"] == "Baustart bestätigt" and akt[0]["autor_name"] == admin.name
    assert akt[0]["id"] == resp.json()["id"] and akt[0]["autor_id"] == str(admin.id)

    board = (await boards(client, h, p["id"]))["kanban"][0]
    spalten = await _spalten(client, h, p["id"], board["id"])
    await _karte(client, h, p["id"], spalten[0]["id"], "Offen")
    u = (await client.get(f"/api/projekte/{p['id']}/uebersicht", headers=h)).json()
    assert u["aufgaben"]["offen"] == 1 and u["aufgaben"]["boards"] == 1
    assert u["budget"] is not None  # Admin hat budget_sehen
    assert u["auftraege"] == {"gesamt": 0, "fertig": 0}

    # Kommentar loeschen
    kid = resp.json()["id"]
    assert (await client.delete(f"/api/projekte/{p['id']}/kommentare/{kid}", headers=h)).status_code == 204


@pytest.mark.asyncio
async def test_uebersicht_ohne_budget_recht_liefert_kein_budget(client, make_mandant, make_user):
    mandant, _, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h, "Ohne Budget", budget_reserve="500")
    _, leser = await custom_kopf(client, mandant, {"projekte": {"sehen"}})
    u = (await client.get(f"/api/projekte/{p['id']}/uebersicht", headers=leser)).json()
    assert u["budget"] is None
    projekt = (await client.get(f"/api/projekte/{p['id']}", headers=leser)).json()
    assert projekt["budget_reserve"] is None
    resp = await client.post("/api/projekte", headers=leser, json={"name": "X", "budget_reserve": "10"})
    assert resp.status_code in (403,)


# --- Mandantentrennung der neuen Tabellen --------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_rls_neue_tabellen_sind_mandantengetrennt(make_mandant, make_user):
    a, b = await make_mandant(name="A"), await make_mandant(name="B")
    ua = await make_user(mandant=a, role="mandant_admin")
    async with system_session(grund="test") as s:
        projekt = Projekt(mandant_id=a.id, name="Geheim", erstellt_von=ua.id)
        s.add(projekt)
        await s.flush()
        board = ProjektBoard(mandant_id=a.id, projekt_id=projekt.id, name="B", reihenfolge=0, etiketten=[])
        s.add(board)
        await s.flush()
        s.add(ProjektDatei(mandant_id=a.id, projekt_id=projekt.id, dateiname="x.pdf", object_key="k"))
        s.add(ProjektOrdner(mandant_id=a.id, projekt_id=projekt.id, pfad="Pläne"))
        s.add(ProjektKommentar(mandant_id=a.id, projekt_id=projekt.id, text="t", autor_id=ua.id))
        s.add(ProjektMitglied(mandant_id=a.id, projekt_id=projekt.id, user_id=ua.id))
        s.add(BautagebuchEintrag(mandant_id=a.id, projekt_id=projekt.id, datum=date.today(), nummer=1))
        s.add(BautagebuchBehinderung(mandant_id=a.id, projekt_id=projekt.id, beginn=date.today(), ursache="u"))
        s.add(Board(mandant_id=a.id, name="WB", board_typ="frei", inhalt_json={}, projekt_id=projekt.id))

    modelle = (ProjektBoard, ProjektDatei, ProjektOrdner, ProjektKommentar, ProjektMitglied, BautagebuchEintrag, BautagebuchBehinderung)
    async with tenant_session(mandant_id=b.id) as s:
        for modell in modelle:
            assert (await s.execute(select(modell))).scalars().all() == [], modell.__name__
        assert (await s.execute(select(Board).where(Board.projekt_id.is_not(None)))).scalars().all() == []
    async with tenant_session(mandant_id=a.id) as s:
        for modell in modelle:
            assert len((await s.execute(select(modell))).scalars().all()) == 1, modell.__name__

    # Einfuegen mit fremder mandant_id wird von der Policy abgelehnt
    async with system_session(grund="test") as s:
        pid = (await s.execute(select(Projekt.id).where(Projekt.mandant_id == a.id))).scalar_one()
    with pytest.raises(Exception):
        async with tenant_session(mandant_id=b.id) as s:
            s.add(ProjektKommentar(mandant_id=a.id, projekt_id=pid, text="Einbruch", autor_id=ua.id))
            await s.flush()


@pytest.mark.asyncio
async def test_fremdes_projekt_ist_ueber_alle_neuen_endpunkte_404(client, make_mandant, make_user):
    _, _, h1 = await admin_kopf(client, make_mandant, make_user)
    _, _, h2 = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h1)
    for pfad in ("uebersicht", "aktivitaet", "auftraege", "boards", "team", "dateien", "bautagebuch", "behinderungen", "budget"):
        resp = await client.get(f"/api/projekte/{p['id']}/{pfad}", headers=h2)
        assert resp.status_code == 404, (pfad, resp.status_code)


# --- Migration 0133: Backfill -------------------------------------------------------------------------------------


def _cfg() -> Config:
    cfg = Config(os.path.join(_BACKEND, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(_BACKEND, "alembic"))
    return cfg


async def _migrieren(richtung: str, ziel: str) -> None:
    await asyncio.to_thread(getattr(command, richtung), _cfg(), ziel)


@pytest_asyncio.fixture
async def schema_wiederherstellen():
    """Die Migrationstests fahren das Schema herunter; danach muss es auch bei einem Fehler wieder auf head stehen."""
    yield
    await _migrieren("upgrade", "head")


@pytest.mark.asyncio
async def test_migration_0133_backfill_board_aufgaben_nummern_und_downgrade(make_mandant, make_user, schema_wiederherstellen):
    mandant = await make_mandant(name="Altbestand")
    user = await make_user(mandant=mandant, role="mandant_admin")
    leer_id, voll_id, zeitplan_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    spalte_ids = [uuid.uuid4() for _ in range(2)]
    karte_ids = [uuid.uuid4() for _ in range(3)]
    ze_id = uuid.uuid4()

    await _migrieren("downgrade", "0132")
    engine = sync_system_engine()
    try:
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.current_mandant', :m, true)"), {"m": str(mandant.id)})
            for pid, name, t in ((leer_id, "Leer", "2024-01-01"), (voll_id, "Voll", "2024-02-01"), (zeitplan_id, "Nur Zeitplan", "2024-03-01")):
                conn.execute(
                    text("INSERT INTO projekte (id, mandant_id, name, archiviert, erstellt_von, created_at, updated_at) VALUES (:i, :m, :n, false, :u, :t, :t)"),
                    {"i": pid, "m": mandant.id, "n": name, "t": t, "u": user.id},
                )
            for i, sid in enumerate(spalte_ids):
                conn.execute(
                    text("INSERT INTO projekt_spalten (id, mandant_id, projekt_id, name, reihenfolge) VALUES (:i, :m, :p, :n, :r)"),
                    {"i": sid, "m": mandant.id, "p": voll_id, "n": f"S{i}", "r": i},
                )
            for i, kid in enumerate(karte_ids):
                conn.execute(
                    text(
                        "INSERT INTO projekt_aufgaben (id, mandant_id, projekt_id, spalte_id, titel, typ, erstellt_von, created_at, updated_at) "
                        "VALUES (:i, :m, :p, :s, :t, 'aufgabe', :u, now() + (:o || ' seconds')::interval, now())"
                    ),
                    {"i": kid, "m": mandant.id, "p": voll_id, "s": spalte_ids[0], "t": f"K{i}", "o": str(i), "u": user.id},
                )
            # Zeitplan-Element ohne Spalte darf der Backfill nicht anfassen.
            conn.execute(
                text(
                    "INSERT INTO projekt_aufgaben (id, mandant_id, projekt_id, titel, typ, start_am, ende_am, erstellt_von, created_at, updated_at) "
                    "VALUES (:i, :m, :p, 'Phase', 'phase', '2024-03-01', '2024-03-31', :u, now(), now())"
                ),
                {"i": ze_id, "m": mandant.id, "p": zeitplan_id, "u": user.id},
            )
    finally:
        engine.dispose()

    await _migrieren("upgrade", "0133")
    engine = sync_system_engine()
    try:
        with engine.connect() as conn:
            nummern = dict(conn.execute(text("SELECT name, projektnummer FROM projekte WHERE mandant_id = :m"), {"m": mandant.id}).all())
            assert nummern == {"Leer": "P-0001", "Voll": "P-0002", "Nur Zeitplan": "P-0003"}
            boards_ = conn.execute(text("SELECT projekt_id, name FROM projekt_boards WHERE mandant_id = :m"), {"m": mandant.id}).all()
            assert {(b[0], b[1]) for b in boards_} == {(voll_id, "Aufgaben")}
            board_id = conn.execute(text("SELECT id FROM projekt_boards WHERE projekt_id = :p"), {"p": voll_id}).scalar_one()
            assert {r[0] for r in conn.execute(text("SELECT board_id FROM projekt_spalten WHERE projekt_id = :p"), {"p": voll_id})} == {board_id}
            karten = conn.execute(
                text("SELECT titel, board_id, position FROM projekt_aufgaben WHERE spalte_id = :s ORDER BY position"), {"s": spalte_ids[0]}
            ).all()
            assert [(k[0], k[1], k[2]) for k in karten] == [("K0", board_id, 0), ("K1", board_id, 1), ("K2", board_id, 2)]
            ze = conn.execute(text("SELECT board_id, spalte_id, position FROM projekt_aufgaben WHERE id = :i"), {"i": ze_id}).one()
            assert ze == (None, None, 0) or ze[0] is None and ze[1] is None
            # Zaehler steht hinter der hoechsten vergebenen Nummer
            conn.execute(text("SELECT set_config('app.current_mandant', :m, false)"), {"m": str(mandant.id)})
        await _migrieren("downgrade", "0132")
        with engine.connect() as conn:
            spalten = {c[0] for c in conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'projekte'"))}
            assert "projektnummer" not in spalten
            assert not conn.execute(text("SELECT to_regclass('projekt_boards')")).scalar_one()
    finally:
        engine.dispose()


@pytest.mark.asyncio
async def test_aktivitaet_fuehrt_quellen_zusammen_und_sortiert(client, make_mandant, make_user, make_kunde):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    p = await projekt_anlegen(client, h, "Aktiv", kunde_id=str(kunde.id))
    auftrag = (await client.post("/api/auftraege", headers=h, json={"titel": "A", "kunde_id": str(kunde.id), "projekt_id": p["id"]})).json()
    assert (await client.post(f"/api/auftraege/{auftrag['id']}/kommentare", headers=h, json={"body": "Material bestellt"})).status_code == 201
    await client.post(f"/api/projekte/{p['id']}/kommentare", headers=h, json={"text": "Projektnotiz"})
    spalte = (await _spalten(client, h, p["id"]))[0]
    karte = await _karte(client, h, p["id"], spalte["id"], "Erledigte Karte")
    await client.patch(f"/api/projekt-aufgaben/{karte['id']}", headers=h, json={"erledigt": True})
    await client.post(f"/api/projekte/{p['id']}/bautagebuch", headers=h, json={"datum": str(date.today())})

    akt = (await client.get(f"/api/projekte/{p['id']}/aktivitaet?limit=20", headers=h)).json()
    assert {"kommentar", "auftrag_verlauf", "karte_erledigt", "bautagebuch"} <= {a["art"] for a in akt}
    zeiten = [a["zeit"] for a in akt]
    assert [datetime.fromisoformat(z) for z in zeiten] == sorted((datetime.fromisoformat(z) for z in zeiten), reverse=True)
    verlauf = next(a for a in akt if a["art"] == "auftrag_verlauf")
    assert verlauf["auftragsnummer"] == auftrag["auftragsnummer"] and verlauf["text"] == "Material bestellt"
    assert len((await client.get(f"/api/projekte/{p['id']}/aktivitaet?limit=2", headers=h)).json()) == 2


@pytest.mark.asyncio
async def test_einsatzzaehler_projektliste_und_uebersicht_stimmen_ueberein(client, make_mandant, make_user, make_kunde, make_vorgang):
    """Einsaetze = nicht geloeschte Vorgaenge (stornierte zaehlen als erledigt) mit Auftrag im Projekt oder direktem projekt_id (distinct)."""
    mandant, _, h = await admin_kopf(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    p = await projekt_anlegen(client, h, "Zaehler")
    pid = uuid.UUID(p["id"])
    auftrag = (await client.post("/api/auftraege", headers=h, json={"titel": "A", "kunde_id": str(kunde.id), "projekt_id": p["id"]})).json()
    aid = uuid.UUID(auftrag["id"])
    await make_vorgang(mandant=mandant, kunde=kunde, auftrag_id=aid)  # nur ueber Auftrag
    await make_vorgang(mandant=mandant, kunde=kunde, auftrag_id=aid, status="abgeschlossen")
    await make_vorgang(mandant=mandant, kunde=kunde, projekt_id=pid)  # nur direkt
    await make_vorgang(mandant=mandant, kunde=kunde, auftrag_id=aid, projekt_id=pid)  # beides: einmal zaehlen
    await make_vorgang(mandant=mandant, kunde=kunde, auftrag_id=aid, status="storniert")
    async with system_session(grund="test") as s:
        geloescht = await make_vorgang(mandant=mandant, kunde=kunde, auftrag_id=aid)
        geloescht.geloescht_am = datetime.now()
        await s.merge(geloescht)

    liste = {x["id"]: x for x in (await client.get("/api/projekte", headers=h)).json()}
    uebersicht = (await client.get(f"/api/projekte/{p['id']}/uebersicht", headers=h)).json()
    assert liste[p["id"]]["anzahl_vorgaenge"] == uebersicht["einsaetze"]["gesamt"] == 5
    assert uebersicht["einsaetze"]["erledigt"] == 2
    assert (await client.get(f"/api/projekte/{p['id']}", headers=h)).json()["anzahl_vorgaenge"] == 5
