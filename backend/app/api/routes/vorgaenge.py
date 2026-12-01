from datetime import date, datetime, timedelta, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    AuthContext,
    erstellt_via_aus,
    get_current_user,
    get_db,
    require_module,
    require_recht,
    require_roles,
)
from app.core.config import get_settings
from app.models.anlage import Anlage
from app.models.auftrag import Auftrag
from app.models.email_log import EmailLog
from app.models.kunde import Kunde
from app.models.mandant import Mandant
from app.models.partner import Partner
from app.models.projekt import Projekt
from app.models.standort import Standort
from app.models.user import User
from app.models.vertrag import Vertrag
from app.models.vorgang import Vorgang
from app.models.vorgang_abhaengigkeit import VorgangAbhaengigkeit
from app.models.vorgang_anlage import VorgangAnlage
from app.models.vorgang_event import VorgangEvent
from app.schemas.anlage import VorgangAnlageAenderung, VorgangAnlageNeu, VorgangAnlageRead
from app.schemas.email import EmailLogRead, EmailSenden
from app.schemas.partner import VorgangPartnerZuweisung, VorgangPartnerZuweisungResponse
from app.schemas.vorgang import (
    VorgangAnlagenHinzufuegen,
    VorgangCreate,
    VorgangFolgeAuftragErstellen,
    VorgangRead,
    VorgangUpdate,
)
from app.schemas.vorgang_verknuepfung import EigenstaendigBody, VorgangVerknuepfung
from app.schemas.vorgang_abhaengigkeit import (
    VorgangAbhaengigkeitCreate,
    VorgangAbhaengigkeitenListe,
    VorgangAbhaengigkeitRead,
)
from app.services import berechtigung_service, papierkorb_service, vor_ort_kontakt_service, vorgang_anlagen_service
from app.services.audit_service import ki_schreibzugriff_protokollieren, log_action
from app.services.audit_service import export_protokollieren
from app.services.csv_service import csv_response
from app.services.email_service import send_email_and_log
from app.services.event_bus import event_bus
from app.services.geocoding_service import geocode_falls_modul_aktiv
from app.services.form_modul_service import offene_pflichtschemas
from app.services.numbering_service import next_vorgangsnummer
from app.services.partner_service import partner_hat_gueltige_freistellungsbescheinigung
from app.services.rechte_service import darf_vorgang_selbst_uebernehmen
from app.services.vorgang_event_service import mit_ki_kennzeichnung
from app.services.vorgang_completion_service import (
    VORGANG_STATUS_GESCHLOSSEN,
    close_vorgang,
    create_folge_vorgang,
)
from app.services import vorgang_verknuepfung_service as verknuepfung
from app.services.zuweisung_service import (
    erlaubte_kunde_ids,
    hauptbetreuer_uebernehmen,
    require_kunde_zugewiesen,
    require_vorgang_zugriff,
    vorgang_scope_filter,
    zuweisbare_user_ids,
)


async def _mit_zugewiesenem_namen(session: AsyncSession, vorgang: Vorgang) -> Vorgang:
    # Kein echtes Feld auf Vorgang -- nur transient fuer diese eine Antwort
    # gesetzt, siehe VorgangRead.zugewiesener_name.
    if vorgang.zugewiesener_user_id is not None:
        zugewiesener = await session.get(User, vorgang.zugewiesener_user_id)
        vorgang.zugewiesener_name = zugewiesener.name if zugewiesener else None
    return vorgang

router = APIRouter(
    prefix="/api/vorgaenge",
    tags=["vorgaenge"],
    dependencies=[Depends(require_roles("mandant_admin", "custom", "loesch_operativ"))],
)


