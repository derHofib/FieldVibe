"""Etappe C: Kennzahlen der Projektliste, Reiter "Plan" (Auslastung, Noch nicht eingeplant, Plan pruefen) und
"Neues Projekt" mit Vorlage (Zeitplan, Boards, Ordner, erster Auftrag)."""
import uuid
from datetime import date, datetime, time, timedelta, timezone

import pytest
from sqlalchemy import select, update

from app.core.zeit import montag_der_woche
from app.db.session import system_session
from app.models.abwesenheit import Abwesenheitsantrag
from app.models.arbeitszeit import ArbeitszeitSoll
from app.models.auftrag import Auftrag
from app.models.termin import Termin
from app.services.projekt_akte_service import heute
from tests.projekt_helfer import admin_kopf, boards, custom_kopf, projekt_anlegen

HEUTE = heute()


def _ts(tag: date, stunde: int) -> datetime:
    return datetime.combine(tag, time(stunde), tzinfo=timezone.utc)


async def _element(client, h, pid, typ, titel, **kw) -> dict:
    resp = await client.post(f"/api/projekte/{pid}/zeitplan/elemente", headers=h, json={"typ": typ, "titel": titel, **kw})
    assert resp.status_code == 200, resp.text
    return resp.json()


async def _zuordnen(client, h, pid, *auftrag_ids):
    resp = await client.post(
        f"/api/projekte/{pid}/auftraege/zuordnen", headers=h, json={"auftrag_ids": [str(a) for a in auftrag_ids]}
    )
    assert resp.status_code == 200, resp.text


async def _kennzahlen(client, h) -> dict[str, dict]:
    resp = await client.get("/api/projekte/kennzahlen", headers=h)
    assert resp.status_code == 200, resp.text
    return {k["projekt_id"]: k for k in resp.json()}


# --- Kennzahlen der Projektliste ----------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_kennzahlen_braucht_dich_meilenstein_und_budget(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    p = await projekt_anlegen(client, h, "Steuerpult", kunde_id=str(kunde.id), budget_reserve="100")
    leer = await projekt_anlegen(client, h, "Ohne alles")
    e1 = await make_vorgang(mandant=mandant, kunde=kunde, titel="E1")
    await _zuordnen(client, h, p["id"], e1.auftrag_id)

    assert (
        await client.post(
            f"/api/projekte/{p['id']}/behinderungen", headers=h, json={"beginn": str(HEUTE), "ursache": "Statik fehlt"}
        )
    ).status_code == 201
    await _element(client, h, p["id"], "meilenstein", "Abnahme alt", start_am=str(HEUTE - timedelta(days=3)))
    await _element(client, h, p["id"], "meilenstein", "Abnahme neu", start_am=str(HEUTE + timedelta(days=5)))
    # Ein angebotener Auftrag, aelter als 5 Tage
    e2 = await make_vorgang(mandant=mandant, kunde=kunde, titel="Nachtrag")
    async with system_session(grund="test") as s:
        await s.execute(
            update(Auftrag)
            .where(Auftrag.id == e2.auftrag_id)
            .values(status="angebot", created_at=datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=10))
        )
    await _zuordnen(client, h, p["id"], e2.auftrag_id)

    k = await _kennzahlen(client, h)
    z = k[p["id"]]
    assert z["braucht_dich"]["behinderungen"] == 1
    assert z["braucht_dich"]["meilensteine_ueberfaellig"] == 1
    assert z["braucht_dich"]["angebote_offen"] == 1
    assert z["braucht_dich"]["gesamt"] == 3
    # Der ueberfaellige Meilenstein bleibt der naechste, bis er erreicht ist.
    assert z["naechster_meilenstein"]["titel"] == "Abnahme alt" and z["naechster_meilenstein"]["ueberfaellig"] is True
    assert z["budget"]["kosten_plan"] == "100.00" and z["budget"]["kosten_ist"] == "0.00"
    assert z["budget"]["ueber_plan"] is False

    assert k[leer["id"]]["braucht_dich"]["gesamt"] == 0 and k[leer["id"]]["naechster_meilenstein"] is None

    # Kennzahlen stimmen mit der Uebersicht der Akte ueberein (gleiche Regeln).
    ueb = (await client.get(f"/api/projekte/{p['id']}/uebersicht", headers=h)).json()
    assert len(ueb["braucht_dich"]) == z["braucht_dich"]["gesamt"]


