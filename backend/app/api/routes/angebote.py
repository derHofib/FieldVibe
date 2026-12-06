from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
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
from app.models.angebot import Angebot, AngebotPosition
from app.models.email_log import EmailLog
from app.models.kunde import Kunde
from app.models.mandant import Mandant
from app.models.mangel import Mangel
from app.models.material import Material
from app.models.material_bedarf import MaterialBedarf
from app.models.user import User
from app.models.vorgang import Vorgang
from app.models.vorgang_event import VorgangEvent
from app.models.leistungsverzeichnis import (
    Leistungsverzeichnis,
    LeistungsverzeichnisKunde,
    LeistungsverzeichnisPosition,
)
from app.schemas.angebot import (
    AngebotKennzahl,
    AngebotKennzahlen,
    AngebotAusLv,
    AngebotAusMaengelnCreate,
    AngebotAusMaterialBedarfenCreate,
    AngebotAusVorgangCreate,
    AngebotCreate,
    AngebotPositionCreate,
    AngebotPositionenNeuOrdnen,
    AngebotPositionUpdate,
    AngebotRead,
    AngebotUpdate,
)
from app.schemas.email import EmailLogRead, EmailMitAnhangSenden
from app.schemas.leistungsort import kunden_referenz_bereinigen
from app.services import angebot_service, auftrag_service, leistungsort_service, papierkorb_service
from app.services.angebot_service import (
    apply_status_transition,
    effektiver_mwst_satz,
    positionen_fuer,
    positionen_neu_nummerieren,
    to_read_model,
)
from app.services.email_service import send_email_and_log
from app.services.numbering_service import next_angebotsnummer
from app.services.pdf_service import generate_angebot_pdf
from app.services.steuer_service import runde_cent
from app.services.storage_service import download_bytes
from app.services.zuweisung_service import (
    erlaubte_kunde_ids,
    require_kunde_zugewiesen,
    require_kunde_zugriff,
)

router = APIRouter(
    prefix="/api/angebote",
    tags=["angebote"],
    dependencies=[
        Depends(require_roles("mandant_admin", "custom", "loesch_operativ")),
        Depends(require_module("abrechnung")),
        Depends(require_recht("abrechnung", "sehen")),
    ],
)


# "Ohne Antwort": versendet und seit so vielen Tagen weder angenommen noch nachgefasst.
OHNE_ANTWORT_TAGE = 5


def _ohne_antwort_bedingungen() -> list:
    grenze = datetime.now(timezone.utc) - timedelta(days=OHNE_ANTWORT_TAGE)
    return [
        Angebot.status == "versendet",
        Angebot.versendet_am <= grenze,
        or_(Angebot.nachgefasst_am.is_(None), Angebot.nachgefasst_am <= grenze),
    ]