@router.get("", response_model=list[VorgangRead], dependencies=[Depends(require_recht("vorgaenge", "sehen"))])
async def list_vorgaenge(
    status_filter: str | None = Query(default=None, alias="status"),
    kunde_id: UUID | None = Query(default=None),
    anlage_id: UUID | None = Query(default=None),
    leistungstyp: str | None = Query(default=None),
    abrechnungsart: str | None = Query(default=None),
    standort_id: UUID | None = Query(default=None),
    parent_vorgang_id: UUID | None = Query(default=None),
    projekt_id: UUID | None = Query(default=None),
    auftrag_id: UUID | None = Query(default=None),
    partner_id: UUID | None = Query(default=None),
    faellig_von: date | None = Query(default=None),
    faellig_bis: date | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[VorgangRead]:
    stmt = (
        select(Vorgang)
        .where(Vorgang.geloescht_am.is_(None))
        .order_by(Vorgang.last_activity_at.desc(), Vorgang.id.desc())
        .limit(limit)
    )
    if status_filter:
        stmt = stmt.where(Vorgang.status == status_filter)
    if kunde_id:
        stmt = stmt.where(Vorgang.kunde_id == kunde_id)
    if anlage_id:
        stmt = stmt.where(Vorgang.anlage_id == anlage_id)
    if standort_id:
        stmt = stmt.where(Vorgang.standort_id == standort_id)
    if parent_vorgang_id:
        stmt = stmt.where(Vorgang.parent_vorgang_id == parent_vorgang_id)
    if projekt_id or auftrag_id:
        eigenstaendig_klausel = await verknuepfung.projekt_filter_sichtbarkeit(session, auth)
        if eigenstaendig_klausel is not None:
            stmt = stmt.where(eigenstaendig_klausel)
    if projekt_id:
        stmt = stmt.where(Vorgang.projekt_id == projekt_id)
    if auftrag_id:
        stmt = stmt.where(Vorgang.auftrag_id == auftrag_id)
    if partner_id:
        stmt = stmt.where(Vorgang.partner_id == partner_id)
    if leistungstyp:
        stmt = stmt.where(Vorgang.leistungstyp == leistungstyp)
    if abrechnungsart:
        stmt = stmt.where(Vorgang.abrechnungsart == abrechnungsart)
    if faellig_von:
        stmt = stmt.where(
            Vorgang.faelligkeit_am >= datetime.combine(faellig_von, datetime.min.time(), tzinfo=timezone.utc)
        )
    if faellig_bis:
        stmt = stmt.where(
            Vorgang.faelligkeit_am
            < datetime.combine(faellig_bis + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
        )
    scope_klausel = await vorgang_scope_filter(session, auth)
    if scope_klausel is not None:
        stmt = stmt.where(scope_klausel)
    result = await session.execute(stmt)
    return await verknuepfung.als_read(session, auth, list(result.scalars().all()))


async def _validate_anlage_fuer_kunde(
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


async def _validate_references(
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
        await _validate_anlage_fuer_kunde(session, body.anlage_id, body.kunde_id)
    for weitere_id in body.weitere_anlage_ids:
        await _validate_anlage_fuer_kunde(session, weitere_id, body.kunde_id)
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


@router.post(
    "",
    response_model=VorgangRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "erstellen")),
    ],
)
async def create_vorgang(
    body: VorgangCreate,
    response: Response,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangRead:
    if body.client_uuid is not None:
        # Checked up front statt als IntegrityError abgefangen: ein
        # Sync-Retry aus der Offline-Outbox (App wurde waehrend des Syncs
        # beendet, oder eine Antwort ging verloren, obwohl der Request
        # serverseitig ankam) soll denselben Vorgang zurueckgeben statt
        # einen zweiten anzulegen -- dasselbe Muster wie bei
        # VorgangEvent.client_uuid (vorgang_events.py).
        existing = await session.execute(
            select(Vorgang).where(Vorgang.client_uuid == body.client_uuid)
        )
        existing_vorgang = existing.scalar_one_or_none()
        if existing_vorgang is not None:
            response.status_code = status.HTTP_200_OK
            return await verknuepfung.als_read_einzeln(session, auth, existing_vorgang)

    await _validate_references(session, auth, body)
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
            body="Vorgang angelegt",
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
    return await verknuepfung.als_read_einzeln(session, auth, vorgang)


async def _require_vorgang_zugriff(
    session: AsyncSession, auth: AuthContext, vorgang: Vorgang, aktion: str = "sehen"
) -> None:
    await require_vorgang_zugriff(session, auth, vorgang, aktion)


@router.get(
    "/export/csv",
    dependencies=[
        Depends(require_module("statistik")),
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "sehen")),
    ],
)
async def export_vorgaenge_csv(
    status_filter: str | None = Query(default=None, alias="status"),
    kunde_id: UUID | None = Query(default=None),
    von: date | None = Query(default=None),
    bis: date | None = Query(default=None),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> Response:
    stmt = select(Vorgang).order_by(Vorgang.created_at.asc())
    scope_klausel = await vorgang_scope_filter(session, auth)
    if scope_klausel is not None:
        stmt = stmt.where(scope_klausel)
    if status_filter:
        stmt = stmt.where(Vorgang.status == status_filter)
    if kunde_id:
        stmt = stmt.where(Vorgang.kunde_id == kunde_id)
    if von:
        stmt = stmt.where(Vorgang.created_at >= datetime.combine(von, datetime.min.time(), tzinfo=timezone.utc))
    if bis:
        stmt = stmt.where(
            Vorgang.created_at
            < datetime.combine(bis + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
        )
    vorgaenge = list((await session.execute(stmt)).scalars().all())

    kunden_by_id: dict[UUID, Kunde | None] = {}
    anlagen_by_id: dict[UUID, Anlage | None] = {}
    rows = []
    for v in vorgaenge:
        if v.kunde_id not in kunden_by_id:
            kunden_by_id[v.kunde_id] = await session.get(Kunde, v.kunde_id)
        kunde = kunden_by_id[v.kunde_id]
        anlage = None
        if v.anlage_id is not None:
            if v.anlage_id not in anlagen_by_id:
                anlagen_by_id[v.anlage_id] = await session.get(Anlage, v.anlage_id)
            anlage = anlagen_by_id[v.anlage_id]
        rows.append(
            [
                v.vorgangsnummer,
                v.titel,
                kunde.name if kunde else "",
                anlage.bezeichnung if anlage else "",
                v.status,
                v.abrechnungsart,
                v.leistungstyp,
                v.created_at.strftime("%d.%m.%Y %H:%M"),
                v.abgeschlossen_am.strftime("%d.%m.%Y %H:%M") if v.abgeschlossen_am else "",
            ]
        )

    await export_protokollieren(
        session, mandant_id=auth.mandant_id, actor_user_id=auth.user_id, art="csv", objekt="vorgaenge", zeilen=len(rows)
    )
    return csv_response(
        ["Vorgangsnummer", "Titel", "Kunde", "Anlage", "Status", "Abrechnungsart", "Leistungstyp", "Erstellt am", "Abgeschlossen am"],
        rows,
        "Vorgaenge.csv",
    )


@router.get(
    "/{vorgang_id}",
    response_model=VorgangRead,
    dependencies=[Depends(require_recht("vorgaenge", "sehen"))],
)
async def get_vorgang(
    vorgang_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangRead:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang)
    await _mit_zugewiesenem_namen(session, vorgang)
    read = await verknuepfung.als_read_einzeln(session, auth, vorgang)
    await _vor_ort_anreichern(session, auth, vorgang, read)
    return read


async def _vor_ort_anreichern(session: AsyncSession, auth: AuthContext, vorgang: Vorgang, read: VorgangRead) -> None:
    """Kontakte vor Ort (eigene + Auftrag + Projekt), Sachbearbeitung und Zeichen des Auftraggebers fuer die
    Feld-App. Bei eigenstaendig gefuehrten Vorgaengen ohne Recht nur die eigenen Kontakte, ohne Auftrag."""
    verborgen = vorgang.verknuepfung_eigenstaendig and not await verknuepfung.hat_eigenstaendig_recht(session, auth)
    read.vor_ort_kontakte = await vor_ort_kontakt_service.kontakte_fuer_ziel(
        session, vorgang=vorgang, ohne_vererbung=verborgen
    )
    auftrag = await session.get(Auftrag, vorgang.auftrag_id) if vorgang.auftrag_id and not verborgen else None
    if auftrag is not None and auftrag.geloescht_am is None:
        read.auftrag_kunden_referenz = auftrag.kunden_referenz
        if auftrag.kunde_id is not None and auftrag.ansprechpartner_id is not None:
            kunde = await session.get(Kunde, auftrag.kunde_id)
            if kunde is not None:
                read.auftraggeber_ansprechpartner = vor_ort_kontakt_service.ansprechpartner_aufloesen(
                    kunde.ansprechpartner, auftrag.ansprechpartner_id
                )


@router.get(
    "/{vorgang_id}/verknuepfung",
    response_model=VorgangVerknuepfung,
    dependencies=[Depends(require_recht("vorgaenge", "sehen"))],
)
async def get_vorgang_verknuepfung(
    vorgang_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangVerknuepfung:
    """Herkunft, Rueckmeldung an den Auftrag und Geschwister fuer den Tab
    "Projekt". 404, wenn der Vorgang weder Projekt noch Auftrag hat oder die
    Zuordnung fuer den Nutzer ausgeblendet ist (eigenstaendig, ohne Recht)."""
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang)
    return await verknuepfung.verknuepfung_lesen(session, auth, vorgang)


@router.post(
    "/{vorgang_id}/eigenstaendig",
    response_model=VorgangRead,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "eigenstaendig_setzen")),
    ],
)
async def vorgang_eigenstaendig_setzen(
    vorgang_id: UUID,
    body: EigenstaendigBody,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangRead:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang, "eigenstaendig_setzen")
    geaendert = await verknuepfung.eigenstaendig_setzen(
        session, vorgang, body.eigenstaendig, user_id=auth.user_id
    )
    await session.flush()
    if geaendert:
        await session.refresh(vorgang)
        await event_bus.publish(
            auth.mandant_id, "feed_update", {"vorgang_id": str(vorgang.id), "reason": "geaendert"}
        )
    await _mit_zugewiesenem_namen(session, vorgang)
    return await verknuepfung.als_read_einzeln(session, auth, vorgang)


