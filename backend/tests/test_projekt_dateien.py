"""Projektablage (Etappe A) und Portal-Dateien (Etappe D): Upload gegen moto, Planstaende, Ordner, Dateien aus
Auftraegen, Feld-Sicht, Papierkorb und Kundenportal-Freigabe."""
import io
import uuid

import pytest
from PIL import Image
from sqlalchemy import select

from app.db.session import system_session
from app.models.projekt import ProjektAufgabe
from app.models.projekt_akte import ProjektDatei
from tests.conftest import auth_headers
from tests.projekt_helfer import admin_kopf, custom_kopf, projekt_anlegen
from tests.test_kundenportal import _kunden_login, _make_zugang

PDF = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"


async def _hoch(client, h, projekt_id, name="plan.pdf", inhalt=PDF, mime="application/pdf", **felder):
    return await client.post(
        f"/api/projekte/{projekt_id}/dateien",
        headers=h,
        files={"datei": (name, io.BytesIO(inhalt), mime)},
        data={k: str(v) for k, v in felder.items()},
    )


@pytest.mark.asyncio
async def test_upload_liste_url_und_inhalt_im_s3(client, make_mandant, make_user):
    mandant, _, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h)

    resp = await _hoch(client, h, p["id"], ordner="Pläne/EG", stand="Rev. A")
    assert resp.status_code == 201, resp.text
    datei = resp.json()
    assert datei["ordner"] == "Pläne/EG" and datei["stand"] == "Rev. A" and datei["sichtbar_feld"] is True

    liste = (await client.get(f"/api/projekte/{p['id']}/dateien", headers=h)).json()
    assert [d["dateiname"] for d in liste["dateien"]] == ["plan.pdf"]
    assert {"Pläne", "Pläne/EG"} <= {o["pfad"] for o in liste["ordner"]}

    url = (await client.get(f"/api/projekte/{p['id']}/dateien/{datei['id']}/url", headers=h)).json()
    assert url["url"].startswith("http") and url["vorschau_url"]
    async with system_session(grund="test") as s:
        key = (await s.execute(select(ProjektDatei.object_key).where(ProjektDatei.id == uuid.UUID(datei["id"])))).scalar_one()
    assert key.startswith(f"mandanten/{mandant.id}/projekte/{p['id']}/")
    from app.services import storage_service

    assert await storage_service.download_bytes(key) == PDF


@pytest.mark.asyncio
async def test_upload_ablehnungen_aktive_inhalte_und_zu_gross(client, make_mandant, make_user):
    _, _, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h)
    assert (await _hoch(client, h, p["id"], "evil.html", b"<script>", "text/html")).status_code in (400, 415, 422)
    assert (await _hoch(client, h, p["id"], "bild.svg", b"<svg/>", "image/svg+xml")).status_code in (400, 415, 422)
    gross = await _hoch(client, h, p["id"], "gross.pdf", b"0" * (15 * 1024 * 1024 + 1))
    assert gross.status_code == 400
    assert (await client.get(f"/api/projekte/{p['id']}/dateien", headers=h)).json()["dateien"] == []


@pytest.mark.asyncio
async def test_planstand_kette_und_nur_aktuell(client, make_mandant, make_user):
    _, _, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h)
    a = (await _hoch(client, h, p["id"], "grundriss.pdf", ordner="Pläne", stand="A")).json()
    b = (await _hoch(client, h, p["id"], "grundriss.pdf", ersetzt_id=a["id"], stand="B")).json()
    c = (await _hoch(client, h, p["id"], "grundriss.pdf", ersetzt_id=b["id"], stand="C")).json()

    aktuell = (await client.get(f"/api/projekte/{p['id']}/dateien", headers=h)).json()["dateien"]
    assert [d["id"] for d in aktuell] == [c["id"]] and aktuell[0]["aeltere_staende"] == 2 and aktuell[0]["ordner"] == "Pläne"
    alle = (await client.get(f"/api/projekte/{p['id']}/dateien?nur_aktuell=false", headers=h)).json()["dateien"]
    assert {d["id"] for d in alle} == {a["id"], b["id"], c["id"]}

    staende = (await client.get(f"/api/projekte/{p['id']}/dateien/{c['id']}/staende", headers=h)).json()
    assert [s["stand"] for s in staende] == ["B", "A"]
    # Auf einen schon ersetzten Stand darf nicht erneut aufgesetzt werden (keine Verzweigung)
    assert (await _hoch(client, h, p["id"], "x.pdf", ersetzt_id=a["id"])).status_code == 409

    # Aenderungen an Ordner/Sichtbarkeit gelten fuer die ganze Kette
    resp = await client.patch(f"/api/projekte/{p['id']}/dateien/{c['id']}", headers=h, json={"ordner": "Pläne/OG", "sichtbar_portal": True})
    assert resp.status_code == 200
    async with system_session(grund="test") as s:
        zeilen = (await s.execute(select(ProjektDatei.ordner, ProjektDatei.sichtbar_portal).where(ProjektDatei.projekt_id == uuid.UUID(p["id"])))).all()
    assert set(zeilen) == {("Pläne/OG", True)}

    # Loeschen des aktuellen Stands macht den vorherigen wieder zum aktuellen
    assert (await client.delete(f"/api/projekte/{p['id']}/dateien/{c['id']}", headers=h)).status_code == 204
    aktuell = (await client.get(f"/api/projekte/{p['id']}/dateien", headers=h)).json()["dateien"]
    assert [d["id"] for d in aktuell] == [b["id"]]


