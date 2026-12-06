"""MCP-Tools fuer Projekte (Etappe D): lesen typ=projekt, projekt_speichern, aufgabe_speichern mit Board/Etiketten,
auflisten typ=projekt_dateien und bautagebuch_entwurf (Anlegen, Vorbefuellen, Rueckgaengig, nie Abschliessen)."""
import uuid
from datetime import date

from sqlalchemy import select

from app.db.session import system_session
from app.models.projekt_team import BautagebuchEintrag
from tests.conftest import auth_headers, login
from tests.mcp_helfer import (
    LESEN,
    PASSWORT,
    SCHREIBEN,
    custom_nutzer,
    ki_modul_setzen,
    mcp_client,  # noqa: F401
    mcp_laeuft,  # noqa: F401
    tool_aufrufen,
    verbinden,
)
from tests.projekt_helfer import projekt_anlegen


async def _bereit(make_mandant, make_user, mcp_client, scopes=None):
    mandant = await make_mandant()
    await ki_modul_setzen(mandant)
    admin = await make_user(mandant=mandant, role="mandant_admin")
    t = await verbinden(mcp_client, admin, scopes or [LESEN, SCHREIBEN])
    kopf = auth_headers(await login(mcp_client, admin.email, PASSWORT))
    return mandant, admin, t["access_token"], kopf


async def _gewerke(client, kopf, projekt_id) -> dict:
    r = await client.post(f"/api/projekte/{projekt_id}/boards", headers=kopf, json={"name": "Gewerke", "vorlage": "gewerke"})
    assert r.status_code == 201, r.text
    return r.json()


