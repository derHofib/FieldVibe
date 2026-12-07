"""Projektakte: Nummer-Zugriff, Uebersicht, Aktivitaet, Kommentare, Auftraege, Boards (Kanban + Whiteboards), Team.

Alles unter /api/projekte/{projekt_id}; Dateien, Budget und Bautagebuch liegen in eigenen Modulen. Rechte: Bereich
"projekte" (sehen/bearbeiten) mit Reichweite (projekt_service.require_projekt)."""
from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_user, get_db, require_recht, require_roles
from app.api.routes.projekte import _mit_zaehlern
from app.models.auftrag import Auftrag
from app.models.board import Board
from app.models.partner import Partner
from app.models.projekt import Projekt, ProjektAufgabe, ProjektSpalte
from app.models.projekt_akte import ProjektBoard, ProjektKommentar
from app.models.projekt_team import ProjektMitglied
from app.models.user import User
from app.schemas.projekt import ProjektRead
from app.schemas.projekt_akte import (
    AktivitaetEintrag,
    AuftraegeZuordnen,
    EtikettRead,
    KanbanBoardCreate,
    KanbanBoardRead,
    KanbanBoardUpdate,
    ProjektAuftraegeRead,
    ProjektBoardsRead,
    ProjektKommentarCreate,
    ProjektKommentarRead,
    ProjektUebersichtRead,
    TeamEintrag,
    TeamMitgliedCreate,
    TeamMitgliedUpdate,
    WhiteboardCreate,
    WhiteboardKurz,
)
from app.schemas.auftrag import AuftragRead
from app.services import (
    auftrag_service,
    berechtigung_service,
    projekt_akte_service,
    projekt_service,
    vorgang_verknuepfung_service,
)
from app.services.zuweisung_service import require_kunde_zugewiesen

_BASIS = [
    Depends(require_roles("mandant_admin", "custom", "loesch_operativ")),
    Depends(require_recht("projekte", "sehen")),
]
_SCHREIBEN = [Depends(require_roles("mandant_admin", "custom")), Depends(require_recht("projekte", "bearbeiten"))]

router = APIRouter(prefix="/api/projekte", tags=["projekte"], dependencies=_BASIS)
# Lesende Endpunkte der Feld-Projektseite: nur das Rollen-Gate, das Recht (sehen oder Feld-Zugang) prueft
# projekt_service.require_projekt_lesen je Route.
feld_router = APIRouter(
    prefix="/api/projekte",
    tags=["projekte"],
    dependencies=[Depends(require_roles("mandant_admin", "custom", "loesch_operativ"))],
)


# --- Zugriff per Nummer ---------------------------------------------------------------------------------------


@feld_router.get("/by-nummer/{nummer}", response_model=ProjektRead)
async def get_projekt_by_nummer(
    nummer: str, auth: AuthContext = Depends(get_current_user), session: AsyncSession = Depends(get_db)
) -> ProjektRead:
    projekt = await session.scalar(
        select(Projekt).where(Projekt.projektnummer == nummer.strip().upper(), Projekt.geloescht_am.is_(None))
    )
    if projekt is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden")
    projekt, _ = await projekt_service.require_projekt_lesen(session, auth, projekt.id)
    return (await _mit_zaehlern(session, [projekt], auth))[0]


@feld_router.get("/{projekt_id}", response_model=ProjektRead)
async def get_projekt(
    projekt_id: UUID, auth: AuthContext = Depends(get_current_user), session: AsyncSession = Depends(get_db)
) -> ProjektRead:
    projekt, _ = await projekt_service.require_projekt_lesen(session, auth, projekt_id)
    return (await _mit_zaehlern(session, [projekt], auth))[0]


# --- Uebersicht, Aktivitaet, Kommentare -----------------------------------------------------------------------


@router.get("/{projekt_id}/uebersicht", response_model=ProjektUebersichtRead)
async def get_uebersicht(
    projekt_id: UUID, auth: AuthContext = Depends(get_current_user), session: AsyncSession = Depends(get_db)
) -> ProjektUebersichtRead:
    projekt = await projekt_service.require_projekt(session, auth, projekt_id)
    return await projekt_akte_service.uebersicht(session, auth, projekt)


