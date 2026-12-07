from datetime import UTC, date, datetime, time
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.api.deps import (
    AuthContext,
    erstellt_via_aus,
    get_current_user,
    get_db,
    require_recht,
    require_roles,
)
from app.models.anlage import Anlage
from app.models.auftrag import Auftrag
from app.models.kunde import Kunde
from app.models.projekt import Projekt, ProjektAufgabe, ProjektSpalte, ProjektVorlage
from app.models.projekt_akte import ProjektBoard
from app.models.standort import Standort
from app.models.user import User
from app.models.vertrag import Vertrag
from app.models.vorgang import Vorgang
from app.schemas.projekt import (
    ProjektAufgabeCreate,
    ProjektAufgabeMitDetails,
    ProjektAufgabeRead,
    ProjektAufgabeUpdate,
    ProjektCreate,
    ProjektRead,
    ProjektSpalteCreate,
    ProjektSpalteRead,
    ProjektSpalteUpdate,
    ProjektUpdate,
)
from app.services import (
    berechtigung_service,
    leistungsort_service,
    papierkorb_service,
    projekt_service,
    vor_ort_kontakt_service,
    zeitplan_service,
)
from app.services.vorgang_completion_service import VORGANG_STATUS_GESCHLOSSEN
from app.services.zuweisung_service import (
    erlaubte_kunde_ids,
    erlaubte_user_ids,
    require_kunde_zugewiesen,
)

# Basisrechte fuer alles unter /api/projekte (Projekte + Spalten -- reine
# Kanban-Konfiguration, es gibt hier keine private Variante).
router = APIRouter(
    prefix="/api/projekte",
    tags=["projekte"],
    dependencies=[
        Depends(require_roles("mandant_admin", "custom", "loesch_operativ")),
        Depends(require_recht("projekte", "sehen")),
    ],
)

# Nur das Rollen-Gate hier -- ob zusaetzlich der Rechte-Bereich "projekte"
# noetig ist, haengt pro Aufgabe davon ab, ob sie zu einem Projekt gehoert
# (Kanban, Recht-gepflichtig) oder privat ist (projekt_id NULL, jeder
# authentifizierte Nutzer darf seine eigenen sehen/bearbeiten/loeschen,
# siehe _pruefe_zugriff_auf_aufgabe() unten).
aufgaben_router = APIRouter(
    prefix="/api/projekt-aufgaben",
    tags=["projekte"],
    dependencies=[Depends(require_roles("mandant_admin", "custom", "loesch_operativ"))],
)

# Zeitplan-Schritte erscheinen wie normale Aufgaben im Kanban, Phasen und
# Meilensteine (keine Spalte) nicht.
ZEITPLAN_NUR_TYPEN = ("phase", "meilenstein")


async def _require_projekt(session: AsyncSession, projekt_id: UUID) -> Projekt:
    projekt = await session.get(Projekt, projekt_id)
    if projekt is None or projekt.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden")
    return projekt


async def _pruefe_projektleiter(session: AsyncSession, user_id: UUID | None) -> None:
    if user_id is None:
        return
    user = await session.get(User, user_id)
    if user is None or user.role == "super_admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Projektleitung nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )


async def _pruefe_auftraggeber(
    session: AsyncSession, auth: AuthContext, kunde_id: UUID | None, standort_id: UUID | None, *, neu: bool
) -> None:
    """Kunde existiert (und ist dem Nutzer zugewiesen, sobald er gesetzt/gewechselt wird); der Standort gehoert
    zum Kunden. Ein Standort ohne Auftraggeber ist nicht erlaubt (422)."""
    if kunde_id is not None:
        if neu:
            await require_kunde_zugewiesen(session, auth, kunde_id)
        kunde = await session.get(Kunde, kunde_id)
        if kunde is None or kunde.geloescht_am is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Kunde nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
    if standort_id is not None:
        if kunde_id is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Erst einen Auftraggeber setzen"
            )
        await vor_ort_kontakt_service.standort_pruefen(session, standort_id, kunde_id)


async def _require_spalte(session: AsyncSession, projekt_id: UUID, spalte_id: UUID) -> ProjektSpalte:
    spalte = await session.get(ProjektSpalte, spalte_id)
    if spalte is None or spalte.projekt_id != projekt_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Spalte nicht gefunden")
    return spalte


async def _require_board(session: AsyncSession, projekt_id: UUID, board_id: UUID) -> ProjektBoard:
    board = await session.get(ProjektBoard, board_id)
    if board is None or board.projekt_id != projekt_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Board nicht gefunden")
    return board


async def _board_fuer_karte(
    session: AsyncSession,
    projekt_id: UUID,
    *,
    spalte: ProjektSpalte | None,
    board_id: UUID | None,
) -> ProjektBoard:
    """Board einer Karte: aus der Spalte; eine Angabe muss dazu passen und zum Projekt gehoeren."""
    if spalte is not None:
        if board_id is not None and board_id != spalte.board_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Die Spalte gehört nicht zu diesem Board"
            )
        board_id = spalte.board_id
    if board_id is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Board oder Spalte angeben")
    return await _require_board(session, projekt_id, board_id)


def _etiketten_pruefen(board: ProjektBoard, etiketten: list[str]) -> list[str]:
    erlaubt = {e["id"] for e in board.etiketten}
    unbekannt = [e for e in etiketten if e not in erlaubt]
    if unbekannt:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Etikett gehört nicht zum Board der Karte"
        )
    return list(dict.fromkeys(etiketten))