@router.get("", response_model=list[AngebotRead])
async def list_angebote(
    kunde_id: UUID | None = Query(default=None),
    vorgang_id: UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    q: str | None = Query(default=None, description="Angebotsnummer oder Kundenname"),
    ohne_antwort: bool = Query(default=False),
    # Ohne limit wie bisher alle (Feld-App, Auswahllisten); die Office-Liste laedt seitenweise.
    limit: int | None = Query(default=None, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[AngebotRead]:
    stmt = select(Angebot).where(Angebot.geloescht_am.is_(None)).order_by(Angebot.created_at.desc(), Angebot.id)
    if kunde_id:
        stmt = stmt.where(Angebot.kunde_id == kunde_id)
    if vorgang_id:
        stmt = stmt.where(Angebot.vorgang_id == vorgang_id)
    if status_filter:
        stmt = stmt.where(Angebot.status.in_([x for x in status_filter.split(",") if x]))
    if q:
        muster = f"%{q}%"
        passende_kunden = select(Kunde.id).where(Kunde.name.ilike(muster)).scalar_subquery()
        stmt = stmt.where(or_(Angebot.angebotsnummer.ilike(muster), Angebot.kunde_id.in_(passende_kunden)))
    if ohne_antwort:
        stmt = stmt.where(*_ohne_antwort_bedingungen())
    erlaubte_kunden = await erlaubte_kunde_ids(session, auth)
    if erlaubte_kunden is not None:
        stmt = stmt.where(Angebot.kunde_id.in_(erlaubte_kunden))
    if limit is not None:
        stmt = stmt.limit(limit).offset(offset)
    result = await session.execute(stmt)
    return [await to_read_model(session, a) for a in result.scalars().all()]


@router.get("/kennzahlen", response_model=AngebotKennzahlen)
async def angebote_kennzahlen(
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotKennzahlen:
    """Kacheln der Angebotsliste ueber alle Angebote; Betraege netto."""
    basis = [Angebot.geloescht_am.is_(None)]
    erlaubte_kunden = await erlaubte_kunde_ids(session, auth)
    if erlaubte_kunden is not None:
        basis.append(Angebot.kunde_id.in_(erlaubte_kunden))
    netto = (
        select(func.coalesce(func.sum(AngebotPosition.menge * AngebotPosition.einzelpreis), 0))
        .where(AngebotPosition.angebot_id == Angebot.id, AngebotPosition.zeilentyp != "titel")
        .scalar_subquery()
    )

    async def kennzahl(*bedingungen) -> AngebotKennzahl:
        anzahl, summe = (
            await session.execute(
                select(func.count(Angebot.id), func.coalesce(func.sum(netto), 0)).where(*basis, *bedingungen)
            )
        ).one()
        return AngebotKennzahl(anzahl=anzahl, netto=runde_cent(Decimal(str(summe))))

    return AngebotKennzahlen(
        entwuerfe=await kennzahl(Angebot.status == "entwurf"),
        versendet=await kennzahl(Angebot.status == "versendet"),
        ohne_antwort=await kennzahl(*_ohne_antwort_bedingungen()),
        angenommen=await kennzahl(Angebot.status == "angenommen"),
    )


async def _angebot_laden(
    session: AsyncSession,
    auth: AuthContext,
    angebot_id: UUID,
    *,
    geloeschte_zulassen: bool = False,
) -> Angebot:
    """Papierkorb + Einschraenkung auf zugewiesene Kunden
    (nur_zugewiesene_kunden) -> 404."""
    angebot = await session.get(Angebot, angebot_id)
    if angebot is None or (angebot.geloescht_am is not None and not geloeschte_zulassen):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Angebot nicht gefunden")
    await require_kunde_zugriff(session, auth, angebot.kunde_id, "Angebot nicht gefunden")
    return angebot


@router.get("/{angebot_id}", response_model=AngebotRead)
async def get_angebot(
    angebot_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    angebot = await _angebot_laden(session, auth, angebot_id)
    return await to_read_model(session, angebot)


@router.delete(
    "/{angebot_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom", "loesch_operativ")),
        Depends(require_recht("abrechnung", "loeschen")),
    ],
)
async def delete_angebot(
    angebot_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    angebot = await _angebot_laden(session, auth, angebot_id)
    if angebot.status != "entwurf":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Nur Angebote im Entwurf können gelöscht werden",
        )
    await papierkorb_service.soft_delete(
        session, entity_typ="angebot", entity_id=angebot_id, actor_user_id=auth.user_id
    )


async def _validate_kunde_vorgang(
    session: AsyncSession, auth: AuthContext, kunde_id: UUID, vorgang_id: UUID | None
) -> None:
    if await session.get(Kunde, kunde_id) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kunde nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    await require_kunde_zugewiesen(session, auth, kunde_id)
    if vorgang_id is not None:
        vorgang = await session.get(Vorgang, vorgang_id)
        if vorgang is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Vorgang nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        if vorgang.kunde_id != kunde_id and await leistungsort_service.rechnungsempfaenger_id(session, vorgang) != kunde_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Vorgang gehört nicht zum angegebenen Kunden"
            )


async def _referenz_und_leistungsort(
    session: AsyncSession, kunde_id: UUID | None, vorgang_id: UUID | None
) -> tuple[str | None, dict | None]:
    """"Ihr Zeichen" und Leistungsort aus dem Vorgang vorbelegen, gemessen an der Adresse des Empfaengers."""
    if vorgang_id is None or kunde_id is None:
        return None, None
    vorgang = await session.get(Vorgang, vorgang_id)
    empfaenger = await session.get(Kunde, kunde_id)
    if vorgang is None or empfaenger is None:
        return None, None
    return await leistungsort_service.kunden_referenz_und_leistungsort(session, vorgang, empfaenger)


async def _standard_mwst_satz(session: AsyncSession, auth: AuthContext) -> Decimal:
    return effektiver_mwst_satz(await session.get(Mandant, auth.mandant_id), None)


def _neue_positionen(angebot_id: UUID, mandant_id: UUID, eintraege: list[AngebotPositionCreate]) -> list[AngebotPosition]:
    return [
        AngebotPosition(
            mandant_id=mandant_id,
            angebot_id=angebot_id,
            position=i + 1,
            artikelnummer=e.artikelnummer,
            beschreibung=e.beschreibung,
            menge=e.menge,
            einheit=e.einheit,
            einzelpreis=e.einzelpreis,
            positionstyp=e.positionstyp,
            zeilentyp=e.zeilentyp,
            ebene=e.ebene,
            einzelpreis_lohn=e.einzelpreis_lohn,
            einzelpreis_material=e.einzelpreis_material,
        )
        for i, e in enumerate(eintraege)
    ]