async def test_lesen_projekt_mit_boards_meilensteinen_und_budget(make_mandant, make_user, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    p = await projekt_anlegen(mcp_client, kopf, "Neubau Halle")
    gewerke = await _gewerke(mcp_client, kopf, p["id"])
    spalte = (await mcp_client.get(f"/api/projekte/{p['id']}/spalten", headers=kopf, params={"board_id": gewerke["id"]})).json()[0]
    r = await mcp_client.post(
        "/api/projekt-aufgaben",
        headers=kopf,
        json={"projekt_id": p["id"], "spalte_id": spalte["id"], "titel": "Elektro", "etiketten": [gewerke["etiketten"][0]["id"]]},
    )
    assert r.status_code == 201, r.text

    res = await tool_aufrufen(mcp_client, token, "lesen", {"typ": "projekt", "id": p["id"]})
    assert res["fehler"] is False, res["text"]
    d = res["daten"]
    assert d["projekt"]["projektnummer"]
    karten = [k for bd in d["boards"] for k in bd["offene_karten"]]
    assert karten and karten[0]["titel"] == "Elektro"
    # Etiketten stehen als Namen, nicht als IDs
    assert karten[0]["etiketten"] == [gewerke["etiketten"][0]["name"]]
    assert "budget" in d


async def test_lesen_projekt_budget_nur_mit_budget_sehen(make_mandant, make_user, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    p = await projekt_anlegen(mcp_client, kopf, "Budgetprojekt")
    ohne = await custom_nutzer(mandant, "Ohne", {"projekte": ("sehen",), "ki_zugriff": ("sehen",)})
    mit = await custom_nutzer(mandant, "Mit", {"projekte": ("sehen", "budget_sehen"), "ki_zugriff": ("sehen",)})
    t_ohne = (await verbinden(mcp_client, ohne, [LESEN]))["access_token"]
    t_mit = (await verbinden(mcp_client, mit, [LESEN]))["access_token"]
    r_ohne = await tool_aufrufen(mcp_client, t_ohne, "lesen", {"typ": "projekt", "id": p["id"]})
    r_mit = await tool_aufrufen(mcp_client, t_mit, "lesen", {"typ": "projekt", "id": p["id"]})
    assert r_ohne["fehler"] is False, r_ohne["text"]
    assert "budget" not in r_ohne["daten"]
    assert r_mit["fehler"] is False, r_mit["text"]
    assert "budget" in r_mit["daten"]


async def test_projekt_speichern_neue_felder_und_undo(make_mandant, make_user, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    a = await tool_aufrufen(
        mcp_client,
        token,
        "projekt_speichern",
        {"name": "Sanierung", "phase": "planung", "projektleiter_id": str(admin.id), "start_am": "2027-03-01", "projektart": "Sanierung"},
    )
    assert a["fehler"] is False, a["text"]
    pid = a["daten"]["erzeugt"][0]["id"]
    p = (await mcp_client.get(f"/api/projekte/{pid}", headers=kopf)).json()
    assert p["phase"] == "planung" and p["projektleiter_id"] == str(admin.id) and p["projektart"] == "Sanierung"
    assert p["projektnummer"]

    g = await tool_aufrufen(mcp_client, token, "projekt_speichern", {"id": pid, "phase": "umsetzung"})
    assert g["fehler"] is False, g["text"]
    assert (await mcp_client.get(f"/api/projekte/{pid}", headers=kopf)).json()["phase"] == "umsetzung"
    u = await tool_aufrufen(mcp_client, token, "rueckgaengig", {"aktion_id": g["daten"]["aktion_id"]})
    assert u["fehler"] is False, u["text"]
    assert (await mcp_client.get(f"/api/projekte/{pid}", headers=kopf)).json()["phase"] == "planung"

    falsch = await tool_aufrufen(mcp_client, token, "projekt_speichern", {"id": pid, "phase": "gibt-es-nicht"})
    assert falsch["fehler"] is True


async def test_aufgabe_speichern_board_etiketten_namen_und_position(make_mandant, make_user, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    p = await projekt_anlegen(mcp_client, kopf, "Karten")
    gewerke = await _gewerke(mcp_client, kopf, p["id"])
    name = gewerke["etiketten"][0]["name"]
    a = await tool_aufrufen(
        mcp_client,
        token,
        "aufgabe_speichern",
        {"titel": "Karte 1", "projekt_id": p["id"], "board_id": gewerke["id"], "etiketten": [name.lower()]},
    )
    assert a["fehler"] is False, a["text"]
    kid = a["daten"]["erzeugt"][0]["id"]
    karte = (await mcp_client.get(f"/api/projekt-aufgaben/{kid}", headers=kopf)).json()
    assert karte["board_id"] == gewerke["id"]
    assert karte["etiketten"] == [gewerke["etiketten"][0]["id"]]

    zweite = await tool_aufrufen(
        mcp_client, token, "aufgabe_speichern", {"titel": "Karte 2", "projekt_id": p["id"], "board_id": gewerke["id"], "position": 0}
    )
    assert zweite["fehler"] is False, zweite["text"]
    k2 = (await mcp_client.get(f"/api/projekt-aufgaben/{zweite['daten']['erzeugt'][0]['id']}", headers=kopf)).json()
    assert k2["position"] == 0

    unbekannt = await tool_aufrufen(
        mcp_client, token, "aufgabe_speichern", {"id": kid, "etiketten": ["Gibt es nicht"]}
    )
    assert unbekannt["fehler"] is True and "Unbekannte Etiketten" in unbekannt["text"]

    leeren = await tool_aufrufen(mcp_client, token, "aufgabe_speichern", {"id": kid, "etiketten": []})
    assert leeren["fehler"] is False, leeren["text"]
    assert (await mcp_client.get(f"/api/projekt-aufgaben/{kid}", headers=kopf)).json()["etiketten"] == []


async def test_auflisten_projekt_dateien_nur_metadaten(make_mandant, make_user, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    p = await projekt_anlegen(mcp_client, kopf, "Ablage")
    r = await mcp_client.post(
        f"/api/projekte/{p['id']}/dateien",
        headers=kopf,
        files={"datei": ("grundriss.pdf", b"%PDF-1.4 test", "application/pdf")},
        data={"ordner": "Plaene"},
    )
    assert r.status_code == 201, r.text
    res = await tool_aufrufen(mcp_client, token, "auflisten", {"typ": "projekt_dateien", "filter": {"projekt_id": p["id"]}})
    assert res["fehler"] is False, res["text"]
    eintraege = res["daten"]["eintraege"] if "eintraege" in (res["daten"] or {}) else res["daten"]["items"]
    assert [e["dateiname"] for e in eintraege] == ["grundriss.pdf"]
    assert "download_url" not in eintraege[0]
    ohne_projekt = await tool_aufrufen(mcp_client, token, "auflisten", {"typ": "projekt_dateien"})
    assert ohne_projekt["fehler"] is True


async def test_bautagebuch_entwurf_anlegen_vorbefuellen_undo_und_nie_abschliessen(make_mandant, make_user, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    p = await projekt_anlegen(mcp_client, kopf, "Baustelle")
    basis = f"/api/projekte/{p['id']}/bautagebuch"

    a = await tool_aufrufen(mcp_client, token, "bautagebuch_entwurf", {"projekt_id": p["id"], "datum": "2027-02-02"})
    assert a["fehler"] is False, a["text"]
    eid = a["daten"]["erzeugt"][0]["id"]
    assert a["daten"]["eintrag"]["status"] == "entwurf"
    assert (await mcp_client.get(f"{basis}/{eid}", headers=kopf)).json()["status"] == "entwurf"

    # Zweiter Aufruf fuer denselben Tag: Entwurf wird nur ergaenzt, kein neuer Eintrag
    b = await tool_aufrufen(mcp_client, token, "bautagebuch_entwurf", {"projekt_id": p["id"], "datum": "2027-02-02"})
    assert b["fehler"] is False, b["text"]
    assert b["daten"]["erzeugt"] == []
    assert len((await mcp_client.get(basis, headers=kopf)).json()) == 1

    # Undo des Anlegens loescht den Entwurf
    u = await tool_aufrufen(mcp_client, token, "rueckgaengig", {"aktion_id": a["daten"]["aktion_id"]})
    assert u["fehler"] is False, u["text"]
    assert (await mcp_client.get(f"{basis}/{eid}", headers=kopf)).status_code == 404

    # Abgeschlossene Eintraege fasst das Tool nicht an
    c = await mcp_client.post(basis, headers=kopf, json={"datum": "2027-02-03"})
    assert c.status_code == 201, c.text
    ab = await mcp_client.post(f"{basis}/{c.json()['id']}/abschliessen", headers=kopf)
    assert ab.status_code == 200, ab.text
    zu = await tool_aufrufen(mcp_client, token, "bautagebuch_entwurf", {"projekt_id": p["id"], "datum": "2027-02-03"})
    assert zu["fehler"] is True and "abgeschlossen" in zu["text"]
    async with system_session(grund="test") as s:
        rest = (await s.execute(select(BautagebuchEintrag).where(BautagebuchEintrag.projekt_id == uuid.UUID(p["id"])))).scalars().all()
    assert [e.status for e in rest] == ["abgeschlossen"]


async def test_bautagebuch_entwurf_braucht_schreibzugriff_und_bearbeiten_recht(make_mandant, make_user, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    p = await projekt_anlegen(mcp_client, kopf, "Recht")
    lese = (await verbinden(mcp_client, admin, [LESEN]))["access_token"]
    r = await tool_aufrufen(mcp_client, lese, "bautagebuch_entwurf", {"projekt_id": p["id"], "datum": "2027-02-02"})
    assert r["fehler"] is True
    nur_sehen = await custom_nutzer(mandant, "Sehen", {"projekte": ("sehen",), "ki_zugriff": ("sehen", "bearbeiten")})
    t = (await verbinden(mcp_client, nur_sehen, [LESEN, SCHREIBEN]))["access_token"]
    r2 = await tool_aufrufen(mcp_client, t, "bautagebuch_entwurf", {"projekt_id": p["id"], "datum": "2027-02-02"})
    assert r2["fehler"] is True