async def _spalte_sortieren(
    session: AsyncSession, spalte_id: UUID, aufgabe: ProjektAufgabe | None, position: int | None
) -> None:
    """Nummeriert die Karten einer Spalte lueckenlos neu; die uebergebene Karte kommt an position (None = Ende)."""
    stmt = select(ProjektAufgabe).where(
        ProjektAufgabe.spalte_id == spalte_id,
        ProjektAufgabe.geloescht_am.is_(None),
        ProjektAufgabe.eltern_aufgabe_id.is_(None),
    )
    if aufgabe is not None:
        stmt = stmt.where(ProjektAufgabe.id != aufgabe.id)
    karten = list(
        (await session.execute(stmt.order_by(ProjektAufgabe.position, ProjektAufgabe.created_at, ProjektAufgabe.id)))
        .scalars()
        .all()
    )
    if aufgabe is not None:
        karten.insert(len(karten) if position is None else min(position, len(karten)), aufgabe)
    for i, karte in enumerate(karten):
        if karte.position != i:
            karte.position = i


async def _require_aufgabe(session: AsyncSession, auth: AuthContext, aufgabe_id: UUID) -> ProjektAufgabe:
    aufgabe = await session.get(ProjektAufgabe, aufgabe_id)
    # Phasen/Meilensteine gehoeren dem Zeitplan (app/api/routes/zeitplan.py),
    # nicht der Kanban-/Aufgaben-API.
    if aufgabe is None or aufgabe.geloescht_am is not None or aufgabe.typ in ZEITPLAN_NUR_TYPEN:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aufgabe nicht gefunden")
    await _pruefe_kundenbezug(session, auth, aufgabe)
    return aufgabe


async def _pruefe_kundenbezug(session: AsyncSession, auth: AuthContext, aufgabe: ProjektAufgabe) -> None:
    """Gleiche Sichtbarkeitsregel wie in list_aufgaben(): Bezug auf einen nicht
    zugewiesenen Kunden (direkt, ueber Vorgang oder Anlage) -> 404."""
    erlaubt = await erlaubte_kunde_ids(session, auth)
    if erlaubt is None:
        return
    fremd = aufgabe.kunde_id is not None and aufgabe.kunde_id not in erlaubt
    if not fremd and aufgabe.vorgang_id is not None:
        vorgang = await session.get(Vorgang, aufgabe.vorgang_id)
        fremd = vorgang is not None and vorgang.kunde_id not in erlaubt
    if not fremd and aufgabe.anlage_id is not None:
        anlage = await session.get(Anlage, aufgabe.anlage_id)
        fremd = anlage is not None and anlage.kunde_id is not None and anlage.kunde_id not in erlaubt
    if fremd:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aufgabe nicht gefunden")


async def _hat_projekte_recht(session: AsyncSession, auth: AuthContext, aktion: str) -> bool:
    """Gleiche Logik wie require_recht(), aber als Bool statt als Dependency
    -- gebraucht, weil sich hier erst zur Laufzeit (anhand der Aufgabe)
    entscheidet, ob das Recht ueberhaupt gefragt ist."""
    return await berechtigung_service.hat_recht(session, auth, "projekte", aktion)


async def _pruefe_zugriff_auf_aufgabe(
    session: AsyncSession, auth: AuthContext, aufgabe: ProjektAufgabe, aktion: str
) -> None:
    """Private Aufgabe (projekt_id NULL): nur Ersteller/Zugewiesener duerfen
    ran, unabhaengig von jedem Rechte-Bereich. Kanban-Aufgabe: wie bisher
    ueber den Rechte-Bereich "projekte" geregelt."""
    if aufgabe.projekt_id is None:
        if auth.user_id not in (aufgabe.zugewiesen_an, aufgabe.erstellt_von):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")
        return
    if not await _hat_projekte_recht(session, auth, aktion):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")
    await _pruefe_aufgaben_scope(session, auth, aufgabe, aktion)


async def _pruefe_aufgaben_scope(
    session: AsyncSession, auth: AuthContext, aufgabe: ProjektAufgabe, aktion: str
) -> None:
    """Scope von projekte.<aktion> (zustaendig = zugewiesen_an): ausserhalb des
    Scopes nur sichtbar, wenn die Aufgabe an einen Kunden des Kunden-Scopes
    gebunden ist (gleiche Regel wie list_aufgaben) -> sonst 404."""
    users = await erlaubte_user_ids(session, auth, "projekte", aktion)
    if users is None or aufgabe.zugewiesen_an in users:
        return
    kunden = await erlaubte_kunde_ids(session, auth)
    if kunden is not None:
        bezug = {aufgabe.kunde_id}
        if aufgabe.vorgang_id is not None:
            vorgang = await session.get(Vorgang, aufgabe.vorgang_id)
            bezug.add(vorgang.kunde_id if vorgang is not None else None)
        if aufgabe.anlage_id is not None:
            anlage = await session.get(Anlage, aufgabe.anlage_id)
            bezug.add(anlage.kunde_id if anlage is not None else None)
        if bezug & kunden:
            return
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aufgabe nicht gefunden")