@router.post(
    "",
    response_model=AngebotRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "erstellen")),
    ],
)
async def create_angebot(
    body: AngebotCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    await _validate_kunde_vorgang(session, auth, body.kunde_id, body.vorgang_id)
    if body.auftrag_id is not None:
        auftrag = await auftrag_service.require_auftrag(session, auth, body.auftrag_id)
        if body.vorgang_id is not None:
            vorgang = await session.get(Vorgang, body.vorgang_id)
            if vorgang is not None and vorgang.auftrag_id != auftrag.id:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Der Einsatz gehört nicht zu diesem Auftrag"
                )
    mandant = await session.get(Mandant, auth.mandant_id)

    kunden_referenz, leistungsort = await _referenz_und_leistungsort(session, body.kunde_id, body.vorgang_id)
    if "kunden_referenz" in body.model_fields_set:
        kunden_referenz = kunden_referenz_bereinigen(body.kunden_referenz)
    if "leistungsort" in body.model_fields_set:
        leistungsort = leistungsort_service.leistungsort_bereinigen(
            body.leistungsort.model_dump() if body.leistungsort else None
        )

    angebotsnummer = await next_angebotsnummer(session, auth.mandant_id)
    angebot = Angebot(
        mandant_id=auth.mandant_id,
        kunde_id=body.kunde_id,
        vorgang_id=body.vorgang_id,
        auftrag_id=body.auftrag_id,
        kunden_referenz=kunden_referenz,
        leistungsort=leistungsort,
        angebotsnummer=angebotsnummer,
        erstellt_von=auth.user_id,
        erstellt_via=erstellt_via_aus(auth),
        gueltig_bis=body.gueltig_bis,
        mwst_satz=effektiver_mwst_satz(mandant, body.mwst_satz),
    )
    session.add(angebot)
    await session.flush()

    for p in _neue_positionen(angebot.id, auth.mandant_id, body.positionen):
        session.add(p)
    await session.flush()
    await session.refresh(angebot)
    await angebot_service.auftrag_status_nach_angebot(session, angebot, "angelegt")
    return await to_read_model(session, angebot)


@router.post(
    "/from-maengel",
    response_model=AngebotRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "erstellen")),
    ],
)
async def create_angebot_from_maengel(
    body: AngebotAusMaengelnCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    if not body.mangel_ids:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Keine Mängel angegeben")

    maengel: list[Mangel] = []
    for mangel_id in body.mangel_ids:
        mangel = await session.get(Mangel, mangel_id)
        if mangel is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Mangel {mangel_id} nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        if mangel.status != "offen":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Mangel {mangel_id} ist nicht offen (Status: {mangel.status})",
            )
        maengel.append(mangel)

    vorgang_ids = {m.vorgang_id for m in maengel}
    vorgaenge = {vid: await session.get(Vorgang, vid) for vid in vorgang_ids}
    kunde_ids = {v.kunde_id for v in vorgaenge.values() if v is not None}
    if len(kunde_ids) != 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Alle Mängel müssen zum selben Kunden gehören",
        )
    kunde_id = next(iter(kunde_ids))
    await require_kunde_zugewiesen(session, auth, kunde_id)
    # Ein gemeinsamer Vorgang wird uebernommen, wenn alle Maengel aus
    # demselben Vorgang stammen -- sonst bleibt vorgang_id leer und die
    # Verknuepfung laeuft ausschliesslich ueber die einzelnen Maengel.
    gemeinsamer_vorgang_id = next(iter(vorgang_ids)) if len(vorgang_ids) == 1 else None

    angebotsnummer = await next_angebotsnummer(session, auth.mandant_id)
    angebot_kunde_id = kunde_id
    if gemeinsamer_vorgang_id is not None:
        angebot_kunde_id = await leistungsort_service.rechnungsempfaenger_id(session, vorgaenge[gemeinsamer_vorgang_id])
    kunden_referenz, leistungsort = await _referenz_und_leistungsort(session, angebot_kunde_id, gemeinsamer_vorgang_id)
    angebot = Angebot(
        mandant_id=auth.mandant_id,
        kunde_id=angebot_kunde_id,
        vorgang_id=gemeinsamer_vorgang_id,
        kunden_referenz=kunden_referenz,
        leistungsort=leistungsort,
        angebotsnummer=angebotsnummer,
        erstellt_von=auth.user_id,
        erstellt_via=erstellt_via_aus(auth),
        gueltig_bis=body.gueltig_bis,
        mwst_satz=await _standard_mwst_satz(session, auth),
    )
    session.add(angebot)
    await session.flush()

    # Einzelpreis startet bei 0 -- der Mangeltext beschreibt das Problem,
    # nicht dessen Marktpreis; der Disponent traegt die Kalkulation vor dem
    # Versenden nach, wie auf einem Papier-Angebot auch.
    positionen = [
        AngebotPositionCreate(beschreibung=m.beschreibung, menge=Decimal("1"), einheit="Stk", einzelpreis=Decimal("0"))
        for m in maengel
    ]
    for p in _neue_positionen(angebot.id, auth.mandant_id, positionen):
        session.add(p)

    for mangel in maengel:
        mangel.angebot_id = angebot.id
        mangel.status = "in_angebot"

    for vid in vorgang_ids:
        session.add(
            VorgangEvent(
                mandant_id=auth.mandant_id,
                vorgang_id=vid,
                event_type="angebot",
                author_user_id=auth.user_id,
                body=f"Angebot {angebotsnummer} aus {len(maengel)} Mangel/Mängeln erstellt",
                payload={"angebot_id": str(angebot.id), "status": "entwurf"},
            )
        )

    await session.flush()
    await session.refresh(angebot)
    await angebot_service.auftrag_status_nach_angebot(session, angebot, "angelegt")
    return await to_read_model(session, angebot)