@pytest.mark.asyncio
async def test_ordner_anlegen_filtern_und_loeschen(client, make_mandant, make_user):
    _, _, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h)
    assert (await client.post(f"/api/projekte/{p['id']}/ordner", headers=h, json={"pfad": "Verträge/Nachunternehmer"})).status_code == 201
    await _hoch(client, h, p["id"], "a.pdf", ordner="Verträge")
    await _hoch(client, h, p["id"], "b.pdf", ordner="Sonstiges")
    nur = (await client.get(f"/api/projekte/{p['id']}/dateien?ordner=Verträge", headers=h)).json()["dateien"]
    assert [d["dateiname"] for d in nur] == ["a.pdf"]
    such = (await client.get(f"/api/projekte/{p['id']}/dateien?suche=b.p", headers=h)).json()["dateien"]
    assert [d["dateiname"] for d in such] == ["b.pdf"]
    # Pfad-Tricks werden abgelehnt
    assert (await client.post(f"/api/projekte/{p['id']}/ordner", headers=h, json={"pfad": "../geheim"})).status_code in (400, 422)
    assert (await client.delete(f"/api/projekte/{p['id']}/ordner?pfad=Verträge/Nachunternehmer", headers=h)).status_code == 204


@pytest.mark.asyncio
async def test_dateien_aus_auftraegen_und_auftragsakte(client, make_mandant, make_user, make_kunde):
    mandant, _, h = await admin_kopf(client, make_mandant, make_user)
    kunde = await make_kunde(mandant=mandant)
    p = await projekt_anlegen(client, h, kunde_id=str(kunde.id))
    auftrag = (
        await client.post(
            "/api/auftraege",
            headers=h,
            json={"titel": "A1", "kunde_id": str(kunde.id), "projekt_id": p["id"], "erster_einsatz": {"kunde_id": str(kunde.id), "titel": "E1", "abrechnungsart": "aufwand", "leistungstyp": "stoerung"}},
        )
    ).json()
    einsatz = auftrag["einsaetze"][0]
    bild = io.BytesIO()
    Image.new("RGB", (8, 8), "red").save(bild, "JPEG")
    foto = await client.post(
        f"/api/vorgaenge/{einsatz['id']}/events/foto",
        headers=h,
        files={"file": ("f.jpg", io.BytesIO(bild.getvalue()), "image/jpeg")},
    )
    assert foto.status_code == 201, foto.text

    zugeordnet = (await _hoch(client, h, p["id"], "auftragsplan.pdf", auftrag_id=auftrag["id"])).json()
    assert zugeordnet["auftragsnummer"] == auftrag["auftragsnummer"]
    # Fremder Auftrag (anderes Projekt) ist nicht zuordenbar
    anderes = await projekt_anlegen(client, h, "Anderes")
    assert (await _hoch(client, h, anderes["id"], "x.pdf", auftrag_id=auftrag["id"])).status_code == 422

    liste = (await client.get(f"/api/projekte/{p['id']}/dateien", headers=h)).json()
    assert liste["auftraege"][0]["auftragsnummer"] == auftrag["auftragsnummer"] and liste["auftraege"][0]["anzahl"] == 1

    aus = (await client.get(f"/api/projekte/{p['id']}/dateien/aus-auftraegen", headers=h)).json()
    assert aus and all(d["auftragsnummer"] == auftrag["auftragsnummer"] for d in aus)
    # Die Projektdatei erscheint dort nicht doppelt, wohl aber in der Akte des Auftrags
    assert not [d for d in aus if d["titel"] == "auftragsplan.pdf"]
    dokumente = (await client.get(f"/api/auftraege/{auftrag['id']}/dokumente", headers=h)).json()
    assert "auftragsplan.pdf" in [d["titel"] for d in dokumente]


