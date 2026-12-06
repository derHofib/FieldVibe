"""Projektablage: Ordnerpfade, Staende-Kette, Sichtbarkeit und Lesemodelle."""
from __future__ import annotations

import re
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auftrag import Auftrag
from app.models.projekt_akte import ProjektDatei, ProjektOrdner
from app.models.user import User
from app.schemas.projekt_datei import (
    DateiAuftragGruppe,
    OrdnerEintrag,
    ProjektDateienRead,
    ProjektDateiRead,
)

MAX_DATEI_BYTES = 15 * 1024 * 1024
PLAENE_ORDNER = "Pläne"
# Was ueber presigned URLs im Browser Skripte ausfuehren koennte, kommt gar nicht erst in die Ablage.
_GESPERRTE_MIME = (
    "text/html",
    "application/xhtml+xml",
    "image/svg+xml",
    "text/javascript",
    "application/javascript",
    "application/x-msdownload",
    "application/x-sh",
)
_GESPERRTE_ENDUNGEN = (".html", ".htm", ".xhtml", ".svg", ".js", ".mjs", ".exe", ".bat", ".cmd", ".sh", ".msi")
ARTEN = ("bild", "pdf", "office", "sonstige")


def ordner_normalisieren(pfad: str | None) -> str:
    """'Pläne/EG' -> 'Pläne/EG'; '' = Wurzel. Keine '..'-Segmente, keine leeren Segmente, max. 200 Zeichen."""
    teile = [t.strip() for t in re.split(r"[\\/]+", pfad or "") if t.strip()]
    if any(t in (".", "..") for t in teile):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Ungültiger Ordnerpfad")
    ergebnis = "/".join(teile)
    if len(ergebnis) > 200:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Ordnerpfad zu lang")
    return ergebnis


def ist_plaene_ordner(ordner: str) -> bool:
    return ordner == PLAENE_ORDNER or ordner.startswith(PLAENE_ORDNER + "/")


def mime_pruefen(dateiname: str, mime: str | None) -> str:
    typ = (mime or "").split(";")[0].strip().lower() or "application/octet-stream"
    if typ in _GESPERRTE_MIME or dateiname.lower().endswith(_GESPERRTE_ENDUNGEN):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Dieser Dateityp ist in der Ablage nicht erlaubt")
    return typ