async def _mit_zaehlern(session: AsyncSession, projekte: list[Projekt], auth: AuthContext) -> list[ProjektRead]:
    """Zaehler je Projekt in wenigen Gruppen-Abfragen (kein N+1)."""
    gelesen = [ProjektRead.model_validate(p) for p in projekte]
    ids = [p.id for p in projekte]
    if not ids:
        return gelesen
    leiter_ids = {p.projektleiter_id for p in projekte if p.projektleiter_id}
    if leiter_ids:
        leiter = dict((await session.execute(select(User.id, User.name).where(User.id.in_(leiter_ids)))).all())
        for read in gelesen:
            read.projektleiter_name = leiter.get(read.projektleiter_id)
    if not await projekt_service.hat_budget_recht(session, auth):
        for read in gelesen:
            read.budget_reserve = None
    kunde_ids = {p.kunde_id for p in projekte if p.kunde_id}
    if kunde_ids:
        namen = dict((await session.execute(select(Kunde.id, Kunde.name).where(Kunde.id.in_(kunde_ids)))).all())
        for read in gelesen:
            read.kunde_name = namen.get(read.kunde_id)
    rechnung_an = await leistungsort_service.kunden_kurz(
        session, {p.rechnung_an_kunde_id for p in projekte if p.rechnung_an_kunde_id}
    )
    for read in gelesen:
        if read.rechnung_an_kunde_id:
            read.rechnung_an = rechnung_an.get(read.rechnung_an_kunde_id)
    standort_ids = {p.standort_id for p in projekte if p.standort_id}
    if standort_ids:
        bezeichnungen = dict(
            (await session.execute(select(Standort.id, Standort.bezeichnung).where(Standort.id.in_(standort_ids)))).all()
        )
        for read in gelesen:
            read.standort_bezeichnung = bezeichnungen.get(read.standort_id)
    auftraege = dict(
        (
            await session.execute(
                select(Auftrag.projekt_id, func.count(Auftrag.id))
                .where(Auftrag.projekt_id.in_(ids), Auftrag.geloescht_am.is_(None))
                .group_by(Auftrag.projekt_id)
            )
        ).all()
    )
    einsaetze = projekt_service.einsaetze_im_projekt(ids)
    offen = einsaetze.c.status.not_in(sorted(VORGANG_STATUS_GESCHLOSSEN))
    zeilen = await session.execute(
        select(
            einsaetze.c.projekt_id,
            func.count(),
            func.count().filter(offen),
            func.count().filter(offen, einsaetze.c.faelligkeit_am < func.now()),
        ).group_by(einsaetze.c.projekt_id)
    )
    vorgaenge = {z[0]: z[1:] for z in zeilen.all()}
    for read in gelesen:
        read.anzahl_auftraege = auftraege.get(read.id, 0)
        gesamt, anzahl_offen, ueberfaellig = vorgaenge.get(read.id, (0, 0, 0))
        read.anzahl_vorgaenge, read.anzahl_offen, read.anzahl_ueberfaellig = gesamt, anzahl_offen, ueberfaellig
    return gelesen