@router.get("/{vorgang_id}/anlagen", response_model=list[VorgangAnlageRead])
async def list_vorgang_anlagen(
    vorgang_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[VorgangAnlageRead]:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang)
    return vorgang_anlagen_service.als_read(await vorgang_anlagen_service.anlagen_des_vorgangs(session, vorgang), vorgang)


@router.post(
    "/{vorgang_id}/anlagen",
    response_model=list[VorgangAnlageRead],
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "bearbeiten")),
    ],
)
async def add_vorgang_anlagen(
    vorgang_id: UUID,
    body: VorgangAnlagenHinzufuegen,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[VorgangAnlageRead]:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang, "bearbeiten")

    bestehende = await session.execute(
        select(VorgangAnlage.anlage_id).where(VorgangAnlage.vorgang_id == vorgang_id)
    )
    bereits_zugeordnet = set(bestehende.scalars().all()) | {vorgang.anlage_id}

    # Reihenfolge des Requests bleibt erhalten: die erste Anlage wird Haupt-Anlage, wenn es noch keine gibt.
    for anlage_id in dict.fromkeys(body.anlage_ids):
        if anlage_id in bereits_zugeordnet:
            continue
        await _validate_anlage_fuer_kunde(session, anlage_id, vorgang.kunde_id)
        bereits_zugeordnet.add(anlage_id)
        if vorgang.anlage_id is None:
            vorgang.anlage_id = anlage_id
        else:
            session.add(
                VorgangAnlage(mandant_id=auth.mandant_id, vorgang_id=vorgang_id, anlage_id=anlage_id)
            )
    await session.flush()
    return vorgang_anlagen_service.als_read(await vorgang_anlagen_service.anlagen_des_vorgangs(session, vorgang), vorgang)


@router.delete(
    "/{vorgang_id}/anlagen/{anlage_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "bearbeiten")),
    ],
)
async def remove_vorgang_anlage(
    vorgang_id: UUID,
    anlage_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang, "bearbeiten")
    zuordnung = await session.get(VorgangAnlage, {"vorgang_id": vorgang_id, "anlage_id": anlage_id})
    ist_haupt = vorgang.anlage_id == anlage_id
    if zuordnung is None and not ist_haupt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zuordnung nicht gefunden")
    if zuordnung is not None:
        await session.delete(zuordnung)
    if ist_haupt:
        # Die alphabetisch erste weitere Anlage rueckt nach, damit der Vorgang nicht ohne Haupt-Anlage dasteht,
        # obwohl noch Anlagen daran haengen (Filter und Pruefzyklen laufen ueber anlage_id).
        nachruecker = next(
            (a for a in await vorgang_anlagen_service.weitere_anlagen(session, vorgang_id) if a.id != anlage_id), None
        )
        vorgang.anlage_id = nachruecker.id if nachruecker is not None else None
        if nachruecker is not None:
            nachrueck_zuordnung = await session.get(
                VorgangAnlage, {"vorgang_id": vorgang_id, "anlage_id": nachruecker.id}
            )
            if nachrueck_zuordnung is not None:
                await session.delete(nachrueck_zuordnung)
    await session.flush()