@pytest.mark.asyncio
async def test_feld_sicht_nur_freigegebene_dateien_mit_mitarbeit(client, make_mandant, make_user):
    mandant, admin, h = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h)
    plan = (await _hoch(client, h, p["id"], "plan.pdf", ordner="Pläne")).json()
    intern = (await _hoch(client, h, p["id"], "kalkulation.pdf", ordner="Verträge")).json()
    assert plan["sichtbar_feld"] and not intern["sichtbar_feld"]

    techniker, kopf = await custom_kopf(client, mandant, {"projekte": {"zeitplan_sehen"}})
    # Ohne Mitarbeit kein Zugriff
    assert (await client.get(f"/api/projekte/{p['id']}/dateien", headers=kopf)).status_code == 403

    async with system_session(grund="test") as s:
        s.add(ProjektAufgabe(mandant_id=mandant.id, projekt_id=uuid.UUID(p["id"]), titel="Schritt", typ="schritt", zugewiesen_an=techniker.id, erstellt_von=admin.id))
    liste = (await client.get(f"/api/projekte/{p['id']}/dateien", headers=kopf)).json()
    assert [d["dateiname"] for d in liste["dateien"]] == ["plan.pdf"]
    assert (await client.get(f"/api/projekte/{p['id']}/dateien/{plan['id']}/url", headers=kopf)).status_code == 200
    assert (await client.get(f"/api/projekte/{p['id']}/dateien/{intern['id']}/url", headers=kopf)).status_code == 404
    # Schreiben bleibt verwehrt
    assert (await _hoch(client, kopf, p["id"])).status_code == 403


@pytest.mark.asyncio
async def test_geloeschte_datei_landet_im_papierkorb_und_fremder_mandant_sieht_nichts(client, make_mandant, make_user):
    _, _, h = await admin_kopf(client, make_mandant, make_user)
    _, _, h2 = await admin_kopf(client, make_mandant, make_user)
    p = await projekt_anlegen(client, h)
    d = (await _hoch(client, h, p["id"])).json()
    assert (await client.get(f"/api/projekte/{p['id']}/dateien/{d['id']}/url", headers=h2)).status_code == 404
    assert (await client.delete(f"/api/projekte/{p['id']}/dateien/{d['id']}", headers=h)).status_code == 204
    assert (await client.get(f"/api/projekte/{p['id']}/dateien", headers=h)).json()["dateien"] == []
    async with system_session(grund="test") as s:
        geloescht = (await s.execute(select(ProjektDatei.geloescht_am).where(ProjektDatei.id == uuid.UUID(d["id"])))).scalar_one()
    assert geloescht is not None


# --- Kundenportal -----------------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_portal_zeigt_nur_freigegebene_aktuelle_dateien_des_eigenen_kunden(
    client, make_mandant, make_user, make_kunde
):
    mandant, _, h = await admin_kopf(client, make_mandant, make_user)
    kunde, anderer = await make_kunde(mandant=mandant), await make_kunde(mandant=mandant)
    p = await projekt_anlegen(client, h, "Eigenes Projekt", kunde_id=str(kunde.id))
    fremd = await projekt_anlegen(client, h, "Fremdes Projekt", kunde_id=str(anderer.id))

    frei = (await _hoch(client, h, p["id"], "freigegeben.pdf", sichtbar_portal=True)).json()
    await _hoch(client, h, p["id"], "intern.pdf")
    alt = (await _hoch(client, h, p["id"], "version.pdf", sichtbar_portal=True, stand="alt")).json()
    neu = (await _hoch(client, h, p["id"], "version.pdf", ersetzt_id=alt["id"], stand="neu")).json()
    fremd_datei = (await _hoch(client, h, fremd["id"], "fremd.pdf", sichtbar_portal=True)).json()

    await _make_zugang(mandant, kunde, email="projektportal@example.de")
    kopf = auth_headers((await _kunden_login(client, "projektportal@example.de", "kunden-pw-123"))["access_token"])

    liste = (await client.get("/api/kundenportal/projektdateien", headers=kopf)).json()
    # Ersetzter Stand weg; der neue Stand erbt die Freigabe der Kette
    assert {d["dateiname"] for d in liste} == {"freigegeben.pdf", "version.pdf"}
    assert {d["projektnummer"] for d in liste} == {p["projektnummer"]}
    assert next(d for d in liste if d["dateiname"] == "version.pdf")["id"] == neu["id"]
    assert (await client.get(f"/api/kundenportal/projektdateien/{frei['id']}/url", headers=kopf)).json()["url"].startswith("http")
    assert (await client.get(f"/api/kundenportal/projektdateien/{alt['id']}/url", headers=kopf)).status_code == 404
    assert (await client.get(f"/api/kundenportal/projektdateien/{fremd_datei['id']}/url", headers=kopf)).status_code == 404
    # Staff-Token ist kein Portal-Token
    assert (await client.get("/api/kundenportal/projektdateien", headers=h)).status_code in (401, 403)
