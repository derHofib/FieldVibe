"""Feld-Projektseite: Techniker ohne projekte.sehen liest Kopf, Auftraege, Boards, Plaene und eigene Karten,
sobald er im Projekt mitarbeitet (eigener Einsatz im Auftrag/Projekt) -- sonst 404; Budget bleibt gesperrt."""
import uuid

import pytest

from app.db.session import system_session
from app.models.projekt import ProjektAufgabe
from tests.projekt_helfer import admin_kopf, boards, custom_kopf, projekt_anlegen
from tests.test_projekt_dateien import _hoch


async def _projekt_mit_einsatz(client, make_mandant, make_user, make_kunde, make_vorgang, *, direkt: bool = False):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    p = await projekt_anlegen(client, h, "Neubau")
    techniker, kopf = await custom_kopf(client, mandant, {"projekte": {"zeitplan_sehen"}})
    auftrag = (
        await client.post("/api/auftraege", headers=h, json={"titel": "A", "kunde_id": str(kunde.id), "projekt_id": p["id"]})
    ).json()
    extra = {"projekt_id": uuid.UUID(p["id"])} if direkt else {"auftrag_id": uuid.UUID(auftrag["id"])}
    await make_vorgang(mandant=mandant, kunde=kunde, zugewiesener_user_id=techniker.id, **extra)
    return mandant, admin, h, p, techniker, kopf


@pytest.mark.asyncio
@pytest.mark.parametrize("direkt", [False, True])
async def test_techniker_mit_einsatz_liest_feldseite(client, make_mandant, make_user, make_kunde, make_vorgang, direkt):
    mandant, admin, h, p, techniker, kopf = await _projekt_mit_einsatz(
        client, make_mandant, make_user, make_kunde, make_vorgang, direkt=direkt
    )
    plan = (await _hoch(client, h, p["id"], "plan.pdf", ordner="Pläne")).json()
    await _hoch(client, h, p["id"], "kalkulation.pdf", ordner="Verträge")
    bid = (await boards(client, h, p["id"]))["kanban"][0]["id"]
    async with system_session(grund="test") as s:
        s.add(ProjektAufgabe(mandant_id=mandant.id, projekt_id=uuid.UUID(p["id"]), board_id=uuid.UUID(bid), titel="Meine Karte", typ="aufgabe", zugewiesen_an=techniker.id, erstellt_von=admin.id))
        s.add(ProjektAufgabe(mandant_id=mandant.id, projekt_id=uuid.UUID(p["id"]), board_id=uuid.UUID(bid), titel="Fremde Karte", typ="aufgabe", zugewiesen_an=admin.id, erstellt_von=admin.id))

    r = await client.get(f"/api/projekte/by-nummer/{p['projektnummer']}", headers=kopf)
    assert r.status_code == 200 and r.json()["id"] == p["id"]
    assert (await client.get(f"/api/projekte/{p['id']}", headers=kopf)).status_code == 200
    assert (await client.get(f"/api/projekte/{p['id']}/boards", headers=kopf)).status_code == 200
    assert (await client.get(f"/api/projekte/{p['id']}/auftraege", headers=kopf)).status_code == 200

    dateien = (await client.get(f"/api/projekte/{p['id']}/dateien", headers=kopf)).json()["dateien"]
    assert [d["dateiname"] for d in dateien] == ["plan.pdf"]
    assert (await client.get(f"/api/projekte/{p['id']}/dateien/{plan['id']}/url", headers=kopf)).status_code == 200

    karten = await client.get(f"/api/projekt-aufgaben?projekt_id={p['id']}&erledigt=alle", headers=kopf)
    assert karten.status_code == 200
    assert [k["titel"] for k in karten.json()] == ["Meine Karte"]

    # Gesperrt bleiben Budget, Team, Kommentare und die Uebersicht des Office
    assert (await client.get(f"/api/projekte/{p['id']}/budget", headers=kopf)).status_code in (403, 404)
    assert (await client.get(f"/api/projekte/{p['id']}/team", headers=kopf)).status_code == 403
    assert (await client.get(f"/api/projekte/{p['id']}/uebersicht", headers=kopf)).status_code == 403


@pytest.mark.asyncio
async def test_techniker_ohne_mitarbeit_bekommt_404(client, make_mandant, make_user):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h)
    _, kopf = await custom_kopf(client, mandant, {"projekte": {"zeitplan_sehen"}})
    assert (await client.get(f"/api/projekte/by-nummer/{p['projektnummer']}", headers=kopf)).status_code == 404
    assert (await client.get(f"/api/projekte/{p['id']}", headers=kopf)).status_code == 404
    assert (await client.get(f"/api/projekte/{p['id']}/boards", headers=kopf)).status_code == 404
    assert (await client.get(f"/api/projekte/{p['id']}/auftraege", headers=kopf)).status_code == 404
    assert (await client.get(f"/api/projekt-aufgaben?projekt_id={p['id']}", headers=kopf)).status_code == 403


@pytest.mark.asyncio
async def test_techniker_ohne_zeitplan_recht_bleibt_gesperrt(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, admin, h, p, techniker, _ = await _projekt_mit_einsatz(client, make_mandant, make_user, make_kunde, make_vorgang)
    _, kopf = await custom_kopf(client, mandant, {"kunden": {"sehen"}})
    assert (await client.get(f"/api/projekte/{p['id']}", headers=kopf)).status_code == 404