async def _require_standort_fuer_vorgang(session: AsyncSession, standort_id: UUID, kunde_id: UUID) -> Standort:
    standort = await session.get(Standort, standort_id)
    if standort is None or standort.geloescht_am is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Standort nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    if standort.kunde_id != kunde_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Standort gehört nicht zum Kunden des Vorgangs"
        )
    if not standort.aktiv:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Standort ist inaktiv und steht für neue Anlagen nicht zur Auswahl",
        )
    return standort


@router.post(
    "/{vorgang_id}/anlagen/neu",
    response_model=VorgangAnlageRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "bearbeiten")),
    ],
)
async def create_vorgang_anlage(
    vorgang_id: UUID,
    body: VorgangAnlageNeu,
    response: Response,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangAnlageRead:
    """Legt eine Anlage direkt im Vorgang an. Bewusst nur vorgaenge.bearbeiten statt kunden.erstellen: Kunde und
    Standort sind durch den Vorgang vorgegeben, der Techniker vor Ort soll dokumentieren koennen."""
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang, "bearbeiten")

    if body.id is not None:
        # Vor der Sperre geprueft: der Sync-Retry einer Offline-Anlage soll auch nach dem Abschluss des Vorgangs
        # dieselbe Anlage zurueckbekommen statt eines Fehlers.
        vorhanden = await session.get(Anlage, body.id)
        if vorhanden is not None:
            if vorhanden.erstellt_in_vorgang_id != vorgang.id:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Anlagen-ID bereits vergeben")
            response.status_code = status.HTTP_200_OK
            return vorgang_anlagen_service.als_read([vorhanden], vorgang)[0]

    if vorgang.status in VORGANG_STATUS_GESCHLOSSEN:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Vorgang ist abgeschlossen")

    kunde = await session.get(Kunde, vorgang.kunde_id)
    if kunde is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")

    standort: Standort | None = None
    if vorgang.standort_id is not None:
        if body.standort_id is not None and body.standort_id != vorgang.standort_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Der Vorgang hat bereits einen Standort; die Anlage gehört dorthin",
            )
        standort = await session.get(Standort, vorgang.standort_id)
    elif body.standort_id is not None:
        standort = await _require_standort_fuer_vorgang(session, body.standort_id, vorgang.kunde_id)
    if body.standort_am_vorgang_setzen and body.standort_id is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="standort_am_vorgang_setzen braucht eine standort_id",
        )

    adresse = (standort.adresse if standort is not None else None) or vorgang.adresse or kunde.adresse or {}
    koordinaten = await geocode_falls_modul_aktiv(session, auth.mandant_id, adresse)
    anlage = Anlage(
        id=body.id or uuid4(),
        mandant_id=auth.mandant_id,
        kunde_id=vorgang.kunde_id,
        standort_id=standort.id if standort is not None else None,
        objekttyp="kundenanlage",
        bezeichnung=body.bezeichnung,
        adresse=adresse,
        anlagentyp=body.anlagentyp,
        qr_code=body.qr_code,
        hersteller=body.hersteller,
        modell=body.modell,
        seriennummer=body.seriennummer,
        anschaffungsdatum=body.anschaffungsdatum,
        notiz=body.notiz,
        stammdaten=body.stammdaten,
        geo_lat=koordinaten[0] if koordinaten else None,
        geo_lng=koordinaten[1] if koordinaten else None,
        erstellt_in_vorgang_id=vorgang.id,
    )
    session.add(anlage)
    try:
        await session.flush()
    except IntegrityError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="QR-Code bereits vergeben") from exc

    standort_gesetzt = False
    if body.standort_am_vorgang_setzen and vorgang.standort_id is None and standort is not None:
        vorgang.standort_id = standort.id
        standort_gesetzt = True
    if vorgang.anlage_id is None:
        vorgang.anlage_id = anlage.id
    else:
        session.add(VorgangAnlage(mandant_id=auth.mandant_id, vorgang_id=vorgang.id, anlage_id=anlage.id))

    payload = {"anlage_id": str(anlage.id), "bezeichnung": anlage.bezeichnung, "anlagentyp": anlage.anlagentyp}
    if standort_gesetzt:
        payload["standort_am_vorgang_gesetzt"] = True
    session.add(
        VorgangEvent(
            mandant_id=auth.mandant_id,
            vorgang_id=vorgang.id,
            event_type="anlage_angelegt",
            author_user_id=auth.user_id,
            body=f"Anlage „{anlage.bezeichnung}“ angelegt",
            payload=mit_ki_kennzeichnung(auth, payload),
            ref_entity_type="anlage",
            ref_entity_id=anlage.id,
        )
    )
    await session.flush()
    await session.refresh(anlage)
    await ki_schreibzugriff_protokollieren(
        session, auth, aktion="ki_anlage_angelegt", entity_type="anlage", entity_id=anlage.id,
        payload={"vorgang_id": str(vorgang.id), "bezeichnung": anlage.bezeichnung},
    )
    await event_bus.publish(
        auth.mandant_id, "feed_update", {"vorgang_id": str(vorgang.id), "reason": "geaendert"}
    )
    return vorgang_anlagen_service.als_read([anlage], vorgang)[0]


