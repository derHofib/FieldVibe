"""Projektablage: Ordner, Dateien mit Staenden, Dateien aus den Auftraegen des Projekts.

Lesen: projekte.sehen (alles) oder -- fuer die Feld-App -- Mitarbeit im Projekt mit projekte.zeitplan_sehen
(dann nur Dateien mit sichtbar_feld). Schreiben: projekte.bearbeiten."""
from uuid import UUID

from fastapi import APIRouter, Depends, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_user, get_db, require_recht, require_roles
from app.models.auftrag import Auftrag
from app.models.projekt import Projekt
from app.models.projekt_akte import ProjektDatei, ProjektOrdner
from app.schemas.auftrag import AuftragDokument
from app.schemas.projekt_datei import (
    OrdnerCreate,
    ProjektDateienRead,
    ProjektDateiRead,
    ProjektDateiUpdate,
    ProjektDateiUrl,
)
from app.services import (
    auftrag_service,
    berechtigung_service,
    papierkorb_service,
    projekt_datei_service as svc,
    projekt_service,
    storage_service,
)
from app.services import zeitplan_antrag_service

router = APIRouter(
    prefix="/api/projekte/{projekt_id}",
    tags=["projekte"],
    dependencies=[Depends(require_roles("mandant_admin", "custom", "loesch_operativ"))],
)
_SCHREIBEN = [Depends(require_roles("mandant_admin", "custom")), Depends(require_recht("projekte", "bearbeiten"))]


async def _lese_zugang(session: AsyncSession, auth: AuthContext, projekt_id: UUID) -> tuple[Projekt, bool]:
    """(Projekt, nur_feld). Ohne projekte.sehen reicht Mitarbeit im Projekt, dann nur mit sichtbar_feld."""
    if await berechtigung_service.hat_recht(session, auth, "projekte", "sehen"):
        return await projekt_service.require_projekt(session, auth, projekt_id), False
    if await berechtigung_service.hat_recht(session, auth, "projekte", "zeitplan_sehen") and (
        await zeitplan_antrag_service.hat_mitarbeit(session, auth.user_id, projekt_id)
    ):
        projekt = await session.get(Projekt, projekt_id)
        if projekt is not None and projekt.geloescht_am is None:
            return projekt, True
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")


async def _datei(session: AsyncSession, projekt_id: UUID, datei_id: UUID, *, nur_feld: bool = False) -> ProjektDatei:
    datei = await session.get(ProjektDatei, datei_id)
    if datei is None or datei.projekt_id != projekt_id or datei.geloescht_am is not None or (nur_feld and not datei.sichtbar_feld):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Datei nicht gefunden")
    return datei


async def _auftrag_im_projekt(session: AsyncSession, auth: AuthContext, projekt: Projekt, auftrag_id: UUID) -> Auftrag:
    auftrag = await auftrag_service.require_auftrag(session, auth, auftrag_id)
    if auftrag.projekt_id != projekt.id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Der Auftrag gehört nicht zu diesem Projekt"
        )
    return auftrag


async def _sichtbare_auftraege(session: AsyncSession, auth: AuthContext, projekt_id: UUID) -> dict[UUID, Auftrag]:
    stmt = select(Auftrag).where(Auftrag.projekt_id == projekt_id, Auftrag.geloescht_am.is_(None))
    klausel = await auftrag_service.sichtbarkeits_klausel(session, auth)
    if klausel is not None:
        stmt = stmt.where(klausel)
    return {a.id: a for a in (await session.execute(stmt)).scalars()}


