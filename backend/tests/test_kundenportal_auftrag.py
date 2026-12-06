"""Kundenportal: Ihre Auftraege. Nur Auftraege des angemeldeten Kunden, Einsaetze als Termine, Dokumente nur freigegeben."""
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import update

from app.db.session import system_session
from app.models.angebot import Angebot
from app.models.form_modul import FormSubmission
from app.models.rechnung import Rechnung
from app.models.termin import Termin
from tests.conftest import auth_headers, login
from tests.test_auftrag_zentral import _admin, _dokumente_anlegen
from tests.test_kundenportal import _kunden_login, _make_zugang


async def _portal(client, mandant, kunde, email) -> dict:
    await _make_zugang(mandant, kunde, email=email)
    return auth_headers((await _kunden_login(client, email, "kunden-pw-123"))["access_token"])


async def test_portal_auftraege_nur_eigene_und_nur_freigegebene_dokumente(
    client, make_mandant, make_user, make_kunde, make_vorgang
):
    mandant, admin, admin_kopf = await _admin(client, make_mandant, make_user)
    kunde, anderer_kunde = await make_kunde(mandant=mandant), await make_kunde(mandant=mandant)
    e1, e2, rechnung, abschlag, angebot = await _dokumente_anlegen(client, admin_kopf, mandant, admin, kunde, make_vorgang)
    fremd = await make_vorgang(mandant=mandant, kunde=anderer_kunde, titel="Fremder Einsatz")
    kopf = await _portal(client, mandant, kunde, "portal-auftrag@example.de")

    # Entwurf: weder Angebot noch Rechnungen noch Formular (nicht kundensichtbar) erscheinen.
    liste = (await client.get("/api/kundenportal/auftraege", headers=kopf)).json()
    assert [a["id"] for a in liste] == [str(e1.auftrag_id)]
    assert liste[0]["dokumente"] == []
    assert fremd.auftrag_id is not None and str(fremd.auftrag_id) not in {a["id"] for a in liste}

    jetzt = datetime.now(timezone.utc)
    async with system_session(grund="test") as s:
        await s.execute(update(Angebot).where(Angebot.id == uuid.UUID(angebot["id"])).values(status="versendet"))
        await s.execute(update(Rechnung).where(Rechnung.id.in_([uuid.UUID(rechnung["id"]), uuid.UUID(abschlag["id"])])).values(status="versendet"))
        await s.execute(update(FormSubmission).where(FormSubmission.vorgang_id == e1.id).values(kundensichtbar=True))
        s.add(Termin(mandant_id=mandant.id, vorgang_id=e2.id, techniker_id=admin.id, erstellt_von=admin.id, titel="t",
                     start_at=jetzt + timedelta(days=2), ende_at=jetzt + timedelta(days=2, hours=1)))

    detail = (await client.get(f"/api/kundenportal/auftraege/{e1.auftrag_id}", headers=kopf)).json()
    assert detail["auftragsnummer"].startswith("A-") and detail["status"] in ("offen", "angebot")
    assert {d["art"] for d in detail["dokumente"]} == {"angebot", "rechnung", "abschlag", "formular"}
    portal_pfade = {d["art"]: d for d in detail["dokumente"]}
    assert portal_pfade["angebot"]["download_url"] == f"/api/kundenportal/angebote/{angebot['id']}/pdf"
    assert portal_pfade["rechnung"]["download_url"] == f"/api/kundenportal/rechnungen/{rechnung['id']}/pdf"
    assert portal_pfade["formular"]["download_url"] is None
    for d in detail["dokumente"]:
        for url in (d["download_url"], d["vorschau_url"], d["link"]):
            assert url is None or url.startswith(("/api/kundenportal/", "/portal/"))
    assert {e["titel"] for e in detail["einsaetze"]} == {"E1", "E2"}
    assert detail["naechster_termin"]["einsatz_titel"] == "E2"
    assert {e["titel"]: e["termin_start"] is not None for e in detail["einsaetze"]} == {"E1": False, "E2": True}
    # Keine internen Felder: nur Whitelist
    assert set(detail["einsaetze"][0]) == {"id", "titel", "status", "termin_start"}

    pdf = await client.get(portal_pfade["angebot"]["download_url"], headers=kopf)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")


async def test_portal_auftrag_detail_kunden_und_mandantentrennung(client, make_mandant, make_user, make_kunde, make_vorgang):
    mandant, _, _ = await _admin(client, make_mandant, make_user)
    anderer_mandant, _, _ = await _admin(client, make_mandant, make_user)
    kunde, anderer_kunde = await make_kunde(mandant=mandant), await make_kunde(mandant=mandant)
    fremd_mandant_kunde = await make_kunde(mandant=anderer_mandant)
    eigen = await make_vorgang(mandant=mandant, kunde=kunde)
    fremd = await make_vorgang(mandant=mandant, kunde=anderer_kunde)
    fremd_mandant = await make_vorgang(mandant=anderer_mandant, kunde=fremd_mandant_kunde)
    kopf = await _portal(client, mandant, kunde, "portal-trennung@example.de")

    assert (await client.get(f"/api/kundenportal/auftraege/{eigen.auftrag_id}", headers=kopf)).status_code == 200
    for fremde_id in (fremd.auftrag_id, fremd_mandant.auftrag_id, uuid.uuid4()):
        assert (await client.get(f"/api/kundenportal/auftraege/{fremde_id}", headers=kopf)).status_code == 404
    assert (await client.get("/api/kundenportal/auftraege")).status_code in (401, 403)


async def test_portal_auftrag_ohne_einsatz_zeigt_angebot_zum_annehmen(client, make_mandant, make_user, make_kunde):
    mandant, _, admin_kopf = await _admin(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    kopf = await _portal(client, mandant, kunde, "portal-ohne-einsatz@example.de")
    auftrag = (await client.post("/api/auftraege", headers=admin_kopf, json={"titel": "Dach", "kunde_id": str(kunde.id)})).json()
    angebot = (
        await client.post(
            "/api/angebote", headers=admin_kopf,
            json={"kunde_id": str(kunde.id), "auftrag_id": auftrag["id"], "positionen": [{"beschreibung": "x", "einzelpreis": "5"}]},
        )
    ).json()
    await client.patch(f"/api/angebote/{angebot['id']}", headers=admin_kopf, json={"status": "versendet"})
    detail = (await client.get(f"/api/kundenportal/auftraege/{auftrag['id']}", headers=kopf)).json()
    assert detail["status"] == "angebot" and detail["einsaetze"] == []
    assert [d["art"] for d in detail["dokumente"]] == ["angebot"]