async def _angebot_aus_bedarfen(
    session: AsyncSession, auth: AuthContext, bedarfe: list[MaterialBedarf], gueltig_bis
) -> Angebot:
    """Gemeinsame Kernlogik fuer beide "Angebot aus X"-Routen unten -- der
    einzige Unterschied ist, WIE die zu uebernehmenden Bedarfe ermittelt
    werden (explizite IDs vs. alle offenen Angebots-Bedarfe eines
    Vorgangs), danach ist beides identisch: Positionen aus den Bedarfen
    (je Material zusammengefasst) + Verknuepfung der Bedarfe zum neuen
    Angebot. Erwartet eine nicht-leere Liste -- der Leerfall (Angebot ganz
    ohne Material, z.B. reine Beratungsleistung) wird von den Aufrufern
    selbst behandelt, dort gibt es kein "gemeinsamer Kunde" abzuleiten."""
    vorgang_ids = {b.vorgang_id for b in bedarfe}
    vorgaenge = {vid: await session.get(Vorgang, vid) for vid in vorgang_ids}
    kunde_ids = {v.kunde_id for v in vorgaenge.values() if v is not None}
    if len(kunde_ids) != 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Alle Materialbedarfe müssen zum selben Kunden gehören",
        )
    kunde_id = next(iter(kunde_ids))
    await require_kunde_zugewiesen(session, auth, kunde_id)
    gemeinsamer_vorgang_id = next(iter(vorgang_ids)) if len(vorgang_ids) == 1 else None

    # Mehrere Bedarfe desselben Materials (z.B. aus verschiedenen
    # Auftraegen) werden zu einer Position zusammengefasst -- ein Angebot
    # soll dieselbe Artikelbezeichnung nicht mehrfach auflisten, siehe
    # dieselbe Logik in create_bestellung_from_bedarfe.
    mengen_je_material: dict[UUID, Decimal] = defaultdict(Decimal)
    for bedarf in bedarfe:
        mengen_je_material[bedarf.material_id] += bedarf.menge

    materialien = {
        m.id: m
        for m in (
            await session.execute(select(Material).where(Material.id.in_(mengen_je_material.keys())))
        )
        .scalars()
        .all()
    }

    angebotsnummer = await next_angebotsnummer(session, auth.mandant_id)
    angebot_kunde_id = kunde_id
    if gemeinsamer_vorgang_id is not None:
        angebot_kunde_id = await leistungsort_service.rechnungsempfaenger_id(session, vorgaenge[gemeinsamer_vorgang_id])
    kunden_referenz, leistungsort = await _referenz_und_leistungsort(session, angebot_kunde_id, gemeinsamer_vorgang_id)
    angebot = Angebot(
        mandant_id=auth.mandant_id,
        kunde_id=angebot_kunde_id,
        vorgang_id=gemeinsamer_vorgang_id,
        kunden_referenz=kunden_referenz,
        leistungsort=leistungsort,
        angebotsnummer=angebotsnummer,
        erstellt_von=auth.user_id,
        erstellt_via=erstellt_via_aus(auth),
        gueltig_bis=gueltig_bis,
        mwst_satz=await _standard_mwst_satz(session, auth),
    )
    session.add(angebot)
    await session.flush()

    positionen = [
        AngebotPositionCreate(
            artikelnummer=materialien[material_id].artikelnummer,
            beschreibung=materialien[material_id].bezeichnung,
            menge=menge,
            einheit=materialien[material_id].einheit,
            einzelpreis=materialien[material_id].einzelpreis or Decimal("0"),
        )
        for material_id, menge in mengen_je_material.items()
    ]
    for p in _neue_positionen(angebot.id, auth.mandant_id, positionen):
        session.add(p)

    for bedarf in bedarfe:
        bedarf.angebot_id = angebot.id
        bedarf.status = "in_angebot"

    for vid in vorgang_ids:
        session.add(
            VorgangEvent(
                mandant_id=auth.mandant_id,
                vorgang_id=vid,
                event_type="angebot",
                author_user_id=auth.user_id,
                body=f"Angebot {angebotsnummer} aus {len(bedarfe)} Materialbedarf(en) erstellt",
                payload={"angebot_id": str(angebot.id), "status": "entwurf"},
            )
        )

    await session.flush()
    await session.refresh(angebot)
    await angebot_service.auftrag_status_nach_angebot(session, angebot, "angelegt")
    return angebot