@router.get("", response_model=list[ProjektRead])
async def list_projekte(
    vertrag_id: UUID | None = Query(default=None),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[ProjektRead]:
    stmt = select(Projekt).where(Projekt.geloescht_am.is_(None)).order_by(Projekt.created_at)
    if vertrag_id:
        stmt = stmt.where(Projekt.vertrag_id == vertrag_id)
    # Kundenscope (Projekte ohne Kunde bleiben sichtbar) und Reichweite von projekte.sehen.
    klausel = await projekt_service.zugriffs_klausel(session, auth)
    if klausel is not None:
        stmt = stmt.where(klausel)
    result = await session.execute(stmt)
    return await _mit_zaehlern(session, list(result.scalars().all()), auth)


@router.post(
    "",
    response_model=ProjektRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("projekte", "erstellen")),
    ],
)
async def create_projekt(
    body: ProjektCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektRead:
    if body.vertrag_id is not None and await session.get(Vertrag, body.vertrag_id) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vertrag nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    await _pruefe_auftraggeber(session, auth, body.kunde_id, body.standort_id, neu=True)
    rechnung_an_kunde_id = await leistungsort_service.rechnung_an_pruefen(
        session, body.rechnung_an_kunde_id, body.kunde_id
    )
    if body.budget_reserve is not None:
        await projekt_service.require_budget_recht(session, auth)
    await _pruefe_projektleiter(session, body.projektleiter_id)
    vorlage = None
    if body.vorlage_id is not None:
        # RLS blendet Vorlagen anderer Mandanten aus.
        vorlage = await session.get(ProjektVorlage, body.vorlage_id)
        if vorlage is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Vorlage nicht gefunden")
    if body.erster_auftrag and not await berechtigung_service.hat_recht(session, auth, "vorgaenge", "erstellen"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung, Aufträge anzulegen")
    projekt = Projekt(
        mandant_id=auth.mandant_id,
        name=body.name,
        beschreibung=body.beschreibung,
        vertrag_id=body.vertrag_id,
        kunde_id=body.kunde_id,
        standort_id=body.standort_id,
        rechnung_an_kunde_id=rechnung_an_kunde_id,
        phase=body.phase,
        projektleiter_id=body.projektleiter_id,
        start_am=body.start_am,
        ende_am=body.ende_am,
        projektart=body.projektart,
        budget_reserve=body.budget_reserve,
        erstellt_von=auth.user_id,
        erstellt_via=erstellt_via_aus(auth),
    )
    session.add(projekt)
    await session.flush()
    await projekt_service.standard_ausstattung(session, projekt, auth.user_id, vorlage)
    if vorlage is not None:
        await zeitplan_service.vorlage_anwenden(
            session,
            projekt,
            mandant_id=auth.mandant_id,
            user_id=auth.user_id,
            vorlage_id=vorlage.id,
            start_am=body.start_am or date.today(),
        )
    if body.erster_auftrag:
        session.add(
            Auftrag(
                mandant_id=auth.mandant_id,
                projekt_id=projekt.id,
                kunde_id=projekt.kunde_id,
                standort_id=projekt.standort_id,
                rechnung_an_kunde_id=projekt.rechnung_an_kunde_id,
                titel=projekt.name.strip(),
                erstellt_von=auth.user_id,
                erstellt_via=erstellt_via_aus(auth),
            )
        )
        await session.flush()
    await session.refresh(projekt)
    return (await _mit_zaehlern(session, [projekt], auth))[0]


@router.patch(
    "/{projekt_id}",
    response_model=ProjektRead,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("projekte", "bearbeiten")),
    ],
)
async def update_projekt(
    projekt_id: UUID,
    body: ProjektUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektRead:
    projekt = await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    changes = body.model_dump(exclude_unset=True)
    if "budget_reserve" in changes:
        await projekt_service.require_budget_recht(session, auth)
    if "projektleiter_id" in changes:
        await _pruefe_projektleiter(session, changes["projektleiter_id"])
    start = changes.get("start_am", projekt.start_am)
    ende = changes.get("ende_am", projekt.ende_am)
    if start and ende and ende < start:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Ende liegt vor dem Start")
    if changes.get("vertrag_id") is not None and await session.get(Vertrag, changes["vertrag_id"]) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vertrag nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    if changes.keys() & {"kunde_id", "standort_id"}:
        kunde_neu = changes.get("kunde_id", projekt.kunde_id)
        await _pruefe_auftraggeber(
            session, auth, kunde_neu, changes.get("standort_id", projekt.standort_id),
            neu="kunde_id" in changes and kunde_neu != projekt.kunde_id,
        )
        if "kunde_id" in changes and kunde_neu != projekt.kunde_id:
            await vor_ort_kontakt_service.kundenwechsel_pruefen(session, "projekt_id", projekt.id, kunde_neu)
    for feld, wert in changes.items():
        setattr(projekt, feld, wert)
    if changes.keys() & {"kunde_id", "rechnung_an_kunde_id"}:
        projekt.rechnung_an_kunde_id = await leistungsort_service.rechnung_an_pruefen(
            session, projekt.rechnung_an_kunde_id, projekt.kunde_id
        )
    await session.flush()
    await session.refresh(projekt)
    return (await _mit_zaehlern(session, [projekt], auth))[0]


@router.delete(
    "/{projekt_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom", "loesch_operativ")),
        Depends(require_recht("projekte", "loeschen")),
    ],
)
async def delete_projekt(
    projekt_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    projekt = await papierkorb_service.soft_delete(
        session, entity_typ="projekt", entity_id=projekt_id, actor_user_id=auth.user_id
    )
    if projekt is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden")


@router.get("/{projekt_id}/spalten", response_model=list[ProjektSpalteRead])
async def list_spalten(
    projekt_id: UUID,
    board_id: UUID | None = Query(default=None),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[ProjektSpalte]:
    await projekt_service.require_projekt(session, auth, projekt_id)
    stmt = select(ProjektSpalte).where(ProjektSpalte.projekt_id == projekt_id)
    if board_id is not None:
        stmt = stmt.where(ProjektSpalte.board_id == board_id)
    result = await session.execute(stmt.order_by(ProjektSpalte.board_id, ProjektSpalte.reihenfolge))
    return list(result.scalars().all())


@router.post(
    "/{projekt_id}/spalten",
    response_model=ProjektSpalteRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("projekte", "bearbeiten")),
    ],
)
async def create_spalte(
    projekt_id: UUID,
    body: ProjektSpalteCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektSpalte:
    await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    if body.board_id is not None:
        board = await _require_board(session, projekt_id, body.board_id)
    else:
        board = await session.scalar(
            select(ProjektBoard)
            .where(ProjektBoard.projekt_id == projekt_id)
            .order_by(ProjektBoard.reihenfolge, ProjektBoard.created_at)
            .limit(1)
        )
        if board is None:
            # Projekt ohne Board (z. B. ohne API angelegt): das Standard-Board entsteht mit der ersten Spalte.
            board = await projekt_service.board_anlegen(
                session,
                mandant_id=auth.mandant_id,
                projekt_id=projekt_id,
                name=projekt_service.STANDARD_BOARD_NAME,
                spalten=(),
                erstellt_von=auth.user_id,
            )
    naechste_reihenfolge = (
        await session.execute(
            select(func.coalesce(func.max(ProjektSpalte.reihenfolge), -1) + 1).where(
                ProjektSpalte.board_id == board.id
            )
        )
    ).scalar_one()
    spalte = ProjektSpalte(
        mandant_id=auth.mandant_id,
        projekt_id=projekt_id,
        board_id=board.id,
        name=body.name,
        reihenfolge=naechste_reihenfolge,
    )
    session.add(spalte)
    await session.flush()
    return spalte


@router.patch(
    "/{projekt_id}/spalten/{spalte_id}",
    response_model=ProjektSpalteRead,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("projekte", "bearbeiten")),
    ],
)
async def update_spalte(
    projekt_id: UUID,
    spalte_id: UUID,
    body: ProjektSpalteUpdate,
    session: AsyncSession = Depends(get_db),
) -> ProjektSpalte:
    spalte = await _require_spalte(session, projekt_id, spalte_id)
    for feld, wert in body.model_dump(exclude_unset=True).items():
        setattr(spalte, feld, wert)
    await session.flush()
    return spalte


@router.delete(
    "/{projekt_id}/spalten/{spalte_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("projekte", "bearbeiten")),
    ],
)
async def delete_spalte(
    projekt_id: UUID,
    spalte_id: UUID,
    session: AsyncSession = Depends(get_db),
) -> None:
    spalte = await _require_spalte(session, projekt_id, spalte_id)
    anzahl_aufgaben = (
        await session.execute(
            select(func.count()).where(
                ProjektAufgabe.spalte_id == spalte_id, ProjektAufgabe.geloescht_am.is_(None)
            )
        )
    ).scalar_one()
    if anzahl_aufgaben > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Spalte enthält noch Aufgaben -- erst verschieben oder löschen",
        )
    await session.delete(spalte)
    await session.flush()


