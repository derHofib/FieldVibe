from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, text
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
from app.models.anlage import Anlage
from app.models.auftrag import Auftrag
from app.models.kunde import Kunde
from app.models.projekt import Projekt
from app.models.user import User
from app.models.vorgang import Vorgang
from app.models.vorgang_event import VorgangEvent
from app.schemas.anlage import AnlageRead, AuftragAnlageRead, AuftragAnlageVorgang
from app.schemas.auftrag_abrechnung import AuftragAbrechnung
from app.schemas.auftrag import (
    AuftragCreate,
    AuftragDetail,
    AuftragDokument,
    AuftragDokumentArt,
    AuftragKommentarCreate,
    AuftragRead,
    AuftragUpdate,
    AuftragVerlaufEintrag,
    EinsatzReihenfolge,
)
from app.services import (
    auftrag_abrechnung_service,
    auftrag_service,
    leistungsort_service,
    papierkorb_service,
    projekt_service,
    vor_ort_kontakt_service,
    vorgang_anlagen_service,
    vorgang_verknuepfung_service,
)
from app.services.audit_service import ki_schreibzugriff_protokollieren
from app.services.event_bus import event_bus
from app.services.vorgang_anlage_service import vorgang_anlegen
from app.services.vorgang_event_service import mit_ki_kennzeichnung, to_read_model
from app.services.zuweisung_service import require_kunde_zugewiesen, vorgang_scope_filter

# Rechte-Bereich "vorgaenge" (Label "Aufträge"): seit 0131 ist der Auftrag die zentrale Akte, nicht mehr Teil der
# Projekt-Verwaltung.
router = APIRouter(
    prefix="/api/auftraege",
    tags=["auftraege"],
    dependencies=[
        Depends(require_roles("mandant_admin", "custom", "loesch_operativ")),
        Depends(require_recht("vorgaenge", "sehen")),
    ],
)


def _ansprechpartner_liste(kunde: Kunde) -> list[dict]:
    return [a for a in (kunde.ansprechpartner or []) if isinstance(a, dict)]


async def _pruefe_leistungsort(
    session: AsyncSession, kunde_id: UUID | None, standort_id: UUID | None, ansprechpartner_id: UUID | None
) -> None:
    """Standort und Sachbearbeitung gehoeren zum Auftraggeber. Bei einem Kundenwechsel wird nichts still
    geleert, sondern abgelehnt (422): der Nutzer soll bewusst neu waehlen."""
    if standort_id is None and ansprechpartner_id is None:
        return
    if kunde_id is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Erst einen Auftraggeber setzen")
    if standort_id is not None:
        await vor_ort_kontakt_service.standort_pruefen(session, standort_id, kunde_id)
    if ansprechpartner_id is not None:
        kunde = await session.get(Kunde, kunde_id)
        if kunde is None or str(ansprechpartner_id) not in {str(a.get("id")) for a in _ansprechpartner_liste(kunde)}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Ansprechpartner gehört nicht zum Auftraggeber",
            )