@router.post(
    "/from-material-bedarfe",
    response_model=AngebotRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "erstellen")),
    ],
)
async def create_angebot_from_material_bedarfe(
    body: AngebotAusMaterialBedarfenCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    if not body.material_bedarf_ids:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Keine Materialbedarfe angegeben")

    bedarfe: list[MaterialBedarf] = []
    for bedarf_id in body.material_bedarf_ids:
        bedarf = await session.get(MaterialBedarf, bedarf_id)
        if bedarf is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Materialbedarf {bedarf_id} nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
        if bedarf.status != "offen" or bedarf.zweck != "angebot":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Materialbedarf {bedarf_id} ist nicht als offener Angebots-Bedarf verfügbar",
            )
        bedarfe.append(bedarf)

    angebot = await _angebot_aus_bedarfen(session, auth, bedarfe, body.gueltig_bis)
    return await to_read_model(session, angebot)


@router.post(
    "/from-vorgang",
    response_model=AngebotRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "erstellen")),
    ],
)
async def create_angebot_from_vorgang(
    body: AngebotAusVorgangCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    """Wie create_angebot_from_material_bedarfe, aber ohne den Umweg ueber
    die Materialbedarfe-Uebersicht: nimmt automatisch alle offenen
    Angebots-Bedarfe genau dieses Vorgangs (z.B. eine Beratung/Planung).
    Auch ohne einen einzigen Bedarf gueltig -- ein Angebot fuer eine reine
    Beratungsleistung ohne Material bekommt seine Positionen dann manuell
    (Typ "Arbeitszeit") hinzugefuegt."""
    vorgang = await session.get(Vorgang, body.vorgang_id)
    if vorgang is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vorgang nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    await require_kunde_zugewiesen(session, auth, vorgang.kunde_id)

    bedarfe = list(
        (
            await session.execute(
                select(MaterialBedarf).where(
                    MaterialBedarf.vorgang_id == body.vorgang_id,
                    MaterialBedarf.zweck == "angebot",
                    MaterialBedarf.status == "offen",
                )
            )
        )
        .scalars()
        .all()
    )

    if not bedarfe:
        angebotsnummer = await next_angebotsnummer(session, auth.mandant_id)
        empfaenger_id = await leistungsort_service.rechnungsempfaenger_id(session, vorgang)
        kunden_referenz, leistungsort = await _referenz_und_leistungsort(session, empfaenger_id, vorgang.id)
        angebot = Angebot(
            mandant_id=auth.mandant_id,
            kunde_id=empfaenger_id,
            vorgang_id=vorgang.id,
            kunden_referenz=kunden_referenz,
            leistungsort=leistungsort,
            angebotsnummer=angebotsnummer,
            erstellt_von=auth.user_id,
            erstellt_via=erstellt_via_aus(auth),
            gueltig_bis=body.gueltig_bis,
            mwst_satz=await _standard_mwst_satz(session, auth),
        )
        session.add(angebot)
        await session.flush()
        await session.refresh(angebot)
        await angebot_service.auftrag_status_nach_angebot(session, angebot, "angelegt")
        return await to_read_model(session, angebot)

    angebot = await _angebot_aus_bedarfen(session, auth, bedarfe, body.gueltig_bis)
    return await to_read_model(session, angebot)


@router.post(
    "/{angebot_id}/positionen",
    response_model=AngebotRead,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "bearbeiten")),
    ],
)
async def add_position(
    angebot_id: UUID,
    body: AngebotPositionCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    angebot = await _angebot_laden(session, auth, angebot_id)
    if angebot.status != "entwurf":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Positionen können nur im Entwurf ergänzt werden"
        )

    bestehende = await positionen_fuer(session, angebot_id)
    naechste_position = max((p.position for p in bestehende), default=0) + 1
    session.add(
        AngebotPosition(
            mandant_id=angebot.mandant_id,
            angebot_id=angebot_id,
            position=naechste_position,
            artikelnummer=body.artikelnummer,
            beschreibung=body.beschreibung,
            menge=body.menge,
            einheit=body.einheit,
            einzelpreis=body.einzelpreis,
            positionstyp=body.positionstyp,
            zeilentyp=body.zeilentyp,
            ebene=body.ebene,
            einzelpreis_lohn=body.einzelpreis_lohn,
            einzelpreis_material=body.einzelpreis_material,
        )
    )
    await session.flush()
    return await to_read_model(session, angebot)