def _mit_details(zeilen) -> list[ProjektAufgabeMitDetails]:
    ergebnis = []
    for zeile in zeilen:
        aufgabe = zeile.ProjektAufgabe
        # Auftrag: ueber den Vorgang, sonst direkt an der Aufgabe (nie beides).
        if aufgabe.vorgang_id is not None:
            auftrag_id, auftrag_titel, auftrag_status = zeile.va_id, zeile.va_titel, zeile.va_status
            abgeleitet_id, abgeleitet_name = (
                (zeile.vap_id, zeile.vap_name) if zeile.vap_id is not None else (zeile.vp_id, zeile.vp_name)
            )
        else:
            auftrag_id, auftrag_titel, auftrag_status = zeile.da_id, zeile.da_titel, zeile.da_status
            abgeleitet_id, abgeleitet_name = zeile.dap_id, zeile.dap_name
        if aufgabe.projekt_id is not None:
            pfad_projekt_id, pfad_projekt_name = aufgabe.projekt_id, zeile.karten_projekt_name
        else:
            pfad_projekt_id, pfad_projekt_name = abgeleitet_id, abgeleitet_name
        abweichung = (
            abgeleitet_name
            if aufgabe.projekt_id is not None
            and aufgabe.vorgang_id is not None
            and abgeleitet_id is not None
            and abgeleitet_id != aufgabe.projekt_id
            else None
        )
        ergebnis.append(
            ProjektAufgabeMitDetails(
                **ProjektAufgabeRead.model_validate(aufgabe).model_dump(),
                zugewiesener_name=zeile.zugewiesener_name,
                vorgang_vorgangsnummer=zeile.vorgangsnummer,
                vorgang_kunde_name=zeile.vorgang_kunde_name,
                anlage_name=zeile.anlage_name,
                kunde_name=zeile.kunde_name,
                standort_name=zeile.standort_name,
                unteraufgaben_gesamt=zeile.unteraufgaben_gesamt or 0,
                unteraufgaben_erledigt=zeile.unteraufgaben_erledigt or 0,
                projekt_name=zeile.karten_projekt_name,
                spalte_name=zeile.spalte_name,
                vorgang_titel=zeile.vorgang_titel,
                vorgang_status=zeile.vorgang_status,
                pfad_auftrag_id=auftrag_id,
                auftrag_titel=auftrag_titel,
                auftrag_status=auftrag_status,
                pfad_projekt_id=pfad_projekt_id,
                pfad_projekt_name=pfad_projekt_name,
                pfad_abweichung_projekt_name=abweichung,
            )
        )
    return ergebnis


def _details_select():
    """Gemeinsame Basis-Query (Joins fuer Namen/Pfad) fuer Liste und Einzelabruf."""
    Kind = aliased(ProjektAufgabe)
    VorgangKunde = aliased(Kunde)
    KartenProjekt = aliased(Projekt)
    Spalte = aliased(ProjektSpalte)
    DirektAuftrag = aliased(Auftrag)
    VorgangAuftrag = aliased(Auftrag)
    DirektAuftragProjekt = aliased(Projekt)
    VorgangAuftragProjekt = aliased(Projekt)
    VorgangProjekt = aliased(Projekt)
    unteraufgaben_gesamt_sq = (
        select(func.count())
        .select_from(Kind)
        .where(Kind.eltern_aufgabe_id == ProjektAufgabe.id, Kind.geloescht_am.is_(None))
        .correlate(ProjektAufgabe)
        .scalar_subquery()
    )
    unteraufgaben_erledigt_sq = (
        select(func.count())
        .select_from(Kind)
        .where(
            Kind.eltern_aufgabe_id == ProjektAufgabe.id,
            Kind.geloescht_am.is_(None),
            Kind.erledigt_am.isnot(None),
        )
        .correlate(ProjektAufgabe)
        .scalar_subquery()
    )

    return (
        select(
            ProjektAufgabe,
            User.name.label("zugewiesener_name"),
            Vorgang.vorgangsnummer.label("vorgangsnummer"),
            VorgangKunde.name.label("vorgang_kunde_name"),
            Anlage.bezeichnung.label("anlage_name"),
            Kunde.name.label("kunde_name"),
            Standort.bezeichnung.label("standort_name"),
            unteraufgaben_gesamt_sq.label("unteraufgaben_gesamt"),
            unteraufgaben_erledigt_sq.label("unteraufgaben_erledigt"),
            KartenProjekt.name.label("karten_projekt_name"),
            Spalte.name.label("spalte_name"),
            Vorgang.titel.label("vorgang_titel"),
            Vorgang.status.label("vorgang_status"),
            VorgangAuftrag.id.label("va_id"),
            VorgangAuftrag.titel.label("va_titel"),
            VorgangAuftrag.status.label("va_status"),
            VorgangAuftragProjekt.id.label("vap_id"),
            VorgangAuftragProjekt.name.label("vap_name"),
            VorgangProjekt.id.label("vp_id"),
            VorgangProjekt.name.label("vp_name"),
            DirektAuftrag.id.label("da_id"),
            DirektAuftrag.titel.label("da_titel"),
            DirektAuftrag.status.label("da_status"),
            DirektAuftragProjekt.id.label("dap_id"),
            DirektAuftragProjekt.name.label("dap_name"),
        )
        .outerjoin(User, User.id == ProjektAufgabe.zugewiesen_an)
        .outerjoin(Vorgang, Vorgang.id == ProjektAufgabe.vorgang_id)
        .outerjoin(VorgangKunde, VorgangKunde.id == Vorgang.kunde_id)
        .outerjoin(Anlage, Anlage.id == ProjektAufgabe.anlage_id)
        .outerjoin(Kunde, Kunde.id == ProjektAufgabe.kunde_id)
        .outerjoin(Standort, Standort.id == ProjektAufgabe.standort_id)
        .outerjoin(KartenProjekt, KartenProjekt.id == ProjektAufgabe.projekt_id)
        .outerjoin(Spalte, Spalte.id == ProjektAufgabe.spalte_id)
        .outerjoin(
            DirektAuftrag, and_(DirektAuftrag.id == ProjektAufgabe.auftrag_id, DirektAuftrag.geloescht_am.is_(None))
        )
        .outerjoin(
            DirektAuftragProjekt,
            and_(DirektAuftragProjekt.id == DirektAuftrag.projekt_id, DirektAuftragProjekt.geloescht_am.is_(None)),
        )
        .outerjoin(
            VorgangAuftrag, and_(VorgangAuftrag.id == Vorgang.auftrag_id, VorgangAuftrag.geloescht_am.is_(None))
        )
        .outerjoin(
            VorgangAuftragProjekt,
            and_(VorgangAuftragProjekt.id == VorgangAuftrag.projekt_id, VorgangAuftragProjekt.geloescht_am.is_(None)),
        )
        .outerjoin(
            VorgangProjekt, and_(VorgangProjekt.id == Vorgang.projekt_id, VorgangProjekt.geloescht_am.is_(None))
        )
    )