@router.patch(
    "/{vorgang_id}/anlagen/{anlage_id}",
    response_model=VorgangAnlageRead,
    dependencies=[Depends(require_roles("mandant_admin", "custom"))],
)
async def update_vorgang_anlage(
    vorgang_id: UUID,
    anlage_id: UUID,
    body: VorgangAnlageAenderung,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangAnlageRead:
    """Mit vorgaenge.bearbeiten nur fuer Anlagen, die in genau diesem (noch offenen) Vorgang angelegt wurden; alles
    andere bleibt Stammdatenpflege am Kunden (kunden.bearbeiten)."""
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang, "bearbeiten")
    anlagen = await vorgang_anlagen_service.anlagen_des_vorgangs(session, vorgang)
    anlage = next((a for a in anlagen if a.id == anlage_id), None)
    if anlage is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anlage nicht gefunden")

    im_vorgang_erlaubt = (
        anlage.erstellt_in_vorgang_id == vorgang.id
        and vorgang.status not in VORGANG_STATUS_GESCHLOSSEN
        and await berechtigung_service.hat_recht(session, auth, "vorgaenge", "bearbeiten")
    )
    if not im_vorgang_erlaubt:
        if not await berechtigung_service.hat_recht(session, auth, "kunden", "bearbeiten"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")
        erlaubt = await erlaubte_kunde_ids(session, auth, "bearbeiten")
        if erlaubt is not None and anlage.kunde_id not in erlaubt:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anlage nicht gefunden")

    changes = body.model_dump(exclude_unset=True)
    # Pflichtspalten (NOT NULL) duerfen nicht per explizitem null geleert werden.
    if "bezeichnung" in changes and changes["bezeichnung"] is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Bezeichnung darf nicht leer sein"
        )
    if "stammdaten" in changes and changes["stammdaten"] is None:
        changes["stammdaten"] = {}
    for feld, wert in changes.items():
        setattr(anlage, feld, wert)
    try:
        await session.flush()
    except IntegrityError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="QR-Code bereits vergeben") from exc
    if changes:
        await session.refresh(anlage)
    return vorgang_anlagen_service.als_read([anlage], vorgang)[0]


@router.get("/{vorgang_id}/emails", response_model=list[EmailLogRead])
async def list_vorgang_emails(
    vorgang_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[EmailLog]:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang)
    result = await session.execute(
        select(EmailLog)
        .where(EmailLog.entity_type == "vorgang", EmailLog.entity_id == vorgang_id)
        .order_by(EmailLog.created_at.desc())
    )
    return list(result.scalars().all())


@router.post(
    "/{vorgang_id}/emails",
    response_model=EmailLogRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "bearbeiten")),
    ],
)
async def send_vorgang_email(
    vorgang_id: UUID,
    body: EmailSenden,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> EmailLog:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang)

    log = await send_email_and_log(
        session,
        auth.mandant_id,
        entity_type="vorgang",
        entity_id=vorgang_id,
        to=body.empfaenger,
        subject=body.betreff,
        body=body.inhalt,
        gesendet_von=auth.user_id,
    )
    return log