def _anteile(lv_pos: LeistungsverzeichnisPosition) -> tuple[Decimal, Decimal | None, Decimal | None]:
    """(einzelpreis, lohn, material) fuer die Uebernahme. Der Split gilt nur,
    wenn er sich zum LV-Einzelpreis aufaddiert -- bei gemischten Hauptpunkten
    (Festpreis-Unterpunkte ohne Split) stimmt lohn+material nicht mit
    einzelpreis ueberein; dann zaehlt allein der Einzelpreis. Ein Rundungs-
    Cent landet im Materialanteil, damit die Summen-Pruefung der DB haelt."""
    preis = lv_pos.einzelpreis
    lohn, material = lv_pos.lohn_gesamt, lv_pos.material_gesamt
    if (lohn > 0 or material > 0) and abs(lohn + material - preis) <= Decimal("0.01"):
        lohn = runde_cent(lohn)
        return preis, lohn, preis - lohn
    return preis, None, None


@router.post(
    "/{angebot_id}/positionen/aus-lv",
    response_model=AngebotRead,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "bearbeiten")),
    ],
)
async def positionen_aus_lv(
    angebot_id: UUID,
    body: AngebotAusLv,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    angebot = await _angebot_laden(session, auth, angebot_id)
    _nur_im_entwurf(angebot)

    lv = await session.get(Leistungsverzeichnis, body.lv_id)
    if lv is None or lv.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Leistungsverzeichnis nicht gefunden")
    kunden_ids = set(
        (
            await session.execute(
                select(LeistungsverzeichnisKunde.kunde_id).where(
                    LeistungsverzeichnisKunde.leistungsverzeichnis_id == lv.id
                )
            )
        ).scalars()
    )
    # Keine Zuweisung heisst "gilt fuer alle Kunden".
    if kunden_ids and angebot.kunde_id not in kunden_ids:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Das Leistungsverzeichnis ist diesem Kunden nicht zugewiesen",
        )

    lv_positionen = (
        (
            await session.execute(
                select(LeistungsverzeichnisPosition)
                .where(
                    LeistungsverzeichnisPosition.leistungsverzeichnis_id == lv.id,
                    LeistungsverzeichnisPosition.geloescht_am.is_(None),
                )
                .order_by(LeistungsverzeichnisPosition.bezeichnung)
            )
        )
        .scalars()
        .all()
    )
    nach_id = {p.id: p for p in lv_positionen}
    mengen = {e.lv_position_id: e.menge for e in body.eintraege}
    if len(mengen) != len(body.eintraege) or not set(mengen) <= set(nach_id):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Eintraege muessen verschiedene Positionen dieses Leistungsverzeichnisses sein",
        )

    kinder: dict[UUID, list[LeistungsverzeichnisPosition]] = defaultdict(list)
    for p in lv_positionen:
        if p.eltern_position_id in nach_id:
            kinder[p.eltern_position_id].append(p)
    oberste = [p for p in lv_positionen if p.eltern_position_id not in nach_id]
    # Einzelpositionen vor den Gruppen: eine Position nach einem Titel gehoert
    # zu ihm und ginge sonst in dessen Zwischensumme ein.
    oberste.sort(key=lambda p: bool(kinder[p.id]))

    # (lv_position, menge) in LV-Reihenfolge; Titel nur fuer Hauptpunkte.
    zeilen: list[tuple[LeistungsverzeichnisPosition | None, LeistungsverzeichnisPosition | None, Decimal]] = []
    for p in oberste:
        if kinder[p.id]:
            gewaehlt = [k for k in kinder[p.id] if k.id in mengen or p.id in mengen]
            if not gewaehlt:
                continue
            if body.mit_gliederung:
                zeilen.append((p, None, Decimal("0")))
            for k in gewaehlt:
                zeilen.append((None, k, mengen.get(k.id, mengen.get(p.id, Decimal("1")))))
        elif p.id in mengen:
            zeilen.append((None, p, mengen[p.id]))

    bestehende = await positionen_fuer(session, angebot_id)
    nummer = max((b.position for b in bestehende), default=0)
    for titel, lv_pos, menge in zeilen:
        nummer += 1
        if titel is not None:
            session.add(
                AngebotPosition(
                    mandant_id=angebot.mandant_id,
                    angebot_id=angebot_id,
                    position=nummer,
                    beschreibung=titel.bezeichnung,
                    menge=Decimal("0"),
                    einheit="",
                    einzelpreis=Decimal("0"),
                    positionstyp="material",
                    zeilentyp="titel",
                    ebene=1,
                    lv_position_id=titel.id,
                )
            )
            continue
        preis, lohn, material = _anteile(lv_pos)
        session.add(
            AngebotPosition(
                mandant_id=angebot.mandant_id,
                angebot_id=angebot_id,
                position=nummer,
                beschreibung=lv_pos.bezeichnung,
                menge=menge,
                einheit=lv_pos.einheit,
                einzelpreis=preis,
                einzelpreis_lohn=lohn,
                einzelpreis_material=material,
                positionstyp="arbeitszeit"
                if lv_pos.ist_stundensatz or (lohn is not None and lohn > 0 and material == 0)
                else "material",
                lv_position_id=lv_pos.id,
            )
        )
    await session.flush()
    return await to_read_model(session, angebot)