@aufgaben_router.get("", response_model=list[ProjektAufgabeMitDetails])
async def list_aufgaben(
    projekt_id: UUID | None = Query(default=None),
    vorgang_id: UUID | None = Query(default=None),
    auftrag_id: UUID | None = Query(default=None),
    eltern_aufgabe_id: UUID | None = Query(default=None),
    mir_zugewiesen: bool = Query(default=False),
    erledigt: Literal["offen", "erledigt", "alle"] = Query(default="alle"),
    erledigt_seit: date | None = Query(default=None),
    board_id: UUID | None = Query(default=None),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[ProjektAufgabeMitDetails]:
    darf_kanban_sehen = await _hat_projekte_recht(session, auth, "sehen")
    eigene_privaten = and_(
        ProjektAufgabe.projekt_id.is_(None),
        or_(ProjektAufgabe.zugewiesen_an == auth.user_id, ProjektAufgabe.erstellt_von == auth.user_id),
    )
    feld_eigene = False

    if eltern_aufgabe_id is not None:
        eltern = await _require_aufgabe(session, auth, eltern_aufgabe_id)
        await _pruefe_zugriff_auf_aufgabe(session, auth, eltern, "sehen")
        bedingung = ProjektAufgabe.eltern_aufgabe_id == eltern_aufgabe_id
    elif mir_zugewiesen:
        # "Meine Aufgaben": eigene private Aufgaben, plus -- sofern das
        # Kanban-Recht besteht -- alle einem zugewiesenen Projekt-Aufgaben,
        # projektuebergreifend.
        bedingung = (
            or_(
                eigene_privaten,
                and_(ProjektAufgabe.projekt_id.isnot(None), ProjektAufgabe.zugewiesen_an == auth.user_id),
            )
            if darf_kanban_sehen
            else eigene_privaten
        )
    elif projekt_id is not None:
        if not darf_kanban_sehen:
            # Feld-App ohne projekte.sehen: nur die eigenen Karten, und nur bei Zeitplan-Recht plus Feld-Zugang.
            if not (
                await _hat_projekte_recht(session, auth, "zeitplan_sehen")
                and await projekt_service.hat_feld_zugang(session, auth, projekt_id)
            ):
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")
            feld_eigene = True
        # Unteraufgaben erscheinen nicht als eigene Karte auf dem Board.
        bedingung = and_(ProjektAufgabe.projekt_id == projekt_id, ProjektAufgabe.eltern_aufgabe_id.is_(None))
        if feld_eigene:
            bedingung = and_(bedingung, ProjektAufgabe.zugewiesen_an == auth.user_id)
    elif auftrag_id is not None:
        # Wie vorgang_id, plus Aufgaben an Vorgaengen dieses Auftrags.
        bedingung = and_(
            or_(ProjektAufgabe.auftrag_id == auftrag_id, Vorgang.auftrag_id == auftrag_id),
            eigene_privaten if not darf_kanban_sehen else or_(ProjektAufgabe.projekt_id.isnot(None), eigene_privaten),
        )
    elif vorgang_id is not None:
        # Verknuepfte-Aufgaben-Ansicht am Vorgang: Kanban-Aufgaben nur mit
        # Recht, eigene private Aufgaben immer -- siehe "nur ich sehe diese
        # Verbindungen, wenn es meine Aufgaben sind".
        bedingung = and_(
            ProjektAufgabe.vorgang_id == vorgang_id,
            eigene_privaten if not darf_kanban_sehen else or_(ProjektAufgabe.projekt_id.isnot(None), eigene_privaten),
        )
    else:
        if not darf_kanban_sehen:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")
        bedingung = ProjektAufgabe.projekt_id.isnot(None)

    stmt = (
        _details_select()
        .where(
            ProjektAufgabe.geloescht_am.is_(None), ProjektAufgabe.typ.notin_(ZEITPLAN_NUR_TYPEN), bedingung
        )
        .order_by(ProjektAufgabe.position, ProjektAufgabe.created_at)
    )
    if board_id is not None:
        stmt = stmt.where(ProjektAufgabe.board_id == board_id)
    if erledigt == "offen":
        stmt = stmt.where(ProjektAufgabe.erledigt_am.is_(None))
    elif erledigt == "erledigt":
        stmt = stmt.where(ProjektAufgabe.erledigt_am.isnot(None))
    if erledigt_seit is not None:
        # Nur die Erledigten werden eingegrenzt, offene Aufgaben bleiben drin.
        stmt = stmt.where(
            or_(
                ProjektAufgabe.erledigt_am.is_(None),
                ProjektAufgabe.erledigt_am >= datetime.combine(erledigt_seit, time.min, tzinfo=UTC),
            )
        )
    # Aufgaben mit Bezug auf einen nicht zugewiesenen Kunden (direkt, ueber
    # Vorgang oder Anlage) werden ausgeblendet, statt nur die Namensfelder zu
    # leeren -- sonst blieben Titel/Beschreibung der Aufgabe als Leck.
    # Aufgaben ganz ohne Kundenbezug bleiben sichtbar.
    erlaubte_kunden = await erlaubte_kunde_ids(session, auth)
    if erlaubte_kunden is not None:
        stmt = stmt.where(
            or_(ProjektAufgabe.kunde_id.is_(None), ProjektAufgabe.kunde_id.in_(erlaubte_kunden)),
            or_(Vorgang.id.is_(None), Vorgang.kunde_id.in_(erlaubte_kunden)),
            or_(Anlage.id.is_(None), Anlage.kunde_id.is_(None), Anlage.kunde_id.in_(erlaubte_kunden)),
        )
    aufgaben_users = None if feld_eigene else await erlaubte_user_ids(session, auth, "projekte", "sehen")
    if aufgaben_users is not None:
        kanban_sichtbar = [ProjektAufgabe.zugewiesen_an.in_(aufgaben_users)]
        if erlaubte_kunden is not None:
            kanban_sichtbar += [
                ProjektAufgabe.kunde_id.in_(erlaubte_kunden),
                Vorgang.kunde_id.in_(erlaubte_kunden),
                Anlage.kunde_id.in_(erlaubte_kunden),
            ]
        stmt = stmt.where(or_(ProjektAufgabe.projekt_id.is_(None), *kanban_sichtbar))
    result = await session.execute(stmt)
    return _mit_details(result.all())


async def _pruefe_verknuepfungen(
    session: AsyncSession,
    auth: AuthContext,
    *,
    vorgang_id: UUID | None,
    auftrag_id: UUID | None = None,
    anlage_id: UUID | None,
    kunde_id: UUID | None,
    standort_id: UUID | None,
) -> None:
    vorgang = await session.get(Vorgang, vorgang_id) if vorgang_id is not None else None
    if vorgang_id is not None and vorgang is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vorgang nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    if auftrag_id is not None:
        auftrag = await session.get(Auftrag, auftrag_id)
        if auftrag is None or auftrag.geloescht_am is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Auftrag nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        if auftrag.kunde_id is not None:
            await require_kunde_zugewiesen(session, auth, auftrag.kunde_id)
    anlage = await session.get(Anlage, anlage_id) if anlage_id is not None else None
    if anlage_id is not None and anlage is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Anlage nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    if kunde_id is not None and await session.get(Kunde, kunde_id) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kunde nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    # Erst nach den Existenzpruefungen: 403 wie in vorgaenge.py, der Kunde
    # ist dem Nutzer bekannt, er darf nur nichts dafuer erfassen.
    for bezug_kunde_id in (
        kunde_id,
        vorgang.kunde_id if vorgang is not None else None,
        anlage.kunde_id if anlage is not None else None,
    ):
        if bezug_kunde_id is not None:
            await require_kunde_zugewiesen(session, auth, bezug_kunde_id)
    if standort_id is not None and await session.get(Standort, standort_id) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Standort nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )


async def _lade_mit_details(session: AsyncSession, aufgabe_id: UUID) -> ProjektAufgabeMitDetails:
    zeile = (await session.execute(_details_select().where(ProjektAufgabe.id == aufgabe_id))).first()
    return _mit_details([zeile])[0]


@aufgaben_router.post("", response_model=ProjektAufgabeMitDetails, status_code=status.HTTP_201_CREATED)
async def create_aufgabe(
    body: ProjektAufgabeCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektAufgabeMitDetails:
    if body.eltern_aufgabe_id is not None:
        eltern = await _require_aufgabe(session, auth, body.eltern_aufgabe_id)
        await _pruefe_zugriff_auf_aufgabe(session, auth, eltern, "sehen")
        if eltern.eltern_aufgabe_id is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Unteraufgaben können nicht verschachtelt werden"
            )
        if eltern.projekt_id != body.projekt_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unteraufgabe muss zur selben Aufgabenebene wie die Elternaufgabe gehören",
            )

    if body.projekt_id is not None:
        if not await _hat_projekte_recht(session, auth, "erstellen"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")
        await projekt_service.require_projekt(session, auth, body.projekt_id, "erstellen")
        # Unteraufgaben brauchen keine eigene Spalte -- sie erscheinen nicht
        # als eigene Karte auf dem Board (siehe list_aufgaben()).
        if body.eltern_aufgabe_id is None and body.spalte_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Spalte ist für Projekt-Aufgaben erforderlich"
            )
        spalte = None
        if body.spalte_id is not None:
            spalte = await _require_spalte(session, body.projekt_id, body.spalte_id)
        if body.eltern_aufgabe_id is not None and spalte is None:
            board = await _require_board(session, body.projekt_id, eltern.board_id) if eltern.board_id else None
            if board is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Elternaufgabe hat kein Board"
                )
        else:
            board = await _board_fuer_karte(session, body.projekt_id, spalte=spalte, board_id=body.board_id)
        etiketten = _etiketten_pruefen(board, body.etiketten)
    else:
        if body.board_id is not None or body.etiketten or body.position is not None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Board, Etiketten und Position gibt es nur bei Projekt-Karten",
            )
        board, etiketten = None, []

    await _pruefe_verknuepfungen(
        session,
        auth,
        vorgang_id=body.vorgang_id,
        auftrag_id=body.auftrag_id,
        anlage_id=body.anlage_id,
        kunde_id=body.kunde_id,
        standort_id=body.standort_id,
    )

    aufgabe = ProjektAufgabe(
        mandant_id=auth.mandant_id,
        projekt_id=body.projekt_id,
        spalte_id=body.spalte_id,
        board_id=board.id if board is not None else None,
        etiketten=etiketten,
        eltern_aufgabe_id=body.eltern_aufgabe_id,
        titel=body.titel,
        beschreibung=body.beschreibung,
        faelligkeit_am=body.faelligkeit_am,
        prioritaet=body.prioritaet,
        zugewiesen_an=body.zugewiesen_an,
        vorgang_id=body.vorgang_id,
        auftrag_id=body.auftrag_id,
        anlage_id=body.anlage_id,
        kunde_id=body.kunde_id,
        standort_id=body.standort_id,
        checkliste=[punkt.model_dump() for punkt in body.checkliste],
        zusatzfelder=body.zusatzfelder,
        erstellt_von=auth.user_id,
    )
    session.add(aufgabe)
    await session.flush()
    if aufgabe.spalte_id is not None:
        await _spalte_sortieren(session, aufgabe.spalte_id, aufgabe, body.position)
        await session.flush()
    return await _lade_mit_details(session, aufgabe.id)


