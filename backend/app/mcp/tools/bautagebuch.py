"""bautagebuch_entwurf: legt den Bautagebuch-Eintrag eines Tages als Entwurf an oder fuellt einen bestehenden Entwurf
nach (leere Felder aus Einsaetzen, Zeiten und Wetter vorbefuellen). Abschliessen und Unterschreiben gibt es per KI
bewusst nicht: der Abschluss ist ein Nachweis und gehoert dem Menschen mit dem Recht Bautagebuch abschliessen."""
from datetime import date
from typing import Annotated, Any

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field

from app.mcp.anzeige import Namen, app_link
from app.mcp.journal import Aktion, operation, pruefung
from app.mcp.rest_client import api_get, api_post
from app.mcp.tools._basis import AENDERND, zugriff
from app.mcp.zugang import SCOPE_SCHREIBEN

SCHREIB_TOOLS = frozenset({"bautagebuch_entwurf"})

_VORBEFUELLT = ("personal", "leistungen", "foto_refs", "beginn", "ende", "wetter")


def _zusammenfassung(eintrag: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": eintrag["id"],
        "datum": eintrag["datum"],
        "nummer": eintrag["nummer"],
        "status": eintrag["status"],
        "wetter": eintrag["wetter"],
        "beginn": eintrag["beginn"],
        "ende": eintrag["ende"],
        "personal": len(eintrag["personal"]),
        "leistungen": [l.get("text") or l for l in eintrag["leistungen"]],
        "fotos": len(eintrag["foto_refs"]),
    }


def registrieren(mcp: MCPServer) -> None:
    @mcp.tool(
        name="bautagebuch_entwurf",
        title="Bautagebuch-Entwurf anlegen oder vorbefüllen",
        description=(
            "Legt für ein Projekt und einen Tag (datum, JJJJ-MM-TT) "
            "einen Bautagebuch-Eintrag als ENTWURF an und befüllt ihn aus den Daten des Projekts vor (Personal und Zeiten "
            "aus den Einsätzen, Leistungen, Fotos, Wetter). Gibt es für den Tag schon einen Entwurf, werden nur leere Felder "
            "ergänzt; Eingetragenes bleibt. Einen abgeschlossenen Eintrag ändert Claude nicht. Abschließen und Unterschreiben "
            "macht der Mensch in der App (Recht Bautagebuch abschließen). Braucht das Recht Projekte › bearbeiten. "
            "Rückgängig: ein neu angelegter Entwurf wird gelöscht, ein ergänzter auf den vorherigen Stand zurückgesetzt, "
            "solange er seitdem nicht geändert wurde. (nur mit Schreibzugriff)"
        ),
        annotations=AENDERND,
    )
    async def bautagebuch_entwurf(
        projekt_id: Annotated[str, Field(description="Projekt (ID).")],
        datum: Annotated[date, Field(description="Tag des Eintrags, JJJJ-MM-TT.")],
    ) -> dict[str, Any]:
        z = zugriff(SCOPE_SCHREIBEN)
        basis = f"/api/projekte/{projekt_id}/bautagebuch"
        liste = await api_get(z, basis)
        vorhanden = next((e for e in liste if str(e["datum"]) == datum.isoformat()), None)
        namen = Namen(z)
        projekt_label = await namen.aufloesen("projekt", projekt_id) or str(projekt_id)
        label = f"Bautagebuch {datum.strftime('%d.%m.%Y')} ({projekt_label})"
        if vorhanden is not None and vorhanden["status"] != "entwurf":
            raise ToolError("Der Eintrag für diesen Tag ist bereits abgeschlossen; Ergänzungen gehen nur in der App (Nachtrag).")
        art = "bautagebuch.aendern" if vorhanden else "bautagebuch.anlegen"
        aktion = Aktion(z, tool="bautagebuch_entwurf", aktionsart=art, stufe=2 if vorhanden else 1)
        with aktion:
            aktion.ziel("projekt", projekt_id, projekt_label)
            if vorhanden is None:
                eintrag = await api_post(z, basis, {"datum": datum.isoformat()})
                aktion.neu_erzeugt("bautagebuch", eintrag["id"], label)
                pfad = f"{basis}/{eintrag['id']}"
                aktion.rueckweg_hinzu(
                    operation(
                        "DELETE",
                        pfad,
                        None,
                        [pruefung(pfad, "updated_at", eintrag["updated_at"], label=label, feld_label="Zuletzt geändert")],
                    )
                )
            else:
                pfad = f"{basis}/{vorhanden['id']}"
                vorher = await api_get(z, pfad)
                eintrag = await api_post(z, f"{pfad}/vorbefuellen")
                geaendert = await aktion.vergleichen(namen, "bautagebuch", eintrag["id"], label, vorher, eintrag, list(_VORBEFUELLT))
                if geaendert:
                    aktion.rueckweg_hinzu(
                        operation(
                            "PATCH",
                            pfad,
                            {f: vorher[f] for f in geaendert},
                            [pruefung(pfad, "updated_at", eintrag["updated_at"], label=label, feld_label="Zuletzt geändert")],
                        )
                    )
        verb = "angelegt" if vorhanden is None else "vorbefüllt"
        return await aktion.fertig(
            f"Bautagebuch-Entwurf {verb}: {label}",
            link=app_link("bautagebuch", eintrag["id"], {"projekt_id": projekt_id}),
            extra={
                "eintrag": _zusammenfassung(eintrag),
                "hinweis_abschluss": "Der Eintrag ist ein Entwurf; Abschließen und Unterschreiben macht der Mensch in der App.",
            },
        )