def _nur_im_entwurf(angebot: Angebot) -> None:
    if angebot.status != "entwurf":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Angebot ist nicht mehr bearbeitbar")


async def _position_laden(session: AsyncSession, angebot_id: UUID, position_id: UUID) -> AngebotPosition:
    position = await session.get(AngebotPosition, position_id)
    if position is None or position.angebot_id != angebot_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Position nicht gefunden")
    return position


@router.post(
    "/{angebot_id}/positionen/neu-ordnen",
    response_model=AngebotRead,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "bearbeiten")),
    ],
)
async def positionen_neu_ordnen(
    angebot_id: UUID,
    body: AngebotPositionenNeuOrdnen,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    angebot = await _angebot_laden(session, auth, angebot_id)
    _nur_im_entwurf(angebot)

    bestehende = {p.id: p for p in await positionen_fuer(session, angebot_id)}
    if len(body.position_ids) != len(set(body.position_ids)) or set(body.position_ids) != set(bestehende):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Die Liste muss genau die vorhandenen Positionen je einmal enthalten",
        )
    for nummer, position_id in enumerate(body.position_ids, start=1):
        bestehende[position_id].position = nummer
    await session.flush()
    return await to_read_model(session, angebot)


@router.patch(
    "/{angebot_id}/positionen/{position_id}",
    response_model=AngebotRead,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "bearbeiten")),
    ],
)
async def update_position(
    angebot_id: UUID,
    position_id: UUID,
    body: AngebotPositionUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    angebot = await _angebot_laden(session, auth, angebot_id)
    _nur_im_entwurf(angebot)
    position = await _position_laden(session, angebot_id, position_id)

    gesetzt = body.model_fields_set
    if position.zeilentyp == "titel" and gesetzt - {"beschreibung", "ebene"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Titel haben nur Bezeichnung und Ebene"
        )
    anteile_geaendert = bool(gesetzt & {"einzelpreis_lohn", "einzelpreis_material"})
    if anteile_geaendert and "einzelpreis" in gesetzt:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Entweder Einzelpreis oder Lohn-/Materialanteile angeben, nicht beides",
        )
    for feld in gesetzt:
        setattr(position, feld, getattr(body, feld))
    if anteile_geaendert:
        if position.einzelpreis_lohn is not None or position.einzelpreis_material is not None:
            position.einzelpreis = (
                (position.einzelpreis_lohn or Decimal("0")) + (position.einzelpreis_material or Decimal("0"))
            ).quantize(Decimal("0.01"))
    elif "einzelpreis" in gesetzt:
        # Ein neuer Gesamtpreis macht die alte Aufteilung falsch.
        position.einzelpreis_lohn = None
        position.einzelpreis_material = None
    await session.flush()
    return await to_read_model(session, angebot)


