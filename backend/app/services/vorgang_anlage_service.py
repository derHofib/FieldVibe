"""Anlage eines Vorgangs (Einsatz): Referenzpruefung, Kettenregel, Vorbelegung aus dem Auftrag, Nummer,
Anlage-Event. Gemeinsam fuer POST /api/vorgaenge und POST /api/auftraege (erster_einsatz)."""
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, erstellt_via_aus
from app.models.anlage import Anlage
from app.models.auftrag import Auftrag
from app.models.kunde import Kunde
from app.models.projekt import Projekt
from app.models.standort import Standort
from app.models.vertrag import Vertrag
from app.models.vorgang import Vorgang
from app.models.vorgang_anlage import VorgangAnlage
from app.models.vorgang_event import VorgangEvent
from app.schemas.vorgang import VorgangCreate
from app.services import vorgang_verknuepfung_service as verknuepfung
from app.services.audit_service import ki_schreibzugriff_protokollieren
from app.services.event_bus import event_bus
from app.services.numbering_service import next_vorgangsnummer
from app.services.vorgang_event_service import mit_ki_kennzeichnung
from app.services.zuweisung_service import hauptbetreuer_uebernehmen, require_kunde_zugewiesen


async def validate_anlage_fuer_kunde(
    session: AsyncSession, anlage_id: UUID, kunde_id: UUID
) -> None:
    anlage = await session.get(Anlage, anlage_id)
    if anlage is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Anlage nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    if anlage.kunde_id != kunde_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Anlage gehört nicht zum angegebenen Kunden",
        )
    if not anlage.aktiv:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Anlage ist inaktiv und steht für neue Vorgänge nicht zur Auswahl",
        )


async def validate_references(
    session: AsyncSession, auth: AuthContext, body: VorgangCreate
) -> None:
    kunde = await session.get(Kunde, body.kunde_id)
    if kunde is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kunde nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    await require_kunde_zugewiesen(session, auth, body.kunde_id)
    if body.anlage_id is not None:
        await validate_anlage_fuer_kunde(session, body.anlage_id, body.kunde_id)
    for weitere_id in body.weitere_anlage_ids:
        await validate_anlage_fuer_kunde(session, weitere_id, body.kunde_id)
    if body.standort_id is not None:
        standort = await session.get(Standort, body.standort_id)
        if standort is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Standort nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        if standort.kunde_id != body.kunde_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Standort gehört nicht zum angegebenen Kunden",
            )
        if not standort.aktiv:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Standort ist inaktiv und steht für neue Vorgänge nicht zur Auswahl",
            )
    if body.vertrag_id is not None:
        vertrag = await session.get(Vertrag, body.vertrag_id)
        if vertrag is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Vertrag nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        if vertrag.kunde_id != body.kunde_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Vertrag gehört nicht zum angegebenen Kunden",
            )
    if body.parent_vorgang_id is not None and await session.get(Vorgang, body.parent_vorgang_id) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Übergeordneter Vorgang nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    if body.projekt_id is not None and await session.get(Projekt, body.projekt_id) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Projekt nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    if body.auftrag_id is not None and await session.get(Auftrag, body.auftrag_id) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Auftrag nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )


async def _aus_auftrag_vorbelegen(
    session: AsyncSession, body: VorgangCreate, auftrag_id: UUID | None
) -> tuple[UUID | None, str | None]:
    """Standort und Einheit kommen aus dem Auftrag, wenn der Request sie nicht setzt (aenderbar, keine Live-
    Vererbung). Die Adresse bleibt unangetastet. Ein Standort wird nur uebernommen, wenn er zum Kunden des
    Vorgangs gehoert und noch aktiv ist."""
    standort_id, einheit = body.standort_id, body.einheit
    auftrag = await session.get(Auftrag, auftrag_id) if auftrag_id is not None else None
    if auftrag is None:
        return standort_id, einheit
    if standort_id is None and auftrag.standort_id is not None and auftrag.kunde_id == body.kunde_id:
        standort = await session.get(Standort, auftrag.standort_id)
        if standort is not None and standort.geloescht_am is None and standort.aktiv:
            standort_id = standort.id
    if einheit is None:
        einheit = auftrag.einheit
    return standort_id, einheit