@aufgaben_router.get("/{aufgabe_id}", response_model=ProjektAufgabeMitDetails)
async def get_aufgabe(
    aufgabe_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektAufgabeMitDetails:
    aufgabe = await _require_aufgabe(session, auth, aufgabe_id)
    await _pruefe_zugriff_auf_aufgabe(session, auth, aufgabe, "sehen")
    return await _lade_mit_details(session, aufgabe.id)


@aufgaben_router.patch("/{aufgabe_id}", response_model=ProjektAufgabeMitDetails)
async def update_aufgabe(
    aufgabe_id: UUID,
    body: ProjektAufgabeUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektAufgabeMitDetails:
    aufgabe = await _require_aufgabe(session, auth, aufgabe_id)
    await _pruefe_zugriff_auf_aufgabe(session, auth, aufgabe, "bearbeiten")
    changes = body.model_dump(exclude_unset=True)

    if aufgabe.projekt_id is None and changes.keys() & {"position", "etiketten"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Etiketten und Position gibt es nur bei Projekt-Karten"
        )
    alte_spalte_id = aufgabe.spalte_id
    neue_spalte = None
    if "spalte_id" in changes and changes["spalte_id"] is not None:
        if aufgabe.projekt_id is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Private Aufgaben haben keine Spalte")
        neue_spalte = await _require_spalte(session, aufgabe.projekt_id, changes["spalte_id"])
    elif "position" in changes and aufgabe.spalte_id is not None:
        neue_spalte = await session.get(ProjektSpalte, aufgabe.spalte_id)
    if aufgabe.projekt_id is not None and aufgabe.eltern_aufgabe_id is None and (
        neue_spalte is not None or "etiketten" in changes
    ):
        # Spaltenwechsel in ein anderes Board nimmt die Karte mit; ihre Etiketten gelten dann nur, wenn sie dort
        # auch existieren (ausdrueckliche Angabe wird streng geprueft, alte Etiketten fallen still weg).
        board = (
            await _board_fuer_karte(session, aufgabe.projekt_id, spalte=neue_spalte, board_id=aufgabe.board_id)
            if neue_spalte is not None
            else await _require_board(session, aufgabe.projekt_id, aufgabe.board_id)
        )
        if "etiketten" in changes:
            changes["etiketten"] = _etiketten_pruefen(board, changes["etiketten"] or [])
        elif board.id != aufgabe.board_id:
            erlaubt = {e["id"] for e in board.etiketten}
            changes["etiketten"] = [e for e in aufgabe.etiketten if e in erlaubt]
        changes["board_id"] = board.id

    if "eltern_aufgabe_id" in changes and changes["eltern_aufgabe_id"] is not None:
        neue_eltern_id = changes["eltern_aufgabe_id"]
        if neue_eltern_id == aufgabe.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Eine Aufgabe kann nicht ihre eigene Elternaufgabe sein"
            )
        eltern = await _require_aufgabe(session, auth, neue_eltern_id)
        await _pruefe_zugriff_auf_aufgabe(session, auth, eltern, "sehen")
        if eltern.eltern_aufgabe_id is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Unteraufgaben können nicht verschachtelt werden"
            )
        if eltern.projekt_id != aufgabe.projekt_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unteraufgabe muss zur selben Aufgabenebene wie die Elternaufgabe gehören",
            )

    if changes.get("vorgang_id") is not None:
        # Der Vorgang bringt seinen Auftrag mit, ein direkter waere doppelt.
        changes["auftrag_id"] = None
    elif (
        changes.get("auftrag_id") is not None
        and "vorgang_id" not in changes
        and aufgabe.vorgang_id is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Aufgabe hängt schon an einem Vorgang"
        )

    await _pruefe_verknuepfungen(
        session,
        auth,
        vorgang_id=changes.get("vorgang_id"),
        auftrag_id=changes.get("auftrag_id"),
        anlage_id=changes.get("anlage_id"),
        kunde_id=changes.get("kunde_id"),
        standort_id=changes.get("standort_id"),
    )

    if "checkliste" in changes and changes["checkliste"] is not None:
        changes["checkliste"] = [punkt.model_dump() for punkt in body.checkliste]
    if "erledigt" in changes:
        erledigt = changes.pop("erledigt")
        changes["erledigt_am"] = datetime.now(UTC) if erledigt else None
        # Zeitplan-Schritt: Abhaken im Kanban hält den Fortschrittsbalken synchron.
        if aufgabe.typ == "schritt":
            changes["fortschritt"] = 100 if erledigt else (0 if aufgabe.fortschritt == 100 else aufgabe.fortschritt)

    position = changes.pop("position", None)
    for feld, wert in changes.items():
        setattr(aufgabe, feld, wert)
    if neue_spalte is not None:
        await _spalte_sortieren(session, neue_spalte.id, aufgabe, position)
        if alte_spalte_id is not None and alte_spalte_id != neue_spalte.id:
            # Autoflush ist aus: ohne flush zaehlt die verschobene Karte noch zur alten Spalte.
            await session.flush()
            await _spalte_sortieren(session, alte_spalte_id, None, None)
    await session.flush()
    await session.refresh(aufgabe)
    return await _lade_mit_details(session, aufgabe.id)


@aufgaben_router.delete("/{aufgabe_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_aufgabe(
    aufgabe_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    aufgabe = await _require_aufgabe(session, auth, aufgabe_id)
    await _pruefe_zugriff_auf_aufgabe(session, auth, aufgabe, "loeschen")
    geloescht = await papierkorb_service.soft_delete(
        session, entity_typ="projekt_aufgabe", entity_id=aufgabe_id, actor_user_id=auth.user_id
    )
    if geloescht is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aufgabe nicht gefunden")