@router.get("/{projekt_id}/aktivitaet", response_model=list[AktivitaetEintrag])
async def get_aktivitaet(
    projekt_id: UUID,
    limit: int = Query(default=20, ge=1, le=100),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[AktivitaetEintrag]:
    projekt = await projekt_service.require_projekt(session, auth, projekt_id)
    return await projekt_akte_service.aktivitaet(session, auth, projekt, limit)


async def _kommentar_read(session: AsyncSession, k: ProjektKommentar) -> ProjektKommentarRead:
    name = await session.scalar(select(User.name).where(User.id == k.autor_id)) if k.autor_id else None
    return ProjektKommentarRead(id=k.id, text=k.text, autor_id=k.autor_id, autor_name=name, created_at=k.created_at)


@router.post("/{projekt_id}/kommentare", response_model=ProjektKommentarRead, status_code=status.HTTP_201_CREATED)
async def create_kommentar(
    projekt_id: UUID,
    body: ProjektKommentarCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektKommentarRead:
    await projekt_service.require_projekt(session, auth, projekt_id)
    kommentar = ProjektKommentar(
        mandant_id=auth.mandant_id, projekt_id=projekt_id, text=body.text, autor_id=auth.user_id
    )
    session.add(kommentar)
    await session.flush()
    await session.refresh(kommentar)
    return await _kommentar_read(session, kommentar)


@router.delete("/{projekt_id}/kommentare/{kommentar_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_kommentar(
    projekt_id: UUID,
    kommentar_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    await projekt_service.require_projekt(session, auth, projekt_id)
    kommentar = await session.get(ProjektKommentar, kommentar_id)
    if kommentar is None or kommentar.projekt_id != projekt_id or kommentar.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kommentar nicht gefunden")
    if kommentar.autor_id != auth.user_id and not await berechtigung_service.hat_recht(
        session, auth, "projekte", "bearbeiten"
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")
    kommentar.geloescht_am = datetime.now(UTC)
    await session.flush()


# --- Auftraege ------------------------------------------------------------------------------------------------


@feld_router.get("/{projekt_id}/auftraege", response_model=ProjektAuftraegeRead)
async def get_auftraege(
    projekt_id: UUID, auth: AuthContext = Depends(get_current_user), session: AsyncSession = Depends(get_db)
) -> ProjektAuftraegeRead:
    projekt, nur_feld = await projekt_service.require_projekt_lesen(session, auth, projekt_id)
    antwort = await projekt_akte_service.auftraege_liste(session, auth, projekt)
    if nur_feld:
        # Feld ohne projekte.sehen: keine Auftragswerte, nur Auftraege mit eigenem Einsatz.
        antwort.auftraege = [
            z.model_copy(update={"auftragswert": None, "abgerechnet": None})
            for z in antwort.auftraege
            if any(e.zugewiesener_user_id == auth.user_id for e in z.einsaetze)
        ]
        antwort.summen.auftragswert = antwort.summen.abgerechnet = None
    return antwort


@router.get("/{projekt_id}/auftraege/zuordenbar", response_model=list[AuftragRead], dependencies=_SCHREIBEN)
async def get_zuordenbare_auftraege(
    projekt_id: UUID,
    limit: int = Query(default=200, ge=1, le=500),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[AuftragRead]:
    """Auftraege ohne Projekt; die des Projekt-Auftraggebers stehen vorn."""
    projekt = await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    stmt = select(Auftrag).where(
        Auftrag.projekt_id.is_(None), Auftrag.geloescht_am.is_(None), Auftrag.status != "storniert"
    )
    klausel = await auftrag_service.sichtbarkeits_klausel(session, auth)
    if klausel is not None:
        stmt = stmt.where(klausel)
    gleicher_kunde = (Auftrag.kunde_id == projekt.kunde_id) if projekt.kunde_id else Auftrag.id.is_(None)
    stmt = stmt.order_by(gleicher_kunde.desc(), Auftrag.created_at.desc()).limit(limit)
    auftraege = list((await session.execute(stmt)).scalars().all())
    return await auftrag_service.anreichern(session, auth, auftraege)


@router.post("/{projekt_id}/auftraege/zuordnen", response_model=ProjektAuftraegeRead, dependencies=_SCHREIBEN)
async def auftraege_zuordnen(
    projekt_id: UUID,
    body: AuftraegeZuordnen,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektAuftraegeRead:
    """Haengt Auftraege an das Projekt; ihre Einsaetze ziehen mit (Regel wie PATCH /api/auftraege/{id})."""
    projekt = await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    if not await berechtigung_service.hat_recht(session, auth, "vorgaenge", "bearbeiten"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")
    for auftrag_id in dict.fromkeys(body.auftrag_ids):
        auftrag = await auftrag_service.require_auftrag(session, auth, auftrag_id)
        if auftrag.kunde_id is not None:
            await require_kunde_zugewiesen(session, auth, auftrag.kunde_id)
        if auftrag.projekt_id == projekt.id:
            continue
        auftrag.projekt_id = projekt.id
        await vorgang_verknuepfung_service.vorgaenge_des_auftrags_mitziehen(
            session, auftrag, projekt.id, author_user_id=auth.user_id
        )
    await session.flush()
    return await projekt_akte_service.auftraege_liste(session, auth, projekt)


# --- Boards ---------------------------------------------------------------------------------------------------


def _board_read(board: ProjektBoard, anzahl: int) -> KanbanBoardRead:
    return KanbanBoardRead(
        id=board.id,
        name=board.name,
        reihenfolge=board.reihenfolge,
        etiketten=[EtikettRead(**e) for e in board.etiketten],
        karten_anzahl=anzahl,
    )


async def _karten_anzahl(session: AsyncSession, board_ids: list[UUID]) -> dict[UUID, int]:
    if not board_ids:
        return {}
    zeilen = await session.execute(
        select(ProjektAufgabe.board_id, func.count(ProjektAufgabe.id))
        .where(
            ProjektAufgabe.board_id.in_(board_ids),
            ProjektAufgabe.geloescht_am.is_(None),
            ProjektAufgabe.eltern_aufgabe_id.is_(None),
        )
        .group_by(ProjektAufgabe.board_id)
    )
    return dict(zeilen.all())


@feld_router.get("/{projekt_id}/boards", response_model=ProjektBoardsRead)
async def list_boards(
    projekt_id: UUID, auth: AuthContext = Depends(get_current_user), session: AsyncSession = Depends(get_db)
) -> ProjektBoardsRead:
    await projekt_service.require_projekt_lesen(session, auth, projekt_id)
    boards = list(
        (
            await session.execute(
                select(ProjektBoard)
                .where(ProjektBoard.projekt_id == projekt_id)
                .order_by(ProjektBoard.reihenfolge, ProjektBoard.created_at)
            )
        )
        .scalars()
        .all()
    )
    anzahl = await _karten_anzahl(session, [b.id for b in boards])
    whiteboards = (
        await session.execute(select(Board).where(Board.projekt_id == projekt_id).order_by(Board.updated_at.desc()))
    ).scalars()
    return ProjektBoardsRead(
        kanban=[_board_read(b, anzahl.get(b.id, 0)) for b in boards],
        whiteboards=[
            WhiteboardKurz(id=w.id, name=w.name, board_typ=w.board_typ, updated_at=w.updated_at) for w in whiteboards
        ],
    )


@router.post(
    "/{projekt_id}/boards", response_model=KanbanBoardRead, status_code=status.HTTP_201_CREATED, dependencies=_SCHREIBEN
)
async def create_board(
    projekt_id: UUID,
    body: KanbanBoardCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> KanbanBoardRead:
    await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    vorlage = projekt_service.BOARD_VORLAGEN[body.vorlage]
    board = await projekt_service.board_anlegen(
        session,
        mandant_id=auth.mandant_id,
        projekt_id=projekt_id,
        name=body.name,
        spalten=vorlage["spalten"],
        etiketten=vorlage["etiketten"],
        erstellt_von=auth.user_id,
    )
    return _board_read(board, 0)


async def _require_kanban_board(session: AsyncSession, projekt_id: UUID, board_id: UUID) -> ProjektBoard:
    board = await session.get(ProjektBoard, board_id)
    if board is None or board.projekt_id != projekt_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Board nicht gefunden")
    return board


@router.patch("/{projekt_id}/boards/{board_id}", response_model=KanbanBoardRead, dependencies=_SCHREIBEN)
async def update_board(
    projekt_id: UUID,
    board_id: UUID,
    body: KanbanBoardUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> KanbanBoardRead:
    await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    board = await _require_kanban_board(session, projekt_id, board_id)
    changes = body.model_dump(exclude_unset=True)
    if changes.get("name") is not None:
        board.name = changes["name"]
    if changes.get("reihenfolge") is not None:
        board.reihenfolge = changes["reihenfolge"]
    if "etiketten" in changes:
        if changes["etiketten"] is None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="etiketten darf nicht null sein")
        neu = projekt_service.etiketten_normalisieren(changes["etiketten"])
        entfernt = {e["id"] for e in board.etiketten} - {e["id"] for e in neu}
        board.etiketten = neu
        # Entfernte Etiketten verschwinden auch von den Karten.
        for etikett_id in entfernt:
            await session.execute(
                update(ProjektAufgabe)
                .where(ProjektAufgabe.board_id == board.id, ProjektAufgabe.etiketten.contains([etikett_id]))
                .values(etiketten=func.array_remove(ProjektAufgabe.etiketten, etikett_id))
                .execution_options(synchronize_session=False)
            )
    await session.flush()
    await session.refresh(board)
    return _board_read(board, (await _karten_anzahl(session, [board.id])).get(board.id, 0))


@router.delete("/{projekt_id}/boards/{board_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=_SCHREIBEN)
async def delete_board(
    projekt_id: UUID,
    board_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    """Nur ohne offene Karten (409); erledigte Karten und die Spalten gehen mit."""
    await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    board = await _require_kanban_board(session, projekt_id, board_id)
    offen = await session.scalar(
        select(func.count(ProjektAufgabe.id)).where(
            ProjektAufgabe.board_id == board.id,
            ProjektAufgabe.geloescht_am.is_(None),
            ProjektAufgabe.eltern_aufgabe_id.is_(None),
            ProjektAufgabe.erledigt_am.is_(None),
        )
    )
    if offen:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Das Board hat noch {offen} offene Karten -- erst erledigen oder verschieben",
        )
    # Karten vor den Spalten entfernen: projekt_aufgaben.spalte_id ist RESTRICT.
    await session.execute(
        delete(ProjektAufgabe).where(ProjektAufgabe.board_id == board.id, ProjektAufgabe.eltern_aufgabe_id.is_not(None))
    )
    await session.execute(delete(ProjektAufgabe).where(ProjektAufgabe.board_id == board.id))
    await session.execute(delete(ProjektSpalte).where(ProjektSpalte.board_id == board.id))
    await session.delete(board)
    await session.flush()


@router.post(
    "/{projekt_id}/boards/whiteboard",
    response_model=WhiteboardKurz,
    status_code=status.HTTP_201_CREATED,
    dependencies=_SCHREIBEN,
)
async def create_whiteboard(
    projekt_id: UUID,
    body: WhiteboardCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> WhiteboardKurz:
    await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    board = Board(
        mandant_id=auth.mandant_id,
        name=body.name,
        board_typ=body.board_typ,
        inhalt_json={},
        erstellt_von=auth.user_id,
        projekt_id=projekt_id,
    )
    session.add(board)
    await session.flush()
    await session.refresh(board)
    return WhiteboardKurz(id=board.id, name=board.name, board_typ=board.board_typ, updated_at=board.updated_at)


# --- Team -----------------------------------------------------------------------------------------------------


@router.get("/{projekt_id}/team", response_model=list[TeamEintrag])
async def get_team(
    projekt_id: UUID, auth: AuthContext = Depends(get_current_user), session: AsyncSession = Depends(get_db)
) -> list[TeamEintrag]:
    projekt = await projekt_service.require_projekt(session, auth, projekt_id)
    return await projekt_akte_service.team_laden(session, projekt)


@router.post(
    "/{projekt_id}/team", response_model=list[TeamEintrag], status_code=status.HTTP_201_CREATED, dependencies=_SCHREIBEN
)
async def add_team_mitglied(
    projekt_id: UUID,
    body: TeamMitgliedCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[TeamEintrag]:
    projekt = await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    if (body.user_id is None) == (body.partner_id is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Entweder user_id oder partner_id angeben"
        )
    if body.user_id is not None:
        user = await session.get(User, body.user_id)
        if user is None or user.role == "super_admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Nutzer nicht gefunden oder gehört nicht zum eigenen Mandanten"
            )
        doppelt = ProjektMitglied.user_id == body.user_id
    else:
        partner = await session.get(Partner, body.partner_id)
        if partner is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Partner nicht gefunden oder gehört nicht zum eigenen Mandanten"
            )
        doppelt = ProjektMitglied.partner_id == body.partner_id
    if await session.scalar(select(ProjektMitglied.id).where(ProjektMitglied.projekt_id == projekt_id, doppelt)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Schon im Team")
    session.add(
        ProjektMitglied(
            mandant_id=auth.mandant_id,
            projekt_id=projekt_id,
            user_id=body.user_id,
            partner_id=body.partner_id,
            rolle=(body.rolle or "").strip() or None,
        )
    )
    await session.flush()
    return await projekt_akte_service.team_laden(session, projekt)


async def _require_mitglied(session: AsyncSession, projekt_id: UUID, mitglied_id: UUID) -> ProjektMitglied:
    mitglied = await session.get(ProjektMitglied, mitglied_id)
    if mitglied is None or mitglied.projekt_id != projekt_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Teammitglied nicht gefunden")
    return mitglied


@router.patch("/{projekt_id}/team/{mitglied_id}", response_model=list[TeamEintrag], dependencies=_SCHREIBEN)
async def update_team_mitglied(
    projekt_id: UUID,
    mitglied_id: UUID,
    body: TeamMitgliedUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[TeamEintrag]:
    projekt = await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    mitglied = await _require_mitglied(session, projekt_id, mitglied_id)
    mitglied.rolle = (body.rolle or "").strip() or None
    await session.flush()
    return await projekt_akte_service.team_laden(session, projekt)


@router.delete("/{projekt_id}/team/{mitglied_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=_SCHREIBEN)
async def delete_team_mitglied(
    projekt_id: UUID,
    mitglied_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    mitglied = await _require_mitglied(session, projekt_id, mitglied_id)
    await session.delete(mitglied)
    await session.flush()
