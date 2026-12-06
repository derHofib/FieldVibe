"""Projekt als Akte: Zugriff (Reichweite "eigene" u. a.), Standard-Ausstattung und Board-Vorlagen.

Reichweite von projekte.<aktion>: ein Projekt liegt im Scope, wenn die Projektleitung, der Ersteller, ein
Teammitglied oder die Zustaendige:r eines Einsatzes in einem Auftrag des Projekts zu den erlaubten Nutzern gehoert
(Scope eigene = nur der Nutzer selbst). Projekte mit Auftraggeber folgen zusaetzlich dem Kundenscope."""
from __future__ import annotations

import uuid
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import and_, exists, or_, select, union
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext
from app.models.auftrag import Auftrag
from app.models.projekt import Projekt, ProjektSpalte, ProjektVorlage
from app.models.projekt_akte import ETIKETT_FARBEN, VORSCHLAG_ORDNER, ProjektBoard, ProjektOrdner
from app.models.projekt_team import ProjektMitglied
from app.models.vorgang import Vorgang
from app.services import berechtigung_service
from app.services.zuweisung_service import erlaubte_kunde_ids, erlaubte_user_ids

STANDARD_BOARD_NAME = "Aufgaben"
# Ein neues Projekt startet nie ganz leer -- ohne mindestens eine Spalte koennte keine Karte angelegt werden.
STANDARD_SPALTEN = ("Offen", "In Arbeit", "Review", "Fertig")

# Board-Vorlagen (fest im Code): Spalten und Etiketten (name, farbe).
BOARD_VORLAGEN: dict[str, dict] = {
    "gewerke": {
        "spalten": ("Offen", "Diese Woche", "Wartet auf Dritte", "Erledigt"),
        "etiketten": (("Behinderung", "fehlt"), ("Lieferverzug", "fehlt"), ("Kunde", "neu")),
    },
    "maengel": {
        "spalten": ("Festgestellt", "Beauftragt", "Behoben", "Vom Kunden abgenommen"),
        "etiketten": (("Gewährleistung", "wartet"), ("Dringend", "fehlt")),
    },
    "einkauf": {
        "spalten": ("Bedarf", "Angefragt", "Bestellt", "Geliefert"),
        "etiketten": (("Lieferverzug", "fehlt"),),
    },
    "offene_punkte": {
        "spalten": ("Offen", "In Klärung", "Entschieden"),
        "etiketten": (("Risiko", "fehlt"), ("Entscheidung nötig", "wartet")),
    },
    "leer": {"spalten": ("Offen", "In Arbeit", "Erledigt"), "etiketten": ()},
}


def etiketten_normalisieren(etiketten: list[dict]) -> list[dict]:
    """Fehlende IDs vergeben, Farben pruefen, doppelte IDs ablehnen."""
    ergebnis: list[dict] = []
    gesehen: set[str] = set()
    for e in etiketten:
        if e["farbe"] not in ETIKETT_FARBEN:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Unbekannte Etikett-Farbe: {e['farbe']}"
            )
        eid = e.get("id") or str(uuid.uuid4())
        if eid in gesehen:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Doppelte Etikett-ID")
        gesehen.add(eid)
        ergebnis.append({"id": eid, "name": e["name"].strip(), "farbe": e["farbe"]})
    return ergebnis


async def board_anlegen(
    session: AsyncSession,
    *,
    mandant_id: UUID,
    projekt_id: UUID,
    name: str,
    spalten: tuple[str, ...],
    etiketten: tuple[tuple[str, str], ...] = (),
    erstellt_von: UUID | None,
) -> ProjektBoard:
    reihenfolge = (
        await session.scalar(
            select(ProjektBoard.reihenfolge)
            .where(ProjektBoard.projekt_id == projekt_id)
            .order_by(ProjektBoard.reihenfolge.desc())
            .limit(1)
        )
    )
    board = ProjektBoard(
        mandant_id=mandant_id,
        projekt_id=projekt_id,
        name=name,
        reihenfolge=0 if reihenfolge is None else reihenfolge + 1,
        etiketten=[{"id": str(uuid.uuid4()), "name": n, "farbe": f} for n, f in etiketten],
        erstellt_von=erstellt_von,
    )
    session.add(board)
    await session.flush()
    for i, spalten_name in enumerate(spalten):
        session.add(ProjektSpalte(mandant_id=mandant_id, projekt_id=projekt_id, board_id=board.id, name=spalten_name, reihenfolge=i))
    await session.flush()
    return board


async def standard_ausstattung(
    session: AsyncSession, projekt: Projekt, user_id: UUID | None, vorlage: ProjektVorlage | None = None
) -> None:
    """Boards und Ordner aus der Vorlage; was die Vorlage nicht festlegt, wie bisher: Board "Aufgaben" mit
    Standardspalten und die Vorschlagsordner der Projektablage."""
    boards = (vorlage.boards if vorlage is not None else None) or [
        {"name": STANDARD_BOARD_NAME, "spalten": STANDARD_SPALTEN, "etiketten": []}
    ]
    for b in boards:
        await board_anlegen(
            session,
            mandant_id=projekt.mandant_id,
            projekt_id=projekt.id,
            name=b["name"],
            spalten=tuple(b["spalten"]) or STANDARD_SPALTEN,
            etiketten=tuple((e["name"], e["farbe"]) for e in b["etiketten"]),
            erstellt_von=user_id,
        )
    ordner = vorlage.ordner if vorlage is not None and vorlage.ordner is not None else VORSCHLAG_ORDNER
    for pfad in ordner:
        session.add(ProjektOrdner(mandant_id=projekt.mandant_id, projekt_id=projekt.id, pfad=pfad))
    await session.flush()


