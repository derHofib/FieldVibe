"""MCP-Tool anlage_speichern: Anlegen im Vorgang, Aendern, Journal und Rueckgaengig."""
import uuid

from sqlalchemy import select

from app.db.session import system_session
from app.models.anlage import Anlage
from app.models.ki_aktion import KiAktion
from app.models.vorgang import Vorgang
from app.models.vorgang_event import VorgangEvent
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


async def _bereit(make_mandant, make_user, mcp_client):
    mandant = await make_mandant()
    await ki_modul_setzen(mandant)
    admin = await make_user(mandant=mandant, role="mandant_admin")
    t = await verbinden(mcp_client, admin, [LESEN, SCHREIBEN])
    kopf = auth_headers(await login(mcp_client, admin.email, PASSWORT))
    return mandant, t["access_token"], kopf


async def _anlage(id_) -> Anlage:
    async with system_session(grund="test") as session:
        return await session.get(Anlage, uuid.UUID(id_))


async def _vorgang(id_) -> Vorgang:
    async with system_session(grund="test") as session:
        return await session.get(Vorgang, id_)


async def test_anlegen_im_vorgang_mit_journal_und_kennzeichnung(make_mandant, make_user, make_kunde, make_vorgang, mcp_client):
    mandant, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    kunde = await make_kunde(mandant=mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde, titel="Wallboxen")

    r = await tool_aufrufen(
        mcp_client, token, "anlage_speichern",
        {
            "vorgang_id": str(vorgang.id), "bezeichnung": "Wallbox 1", "anlagentyp": "Ladestation", "hersteller": "ABB",
            "seriennummer": "SN-1", "stammdaten": {"Ladeleistung": "11 kW"},
        },
    )
    assert r["fehler"] is False, r["text"]
    d = r["daten"]
    [erzeugt] = d["erzeugt"]
    assert erzeugt["typ"] == "anlage" and erzeugt["label"] == "Wallbox 1"
    assert d["rueckgaengig_bis"] and d["aktion_id"]
    anlage = await _anlage(erzeugt["id"])
    assert (anlage.kunde_id, anlage.erstellt_in_vorgang_id, anlage.stammdaten) == (kunde.id, vorgang.id, {"Ladeleistung": "11 kW"})
    assert (await _vorgang(vorgang.id)).anlage_id == anlage.id

    # Verlaufs-Event traegt die Kennzeichnung "via Claude"
    async with system_session(grund="test") as session:
        [event] = (
            await session.execute(select(VorgangEvent).where(VorgangEvent.vorgang_id == vorgang.id, VorgangEvent.event_type == "anlage_angelegt"))
        ).scalars().all()
    assert event.payload["via"] == "claude"

    zweite = await tool_aufrufen(mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "bezeichnung": "Wallbox 2"})
    assert zweite["fehler"] is False, zweite["text"]
    liste = (await mcp_client.get(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=kopf)).json()
    assert [(a["bezeichnung"], a["ist_haupt"]) for a in liste] == [("Wallbox 1", True), ("Wallbox 2", False)]


async def test_rueckgaengig_loest_zuordnung_und_legt_anlage_in_den_papierkorb(
    make_mandant, make_user, make_kunde, make_vorgang, mcp_client
):
    mandant, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    erste = await tool_aufrufen(mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "bezeichnung": "Wallbox 1"})
    zweite = await tool_aufrufen(mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "bezeichnung": "Wallbox 2"})

    z = await tool_aufrufen(mcp_client, token, "rueckgaengig", {"aktion_id": erste["daten"]["aktion_id"]})
    assert z["fehler"] is False, z["text"]
    # Die Haupt-Anlage war die erste: die zweite rueckt nach, der Vorgang bleibt bestehen.
    vorgang_neu = await _vorgang(vorgang.id)
    assert vorgang_neu.geloescht_am is None
    assert str(vorgang_neu.anlage_id) == zweite["daten"]["erzeugt"][0]["id"]
    assert (await _anlage(erste["daten"]["erzeugt"][0]["id"])).geloescht_am is not None
    liste = (await mcp_client.get(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=kopf)).json()
    assert [a["bezeichnung"] for a in liste] == ["Wallbox 2"]

    z2 = await tool_aufrufen(mcp_client, token, "rueckgaengig", {"aktion_id": zweite["daten"]["aktion_id"]})
    assert z2["fehler"] is False, z2["text"]
    assert (await _vorgang(vorgang.id)).anlage_id is None
    assert (await mcp_client.get(f"/api/vorgaenge/{vorgang.id}/anlagen", headers=kopf)).json() == []


async def test_rueckgaengig_wird_abgelehnt_wenn_die_anlage_seither_geaendert_wurde(
    make_mandant, make_user, make_kunde, make_vorgang, mcp_client
):
    mandant, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    r = await tool_aufrufen(mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "bezeichnung": "Wallbox"})
    anlage_id = r["daten"]["erzeugt"][0]["id"]
    patch = await mcp_client.patch(f"/api/vorgaenge/{vorgang.id}/anlagen/{anlage_id}", headers=kopf, json={"seriennummer": "per Hand"})
    assert patch.status_code == 200

    z = await tool_aufrufen(mcp_client, token, "rueckgaengig", {"aktion_id": r["daten"]["aktion_id"]})
    assert z["fehler"] is True
    assert (await _anlage(anlage_id)).geloescht_am is None
    assert (await _vorgang(vorgang.id)).anlage_id is not None


