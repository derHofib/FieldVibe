"""MCP und Auftrag zentral: auftrag_speichern mit erstem Einsatz, einsatz_speichern, Alias, Undo, lesen/auflisten."""
import uuid

from sqlalchemy import select, text

from app.db.session import system_session
from app.models.auftrag import Auftrag
from app.models.vorgang import Vorgang
from tests.mcp_helfer import (
    LESEN,
    SCHREIBEN,
    mcp_client,  # noqa: F401
    mcp_laeuft,  # noqa: F401
    mcp_rpc,
    tool_aufrufen,
)
from tests.test_mcp_etappe_a import _bereit


async def _auftraege(mandant_id) -> list[Auftrag]:
    async with system_session(grund="test") as s:
        return list((await s.execute(select(Auftrag).where(Auftrag.mandant_id == mandant_id).order_by(Auftrag.auftragsnummer))).scalars())


async def _einsaetze(auftrag_id) -> list[Vorgang]:
    async with system_session(grund="test") as s:
        return list((await s.execute(select(Vorgang).where(Vorgang.auftrag_id == auftrag_id))).scalars())


async def _geloescht(klasse, id_) -> bool:
    async with system_session(grund="test") as s:
        return (await s.get(klasse, id_)).geloescht_am is not None


async def test_auftrag_mit_erstem_einsatz_ist_eine_aktion_und_undo_nimmt_beides(make_mandant, make_user, make_kunde, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    kunde = await make_kunde(mandant=mandant)
    r = await tool_aufrufen(
        mcp_client, token, "auftrag_speichern",
        {"titel": "Ladeinfrastruktur", "erster_einsatz": {"kunde_id": str(kunde.id), "titel": "Vorort-Termin", "leistungstyp": "planung"}},
    )
    assert r["fehler"] is False, r["text"]
    d = r["daten"]
    assert [e["typ"] for e in d["erzeugt"]] == ["auftrag", "vorgang"]
    [auftrag] = await _auftraege(mandant.id)
    assert auftrag.kunde_id == kunde.id and auftrag.erstellt_via == "ki"
    [einsatz] = await _einsaetze(auftrag.id)
    assert einsatz.titel == "Vorort-Termin" and einsatz.erstellt_via == "ki"

    z = await tool_aufrufen(mcp_client, token, "rueckgaengig", {"aktion_id": d["aktion_id"]})
    assert z["fehler"] is False, z["text"]
    assert await _geloescht(Auftrag, auftrag.id) and await _geloescht(Vorgang, einsatz.id)


async def test_undo_auftrag_mit_einsatz_konflikt_wenn_weiterer_einsatz_dazukam(make_mandant, make_user, make_kunde, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    kunde = await make_kunde(mandant=mandant)
    r = await tool_aufrufen(
        mcp_client, token, "auftrag_speichern",
        {"titel": "X", "erster_einsatz": {"kunde_id": str(kunde.id), "titel": "E1", "leistungstyp": "wartung"}},
    )
    [auftrag] = await _auftraege(mandant.id)
    zweiter = await tool_aufrufen(
        mcp_client, token, "einsatz_speichern",
        {"auftrag_id": str(auftrag.id), "kunde_id": str(kunde.id), "titel": "E2", "leistungstyp": "wartung"},
    )
    assert zweiter["fehler"] is False, zweiter["text"]
    z = await tool_aufrufen(mcp_client, token, "rueckgaengig", {"aktion_id": r["daten"]["aktion_id"]})
    assert z["fehler"] is True and "Einsätze im Auftrag" in z["text"]
    assert not await _geloescht(Auftrag, auftrag.id)


async def test_erster_einsatz_validierung(make_mandant, make_user, make_kunde, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    k1, k2 = await make_kunde(mandant=mandant), await make_kunde(mandant=mandant)
    einsatz = {"kunde_id": str(k1.id), "titel": "E", "leistungstyp": "wartung"}
    verschieden = await tool_aufrufen(mcp_client, token, "auftrag_speichern", {"titel": "A", "kunde_id": str(k2.id), "erster_einsatz": einsatz})
    assert verschieden["fehler"] is True and "verschiedene Kunden" in verschieden["text"]
    ohne_typ = await tool_aufrufen(
        mcp_client, token, "auftrag_speichern", {"titel": "A", "erster_einsatz": {"kunde_id": str(k1.id), "titel": "E"}}
    )
    assert ohne_typ["fehler"] is True
    assert await _auftraege(mandant.id) == []
    auftrag = await tool_aufrufen(mcp_client, token, "auftrag_speichern", {"titel": "Nur Akte", "kunde_id": str(k1.id)})
    aendern = await tool_aufrufen(
        mcp_client, token, "auftrag_speichern", {"id": auftrag["daten"]["erzeugt"][0]["id"], "erster_einsatz": einsatz}
    )
    assert aendern["fehler"] is True and "nur beim Anlegen" in aendern["text"]


async def test_einsatz_speichern_in_bestehenden_auftrag_neuer_auftrag_und_standard(make_mandant, make_user, make_kunde, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    kunde = await make_kunde(mandant=mandant)
    basis = {"kunde_id": str(kunde.id), "leistungstyp": "wartung"}
    erst = await tool_aufrufen(mcp_client, token, "auftrag_speichern", {"titel": "Akte", "kunde_id": str(kunde.id)})
    auftrag_id = uuid.UUID(erst["daten"]["erzeugt"][0]["id"])

    im_auftrag = await tool_aufrufen(mcp_client, token, "einsatz_speichern", {**basis, "titel": "E1", "auftrag_id": str(auftrag_id)})
    assert im_auftrag["fehler"] is False, im_auftrag["text"]
    assert [e["typ"] for e in im_auftrag["daten"]["erzeugt"]] == ["vorgang"]
    assert [v.titel for v in await _einsaetze(auftrag_id)] == ["E1"]

    for argumente in ({"neuer_auftrag": True}, {}):
        neu = await tool_aufrufen(mcp_client, token, "einsatz_speichern", {**basis, "titel": "Allein", **argumente})
        assert neu["fehler"] is False, neu["text"]
        assert [e["typ"] for e in neu["daten"]["erzeugt"]] == ["vorgang", "auftrag"]
        # Der Auto-Auftrag geht beim Rueckgaengig mit (kein leerer Auftrag bleibt zurueck).
        z = await tool_aufrufen(mcp_client, token, "rueckgaengig", {"aktion_id": neu["daten"]["aktion_id"]})
        assert z["fehler"] is False, z["text"]
        assert await _geloescht(Auftrag, uuid.UUID(neu["daten"]["erzeugt"][1]["id"]))

    beides = await tool_aufrufen(mcp_client, token, "einsatz_speichern", {**basis, "titel": "X", "auftrag_id": str(auftrag_id), "neuer_auftrag": True})
    assert beides["fehler"] is True and "nicht beides" in beides["text"]
    e1 = (await _einsaetze(auftrag_id))[0]
    umhaengen = await tool_aufrufen(mcp_client, token, "einsatz_speichern", {"id": str(e1.id), "auftrag_id": str(auftrag_id)})
    assert umhaengen["fehler"] is True and "verknuepfen" in umhaengen["text"]


async def test_vorgang_speichern_bleibt_alias_und_journal_traegt_aufgerufenen_namen(make_mandant, make_user, make_kunde, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    kunde = await make_kunde(mandant=mandant)
    tools = {t["name"]: t for t in (await mcp_rpc(mcp_client, token, "tools/list")).json()["result"]["tools"]}
    assert {"einsatz_speichern", "vorgang_speichern"} <= set(tools)
    assert "veraltet" in tools["vorgang_speichern"]["description"].lower() and "einsatz_speichern" in tools["vorgang_speichern"]["description"]
    assert tools["vorgang_speichern"]["inputSchema"]["properties"] == tools["einsatz_speichern"]["inputSchema"]["properties"]
    assert "tool" not in tools["einsatz_speichern"]["inputSchema"]["properties"]
    alt = await tool_aufrufen(mcp_client, token, "vorgang_speichern", {"kunde_id": str(kunde.id), "titel": "Alt", "leistungstyp": "beratung"})
    neu = await tool_aufrufen(mcp_client, token, "einsatz_speichern", {"kunde_id": str(kunde.id), "titel": "Neu", "leistungstyp": "beratung"})
    assert alt["fehler"] is False and neu["fehler"] is False
    j = (await tool_aufrufen(mcp_client, token, "lesen", {"typ": "ki_aktion", "id": alt["daten"]["aktion_id"]}))["daten"]
    assert j["tool"] == "vorgang_speichern"


async def test_umhaengen_loesen_gibt_einsatz_eigenen_auftrag_auch_bei_vorher_null(make_mandant, make_user, make_kunde, mcp_client):
    """Journal vor 0131 kann als Rueckweg {auftrag_id: null} enthalten: der Einsatz bekommt dann einen eigenen Auftrag."""
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    kunde = await make_kunde(mandant=mandant)
    erst = await tool_aufrufen(
        mcp_client, token, "auftrag_speichern",
        {"titel": "Akte", "erster_einsatz": {"kunde_id": str(kunde.id), "titel": "E", "leistungstyp": "wartung"}},
    )
    [auftrag] = await _auftraege(mandant.id)
    [einsatz] = await _einsaetze(auftrag.id)
    r = await tool_aufrufen(
        mcp_client, token, "verknuepfen",
        {"objekt_typ": "vorgang", "objekt_ids": [str(einsatz.id)], "mit_typ": "auftrag", "mit_id": str(auftrag.id), "loesen": True},
    )
    assert r["fehler"] is False, r["text"]
    async with system_session(grund="test") as s:
        neu = await s.get(Vorgang, einsatz.id)
    assert neu.auftrag_id is not None and neu.auftrag_id != auftrag.id
    p = await mcp_client.patch(f"/api/vorgaenge/{einsatz.id}", json={"auftrag_id": None}, headers=kopf)
    assert p.status_code == 200 and p.json()["auftrag_id"] != str(auftrag.id)


async def test_lesen_und_auflisten_auftrag(make_mandant, make_user, make_kunde, mcp_client):
    mandant, admin, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    kunde = await make_kunde(mandant=mandant)
    erst = await tool_aufrufen(
        mcp_client, token, "auftrag_speichern",
        {"titel": "Wallbox Hof", "erster_einsatz": {"kunde_id": str(kunde.id), "titel": "Montage", "leistungstyp": "installation"}},
    )
    auftrag_id = erst["daten"]["erzeugt"][0]["id"]
    gelesen = (await tool_aufrufen(mcp_client, token, "lesen", {"typ": "auftrag", "id": auftrag_id}))["daten"]
    assert gelesen["auftrag"]["auftragsnummer"].startswith("A-")
    assert [e["titel"] for e in gelesen["auftrag"]["einsaetze"]] == ["Montage"] and "summen" in gelesen["auftrag"]
    assert "dokumente" in gelesen
    kurz = (await tool_aufrufen(mcp_client, token, "lesen", {"typ": "auftrag", "id": auftrag_id, "umfang": "kurz"}))["daten"]
    assert "dokumente" not in kurz

    liste = (await tool_aufrufen(mcp_client, token, "auflisten", {"typ": "auftrag", "filter": {"nur_offen": True, "q": "Wallbox"}}))
    assert liste["fehler"] is False, liste["text"]
    assert [e["titel"] for e in liste["daten"]["eintraege"]] == ["Wallbox Hof"]
    keine = await tool_aufrufen(mcp_client, token, "auflisten", {"typ": "auftrag", "filter": {"status": "abgerechnet"}})
    assert keine["daten"]["eintraege"] == []
    ungueltig = await tool_aufrufen(mcp_client, token, "auflisten", {"typ": "auftrag", "filter": {"status": "neu"}})
    assert ungueltig["fehler"] is True

    nummer = gelesen["auftrag"]["auftragsnummer"]
    treffer = (await tool_aufrufen(mcp_client, token, "suchen", {"text": nummer, "typ": "auftrag"}))["daten"]["treffer"]
    assert [t["id"] for t in treffer] == [auftrag_id] and treffer[0]["nummer"] == nummer


async def test_anleitung_und_glossar_nennen_auftrag_als_akte(mcp_client):
    from app.mcp.server import ANLEITUNG, _BEGRIFFE

    assert "Einsatz: ein Arbeitsschritt" in ANLEITUNG and 'was Mitarbeiter im Alltag "Auftrag" nennen' not in ANLEITUNG
    glossar = _BEGRIFFE.read_text(encoding="utf-8")
    assert "A-…" in glossar and "V-…" in glossar