# --- Zugriff -------------------------------------------------------------------


async def zugriffs_klausel(session: AsyncSession, auth: AuthContext, aktion: str = "sehen"):
    """WHERE-Klausel fuer Projekt-Abfragen (None = unbeschraenkt)."""
    bedingungen = []
    kunden = await erlaubte_kunde_ids(session, auth)
    if kunden is not None:
        bedingungen.append(or_(Projekt.kunde_id.is_(None), Projekt.kunde_id.in_(kunden)))
    users = await erlaubte_user_ids(session, auth, "projekte", aktion)
    if users is not None:
        einsatz_im_projekt = exists().where(
            Auftrag.projekt_id == Projekt.id,
            Auftrag.geloescht_am.is_(None),
            exists().where(
                Vorgang.auftrag_id == Auftrag.id,
                Vorgang.geloescht_am.is_(None),
                Vorgang.zugewiesener_user_id.in_(users),
            ),
        )
        bedingungen.append(
            or_(
                Projekt.projektleiter_id.in_(users),
                Projekt.erstellt_von.in_(users),
                exists().where(ProjektMitglied.projekt_id == Projekt.id, ProjektMitglied.user_id.in_(users)),
                einsatz_im_projekt,
            )
        )
    return and_(*bedingungen) if bedingungen else None


async def require_projekt(
    session: AsyncSession, auth: AuthContext, projekt_id: UUID, aktion: str = "sehen"
) -> Projekt:
    """404 statt 403, damit die Existenz fremder Projekte nicht verraten wird."""
    projekt = await session.get(Projekt, projekt_id)
    if projekt is None or projekt.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden")
    klausel = await zugriffs_klausel(session, auth, aktion)
    if klausel is not None and await session.scalar(select(Projekt.id).where(Projekt.id == projekt_id, klausel)) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden")
    return projekt


async def hat_budget_recht(session: AsyncSession, auth: AuthContext) -> bool:
    return await berechtigung_service.hat_recht(session, auth, "projekte", "budget_sehen")


async def require_budget_recht(session: AsyncSession, auth: AuthContext) -> None:
    if not await hat_budget_recht(session, auth):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")


async def hat_feld_zugang(session: AsyncSession, auth: AuthContext, projekt_id: UUID) -> bool:
    """Feld-App-Zugang ohne projekte.sehen: Mitarbeit im Zeitplan (wie meine_zeitplaene) oder eingetragenes Teammitglied."""
    from app.services import zeitplan_antrag_service

    if await zeitplan_antrag_service.hat_mitarbeit(session, auth.user_id, projekt_id):
        return True
    return (
        await session.scalar(
            select(ProjektMitglied.id).where(ProjektMitglied.projekt_id == projekt_id, ProjektMitglied.user_id == auth.user_id)
        )
        is not None
    )


async def require_projekt_lesen(
    session: AsyncSession, auth: AuthContext, projekt_id: UUID
) -> tuple[Projekt, bool]:
    """(Projekt, nur_feld) fuer lesende Endpunkte der Feld-Projektseite. Mit projekte.sehen wie require_projekt; sonst
    genuegt projekte.zeitplan_sehen plus Feld-Zugang (nur_feld=True). Ohne beides 404, damit die Existenz nicht verraten wird."""
    if await berechtigung_service.hat_recht(session, auth, "projekte", "sehen"):
        return await require_projekt(session, auth, projekt_id), False
    if await berechtigung_service.hat_recht(session, auth, "projekte", "zeitplan_sehen") and await hat_feld_zugang(
        session, auth, projekt_id
    ):
        projekt = await session.get(Projekt, projekt_id)
        if projekt is not None and projekt.geloescht_am is None:
            return projekt, True
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden")


def einsaetze_im_projekt(projekt_ids: list[UUID]):
    """Eine einzige Definition von "Einsaetze eines Projekts" (Projektliste und Uebersicht): nicht geloeschte
    Vorgaenge, deren Auftrag zum Projekt gehoert ODER die direkt projekt_id tragen. UNION
    dedupliziert einen Vorgang, der beide Wege erfuellt. Spalten: projekt_id, id, auftrag_id, status, faelligkeit_am."""
    spalten = (Vorgang.id, Vorgang.auftrag_id, Vorgang.status, Vorgang.faelligkeit_am)
    # Stornierte zaehlen mit (als erledigt), wie bei den Einsatz-Zaehlern am Auftrag.
    basis = (Vorgang.geloescht_am.is_(None),)
    direkt = select(Vorgang.projekt_id.label("projekt_id"), *spalten).where(*basis, Vorgang.projekt_id.in_(projekt_ids))
    ueber_auftrag = (
        select(Auftrag.projekt_id.label("projekt_id"), *spalten)
        .join(Auftrag, Auftrag.id == Vorgang.auftrag_id)
        .where(*basis, Auftrag.geloescht_am.is_(None), Auftrag.projekt_id.in_(projekt_ids))
    )
    return union(direkt, ueber_auftrag).subquery("einsaetze_im_projekt")