@router.patch(
    "/{vorgang_id}",
    response_model=VorgangRead,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "bearbeiten")),
    ],
)
async def update_vorgang(
    vorgang_id: UUID,
    body: VorgangUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangRead:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang, "bearbeiten")

    changes = body.model_dump(exclude_unset=True)
    if changes and vorgang.status in VORGANG_STATUS_GESCHLOSSEN:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Vorgang ist abgeschlossen und kann nicht mehr geändert werden",
        )
    # Kein echtes Vorgang-Feld -- steuert nur die Wiedervorlage-Berechnung
    # weiter unten, sonst wuerde die generische setattr-Schleife es als
    # beliebiges Instanz-Attribut auf dem ORM-Objekt landen lassen.
    wiedervorlage_tage = changes.pop("wiedervorlage_tage", None)
    if wiedervorlage_tage is not None and changes.get("status") != "wartet_kunde":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="wiedervorlage_tage ist nur beim Setzen von status=wartet_kunde gültig",
        )
    alter_status = vorgang.status
    alter_kunde_id = vorgang.kunde_id
    alte_zuordnung = (vorgang.projekt_id, vorgang.auftrag_id)

    if "projekt_id" in changes or "auftrag_id" in changes:
        # Regel "eine Kette": der Auftrag bestimmt das Projekt. Unveraenderte
        # Werte (PATCH mit vollem Formular) sind kein Zuordnungswechsel.
        neue_zuordnung = await verknuepfung.kette_aufloesen(
            session,
            aktuell_projekt_id=vorgang.projekt_id,
            aktuell_auftrag_id=vorgang.auftrag_id,
            aendert_auftrag="auftrag_id" in changes,
            neu_auftrag_id=changes.get("auftrag_id"),
            aendert_projekt="projekt_id" in changes,
            neu_projekt_id=changes.get("projekt_id"),
        )
        changes.pop("projekt_id", None)
        changes.pop("auftrag_id", None)
        if neue_zuordnung != alte_zuordnung:
            if vorgang.verknuepfung_eigenstaendig:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT, detail="Vorgang wird eigenständig geführt"
                )
            changes["projekt_id"], changes["auftrag_id"] = neue_zuordnung

    if "kunde_id" in changes:
        neuer_kunde_id = changes["kunde_id"]
        if await session.get(Kunde, neuer_kunde_id) is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Kunde nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        await require_kunde_zugewiesen(session, auth, neuer_kunde_id)
        if neuer_kunde_id != alter_kunde_id:
            await vor_ort_kontakt_service.kundenwechsel_pruefen(session, "vorgang_id", vorgang.id, neuer_kunde_id)
        # Eine bestehende Anlage-Zuordnung gehoerte zum alten Kunden -- wird
        # die neue Anlage nicht im selben Request mitgegeben, bleibt sie
        # sonst inkonsistent (Anlage eines anderen Kunden) an diesem Vorgang
        # haengen. Statt das abzulehnen, wird die Verknuepfung entfernt.
        if "anlage_id" not in changes and vorgang.anlage_id is not None:
            bestehende_anlage = await session.get(Anlage, vorgang.anlage_id)
            if bestehende_anlage is None or bestehende_anlage.kunde_id != neuer_kunde_id:
                changes["anlage_id"] = None
        # Dieselbe Ueberlegung fuer einen bestehenden Standort.
        if "standort_id" not in changes and vorgang.standort_id is not None:
            bestehender_standort = await session.get(Standort, vorgang.standort_id)
            if bestehender_standort is None or bestehender_standort.kunde_id != neuer_kunde_id:
                changes["standort_id"] = None
        # Dieselbe Ueberlegung fuer einen bestehenden Vertrag.
        if "vertrag_id" not in changes and vorgang.vertrag_id is not None:
            bestehender_vertrag = await session.get(Vertrag, vorgang.vertrag_id)
            if bestehender_vertrag is None or bestehender_vertrag.kunde_id != neuer_kunde_id:
                changes["vertrag_id"] = None

    if changes.get("anlage_id") is not None:
        anlage = await session.get(Anlage, changes["anlage_id"])
        if anlage is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Anlage nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        ziel_kunde_id = changes.get("kunde_id", vorgang.kunde_id)
        if anlage.kunde_id != ziel_kunde_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Anlage gehört nicht zum (neuen) Kunden dieses Vorgangs",
            )

    if changes.get("standort_id") is not None:
        standort = await session.get(Standort, changes["standort_id"])
        if standort is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Standort nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        ziel_kunde_id = changes.get("kunde_id", vorgang.kunde_id)
        if standort.kunde_id != ziel_kunde_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Standort gehört nicht zum (neuen) Kunden dieses Vorgangs",
            )

    if changes.get("vertrag_id") is not None:
        vertrag = await session.get(Vertrag, changes["vertrag_id"])
        if vertrag is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Vertrag nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        ziel_kunde_id = changes.get("kunde_id", vorgang.kunde_id)
        if vertrag.kunde_id != ziel_kunde_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Vertrag gehört nicht zum (neuen) Kunden dieses Vorgangs",
            )

    if changes.get("projekt_id") is not None and await session.get(Projekt, changes["projekt_id"]) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Projekt nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )

    if changes.get("auftrag_id") is not None and await session.get(Auftrag, changes["auftrag_id"]) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Auftrag nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )

    if changes.get("zugewiesener_user_id") is not None:
        if await session.get(User, changes["zugewiesener_user_id"]) is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Nutzer nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        # Unveraenderte Zuweisung (z.B. PATCH mit vollem Formular) bleibt erlaubt.
        if changes["zugewiesener_user_id"] != vorgang.zugewiesener_user_id and not await zuweisbare_user_ids(
            session, {changes["zugewiesener_user_id"]}
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Deaktivierte oder gelöschte Nutzer können nicht zugewiesen werden",
            )

    alter_zugewiesener_user_id = vorgang.zugewiesener_user_id

    for field, value in changes.items():
        setattr(vorgang, field, value)

    await verknuepfung.zuordnung_ereignis(
        session,
        vorgang,
        alt=alte_zuordnung,
        neu=(vorgang.projekt_id, vorgang.auftrag_id),
        author_user_id=auth.user_id,
    )

    if (
        "zugewiesener_user_id" in changes
        and changes["zugewiesener_user_id"] != alter_zugewiesener_user_id
    ):
        neuer_zugewiesener = (
            await session.get(User, changes["zugewiesener_user_id"])
            if changes["zugewiesener_user_id"] is not None
            else None
        )
        session.add(
            VorgangEvent(
                mandant_id=vorgang.mandant_id,
                vorgang_id=vorgang.id,
                event_type="system",
                is_system=True,
                author_user_id=auth.user_id,
                body=(
                    f"Zugewiesen an: {neuer_zugewiesener.name}"
                    if neuer_zugewiesener is not None
                    else "Zuweisung aufgehoben"
                ),
            )
        )

    if "kunde_id" in changes and changes["kunde_id"] != alter_kunde_id:
        alter_kunde = await session.get(Kunde, alter_kunde_id)
        neuer_kunde = await session.get(Kunde, changes["kunde_id"])
        session.add(
            VorgangEvent(
                mandant_id=vorgang.mandant_id,
                vorgang_id=vorgang.id,
                event_type="system",
                is_system=True,
                author_user_id=auth.user_id,
                body=(
                    f"Kunde geändert: {alter_kunde.name if alter_kunde else '?'} → "
                    f"{neuer_kunde.name if neuer_kunde else '?'}"
                ),
            )
        )

    if "status" in changes and changes["status"] != alter_status:
        if changes["status"] == "abgeschlossen":
            offene_formulare = await offene_pflichtschemas(session, vorgang)
            if offene_formulare:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "Vorgang kann nicht abgeschlossen werden, folgende Pflicht-Formulare "
                        f"fehlen noch: {', '.join(offene_formulare)}"
                    ),
                )
            await close_vorgang(
                session,
                vorgang,
                alter_status=alter_status,
                author_user_id=auth.user_id,
            )
            vorgang.wiedervorlage_am = None
        else:
            session.add(
                VorgangEvent(
                    mandant_id=vorgang.mandant_id,
                    vorgang_id=vorgang.id,
                    event_type="status_change",
                    author_user_id=auth.user_id,
                    payload={"von": alter_status, "nach": changes["status"]},
                )
            )
            if changes["status"] == "wartet_kunde":
                mandant = await session.get(Mandant, auth.mandant_id)
                tage = (
                    wiedervorlage_tage
                    or mandant.wiedervorlage_standard_tage
                    or get_settings().wiedervorlage_default_tage
                )
                vorgang.wiedervorlage_am = datetime.now(timezone.utc) + timedelta(days=tage)
            else:
                # Vorgang verlaesst wartet_kunde in einen anderen offenen
                # Status (z.B. storniert oder zurueck in Bearbeitung) --
                # eine noch ausstehende Wiedervorlage bezog sich auf den
                # Warte-Zustand und ist damit hinfaellig.
                vorgang.wiedervorlage_am = None

    await session.flush()
    if changes:
        await session.refresh(vorgang)
        await event_bus.publish(
            auth.mandant_id, "feed_update", {"vorgang_id": str(vorgang.id), "reason": "geaendert"}
        )
    await _mit_zugewiesenem_namen(session, vorgang)
    return await verknuepfung.als_read_einzeln(session, auth, vorgang)