def art_von(datei: ProjektDatei) -> str:
    mime = (datei.mime or "").lower()
    name = datei.dateiname.lower()
    if mime.startswith("image/"):
        return "bild"
    if mime == "application/pdf" or name.endswith(".pdf"):
        return "pdf"
    if name.endswith((".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".odt", ".ods", ".csv", ".txt")):
        return "office"
    return "sonstige"


def kann_vorschau(datei: ProjektDatei) -> bool:
    return art_von(datei) in ("bild", "pdf")


async def alle_dateien(session: AsyncSession, projekt_id: UUID) -> list[ProjektDatei]:
    return list(
        (
            await session.execute(
                select(ProjektDatei)
                .where(ProjektDatei.projekt_id == projekt_id, ProjektDatei.geloescht_am.is_(None))
                .order_by(ProjektDatei.created_at.desc(), ProjektDatei.id)
            )
        )
        .scalars()
        .all()
    )


def vorgaenger_kette(datei: ProjektDatei, nach_id: dict[UUID, ProjektDatei]) -> list[ProjektDatei]:
    """Aeltere Staende, neuester zuerst (ohne geloeschte -- die fehlen in nach_id)."""
    kette: list[ProjektDatei] = []
    gesehen = {datei.id}
    aktuell = datei
    while aktuell.vorgaenger_id is not None and aktuell.vorgaenger_id in nach_id:
        aktuell = nach_id[aktuell.vorgaenger_id]
        if aktuell.id in gesehen:
            break
        gesehen.add(aktuell.id)
        kette.append(aktuell)
    return kette


def aktuelle(dateien: list[ProjektDatei]) -> list[ProjektDatei]:
    """Dateien, auf die kein (nicht geloeschter) neuerer Stand zeigt."""
    ersetzt = {d.vorgaenger_id for d in dateien if d.vorgaenger_id is not None}
    return [d for d in dateien if d.id not in ersetzt]


async def kette_ids(session: AsyncSession, datei: ProjektDatei) -> set[UUID]:
    """Alle Staende der Datei (inkl. ihrer selbst), auch geloeschte -- fuer Aenderungen an Ordner/Bezug/Sichtbarkeit."""
    alle = list(
        (await session.execute(select(ProjektDatei).where(ProjektDatei.projekt_id == datei.projekt_id))).scalars().all()
    )
    nach_id = {d.id: d for d in alle}
    ids = {datei.id}
    aktuell = datei
    while aktuell.vorgaenger_id in nach_id and aktuell.vorgaenger_id not in ids:
        aktuell = nach_id[aktuell.vorgaenger_id]
        ids.add(aktuell.id)
    gewachsen = True
    while gewachsen:
        gewachsen = False
        for d in alle:
            if d.vorgaenger_id in ids and d.id not in ids:
                ids.add(d.id)
                gewachsen = True
    return ids


async def lese_modelle(
    session: AsyncSession, dateien: list[ProjektDatei], alle: list[ProjektDatei]
) -> list[ProjektDateiRead]:
    nach_id = {d.id: d for d in alle}
    user_ids = {d.hochgeladen_von for d in dateien if d.hochgeladen_von}
    namen = (
        {z[0]: z[1] for z in await session.execute(select(User.id, User.name).where(User.id.in_(user_ids)))}
        if user_ids
        else {}
    )
    auftrag_ids = {d.auftrag_id for d in dateien if d.auftrag_id}
    nummern = (
        {z[0]: z[1] for z in await session.execute(select(Auftrag.id, Auftrag.auftragsnummer).where(Auftrag.id.in_(auftrag_ids)))}
        if auftrag_ids
        else {}
    )
    return [
        ProjektDateiRead(
            id=d.id,
            ordner=d.ordner,
            dateiname=d.dateiname,
            mime=d.mime,
            groesse=d.groesse,
            stand=d.stand,
            auftrag_id=d.auftrag_id,
            auftragsnummer=nummern.get(d.auftrag_id),
            sichtbar_feld=d.sichtbar_feld,
            sichtbar_portal=d.sichtbar_portal,
            hochgeladen_von_name=namen.get(d.hochgeladen_von),
            created_at=d.created_at,
            aeltere_staende=len(vorgaenger_kette(d, nach_id)),
        )
        for d in dateien
    ]


def _eltern(pfad: str) -> list[str]:
    teile = pfad.split("/")
    return ["/".join(teile[: i + 1]) for i in range(len(teile))] if pfad else []


async def liste(
    session: AsyncSession,
    projekt_id: UUID,
    *,
    ordner: str | None,
    nur_aktuell: bool,
    suche: str | None,
    art: str | None,
    nur_feld: bool,
    sichtbare_auftraege: dict[UUID, Auftrag] | None,
) -> ProjektDateienRead:
    alle = await alle_dateien(session, projekt_id)
    # Feld-Sichtbarkeit zuerst: die Kette (Staende) bleibt ueber alle erhalten.
    sichtbar = [d for d in alle if d.sichtbar_feld] if nur_feld else alle
    basis = aktuelle(sichtbar) if nur_aktuell else sichtbar

    ordner_zaehler: dict[str, int] = {}
    for d in basis:
        ordner_zaehler[d.ordner] = ordner_zaehler.get(d.ordner, 0) + 1
    if not nur_feld:
        for o in (await session.execute(select(ProjektOrdner.pfad).where(ProjektOrdner.projekt_id == projekt_id))).scalars():
            ordner_zaehler.setdefault(o, 0)
    # Uebergeordnete Pfade gehoeren dazu, auch wenn nur ein Unterordner angelegt wurde.
    for pfad in list(ordner_zaehler):
        for eltern in _eltern(pfad):
            ordner_zaehler.setdefault(eltern, 0)
    ordner_zaehler.pop("", None)

    gruppen: dict[UUID, int] = {}
    for d in basis:
        if d.auftrag_id is not None and (sichtbare_auftraege is None or d.auftrag_id in sichtbare_auftraege):
            gruppen[d.auftrag_id] = gruppen.get(d.auftrag_id, 0) + 1
    auftraege = []
    if gruppen:
        for a in (await session.execute(select(Auftrag).where(Auftrag.id.in_(gruppen)).order_by(Auftrag.auftragsnummer))).scalars():
            auftraege.append(
                DateiAuftragGruppe(auftrag_id=a.id, auftragsnummer=a.auftragsnummer, titel=a.titel, anzahl=gruppen[a.id])
            )

    treffer = basis
    if ordner is not None:
        treffer = [d for d in treffer if d.ordner == ordner_normalisieren(ordner)]
    if suche and suche.strip():
        s = suche.strip().lower()
        treffer = [d for d in treffer if s in d.dateiname.lower() or s in (d.stand or "").lower()]
    if art:
        treffer = [d for d in treffer if art_von(d) == art]
    return ProjektDateienRead(
        ordner=[OrdnerEintrag(pfad=p, anzahl=n) for p, n in sorted(ordner_zaehler.items(), key=lambda e: e[0].lower())],
        auftraege=auftraege,
        dateien=await lese_modelle(session, treffer, alle),
    )