@pytest.mark.asyncio
async def test_kennzahlen_ohne_budgetrecht_und_mandantentrennung(client, make_mandant, make_user):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h, "Eigenes")
    _, _, h_fremd = await admin_kopf(client, make_mandant, make_user, name="Fremdbetrieb")
    fremd = await projekt_anlegen(client, h_fremd, "Fremdes")

    k = await _kennzahlen(client, h)
    assert p["id"] in k and fremd["id"] not in k
    assert k[p["id"]]["budget"] is not None

    _, h_custom = await custom_kopf(client, mandant, {"projekte": {"sehen"}})
    k = await _kennzahlen(client, h_custom)
    assert k[p["id"]]["budget"] is None

    _, h_ohne = await custom_kopf(client, mandant, {"vorgaenge": {"sehen"}})
    assert (await client.get("/api/projekte/kennzahlen", headers=h_ohne)).status_code == 403


# --- Reiter "Plan" ------------------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_plan_auslastung_ueber_alle_projekte_mit_soll_und_abwesenheit(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    techniker = await make_user(mandant=mandant, role="techniker", name="Ali Yildiz")
    kunde = await make_kunde(mandant=mandant)
    p = await projekt_anlegen(client, h, "Plan", kunde_id=str(kunde.id))
    e1 = await make_vorgang(mandant=mandant, kunde=kunde, titel="Wallboxen", zugewiesener_user_id=techniker.id)
    ohne_termin = await make_vorgang(mandant=mandant, kunde=kunde, titel="Netzbetreiber anmelden")
    await _zuordnen(client, h, p["id"], e1.auftrag_id, ohne_termin.auftrag_id)
    anderes = await make_vorgang(mandant=mandant, kunde=kunde, titel="Anderes Projekt")

    montag = montag_der_woche(HEUTE)
    async with system_session(grund="test") as s:
        s.add(
            ArbeitszeitSoll(
                mandant_id=mandant.id, user_id=techniker.id, gueltig_ab=date(2020, 1, 1),
                stunden_mo=8, stunden_di=8, stunden_mi=8, stunden_do=8, stunden_fr=8, stunden_sa=0, stunden_so=0,
            )
        )
        # Diese Woche: 30 h im Projekt + 14 h woanders = 44 h gegen Soll 40 -> ueberplant
        for tag, stunden, vorgang in ((0, 10, e1), (1, 10, e1), (2, 10, e1), (3, 10, anderes), (4, 4, anderes)):
            t = montag + timedelta(days=tag)
            s.add(Termin(mandant_id=mandant.id, vorgang_id=vorgang.id, techniker_id=techniker.id, erstellt_von=admin.id,
                         titel="T", start_at=_ts(t, 6), ende_at=_ts(t, 6 + stunden)))
        # Abgesagt zaehlt nicht
        s.add(Termin(mandant_id=mandant.id, vorgang_id=e1.id, techniker_id=techniker.id, erstellt_von=admin.id,
                     titel="abgesagt", status="abgesagt", start_at=_ts(montag, 18), ende_at=_ts(montag, 20)))
        # Naechste Woche zwei Tage Urlaub
        s.add(Abwesenheitsantrag(mandant_id=mandant.id, user_id=techniker.id, art="urlaub", status="genehmigt",
                                 von=montag + timedelta(days=7), bis=montag + timedelta(days=8), erstellt_von=techniker.id))

    resp = await client.get(f"/api/projekte/{p['id']}/plan?von={montag}&wochen=2", headers=h)
    assert resp.status_code == 200, resp.text
    plan = resp.json()
    assert [w["montag"] for w in plan["wochen"]] == [str(montag), str(montag + timedelta(days=7))]
    ali = next(a for a in plan["auslastung"] if a["name"] == "Ali Yildiz")
    assert ali["zellen"][0]["stunden"] == 44 and ali["zellen"][0]["soll_stunden"] == 40
    assert ali["zellen"][1]["stunden"] == 0 and ali["zellen"][1]["soll_stunden"] == 24
    assert ali["zellen"][1]["abwesend_tage"] == 2
    # Admin hat kein Arbeitszeitmodell: Soll bleibt leer statt erfunden.
    assert all(a["name"] != admin.name or a["zellen"][0]["soll_stunden"] is None for a in plan["auslastung"])

    assert any(x["art"] == "ueberplant" and "Ali Yildiz" in x["text"] for x in plan["hinweise"])
    titel = [n["titel"] for n in plan["nicht_eingeplant"]]
    assert "Netzbetreiber anmelden" in titel and "Wallboxen" not in titel