@router.get("", response_model=list[AuftragRead])
async def list_auftraege(
    projekt_id: UUID | None = Query(default=None),
    kunde_id: UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status", description="Kommagetrennt"),
    nur_offen: bool = Query(default=False),
    q: str | None = Query(default=None),
    mir_zugewiesen: bool = Query(default=False),
    ueberfaellig: bool = Query(default=False),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[AuftragRead]:
    stmt = auftrag_service.liste_stmt(
        status_liste=[s for s in (status_filter or "").split(",") if s] or None,
        nur_offen=nur_offen,
        kunde_id=kunde_id,
        projekt_id=projekt_id,
        q=q,
        mir_zugewiesen_user_id=auth.user_id if mir_zugewiesen else None,
        ueberfaellig=ueberfaellig,
    )
    klausel = await auftrag_service.sichtbarkeits_klausel(session, auth)
    if klausel is not None:
        stmt = stmt.where(klausel)
    result = await session.execute(stmt.limit(limit).offset(offset))
    return await auftrag_service.anreichern(session, auth, list(result.scalars().all()))


@router.post(
    "",
    response_model=AuftragDetail,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_recht("vorgaenge", "erstellen"))],
)
async def create_auftrag(
    body: AuftragCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AuftragDetail:
    kunde_id = body.kunde_id
    if body.erster_einsatz is not None:
        if kunde_id is None:
            kunde_id = body.erster_einsatz.kunde_id
        elif kunde_id != body.erster_einsatz.kunde_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Einsatz und Auftrag haben verschiedene Kunden"
            )
    if body.projekt_id is not None and await session.get(Projekt, body.projekt_id) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Projekt nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    if kunde_id is not None:
        await require_kunde_zugewiesen(session, auth, kunde_id)
        if await session.get(Kunde, kunde_id) is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Kunde nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
    await _pruefe_leistungsort(session, kunde_id, body.standort_id, body.ansprechpartner_id)
    rechnung_an_kunde_id = await leistungsort_service.rechnung_an_pruefen(session, body.rechnung_an_kunde_id, kunde_id)
    auftrag = Auftrag(
        mandant_id=auth.mandant_id,
        projekt_id=body.projekt_id,
        kunde_id=kunde_id,
        standort_id=body.standort_id,
        einheit=body.einheit,
        ansprechpartner_id=body.ansprechpartner_id,
        kunden_referenz=body.kunden_referenz,
        rechnung_an_kunde_id=rechnung_an_kunde_id,
        titel=body.titel,
        beschreibung=body.beschreibung,
        erstellt_von=auth.user_id,
        erstellt_via=erstellt_via_aus(auth),
    )
    session.add(auftrag)
    await session.flush()
    await session.refresh(auftrag)
    if body.erster_einsatz is not None:
        await vorgang_anlegen(session, auth, body.erster_einsatz.model_copy(update={"auftrag_id": auftrag.id}))
    await ki_schreibzugriff_protokollieren(
        session, auth, aktion="ki_auftrag_angelegt", entity_type="auftrag", entity_id=auftrag.id,
        payload={"auftragsnummer": auftrag.auftragsnummer},
    )
    return await auftrag_service.detail(session, auth, auftrag)