@router.get("/dateien", response_model=ProjektDateienRead)
async def list_dateien(
    projekt_id: UUID,
    ordner: str | None = Query(default=None),
    nur_aktuell: bool = Query(default=True),
    suche: str | None = Query(default=None),
    art: str | None = Query(default=None, description="bild, pdf, office oder sonstige"),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektDateienRead:
    projekt, nur_feld = await _lese_zugang(session, auth, projekt_id)
    if art is not None and art not in svc.ARTEN:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unbekannte Dateiart")
    return await svc.liste(
        session,
        projekt.id,
        ordner=ordner,
        nur_aktuell=nur_aktuell,
        suche=suche,
        art=art,
        nur_feld=nur_feld,
        sichtbare_auftraege=None if nur_feld else await _sichtbare_auftraege(session, auth, projekt.id),
    )


@router.get("/dateien/aus-auftraegen", response_model=list[AuftragDokument])
async def dateien_aus_auftraegen(
    projekt_id: UUID,
    auftrag_id: UUID | None = Query(default=None),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[AuftragDokument]:
    """Dokumente aller (oder eines) Auftrags des Projekts, je Quelle nach den Rechten des Nutzers."""
    projekt = await projekt_service.require_projekt(session, auth, projekt_id)
    auftraege = await _sichtbare_auftraege(session, auth, projekt.id)
    if auftrag_id is not None:
        if auftrag_id not in auftraege:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auftrag nicht gefunden")
        auftraege = {auftrag_id: auftraege[auftrag_id]}
    ergebnis: list[AuftragDokument] = []
    for auftrag in sorted(auftraege.values(), key=lambda a: a.auftragsnummer):
        for dok in await auftrag_service.dokumente(session, auth, auftrag, ohne_projektdateien=True):
            dok.auftragsnummer = auftrag.auftragsnummer
            ergebnis.append(dok)
    ergebnis.sort(key=lambda d: d.datum, reverse=True)
    return ergebnis


@router.post("/dateien", response_model=ProjektDateiRead, status_code=status.HTTP_201_CREATED, dependencies=_SCHREIBEN)
async def upload_datei(
    projekt_id: UUID,
    datei: UploadFile,
    ordner: str = Form(default=""),
    stand: str | None = Form(default=None),
    auftrag_id: UUID | None = Form(default=None),
    ersetzt_id: UUID | None = Form(default=None),
    sichtbar_feld: bool | None = Form(default=None),
    sichtbar_portal: bool | None = Form(default=None),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektDateiRead:
    projekt = await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    dateiname = (datei.filename or "datei").replace("\\", "/").rsplit("/", 1)[-1] or "datei"
    mime = svc.mime_pruefen(dateiname, datei.content_type)
    daten = await datei.read(svc.MAX_DATEI_BYTES + 1)
    if len(daten) > svc.MAX_DATEI_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Datei zu groß (max. 15 MB)")

    vorgaenger = None
    if ersetzt_id is not None:
        vorgaenger = await _datei(session, projekt_id, ersetzt_id)
        # Ein neuer Stand setzt den aktuellen fort; auf einen schon ersetzten zu verweisen gaebe eine Verzweigung.
        alle = await svc.alle_dateien(session, projekt_id)
        if any(d.vorgaenger_id == vorgaenger.id for d in alle):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Diese Datei hat schon einen neueren Stand")
        ziel_ordner, ziel_auftrag = vorgaenger.ordner, vorgaenger.auftrag_id
        feld, portal = vorgaenger.sichtbar_feld, vorgaenger.sichtbar_portal
    else:
        ziel_ordner = svc.ordner_normalisieren(ordner)
        ziel_auftrag = auftrag_id
        if ziel_auftrag is not None:
            await _auftrag_im_projekt(session, auth, projekt, ziel_auftrag)
        # Plaene sind fuer die Monteure gedacht: in dem Ordner standardmaessig fuer die Feld-App freigegeben.
        feld = sichtbar_feld if sichtbar_feld is not None else svc.ist_plaene_ordner(ziel_ordner)
        portal = bool(sichtbar_portal)

    key = storage_service.new_projekt_datei_key(auth.mandant_id, projekt.id, dateiname)
    await storage_service.upload_bytes(key, daten, mime)
    eintrag = ProjektDatei(
        mandant_id=auth.mandant_id,
        projekt_id=projekt.id,
        ordner=ziel_ordner,
        dateiname=dateiname,
        object_key=key,
        mime=mime,
        groesse=len(daten),
        stand=(stand or "").strip() or None,
        vorgaenger_id=vorgaenger.id if vorgaenger else None,
        auftrag_id=ziel_auftrag,
        sichtbar_feld=feld,
        sichtbar_portal=portal,
        hochgeladen_von=auth.user_id,
    )
    session.add(eintrag)
    await session.flush()
    await session.refresh(eintrag)
    alle = await svc.alle_dateien(session, projekt.id)
    return (await svc.lese_modelle(session, [eintrag], alle))[0]


@router.patch("/dateien/{datei_id}", response_model=ProjektDateiRead, dependencies=_SCHREIBEN)
async def update_datei(
    projekt_id: UUID,
    datei_id: UUID,
    body: ProjektDateiUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektDateiRead:
    projekt = await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    datei = await _datei(session, projekt_id, datei_id)
    changes = body.model_dump(exclude_unset=True)
    if changes.get("dateiname") is not None:
        name = changes["dateiname"].strip()
        if not name or "/" in name or "\\" in name:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Ungültiger Dateiname")
        svc.mime_pruefen(name, datei.mime)
        datei.dateiname = name
    if "stand" in changes:
        datei.stand = (changes["stand"] or "").strip() or None
    # Ordner, Auftragsbezug und Sichtbarkeit gelten fuer die ganze Kette der Staende.
    gemeinsam: dict = {}
    if changes.get("ordner") is not None:
        gemeinsam["ordner"] = svc.ordner_normalisieren(changes["ordner"])
    if "auftrag_id" in changes:
        if changes["auftrag_id"] is not None:
            await _auftrag_im_projekt(session, auth, projekt, changes["auftrag_id"])
        gemeinsam["auftrag_id"] = changes["auftrag_id"]
    for feld in ("sichtbar_feld", "sichtbar_portal"):
        if changes.get(feld) is not None:
            gemeinsam[feld] = changes[feld]
    if gemeinsam:
        ids = await svc.kette_ids(session, datei)
        for d in (await session.execute(select(ProjektDatei).where(ProjektDatei.id.in_(ids)))).scalars():
            for k, v in gemeinsam.items():
                setattr(d, k, v)
    await session.flush()
    await session.refresh(datei)
    alle = await svc.alle_dateien(session, projekt_id)
    return (await svc.lese_modelle(session, [datei], alle))[0]


@router.delete("/dateien/{datei_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=_SCHREIBEN)
async def delete_datei(
    projekt_id: UUID,
    datei_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    datei = await _datei(session, projekt_id, datei_id)
    await papierkorb_service.soft_delete(
        session, entity_typ="projekt_datei", entity_id=datei.id, actor_user_id=auth.user_id
    )


@router.get("/dateien/{datei_id}/url", response_model=ProjektDateiUrl)
async def get_datei_url(
    projekt_id: UUID,
    datei_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ProjektDateiUrl:
    _, nur_feld = await _lese_zugang(session, auth, projekt_id)
    datei = await _datei(session, projekt_id, datei_id, nur_feld=nur_feld)
    return ProjektDateiUrl(
        url=storage_service.presigned_get_url(datei.object_key, dateiname=datei.dateiname),
        vorschau_url=storage_service.presigned_get_url(datei.object_key) if svc.kann_vorschau(datei) else None,
    )


@router.get("/dateien/{datei_id}/staende", response_model=list[ProjektDateiRead])
async def get_staende(
    projekt_id: UUID,
    datei_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[ProjektDateiRead]:
    _, nur_feld = await _lese_zugang(session, auth, projekt_id)
    datei = await _datei(session, projekt_id, datei_id, nur_feld=nur_feld)
    alle = await svc.alle_dateien(session, projekt_id)
    aeltere = svc.vorgaenger_kette(datei, {d.id: d for d in alle})
    if nur_feld:
        aeltere = [d for d in aeltere if d.sichtbar_feld]
    return await svc.lese_modelle(session, aeltere, alle)


@router.post("/ordner", status_code=status.HTTP_201_CREATED, dependencies=_SCHREIBEN)
async def create_ordner(
    projekt_id: UUID,
    body: OrdnerCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict:
    await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    pfad = svc.ordner_normalisieren(body.pfad)
    if not pfad:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Ordnername fehlt")
    if await session.scalar(select(ProjektOrdner.id).where(ProjektOrdner.projekt_id == projekt_id, ProjektOrdner.pfad == pfad)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ordner existiert schon")
    session.add(ProjektOrdner(mandant_id=auth.mandant_id, projekt_id=projekt_id, pfad=pfad))
    await session.flush()
    return {"pfad": pfad}


@router.delete("/ordner", status_code=status.HTTP_204_NO_CONTENT, dependencies=_SCHREIBEN)
async def delete_ordner(
    projekt_id: UUID,
    pfad: str = Query(...),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    """Nur leere Ordner (ohne Dateien und Unterordner)."""
    await projekt_service.require_projekt(session, auth, projekt_id, "bearbeiten")
    pfad = svc.ordner_normalisieren(pfad)
    eintrag = await session.scalar(
        select(ProjektOrdner).where(ProjektOrdner.projekt_id == projekt_id, ProjektOrdner.pfad == pfad)
    )
    if eintrag is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ordner nicht gefunden")
    unterhalb = pfad + "/"
    dateien = await svc.alle_dateien(session, projekt_id)
    if any(d.ordner == pfad or d.ordner.startswith(unterhalb) for d in dateien):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Der Ordner enthält noch Dateien")
    unterordner = (
        await session.execute(select(ProjektOrdner.pfad).where(ProjektOrdner.projekt_id == projekt_id))
    ).scalars()
    if any(o.startswith(unterhalb) for o in unterordner):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Der Ordner enthält noch Unterordner")
    await session.delete(eintrag)
    await session.flush()