async def vorgang_anlegen(session: AsyncSession, auth: AuthContext, body: VorgangCreate) -> Vorgang:
    """Legt den Vorgang samt Anlage-Event an. Ohne body.auftrag_id entsteht der Auftrag per DB-Trigger
    (0131); der zurueckgegebene Vorgang ist danach neu geladen (auftrag_id/einsatz_position gesetzt)."""
    await validate_references(session, auth, body)
    projekt_id, auftrag_id = await verknuepfung.kette_aufloesen(
        session,
        aktuell_projekt_id=None,
        aktuell_auftrag_id=None,
        aendert_auftrag=True,
        neu_auftrag_id=body.auftrag_id,
        aendert_projekt=body.projekt_id is not None,
        neu_projekt_id=body.projekt_id,
    )

    standort_id, einheit = await _aus_auftrag_vorbelegen(session, body, auftrag_id)

    vorgangsnummer = body.vorgangsnummer or await next_vorgangsnummer(session, auth.mandant_id)
    vorgang = Vorgang(
        mandant_id=auth.mandant_id,
        vorgangsnummer=vorgangsnummer,
        kunde_id=body.kunde_id,
        anlage_id=body.anlage_id,
        standort_id=standort_id,
        einheit=einheit,
        vertrag_id=body.vertrag_id,
        parent_vorgang_id=body.parent_vorgang_id,
        projekt_id=projekt_id,
        auftrag_id=auftrag_id,
        titel=body.titel,
        beschreibung=body.beschreibung,
        abrechnungsart=body.abrechnungsart,
        leistungstyp=body.leistungstyp,
        prioritaet=body.prioritaet,
        faelligkeit_am=body.faelligkeit_am,
        adresse=body.adresse,
        client_uuid=body.client_uuid,
        erstellt_von=auth.user_id,
        erstellt_via=erstellt_via_aus(auth),
    )
    session.add(vorgang)
    try:
        await session.flush()
    except IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Vorgangsnummer bereits vergeben"
        ) from exc

    # Dubletten zur Haupt-Anlage vermeiden (z.B. wenn dieselbe Anlage sowohl
    # als anlage_id als auch in der Standort-Checkliste ausgewaehlt wurde).
    for weitere_id in set(body.weitere_anlage_ids) - {body.anlage_id}:
        session.add(VorgangAnlage(mandant_id=auth.mandant_id, vorgang_id=vorgang.id, anlage_id=weitere_id))

    session.add(
        VorgangEvent(
            mandant_id=auth.mandant_id,
            vorgang_id=vorgang.id,
            event_type="system",
            author_user_id=auth.user_id,
            is_system=True,
            body="Einsatz angelegt",
            payload=mit_ki_kennzeichnung(auth, {"status": vorgang.status}),
        )
    )
    await hauptbetreuer_uebernehmen(session, vorgang, auth.user_id)
    await session.flush()
    await session.refresh(vorgang)
    await ki_schreibzugriff_protokollieren(
        session, auth, aktion="ki_vorgang_angelegt", entity_type="vorgang", entity_id=vorgang.id,
        payload={"vorgangsnummer": vorgang.vorgangsnummer},
    )

    await event_bus.publish(
        auth.mandant_id, "feed_update", {"vorgang_id": str(vorgang.id), "reason": "erstellt"}
    )
    return vorgang


async def naechste_einsatz_position(session: AsyncSession, auftrag_id: UUID) -> int:
    return (await session.scalar(select(func.coalesce(func.max(Vorgang.einsatz_position), 0)).where(Vorgang.auftrag_id == auftrag_id)) or 0) + 1


async def eigenen_auftrag_anlegen(
    session: AsyncSession, auth: AuthContext, vorgang: Vorgang, *, projekt_id: UUID | None
) -> Auftrag:
    """Neuer Auftrag mit den Daten des Vorgangs (wie der Trigger beim Anlegen), fuer das Herausloesen eines
    Einsatzes aus seinem bisherigen Auftrag."""
    auftrag = Auftrag(
        mandant_id=vorgang.mandant_id,
        projekt_id=projekt_id,
        kunde_id=vorgang.kunde_id,
        standort_id=vorgang.standort_id,
        einheit=vorgang.einheit,
        titel=vorgang.titel,
        beschreibung=vorgang.beschreibung,
        erstellt_von=auth.user_id,
        erstellt_via=erstellt_via_aus(auth),
    )
    session.add(auftrag)
    await session.flush()
    await session.refresh(auftrag)
    return auftrag


async def einsatz_umgehaengt(session: AsyncSession, auth: AuthContext, vorgang: Vorgang, alter_auftrag_id: UUID) -> None:
    """Folgen eines Umhaengens in einen anderen Auftrag: der Verlauf des Einsatzes zieht mit, und ein leerer, vom
    System angelegter Auftrag (keine Einsaetze, Belege, Kommentare, Aufgaben oder Kontakte; Titel = Titel des
    Einsatzes) kommt in den Papierkorb, damit keine Leichen entstehen. Ein von Hand angelegter oder benutzter leerer
    Auftrag bleibt bestehen."""
    from app.models.angebot import Angebot
    from app.models.projekt import ProjektAufgabe
    from app.models.rechnung import Rechnung
    from app.models.vor_ort_kontakt import VorOrtKontaktZuordnung
    from app.services import papierkorb_service

    await session.flush()
    await session.execute(
        update(VorgangEvent)
        .where(VorgangEvent.vorgang_id == vorgang.id, VorgangEvent.auftrag_id != vorgang.auftrag_id)
        .values(auftrag_id=vorgang.auftrag_id)
        .execution_options(synchronize_session=False)
    )
    alter = await session.get(Auftrag, alter_auftrag_id)
    if alter is None or alter.geloescht_am is not None or alter.titel != vorgang.titel:
        return
    belegt = [
        select(Vorgang.id).where(Vorgang.auftrag_id == alter.id, Vorgang.geloescht_am.is_(None)),
        select(Angebot.id).where(Angebot.auftrag_id == alter.id, Angebot.geloescht_am.is_(None)),
        select(Rechnung.id).where(Rechnung.auftrag_id == alter.id, Rechnung.geloescht_am.is_(None)),
        select(VorgangEvent.id).where(VorgangEvent.auftrag_id == alter.id),
        select(ProjektAufgabe.id).where(ProjektAufgabe.auftrag_id == alter.id, ProjektAufgabe.geloescht_am.is_(None)),
        select(VorOrtKontaktZuordnung.id).where(VorOrtKontaktZuordnung.auftrag_id == alter.id),
    ]
    for stmt in belegt:
        if await session.scalar(stmt.limit(1)) is not None:
            return
    await papierkorb_service.soft_delete(session, entity_typ="auftrag", entity_id=alter.id, actor_user_id=auth.user_id)