@router.post(
    "/{vorgang_id}/folge-auftrag",
    response_model=VorgangRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "erstellen")),
    ],
)
async def folge_auftrag_erstellen(
    vorgang_id: UUID,
    body: VorgangFolgeAuftragErstellen,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangRead:
    """Legt aus diesem Vorgang einen Folge-Auftrag an -- unabhaengig vom
    aktuellen Status der Quelle (siehe create_folge_vorgang) und mit
    beliebigem Leistungstyp. Ersetzt den frueheren Automatismus, der nur
    beim Abschluss eines Beratungs-Vorgangs griff."""
    quelle = await session.get(Vorgang, vorgang_id)
    if quelle is None or quelle.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, quelle)

    folge_vorgang = await create_folge_vorgang(
        session,
        quelle,
        leistungstyp=body.leistungstyp,
        author_user_id=auth.user_id,
        erstellt_via=erstellt_via_aus(auth),
    )
    await session.flush()
    await event_bus.publish(
        auth.mandant_id, "feed_update", {"vorgang_id": str(folge_vorgang.id), "reason": "erstellt"}
    )
    return await verknuepfung.als_read_einzeln(session, auth, folge_vorgang)


@router.post(
    "/{vorgang_id}/uebernehmen",
    response_model=VorgangRead,
    dependencies=[Depends(require_recht("vorgaenge", "sehen"))],
)
async def uebernehmen(
    vorgang_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangRead:
    """Ticket übernehmen: jeder Mitarbeiter mit "vorgaenge"."sehen" (also
    praktisch jeder) darf einen Vorgang selbst uebernehmen, sofern sein
    Account-Typ das erlaubt (siehe app/services/rechte_service.py:
    darf_vorgang_selbst_uebernehmen) -- bewusst eine eigene, engere
    Berechtigung statt "vorgaenge"."bearbeiten", damit auch Mitarbeiter ohne
    generelle Bearbeiten-Rechte sich selbst zuweisen koennen. Ein bereits
    zugewiesener Vorgang darf ueberschrieben werden (z.B. Vertretung/Urlaub)."""
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang)

    if vorgang.status in VORGANG_STATUS_GESCHLOSSEN:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Vorgang ist abgeschlossen und kann nicht mehr geändert werden",
        )
    if not await darf_vorgang_selbst_uebernehmen(
        session, role=auth.role, account_typ_id=auth.account_typ_id, user_id=auth.user_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Du darfst Vorgänge nicht selbst übernehmen",
        )

    alter_status = vorgang.status
    vorgang.zugewiesener_user_id = auth.user_id
    if alter_status == "neu":
        vorgang.status = "in_arbeit"

    author = await session.get(User, auth.user_id)
    session.add(
        VorgangEvent(
            mandant_id=vorgang.mandant_id,
            vorgang_id=vorgang.id,
            event_type="system",
            is_system=True,
            author_user_id=auth.user_id,
            body=f"Übernommen von {author.name if author else '?'}",
        )
    )
    if alter_status == "neu":
        session.add(
            VorgangEvent(
                mandant_id=vorgang.mandant_id,
                vorgang_id=vorgang.id,
                event_type="status_change",
                author_user_id=auth.user_id,
                payload={"von": alter_status, "nach": "in_arbeit"},
            )
        )

    await session.flush()
    await session.refresh(vorgang)
    await event_bus.publish(
        auth.mandant_id, "feed_update", {"vorgang_id": str(vorgang.id), "reason": "geaendert"}
    )
    await _mit_zugewiesenem_namen(session, vorgang)
    return await verknuepfung.als_read_einzeln(session, auth, vorgang)


@router.patch(
    "/{vorgang_id}/partner-zuweisung",
    response_model=VorgangPartnerZuweisungResponse,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "bearbeiten")),
        Depends(require_module("nachunternehmer")),
    ],
)
async def vorgang_partner_zuweisen(
    vorgang_id: UUID,
    body: VorgangPartnerZuweisung,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangPartnerZuweisungResponse:
    """Delegiert diesen Vorgang komplett an einen Nachunternehmer (fuer eine
    Teilleistung stattdessen einen Kind-Vorgang mit parent_vorgang_id
    anlegen und diesen hier zuweisen). Der Partner muss die Delegation
    aktiv annehmen/ablehnen (siehe app/api/routes/partner_portal.py) --
    partner_id=None hebt eine bestehende Zuweisung wieder auf."""
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang, "bearbeiten")

    warnung = False
    if body.partner_id is None:
        vorgang.partner_id = None
        vorgang.partner_freigabe_status = None
        vorgang.partner_ablehnung_grund = None
        vorgang.partner_honorar_netto = None
    else:
        partner = await session.get(Partner, body.partner_id)
        if partner is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Partner nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        vorgang.partner_id = body.partner_id
        vorgang.partner_freigabe_status = "vorgeschlagen"
        vorgang.partner_ablehnung_grund = None
        vorgang.partner_honorar_netto = body.partner_honorar_netto
        warnung = not await partner_hat_gueltige_freistellungsbescheinigung(session, partner.id)

        session.add(
            VorgangEvent(
                mandant_id=vorgang.mandant_id,
                vorgang_id=vorgang.id,
                event_type="system",
                is_system=True,
                author_user_id=auth.user_id,
                body=f"Als Teilleistung an Nachunternehmer '{partner.name}' vorgeschlagen",
                payload={"partner_id": str(partner.id)},
            )
        )

    await session.flush()
    await event_bus.publish(
        auth.mandant_id, "feed_update", {"vorgang_id": str(vorgang.id), "reason": "geaendert"}
    )
    return VorgangPartnerZuweisungResponse(
        vorgang_id=vorgang.id,
        partner_id=vorgang.partner_id,
        partner_freigabe_status=vorgang.partner_freigabe_status,
        freistellungsbescheinigung_warnung=warnung,
    )