async def test_aendern_merged_stammdaten_leeren_und_rueckgaengig(make_mandant, make_user, make_kunde, make_vorgang, mcp_client):
    mandant, token, kopf = await _bereit(make_mandant, make_user, mcp_client)
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    angelegt = await tool_aufrufen(
        mcp_client, token, "anlage_speichern",
        {"vorgang_id": str(vorgang.id), "bezeichnung": "Wallbox", "seriennummer": "SN-ALT", "stammdaten": {"Ladeleistung": "11 kW"}},
    )
    anlage_id = angelegt["daten"]["erzeugt"][0]["id"]

    a = await tool_aufrufen(
        mcp_client, token, "anlage_speichern",
        {"vorgang_id": str(vorgang.id), "anlage_id": anlage_id, "seriennummer": "SN-NEU", "stammdaten": {"Zaehlernummer": "Z-9"}},
    )
    assert a["fehler"] is False, a["text"]
    assert {x["feld"] for x in a["daten"]["aenderungen"]} == {"seriennummer", "stammdaten"}
    nachher = await _anlage(anlage_id)
    assert nachher.seriennummer == "SN-NEU"
    assert nachher.stammdaten == {"Ladeleistung": "11 kW", "Zaehlernummer": "Z-9"}

    leeren = await tool_aufrufen(
        mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "anlage_id": anlage_id, "felder_leeren": ["seriennummer"]}
    )
    assert leeren["fehler"] is False, leeren["text"]
    assert (await _anlage(anlage_id)).seriennummer is None

    unveraendert = await tool_aufrufen(
        mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "anlage_id": anlage_id, "modell": "Terra"}
    )
    again = await tool_aufrufen(
        mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "anlage_id": anlage_id, "modell": "Terra"}
    )
    assert unveraendert["daten"]["aktion_id"] and again["daten"]["aktion_id"] is None

    z = await tool_aufrufen(mcp_client, token, "rueckgaengig", {"aktion_id": a["daten"]["aktion_id"]})
    # Seit der Aenderung kam noch eine weitere (Seriennummer geleert, Modell gesetzt): Konflikt statt blindem Zuruecksetzen.
    assert z["fehler"] is True
    z2 = await tool_aufrufen(mcp_client, token, "rueckgaengig", {"aktion_id": leeren["daten"]["aktion_id"]})
    assert z2["fehler"] is False, z2["text"]
    assert (await _anlage(anlage_id)).seriennummer == "SN-NEU"


async def test_fehlerfaelle(make_mandant, make_user, make_kunde, make_vorgang, make_anlage, mcp_client):
    mandant, token, _ = await _bereit(make_mandant, make_user, mcp_client)
    kunde = await make_kunde(mandant=mandant)
    vorgang = await make_vorgang(mandant=mandant, kunde=kunde)
    fremde = await make_anlage(mandant=mandant, kunde=kunde, bezeichnung="Nicht im Vorgang")

    ohne_bezeichnung = await tool_aufrufen(mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id)})
    assert ohne_bezeichnung["fehler"] is True and "Bezeichnung" in ohne_bezeichnung["text"]
    nicht_am_vorgang = await tool_aufrufen(
        mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "anlage_id": str(fremde.id), "notiz": "x"}
    )
    assert nicht_am_vorgang["fehler"] is True and "gehört nicht zu diesem Vorgang" in nicht_am_vorgang["text"]
    nichts = await tool_aufrufen(mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "anlage_id": str(fremde.id)})
    assert nichts["fehler"] is True
    leeren_beim_anlegen = await tool_aufrufen(
        mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "bezeichnung": "A", "felder_leeren": ["notiz"]}
    )
    assert leeren_beim_anlegen["fehler"] is True

    async with system_session(grund="test") as session:
        (await session.get(Vorgang, vorgang.id)).status = "abgeschlossen"
    zu = await tool_aufrufen(mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "bezeichnung": "Zu spaet"})
    assert zu["fehler"] is True and "abgeschlossen" in zu["text"]
    async with system_session(grund="test") as session:
        assert (await session.execute(select(KiAktion).where(KiAktion.mandant_id == mandant.id, KiAktion.tool == "anlage_speichern"))).scalars().all() == []


async def test_techniker_ohne_kunden_recht_darf_per_claude_anlegen(make_mandant, make_kunde, make_vorgang, mcp_client):
    mandant = await make_mandant()
    await ki_modul_setzen(mandant)
    nutzer = await custom_nutzer(
        mandant, "Techniker", {"vorgaenge": ("sehen", "bearbeiten"), "ki_zugriff": ("sehen", "bearbeiten")}
    )
    vorgang = await make_vorgang(mandant=mandant, kunde=await make_kunde(mandant=mandant))
    t = await verbinden(mcp_client, nutzer, [LESEN, SCHREIBEN])
    r = await tool_aufrufen(mcp_client, t["access_token"], "anlage_speichern", {"vorgang_id": str(vorgang.id), "bezeichnung": "Wallbox"})
    assert r["fehler"] is False, r["text"]
    assert (await _anlage(r["daten"]["erzeugt"][0]["id"])).erstellt_in_vorgang_id == vorgang.id


async def test_fremder_mandant_wird_nicht_gefunden(make_mandant, make_user, make_kunde, make_vorgang, mcp_client):
    _, token, _ = await _bereit(make_mandant, make_user, mcp_client)
    fremder = await make_mandant(name="Fremder")
    vorgang = await make_vorgang(mandant=fremder, kunde=await make_kunde(mandant=fremder))
    r = await tool_aufrufen(mcp_client, token, "anlage_speichern", {"vorgang_id": str(vorgang.id), "bezeichnung": "A"})
    assert r["fehler"] is True and "Nicht gefunden" in r["text"]
