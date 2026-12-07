"""Projektbudget: Soll/Ist je Projekt und Auftrag. Nur mit dem Zusatzrecht projekte.budget_sehen."""
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_user, get_db, require_recht, require_roles
from app.schemas.projekt_budget import BudgetRead
from app.services import projekt_budget_service, projekt_service

router = APIRouter(
    prefix="/api/projekte",
    tags=["projekt-budget"],
    dependencies=[Depends(require_roles("mandant_admin", "custom")), Depends(require_recht("projekte", "sehen"))],
)


@router.get("/{projekt_id}/budget", response_model=BudgetRead)
async def get_budget(
    projekt_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BudgetRead:
    # Erst das Budgetrecht (403), dann Projekt/Scope (404): ohne Recht soll auch ein existierendes Projekt 403 liefern.
    await projekt_service.require_budget_recht(session, auth)
    projekt = await projekt_service.require_projekt(session, auth, projekt_id, "sehen")
    return await projekt_budget_service.berechnen(session, projekt)
