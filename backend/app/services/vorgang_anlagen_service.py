"""Anlagen eines Vorgangs: Haupt-Anlage (vorgaenge.anlage_id) und weitere (vorgang_anlagen) als eine Liste.

Die Oberflaeche behandelt beide gleich; die Trennung bleibt technisch bestehen (Filter, Pruefzyklen, Altdaten).
Einzige Quelle fuer "welche Anlagen hat dieser Vorgang", damit Vorgang-Route, Arbeitsschein und Auftrag dieselbe
natuerliche Reihenfolge nach Bezeichnung und dieselben Soft-Delete-Regeln verwenden."""
import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.anlage import Anlage
from app.models.vorgang import Vorgang
from app.models.vorgang_anlage import VorgangAnlage
from app.schemas.anlage import AnlageRead, VorgangAnlageRead


def natuerlicher_schluessel(anlage: Anlage) -> tuple:
    """Zahlen-Segmente numerisch vergleichen, damit "Stellplatz 10" nach "Stellplatz 9" kommt."""
    teile = re.split(r"(\d+)", (anlage.bezeichnung or "").casefold())
    return (
        tuple((0, int(t), "") if t.isdigit() else (1, 0, t) for t in teile if t != ""),
        str(anlage.id),
    )


async def weitere_anlagen(session: AsyncSession, vorgang_id) -> list[Anlage]:
    result = await session.execute(
        select(Anlage)
        .join(VorgangAnlage, VorgangAnlage.anlage_id == Anlage.id)
        .where(VorgangAnlage.vorgang_id == vorgang_id, Anlage.geloescht_am.is_(None))
    )
    return sorted(result.scalars().all(), key=natuerlicher_schluessel)


async def anlagen_des_vorgangs(session: AsyncSession, vorgang: Vorgang) -> list[Anlage]:
    """Alle Anlagen des Vorgangs rein natuerlich nach Bezeichnung; die Haupt-Anlage ist nur Kennzeichen (ist_haupt).
    Geloeschte Anlagen fehlen."""
    weitere = await weitere_anlagen(session, vorgang.id)
    haupt = await session.get(Anlage, vorgang.anlage_id) if vorgang.anlage_id is not None else None
    if haupt is None or haupt.geloescht_am is not None:
        return weitere
    return sorted([haupt, *(a for a in weitere if a.id != haupt.id)], key=natuerlicher_schluessel)


def als_read(anlagen: list[Anlage], vorgang: Vorgang) -> list[VorgangAnlageRead]:
    return [
        VorgangAnlageRead(
            **AnlageRead.model_validate(a).model_dump(),
            ist_haupt=a.id == vorgang.anlage_id,
            erstellt_in_vorgang=a.erstellt_in_vorgang_id == vorgang.id,
        )
        for a in anlagen
    ]