@router.delete(
    "/{vorgang_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom", "loesch_operativ")),
        Depends(require_recht("vorgaenge", "loeschen")),
    ],
)
async def delete_vorgang(
    vorgang_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    # Papierkorb statt Hard-Delete: kaskadiert auf Maengel, Angebote,
    # Rechnungen, Materialbedarfe, Termine und untergeordnete Vorgaenge
    # dieses Vorgangs (siehe app/services/papierkorb_service.py). Bisher gab
    # es fuer einen Vorgang gar keinen Loesch-Endpoint (nur den Status
    # "storniert") -- dieser ist neu und primaer fuer loesch_operativ gedacht.
    vorgang_vorab = await session.get(Vorgang, vorgang_id)
    if vorgang_vorab is not None:
        await _require_vorgang_zugriff(session, auth, vorgang_vorab, "loeschen")
    vorgang = await papierkorb_service.soft_delete(
        session, entity_typ="vorgang", entity_id=vorgang_id, actor_user_id=auth.user_id
    )
    if vorgang is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await log_action(
        session,
        aktion="vorgang_geloescht",
        mandant_id=auth.mandant_id,
        actor_user_id=auth.user_id,
        entity_type="vorgang",
        entity_id=vorgang_id,
        payload={"vorgangsnummer": vorgang.vorgangsnummer},
    )


async def _wuerde_zyklus_erzeugen(session: AsyncSession, vorgang_id: UUID, blockiert_von_id: UUID) -> bool:
    # Breitensuche entlang der bestehenden "haengt ab von"-Kanten ab
    # blockiert_von_id: wird dabei vorgang_id erreicht, wuerde die neue Kante
    # (vorgang_id haengt ab von blockiert_von_id) einen Zyklus schliessen.
    besucht: set[UUID] = set()
    warteschlange = [blockiert_von_id]
    while warteschlange:
        aktuell = warteschlange.pop()
        if aktuell == vorgang_id:
            return True
        if aktuell in besucht:
            continue
        besucht.add(aktuell)
        result = await session.execute(
            select(VorgangAbhaengigkeit.blockiert_von_id).where(VorgangAbhaengigkeit.vorgang_id == aktuell)
        )
        warteschlange.extend(result.scalars().all())
    return False


@router.get(
    "/{vorgang_id}/abhaengigkeiten",
    response_model=VorgangAbhaengigkeitenListe,
    dependencies=[Depends(require_recht("vorgaenge", "sehen"))],
)
async def list_vorgang_abhaengigkeiten(
    vorgang_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangAbhaengigkeitenListe:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang)

    blockiert_von = await session.execute(
        select(VorgangAbhaengigkeit).where(VorgangAbhaengigkeit.vorgang_id == vorgang_id)
    )
    blockiert = await session.execute(
        select(VorgangAbhaengigkeit).where(VorgangAbhaengigkeit.blockiert_von_id == vorgang_id)
    )
    return VorgangAbhaengigkeitenListe(
        blockiert_von=list(blockiert_von.scalars().all()),
        blockiert=list(blockiert.scalars().all()),
    )


@router.post(
    "/{vorgang_id}/abhaengigkeiten",
    response_model=VorgangAbhaengigkeitRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "bearbeiten")),
    ],
)
async def add_vorgang_abhaengigkeit(
    vorgang_id: UUID,
    body: VorgangAbhaengigkeitCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> VorgangAbhaengigkeit:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang)

    if body.blockiert_von_id == vorgang_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ein Vorgang kann sich nicht selbst blockieren")
    # session.get() laeuft in der RLS-gescopten Session -- ein Vorgang eines
    # anderen Mandanten liefert None, genau wie bei vertrag_id/anlage_id
    # weiter oben in dieser Datei.
    blockierender_vorgang = await session.get(Vorgang, body.blockiert_von_id)
    if blockierender_vorgang is None or blockierender_vorgang.geloescht_am is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Blockierender Vorgang nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    if await _wuerde_zyklus_erzeugen(session, vorgang_id, body.blockiert_von_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Diese Abhängigkeit würde einen Zyklus erzeugen",
        )

    abhaengigkeit = VorgangAbhaengigkeit(
        mandant_id=auth.mandant_id,
        vorgang_id=vorgang_id,
        blockiert_von_id=body.blockiert_von_id,
        erstellt_von=auth.user_id,
    )
    session.add(abhaengigkeit)
    try:
        await session.flush()
    except IntegrityError:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Diese Abhängigkeit besteht bereits")
    return abhaengigkeit


@router.delete(
    "/{vorgang_id}/abhaengigkeiten/{blockiert_von_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("vorgaenge", "bearbeiten")),
    ],
)
async def remove_vorgang_abhaengigkeit(
    vorgang_id: UUID,
    blockiert_von_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    vorgang = await session.get(Vorgang, vorgang_id)
    if vorgang is None or vorgang.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vorgang nicht gefunden")
    await _require_vorgang_zugriff(session, auth, vorgang)

    result = await session.execute(
        select(VorgangAbhaengigkeit).where(
            VorgangAbhaengigkeit.vorgang_id == vorgang_id,
            VorgangAbhaengigkeit.blockiert_von_id == blockiert_von_id,
        )
    )
    abhaengigkeit = result.scalar_one_or_none()
    if abhaengigkeit is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Abhängigkeit nicht gefunden")
    await session.delete(abhaengigkeit)
    await session.flush()