@pytest.mark.asyncio
async def test_plan_fremdes_projekt_404(client, make_mandant, make_user):
    _, _, h = await admin_kopf(client, make_mandant, make_user)
    _, _, h_fremd = await admin_kopf(client, make_mandant, make_user, name="Fremdbetrieb")
    fremd = await projekt_anlegen(client, h_fremd, "Fremdes")
    assert (await client.get(f"/api/projekte/{fremd['id']}/plan", headers=h)).status_code == 404


# --- Neues Projekt mit Vorlage ------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_projekt_aus_vorlage_mit_boards_ordnern_und_erstem_auftrag(client, make_mandant, make_user, make_kunde):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    quelle = await projekt_anlegen(client, h, "Muster")
    resp = await client.post(
        f"/api/projekte/{quelle['id']}/boards", headers=h, json={"name": "Mängel und Abnahme", "art": "kanban", "vorlage": "maengel"}
    )
    assert resp.status_code == 201, resp.text
    phase = await _element(client, h, quelle["id"], "phase", "Planung")
    await _element(client, h, quelle["id"], "schritt", "Aufmaß", phase_id=next(e["id"] for e in phase["elemente"] if e["titel"] == "Planung"),
                   start_am="2026-01-05", ende_am="2026-01-09")
    await _element(client, h, quelle["id"], "meilenstein", "Abnahme", start_am="2026-01-20")
    vorlage = await client.post(f"/api/projekt-vorlagen/aus-projekt/{quelle['id']}", headers=h, json={"name": "Sanierung"})
    assert vorlage.status_code == 201, vorlage.text
    v = vorlage.json()
    assert v["boards"] == ["Aufgaben", "Mängel und Abnahme"]
    assert "Pläne" in v["ordner"]
    assert v["anzahl_schritte"] == 1 and v["anzahl_meilensteine"] == 1

    liste = (await client.get("/api/projekt-vorlagen", headers=h)).json()
    assert next(x for x in liste if x["id"] == v["id"])["boards"] == ["Aufgaben", "Mängel und Abnahme"]

    neu = await projekt_anlegen(
        client, h, "Sanierung Am Hang", kunde_id=str(kunde.id), start_am="2027-01-11", ende_am="2027-03-26",
        vorlage_id=v["id"], erster_auftrag=True,
    )
    namen = [b["name"] for b in (await boards(client, h, neu["id"]))["kanban"]]
    assert namen == ["Aufgaben", "Mängel und Abnahme"]
    zp = (await client.get(f"/api/projekte/{neu['id']}/zeitplan", headers=h)).json()
    schritt = next(e for e in zp["elemente"] if e["titel"] == "Aufmaß")
    meilenstein = next(e for e in zp["elemente"] if e["titel"] == "Abnahme")
    assert schritt["start_am"] == "2027-01-11" and meilenstein["start_am"] == "2027-01-26"
    assert neu["anzahl_auftraege"] == 1
    async with system_session(grund="test") as s:
        auftrag = (await s.execute(select(Auftrag).where(Auftrag.projekt_id == uuid.UUID(neu["id"])))).scalar_one()
        assert auftrag.titel == "Sanierung Am Hang" and auftrag.kunde_id == kunde.id


@pytest.mark.asyncio
async def test_projekt_ohne_vorlage_bleibt_standard_und_vorlage_fremd_400(client, make_mandant, make_user):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    neu = await projekt_anlegen(client, h, "Leer")
    assert [b["name"] for b in (await boards(client, h, neu["id"]))["kanban"]] == ["Aufgaben"]
    assert neu["anzahl_auftraege"] == 0

    _, _, h_fremd = await admin_kopf(client, make_mandant, make_user, name="Fremdbetrieb")
    fremde_quelle = await projekt_anlegen(client, h_fremd, "Fremd")
    await _element(client, h_fremd, fremde_quelle["id"], "meilenstein", "M", start_am="2026-01-20")
    fremde_vorlage = (
        await client.post(f"/api/projekt-vorlagen/aus-projekt/{fremde_quelle['id']}", headers=h_fremd, json={"name": "F"})
    ).json()
    resp = await client.post("/api/projekte", headers=h, json={"name": "X", "vorlage_id": fremde_vorlage["id"]})
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_erster_auftrag_braucht_recht(client, make_mandant, make_user):
    mandant, _, _ = await admin_kopf(client, make_mandant, make_user)
    _, h_custom = await custom_kopf(client, mandant, {"projekte": {"sehen", "erstellen"}})
    resp = await client.post("/api/projekte", headers=h_custom, json={"name": "X", "erster_auftrag": True})
    assert resp.status_code == 403
    resp = await client.post("/api/projekte", headers=h_custom, json={"name": "X"})
    assert resp.status_code == 201, resp.text
