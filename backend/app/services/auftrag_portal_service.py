"""Auftraege im Kundenportal: nur Auftraege des angemeldeten Kunden, Einsaetze als Termine, Dokumente nur freigegeben
(Angebote ausser Entwuerfen, Rechnungen ausser Entwuerfen, kundensichtbare Formulare). Dieselben Regeln wie die
bestehenden Portal-Routen fuer Angebote, Rechnungen und Vorgaenge."""
from collections import defaultdict
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.angebot import Angebot
from app.models.auftrag import Auftrag
from app.models.form_modul import FormSchema, FormSubmission
from app.models.rechnung import Rechnung
from app.models.termin import Termin
from app.models.vorgang import Vorgang
from app.schemas.kundenportal import (
    AuftragPortalDokument,
    AuftragPortalEinsatz,
    AuftragPortalRead,
    AuftragPortalTermin,
)
from app.services import angebot_service
from app.services.rechnungsart_service import rechnungsart_label


async def _lade(session: AsyncSession, kunde_id: UUID, auftraege: list[Auftrag]) -> list[AuftragPortalRead]:
    if not auftraege:
        return []
    ids = [a.id for a in auftraege]
    einsaetze = defaultdict(list)
    for v in (
        await session.execute(
            select(Vorgang)
            .where(Vorgang.auftrag_id.in_(ids), Vorgang.kunde_id == kunde_id, Vorgang.geloescht_am.is_(None))
            .order_by(Vorgang.auftrag_id, Vorgang.einsatz_position, Vorgang.created_at, Vorgang.id)
        )
    ).scalars():
        einsaetze[v.auftrag_id].append(v)

    vorgang_ids = [v.id for vs in einsaetze.values() for v in vs]
    termine: dict[UUID, datetime] = {}
    if vorgang_ids:
        for vorgang_id, start in await session.execute(
            select(Termin.vorgang_id, Termin.start_at)
            .where(
                Termin.vorgang_id.in_(vorgang_ids),
                Termin.geloescht_am.is_(None),
                Termin.status.in_(("geplant", "bestaetigt")),
                Termin.ende_at >= datetime.now(timezone.utc),
            )
            .order_by(Termin.start_at)
        ):
            termine.setdefault(vorgang_id, start)

    dokumente: dict[UUID, list[AuftragPortalDokument]] = defaultdict(list)
    for a in (
        await session.execute(
            select(Angebot).where(
                Angebot.auftrag_id.in_(ids),
                Angebot.kunde_id == kunde_id,
                Angebot.geloescht_am.is_(None),
                Angebot.status != "entwurf",
            )
        )
    ).scalars():
        netto, _ = angebot_service.summen(await angebot_service.positionen_fuer(session, a.id), a.mwst_satz)
        dokumente[a.auftrag_id].append(
            AuftragPortalDokument(
                art="angebot", id=str(a.id), titel=a.angebotsnummer, untertitel="Angebot", datum=a.created_at,
                status=a.status, betrag_netto=f"{netto:.2f}", link=f"/portal/angebote/{a.id}",
                download_url=f"/api/kundenportal/angebote/{a.id}/pdf",
            )
        )
    for r in (
        await session.execute(
            select(Rechnung).where(
                Rechnung.auftrag_id.in_(ids),
                Rechnung.kunde_id == kunde_id,
                Rechnung.geloescht_am.is_(None),
                Rechnung.status != "entwurf",
            )
        )
    ).scalars():
        dokumente[r.auftrag_id].append(
            AuftragPortalDokument(
                art="abschlag" if r.rechnungsart == "abschlag" else "rechnung", id=str(r.id), titel=r.rechnungsnummer,
                untertitel=rechnungsart_label(r), datum=r.created_at, status=r.status,
                betrag_netto=f"{r.betrag_netto:.2f}", download_url=f"/api/kundenportal/rechnungen/{r.id}/pdf",
            )
        )
    auftrag_je_vorgang = {v.id: v.auftrag_id for vs in einsaetze.values() for v in vs}
    if auftrag_je_vorgang:
        for sub, schema_name in await session.execute(
            select(FormSubmission, FormSchema.name)
            .join(FormSchema, FormSchema.id == FormSubmission.schema_id)
            .where(FormSubmission.vorgang_id.in_(auftrag_je_vorgang), FormSubmission.kundensichtbar.is_(True))
        ):
            dokumente[auftrag_je_vorgang[sub.vorgang_id]].append(
                AuftragPortalDokument(
                    art="formular", id=str(sub.id), titel=schema_name,
                    untertitel="abgeschlossen" if sub.abgeschlossen_am else "in Bearbeitung",
                    datum=sub.abgeschlossen_am or sub.created_at, status=sub.status,
                )
            )

    ergebnis = []
    for auftrag in auftraege:
        vs = einsaetze.get(auftrag.id, [])
        naechste = sorted(((termine[v.id], v) for v in vs if v.id in termine), key=lambda p: p[0])
        ergebnis.append(
            AuftragPortalRead(
                id=auftrag.id,
                auftragsnummer=auftrag.auftragsnummer,
                titel=auftrag.titel,
                status=auftrag.status,
                naechster_termin=(
                    AuftragPortalTermin(start_at=naechste[0][0], einsatz_titel=naechste[0][1].titel) if naechste else None
                ),
                einsaetze=[
                    AuftragPortalEinsatz(id=v.id, titel=v.titel, status=v.status, termin_start=termine.get(v.id)) for v in vs
                ],
                dokumente=sorted(dokumente.get(auftrag.id, []), key=lambda d: d.datum, reverse=True),
            )
        )
    return ergebnis


async def liste(session: AsyncSession, kunde_id: UUID) -> list[AuftragPortalRead]:
    auftraege = (
        (
            await session.execute(
                select(Auftrag)
                .where(Auftrag.kunde_id == kunde_id, Auftrag.geloescht_am.is_(None))
                .order_by(Auftrag.created_at.desc(), Auftrag.id)
            )
        )
        .scalars()
        .all()
    )
    return await _lade(session, kunde_id, list(auftraege))


async def detail(session: AsyncSession, kunde_id: UUID, auftrag_id: UUID) -> AuftragPortalRead | None:
    auftrag = await session.get(Auftrag, auftrag_id)
    if auftrag is None or auftrag.kunde_id != kunde_id or auftrag.geloescht_am is not None:
        return None
    return (await _lade(session, kunde_id, [auftrag]))[0]