@router.get("/{auftrag_id}", response_model=AuftragDetail)
async def get_auftrag(
    auftrag_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AuftragDetail:
    auftrag = await auftrag_service.require_auftrag(session, auth, auftrag_id)
    return await auftrag_service.detail(session, auth, auftrag)


@router.get("/{auftrag_id}/dokumente", response_model=list[AuftragDokument])
async def list_auftrag_dokumente(
    auftrag_id: UUID,
    art: str | None = Query(default=None, description="Kommagetrennt, siehe AuftragDokument.art"),
    vorgang_id: UUID | None = Query(default=None),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[AuftragDokument]:
    auftrag = await auftrag_service.require_auftrag(session, auth, auftrag_id)
    arten = {a for a in (art or "").split(",") if a} or None
    if arten is not None and not arten <= set(AuftragDokumentArt.__args__):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unbekannte Dokumentart")
    return await auftrag_service.dokumente(session, auth, auftrag, arten=arten, vorgang_id=vorgang_id)


@router.get(
    "/{auftrag_id}/abrechnung",
    response_model=AuftragAbrechnung,
    dependencies=[Depends(require_module("abrechnung")), Depends(require_recht("abrechnung", "sehen"))],
)
async def get_auftrag_abrechnung(
    auftrag_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AuftragAbrechnung:
    """Reiter "Abrechnung": Belege, Abrechnungsstand und offene Posten je sichtbarem Einsatz."""
    auftrag = await auftrag_service.require_auftrag(session, auth, auftrag_id)
    return await auftrag_abrechnung_service.abrechnung(session, auth, auftrag)


@router.get("/{auftrag_id}/verlauf", response_model=list[AuftragVerlaufEintrag])
async def list_auftrag_verlauf(
    auftrag_id: UUID,
    vorgang_id: UUID | None = Query(default=None),
    typ: str | None = Query(default=None, description="Kommagetrennt, Ereignistypen"),
    limit: int = Query(default=50, ge=1, le=200),
    vor_id: int | None = Query(default=None, description="Nur Eintraege mit kleinerer Id (Paging, neueste zuerst)"),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[AuftragVerlaufEintrag]:
    auftrag = await auftrag_service.require_auftrag(session, auth, auftrag_id)
    return await auftrag_service.verlauf(
        session,
        auth,
        auftrag,
        vorgang_id=vorgang_id,
        typen={t for t in (typ or "").split(",") if t} or None,
        limit=limit,
        vor_id=vor_id,
    )


@router.post(
    "/{auftrag_id}/kommentare",
    response_model=AuftragVerlaufEintrag,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_recht("vorgaenge", "bearbeiten"))],
)
async def create_auftrag_kommentar(
    auftrag_id: UUID,
    body: AuftragKommentarCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AuftragVerlaufEintrag:
    auftrag = await auftrag_service.require_auftrag(session, auth, auftrag_id)
    event = VorgangEvent(
        mandant_id=auth.mandant_id,
        vorgang_id=None,
        auftrag_id=auftrag.id,
        event_type="kommentar",
        author_user_id=auth.user_id,
        body=body.body,
        payload=mit_ki_kennzeichnung(auth, {}),
        kundensichtbar=body.kundensichtbar,
    )
    session.add(event)
    await session.flush()
    await ki_schreibzugriff_protokollieren(
        session, auth, aktion="ki_auftrag_kommentar_angelegt", entity_type="auftrag", entity_id=auftrag.id,
        payload={"event_id": event.id},
    )
    await event_bus.publish(
        auth.mandant_id,
        "auftrag_event",
        {"auftrag_id": str(auftrag.id), "event_id": event.id, "event_type": "kommentar"},
    )
    eintrag = to_read_model(event, AuftragVerlaufEintrag)
    autor = await session.get(User, auth.user_id)
    eintrag.autor_name = autor.name if autor else None
    return eintrag


@router.put(
    "/{auftrag_id}/einsaetze/reihenfolge",
    response_model=AuftragDetail,
    dependencies=[Depends(require_recht("vorgaenge", "bearbeiten"))],
)
async def set_einsaetze_reihenfolge(
    auftrag_id: UUID,
    body: EinsatzReihenfolge,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AuftragDetail:
    """Die genannten Einsaetze bekommen die Positionen, die sie zusammen schon belegen, in der neuen Reihenfolge;
    nicht genannte (z. B. fuer den Nutzer unsichtbare) behalten ihre Position."""
    auftrag = await auftrag_service.require_auftrag(session, auth, auftrag_id)
    if len(set(body.vorgang_ids)) != len(body.vorgang_ids):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Einsatz mehrfach angegeben")
    bedingungen = [Vorgang.auftrag_id == auftrag.id, Vorgang.geloescht_am.is_(None), Vorgang.id.in_(body.vorgang_ids)]
    klausel = await vorgang_scope_filter(session, auth, "bearbeiten")
    if klausel is not None:
        bedingungen.append(klausel)
    einsaetze = {v.id: v for v in (await session.execute(select(Vorgang).where(*bedingungen))).scalars()}
    if len(einsaetze) != len(body.vorgang_ids):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Einsatz nicht im Auftrag gefunden")
    positionen = sorted(v.einsatz_position for v in einsaetze.values())
    for vorgang_id, position in zip(body.vorgang_ids, positionen):
        einsaetze[vorgang_id].einsatz_position = position
    await session.flush()
    return await auftrag_service.detail(session, auth, auftrag)


@router.get("/{auftrag_id}/anlagen", response_model=list[AuftragAnlageRead])
async def list_auftrag_anlagen(
    auftrag_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[AuftragAnlageRead]:
    """Alle Anlagen der Vorgaenge dieses Auftrags (Haupt und weitere), je Anlage mit den Vorgaengen, in denen
    sie haengt. Nur Vorgaenge, die der Nutzer sehen darf."""
    await auftrag_service.require_auftrag(session, auth, auftrag_id)
    bedingungen = [Vorgang.auftrag_id == auftrag_id, *await auftrag_service.einsatz_basis_bedingungen(session, auth)]
    klausel = await vorgang_scope_filter(session, auth)
    if klausel is not None:
        bedingungen.append(klausel)
    vorgaenge = (await session.execute(select(Vorgang).where(*bedingungen).order_by(Vorgang.vorgangsnummer))).scalars().all()
    je_anlage: dict[UUID, list[AuftragAnlageVorgang]] = {}
    anlagen: dict[UUID, Anlage] = {}
    for vorgang in vorgaenge:
        for anlage in await vorgang_anlagen_service.anlagen_des_vorgangs(session, vorgang):
            anlagen[anlage.id] = anlage
            je_anlage.setdefault(anlage.id, []).append(
                AuftragAnlageVorgang(id=vorgang.id, vorgangsnummer=vorgang.vorgangsnummer, titel=vorgang.titel)
            )
    return [
        AuftragAnlageRead(**AnlageRead.model_validate(a).model_dump(), vorgaenge=je_anlage[a.id])
        for a in sorted(anlagen.values(), key=lambda a: (a.bezeichnung, a.id))
    ]


@router.patch(
    "/{auftrag_id}",
    response_model=AuftragDetail,
    dependencies=[Depends(require_recht("vorgaenge", "bearbeiten"))],
)
async def update_auftrag(
    auftrag_id: UUID,
    body: AuftragUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> AuftragDetail:
    auftrag = await auftrag_service.require_auftrag(session, auth, auftrag_id)
    changes = body.model_dump(exclude_unset=True)
    if "ist_nachtrag" in changes and changes["ist_nachtrag"] is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="ist_nachtrag darf nicht null sein")
    if "kosten_plan" in changes:
        await projekt_service.require_budget_recht(session, auth)
    if changes.get("projekt_id") is not None and await session.get(Projekt, changes["projekt_id"]) is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Projekt nicht gefunden oder gehört nicht zum eigenen Mandanten",
        )
    if changes.get("kunde_id") is not None:
        await require_kunde_zugewiesen(session, auth, changes["kunde_id"])
        if await session.get(Kunde, changes["kunde_id"]) is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Kunde nicht gefunden oder gehört nicht zum eigenen Mandanten",
            )
    if changes.keys() & {"kunde_id", "standort_id", "ansprechpartner_id"}:
        kunde_neu = changes.get("kunde_id", auftrag.kunde_id)
        await _pruefe_leistungsort(
            session,
            kunde_neu,
            changes.get("standort_id", auftrag.standort_id),
            changes.get("ansprechpartner_id", auftrag.ansprechpartner_id),
        )
        if "kunde_id" in changes and kunde_neu != auftrag.kunde_id:
            await vor_ort_kontakt_service.kundenwechsel_pruefen(session, "auftrag_id", auftrag.id, kunde_neu)
    altes_projekt_id = auftrag.projekt_id
    for feld, wert in changes.items():
        setattr(auftrag, feld, wert)
    if changes.keys() & {"kunde_id", "rechnung_an_kunde_id"}:
        auftrag.rechnung_an_kunde_id = await leistungsort_service.rechnung_an_pruefen(
            session, auftrag.rechnung_an_kunde_id, auftrag.kunde_id
        )
    if "projekt_id" in changes and changes["projekt_id"] != altes_projekt_id:
        await vorgang_verknuepfung_service.vorgaenge_des_auftrags_mitziehen(
            session, auftrag, changes["projekt_id"], author_user_id=auth.user_id
        )
    await session.flush()
    if changes.get("status") == "offen":
        # Wieder geoeffnet (z. B. nach Storno): der Status folgt dann wieder den Einsaetzen.
        await session.execute(text("UPDATE auftraege SET status = auftrag_status_ableiten(id) WHERE id = :id"), {"id": auftrag.id})
    await session.refresh(auftrag)
    return await auftrag_service.detail(session, auth, auftrag)


@router.delete(
    "/{auftrag_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_recht("vorgaenge", "loeschen"))],
)
async def delete_auftrag(
    auftrag_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    await auftrag_service.require_auftrag(session, auth, auftrag_id)
    auftrag = await papierkorb_service.soft_delete(
        session, entity_typ="auftrag", entity_id=auftrag_id, actor_user_id=auth.user_id
    )
    if auftrag is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auftrag nicht gefunden")