@router.delete(
    "/{angebot_id}/positionen/{position_id}",
    response_model=AngebotRead,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "bearbeiten")),
    ],
)
async def delete_position(
    angebot_id: UUID,
    position_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    angebot = await _angebot_laden(session, auth, angebot_id)
    _nur_im_entwurf(angebot)
    position = await _position_laden(session, angebot_id, position_id)

    await session.delete(position)
    await session.flush()
    await positionen_neu_nummerieren(session, angebot_id)
    return await to_read_model(session, angebot)


@router.patch(
    "/{angebot_id}",
    response_model=AngebotRead,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "bearbeiten")),
    ],
)
async def update_angebot(
    angebot_id: UUID,
    body: AngebotUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AngebotRead:
    angebot = await _angebot_laden(session, auth, angebot_id)

    if body.gueltig_bis is not None:
        # Verlaengern ist der Weg, ein abgelaufenes (noch versendetes) Angebot
        # wieder annehmbar zu machen; nach Annahme/Ablehnung ist es bedeutungslos.
        if angebot.status not in ("entwurf", "versendet"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Die Gültigkeit kann nur im Entwurf oder bei versendeten Angeboten geändert werden",
            )
        angebot.gueltig_bis = body.gueltig_bis

    if body.mwst_satz is not None:
        mandant = await session.get(Mandant, auth.mandant_id)
        neuer_satz = effektiver_mwst_satz(mandant, body.mwst_satz)
        if neuer_satz != angebot.mwst_satz:
            _nur_im_entwurf(angebot)
            angebot.mwst_satz = neuer_satz

    geaendert = body.model_fields_set & {"kunden_referenz", "leistungsort"}
    if geaendert:
        if angebot.status != "entwurf":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Ihr Zeichen und Leistungsort können nur im Entwurf geändert werden",
            )
        if "kunden_referenz" in geaendert:
            angebot.kunden_referenz = kunden_referenz_bereinigen(body.kunden_referenz)
        if "leistungsort" in geaendert:
            angebot.leistungsort = leistungsort_service.leistungsort_bereinigen(
                body.leistungsort.model_dump() if body.leistungsort else None
            )

    if body.status is not None:
        await apply_status_transition(
            session, angebot, body.status, mandant_id=auth.mandant_id, actor_user_id=auth.user_id
        )

    await session.flush()
    await session.refresh(angebot)
    return await to_read_model(session, angebot)


async def _angebot_pdf_bytes(session: AsyncSession, mandant: Mandant, angebot: Angebot, kunde: Kunde) -> bytes:
    positionen = await positionen_fuer(session, angebot.id)
    bearbeiter = await session.get(User, angebot.erstellt_von)
    logo_bytes = await download_bytes(mandant.logo_object_key) if mandant.logo_object_key else None
    return generate_angebot_pdf(mandant, angebot, positionen, kunde, bearbeiter, logo_bytes)


@router.get("/{angebot_id}/pdf")
async def angebot_pdf(
    angebot_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> Response:
    angebot = await _angebot_laden(session, auth, angebot_id, geloeschte_zulassen=True)
    kunde = await session.get(Kunde, angebot.kunde_id)
    mandant = await session.get(Mandant, auth.mandant_id)

    pdf_bytes = await _angebot_pdf_bytes(session, mandant, angebot, kunde)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{angebot.angebotsnummer}.pdf"'},
    )


@router.get("/{angebot_id}/emails", response_model=list[EmailLogRead])
async def list_angebot_emails(
    angebot_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[EmailLog]:
    angebot = await _angebot_laden(session, auth, angebot_id)
    result = await session.execute(
        select(EmailLog)
        .where(EmailLog.entity_type == "angebot", EmailLog.entity_id == angebot_id)
        .order_by(EmailLog.created_at.desc())
    )
    return list(result.scalars().all())


@router.post(
    "/{angebot_id}/email",
    response_model=EmailLogRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_roles("mandant_admin", "custom")),
        Depends(require_recht("abrechnung", "bearbeiten")),
    ],
)
async def send_angebot_email(
    angebot_id: UUID,
    body: EmailMitAnhangSenden,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> EmailLog:
    angebot = await _angebot_laden(session, auth, angebot_id)
    kunde = await session.get(Kunde, angebot.kunde_id)
    mandant = await session.get(Mandant, auth.mandant_id)
    pdf_bytes = await _angebot_pdf_bytes(session, mandant, angebot, kunde)
    dateiname = f"{angebot.angebotsnummer}.pdf"

    log = await send_email_and_log(
        session,
        auth.mandant_id,
        entity_type="angebot",
        entity_id=angebot_id,
        to=body.empfaenger,
        subject=body.betreff or f"Angebot {angebot.angebotsnummer}",
        body=body.inhalt or f"Anbei erhalten Sie unser Angebot {angebot.angebotsnummer}.",
        gesendet_von=auth.user_id,
        attachment=(dateiname, pdf_bytes, "application/pdf"),
    )
    return log
