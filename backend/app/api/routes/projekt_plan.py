"""Steuerpult der Projektliste und Planungssicht des Reiters "Plan" (Etappe C).

Eigenes Modul, weil /api/projekte/kennzahlen vor der Route /api/projekte/{projekt_id} der Projektakte registriert
sein muss (main.py)."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from uuid import UUID

from app.api.deps import AuthContext, get_current_user, get_db, require_recht, require_roles
from app.core.zeit import montag_der_woche
from app.models.projekt import Projekt
from app.schemas.projekt_plan import ProjektListenKennzahlen, ProjektPlanRead
from app.services import projekt_plan_service, projekt_service
from app.services.projekt_akte_service import heute

router = APIRouter(
    prefix="/api/projekte",
    tags=["projekte"],
    dependencies=[
        Depends(require_roles("mandant_admin", "custom", "loesch_operativ")),
        Depends(require_recht("projekte", "sehen")),
    ],
)


@router.get("/kennzahlen", response_model=list[ProjektListenKennzahlen])
async def get_listen_kennzahlen(
    auth: AuthContext = Depends(get_current_user), session: AsyncSession = Depends(get_db)
) -> list[ProjektListenKennzahlen]:
    """Kennzahlen aller sichtbaren Projekte (gleiche Reichweite wie GET /api/projekte); Budget nur mit Recht."""
    stmt = select(Projekt).where(Projekt.geloescht_am.is_(None))
    klausel = await projekt_service.zugriffs_klausel(session, auth)
    if klausel is not None:
        stmt = stmt.where(klausel)
    projekte = list((await session.execute(stmt)).scalars().all())
    return await projekt_plan_service.listen_kennzahlen(session, auth, projekte)


@router.get("/{projekt_id}/plan", response_model=ProjektPlanRead)
async def get_plan(
    projekt_id: UUID,
    von: date | None = Query(default=None, description="Erste Woche (wird auf den Montag gelegt); Standard: vor zwei Wochen"),
    wochen: int = Query(default=10, ge=1, le=26),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektPlanRead:
    projekt = await projekt_service.require_projekt(session, auth, projekt_id)
    start = von or montag_der_woche(heute()) - timedelta(days=14)
    return await projekt_plan_service.plan(session, projekt, start, wochen)
