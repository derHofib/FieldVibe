"""Anlagen eines Vorgangs: Haupt-Anlage (vorgaenge.anlage_id) und weitere (vorgang_anlagen) als eine Liste.

Die Oberflaeche behandelt beide gleich; die Trennung bleibt technisch bestehen (Filter, Pruefzyklen, Altdaten).
Einzige Quelle fuer "welche Anlagen hat dieser Vorgang", damit Vorgang-Route, Arbeitsschein und Auftrag dieselbe
Reihenfolge und dieselben Soft-Delete-Regeln verwenden."""
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.anlage import Anlage
from app.models.vorgang import Vorgang
from app.models.vorgang_anlage import VorgangAnlage
from app.schemas.anlage import AnlageRead, VorgangAnlageRead


async def weitere_anlagen(session: AsyncSession, vorgang_id) -> list[Anlage]:
    result = await session.execute(
        select(Anlage)
        .join(VorgangAnlage, VorgangAnlage.anlage_id == Anlage.id)
        .where(VorgangAnlage.vorgang_id == vorgang_id, Anlage.geloescht_am.is_(None))
        .order_by(Anlage.bezeichnung, Anlage.id)
    )
    return list(result.scalars().all())


async def anlagen_des_vorgangs(session: AsyncSession, vorgang: Vorgang) -> list[Anlage]:
    """Haupt-Anlage zuerst, dann die weiteren nach Bezeichnung. Geloeschte Anlagen fehlen."""
    weitere = await weitere_anlagen(session, vorgang.id)
    haupt = await session.get(Anlage, vorgang.anlage_id) if vorgang.anlage_id is not None else None
    if haupt is None or haupt.geloescht_am is not None:
        return weitere
    return [haupt, *(a for a in weitere if a.id != haupt.id)]


def als_read(anlagen: list[Anlage], vorgang: Vorgang) -> list[VorgangAnlageRead]:
    return [
        VorgangAnlageRead(
            **AnlageRead.model_validate(a).model_dump(),
            ist_haupt=a.id == vorgang.anlage_id,
            erstellt_in_vorgang=a.erstellt_in_vorgang_id == vorgang.id,
        )
        for a in anlagen
    ]
