"""Bautagebuch und Behinderungsanzeigen je Projekt.

Lesen: projekte.sehen (mit Projekt-Scope) oder Mitarbeit im Projekt (Feld-App). Die Feld-Aktionen "heute/foto",
"heute/notiz" und das Melden einer Behinderung genuegen ebenfalls mit Mitarbeit; alles andere braucht
projekte.bearbeiten, Abschluss und Unterschrift das Zusatzrecht projekte.bautagebuch_abschliessen."""
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, Form, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_user, get_db, require_recht, require_roles
from app.core.zeit import in_lokal
from app.models.mandant import Mandant
from app.models.projekt import Projekt, ProjektAufgabe
from app.models.projekt_akte import ProjektDatei
from app.models.projekt_team import BautagebuchBehinderung, BautagebuchEintrag
from app.models.user import User
from app.schemas.bautagebuch import (
    BautagebuchCreate,
    BautagebuchListeEintrag,
    BautagebuchRead,
    BautagebuchUpdate,
    BehinderungCreate,
    BehinderungRead,
    BehinderungUpdate,
    HeuteNotiz,
    NachtragCreate,
    UnterschriftCreate,
)
from app.services import (
    berechtigung_service,
    bautagebuch_service as svc,
    pdf_service,
    projekt_service,
    storage_service,
)
from app.services.rechnung_service import logo_bytes_laden

router = APIRouter(
    prefix="/api/projekte/{projekt_id}",
    tags=["bautagebuch"],
    dependencies=[Depends(require_roles("mandant_admin", "custom", "loesch_operativ"))],
)
_ABSCHLIESSEN = [Depends(require_recht("projekte", "bautagebuch_abschliessen"))]
_MAX_FOTO_BYTES = 15 * 1024 * 1024


async def _zugang(
    session: AsyncSession, auth: AuthContext, projekt_id: UUID, aktion: str, *, feld: bool = False
) -> Projekt:
    """Projekt mit Scope-Pruefung; feld=True laesst zusaetzlich Mitarbeit im Projekt (zeitplan_sehen) genuegen."""
    if await berechtigung_service.hat_recht(session, auth, "projekte", aktion):
        return await projekt_service.require_projekt(session, auth, projekt_id, aktion)
    if feld and await berechtigung_service.hat_recht(session, auth, "projekte", "zeitplan_sehen"):
        if await projekt_service.hat_feld_zugang(session, auth, projekt_id):
            projekt = await session.get(Projekt, projekt_id)
            if projekt is not None and projekt.geloescht_am is None:
                return projekt
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Keine Berechtigung für diese Aktion")


def _heute() -> date:
    return in_lokal(datetime.now(UTC)).date()


async def _pdf_antwort(
    session: AsyncSession, auth: AuthContext, projekt: Projekt, eintraege: list[BautagebuchRead], dateiname: str
) -> Response:
    mandant = await session.get(Mandant, auth.mandant_id)
    pdf_bytes = pdf_service.generate_bautagebuch_pdf(
        mandant, projekt.projektnummer, projekt.name, eintraege, logo_bytes=await logo_bytes_laden(mandant)
    )
    return Response(
        content=pdf_bytes, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{dateiname}"'}
    )


# --- Eintraege ---------------------------------------------------------------------------------------------------


@router.get("/bautagebuch", response_model=list[BautagebuchListeEintrag])
async def list_eintraege(
    projekt_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[BautagebuchListeEintrag]:
    await _zugang(session, auth, projekt_id, "sehen", feld=True)
    return await svc.liste(session, projekt_id)


@router.post("/bautagebuch", response_model=BautagebuchRead, status_code=status.HTTP_201_CREATED)
async def create_eintrag(
    projekt_id: UUID,
    body: BautagebuchCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchRead:
    projekt = await _zugang(session, auth, projekt_id, "bearbeiten")
    eintrag = await svc.eintrag_anlegen(session, auth, projekt, body.datum)
    return await svc.lese_modell(session, eintrag)


@router.get("/bautagebuch/pdf")
async def pdf_zeitraum(
    projekt_id: UUID,
    von: date | None = Query(default=None),
    bis: date | None = Query(default=None),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> Response:
    projekt = await _zugang(session, auth, projekt_id, "sehen")
    if von is not None and bis is not None and bis < von:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="'bis' darf nicht vor 'von' liegen")
    kurz = await svc.liste(session, projekt_id, von=von, bis=bis)
    eintraege = []
    for k in sorted(kurz, key=lambda k: k.datum):
        eintraege.append(await svc.lese_modell(session, await svc.eintrag_laden(session, projekt_id, k.id)))
    return await _pdf_antwort(session, auth, projekt, eintraege, f"bautagebuch-{projekt.projektnummer}.pdf")


_MAX_TAGE_ZURUECK = 7


def _stichtag(datum: date | None) -> date:
    """Aufnahmetag einer Feld-Erfassung: leer = heute; nachgereichte Outbox-Eintraege hoechstens 7 Tage alt."""
    heute = _heute()
    if datum is None:
        return heute
    if datum > heute or datum < heute - timedelta(days=_MAX_TAGE_ZURUECK):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Das Datum darf höchstens {_MAX_TAGE_ZURUECK} Tage zurückliegen und nicht in der Zukunft liegen",
        )
    return datum


async def _eintrag_am(session: AsyncSession, auth: AuthContext, projekt: Projekt, tag: date):
    """Eintrag des Tages; wird bei Bedarf angelegt (vorbefuellt). Ein abgeschlossener ist nicht mehr ergaenzbar."""
    eintrag = await session.scalar(
        select(BautagebuchEintrag).where(BautagebuchEintrag.projekt_id == projekt.id, BautagebuchEintrag.datum == tag)
    )
    if eintrag is None:
        eintrag = await svc.eintrag_anlegen(session, auth, projekt, tag)
    svc.require_entwurf(eintrag)
    return eintrag


@router.post("/bautagebuch/heute/foto", response_model=BautagebuchRead, status_code=status.HTTP_201_CREATED)
async def heute_foto(
    projekt_id: UUID,
    datei: UploadFile,
    response: Response,
    datum: date | None = Form(default=None),
    client_uuid: UUID | None = Form(default=None),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchRead:
    projekt = await _zugang(session, auth, projekt_id, "bearbeiten", feld=True)
    tag = _stichtag(datum)
    if client_uuid is not None:
        vorhanden = await session.scalar(
            select(ProjektDatei.id).where(ProjektDatei.projekt_id == projekt.id, ProjektDatei.client_uuid == client_uuid)
        )
        if vorhanden is not None:
            eintrag = await session.scalar(
                select(BautagebuchEintrag).where(
                    BautagebuchEintrag.projekt_id == projekt.id,
                    BautagebuchEintrag.foto_refs.contains([{"quelle": "projekt_datei", "id": str(vorhanden)}]),
                )
            )
            if eintrag is not None:
                response.status_code = status.HTTP_200_OK
                return await svc.lese_modell(session, eintrag)
    if not datei.content_type or not datei.content_type.startswith("image/") or datei.content_type == "image/svg+xml":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nur Bilddateien werden unterstützt")
    daten = await datei.read(_MAX_FOTO_BYTES + 1)
    if len(daten) > _MAX_FOTO_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Datei zu groß (max. 15 MB)")
    eintrag = await _eintrag_am(session, auth, projekt, tag)
    dateiname = (datei.filename or "foto.jpg").replace("\\", "/").rsplit("/", 1)[-1] or "foto.jpg"
    key = storage_service.new_projekt_datei_key(auth.mandant_id, projekt.id, dateiname)
    await storage_service.upload_bytes(key, daten, datei.content_type)
    projekt_datei = ProjektDatei(
        mandant_id=auth.mandant_id, projekt_id=projekt.id, ordner=svc.FOTO_ORDNER, dateiname=dateiname, object_key=key,
        mime=datei.content_type, groesse=len(daten), hochgeladen_von=auth.user_id, client_uuid=client_uuid,
    )
    session.add(projekt_datei)
    await session.flush()
    eintrag.foto_refs = [*eintrag.foto_refs, {"quelle": "projekt_datei", "id": str(projekt_datei.id)}]
    await session.flush()
    await session.refresh(eintrag)
    return await svc.lese_modell(session, eintrag)


@router.post("/bautagebuch/heute/notiz", response_model=BautagebuchRead)
async def heute_notiz(
    projekt_id: UUID,
    body: HeuteNotiz,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchRead:
    projekt = await _zugang(session, auth, projekt_id, "bearbeiten", feld=True)
    tag = _stichtag(body.datum)
    if body.client_uuid is not None:
        vorhanden = await session.scalar(
            select(BautagebuchEintrag).where(
                BautagebuchEintrag.projekt_id == projekt.id,
                BautagebuchEintrag.notiz_client_uuids.contains([str(body.client_uuid)]),
            )
        )
        if vorhanden is not None:
            return await svc.lese_modell(session, vorhanden)
    eintrag = await _eintrag_am(session, auth, projekt, tag)
    if body.client_uuid is not None:
        eintrag.notiz_client_uuids = [*eintrag.notiz_client_uuids, str(body.client_uuid)]
    if body.art == "anordnung":
        eintrag.anordnungen = f"{eintrag.anordnungen}\n{body.text}" if eintrag.anordnungen else body.text
    else:
        person = body.person or await session.scalar(select(User.name).where(User.id == auth.user_id))
        eintrag.leistungen = [*eintrag.leistungen, {"text": body.text, "person": person}]
    await session.flush()
    await session.refresh(eintrag)
    return await svc.lese_modell(session, eintrag)


@router.get("/bautagebuch/{eintrag_id}", response_model=BautagebuchRead)
async def get_eintrag(
    projekt_id: UUID,
    eintrag_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchRead:
    await _zugang(session, auth, projekt_id, "sehen", feld=True)
    return await svc.lese_modell(session, await svc.eintrag_laden(session, projekt_id, eintrag_id))


@router.patch("/bautagebuch/{eintrag_id}", response_model=BautagebuchRead)
async def update_eintrag(
    projekt_id: UUID,
    eintrag_id: UUID,
    body: BautagebuchUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchRead:
    await _zugang(session, auth, projekt_id, "bearbeiten")
    eintrag = await svc.eintrag_laden(session, projekt_id, eintrag_id)
    svc.require_entwurf(eintrag)
    aenderungen = body.model_dump(exclude_unset=True, mode="json")
    if aenderungen.get("wetter") is not None:
        # exclude_unset laesst den Default weg; von Hand gesetztes Wetter wird als solches gekennzeichnet.
        aenderungen["wetter"].setdefault("quelle", "hand")
    if "foto_refs" in aenderungen:
        await svc.foto_refs_pruefen(session, projekt_id, aenderungen["foto_refs"] or [])
    for feld, wert in aenderungen.items():
        if feld in ("personal", "leistungen", "foto_refs") and wert is None:
            wert = []
        if feld in ("beginn", "ende") and wert is not None:
            wert = datetime.strptime(wert, "%H:%M:%S" if wert.count(":") == 2 else "%H:%M").time()
        setattr(eintrag, feld, wert)
    await session.flush()
    await session.refresh(eintrag)
    return await svc.lese_modell(session, eintrag)


@router.delete("/bautagebuch/{eintrag_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_eintrag(
    projekt_id: UUID,
    eintrag_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    """Nur Entwuerfe: ein abgeschlossener Eintrag ist Nachweis und bleibt (Nachtraege statt Loeschen)."""
    await _zugang(session, auth, projekt_id, "bearbeiten")
    eintrag = await svc.eintrag_laden(session, projekt_id, eintrag_id)
    svc.require_entwurf(eintrag)
    await session.delete(eintrag)
    await session.flush()


@router.post("/bautagebuch/{eintrag_id}/vorbefuellen", response_model=BautagebuchRead)
async def vorbefuellen(
    projekt_id: UUID,
    eintrag_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchRead:
    projekt = await _zugang(session, auth, projekt_id, "bearbeiten")
    eintrag = await svc.eintrag_laden(session, projekt_id, eintrag_id)
    svc.require_entwurf(eintrag)
    return await svc.lese_modell(session, await svc.erneut_vorbefuellen(session, projekt, eintrag))


@router.post("/bautagebuch/{eintrag_id}/abschliessen", response_model=BautagebuchRead, dependencies=_ABSCHLIESSEN)
async def abschliessen(
    projekt_id: UUID,
    eintrag_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchRead:
    await _zugang(session, auth, projekt_id, "sehen")
    eintrag = await svc.eintrag_laden(session, projekt_id, eintrag_id)
    svc.abschliessen(eintrag, auth)
    await session.flush()
    await session.refresh(eintrag)
    return await svc.lese_modell(session, eintrag)


@router.post("/bautagebuch/{eintrag_id}/nachtrag", response_model=BautagebuchRead)
async def nachtrag(
    projekt_id: UUID,
    eintrag_id: UUID,
    body: NachtragCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchRead:
    await _zugang(session, auth, projekt_id, "bearbeiten")
    eintrag = await svc.eintrag_laden(session, projekt_id, eintrag_id)
    if eintrag.status != "abgeschlossen":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Nachträge gibt es nur bei abgeschlossenen Einträgen"
        )
    von = await session.scalar(select(User.name).where(User.id == auth.user_id))
    eintrag.nachtraege = [*eintrag.nachtraege, {"text": body.text, "von": von, "am": datetime.now(UTC).isoformat()}]
    await session.flush()
    await session.refresh(eintrag)
    return await svc.lese_modell(session, eintrag)


@router.post("/bautagebuch/{eintrag_id}/unterschrift", response_model=BautagebuchRead, dependencies=_ABSCHLIESSEN)
async def unterschrift(
    projekt_id: UUID,
    eintrag_id: UUID,
    body: UnterschriftCreate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchRead:
    await _zugang(session, auth, projekt_id, "sehen")
    eintrag = await svc.eintrag_laden(session, projekt_id, eintrag_id)
    if eintrag.status == "abgeschlossen" and eintrag.unterschrift is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Der Eintrag ist bereits unterschrieben")
    eintrag.unterschrift = {"name": body.name, "bild_base64": body.bild_base64, "am": datetime.now(UTC).isoformat()}
    await session.flush()
    await session.refresh(eintrag)
    return await svc.lese_modell(session, eintrag)


@router.get("/bautagebuch/{eintrag_id}/pdf")
async def pdf_eintrag(
    projekt_id: UUID,
    eintrag_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> Response:
    projekt = await _zugang(session, auth, projekt_id, "sehen")
    eintrag = await svc.eintrag_laden(session, projekt_id, eintrag_id)
    lese = await svc.lese_modell(session, eintrag)
    return await _pdf_antwort(session, auth, projekt, [lese], f"bautagebuch-{projekt.projektnummer}-{eintrag.nummer}.pdf")


# --- Behinderungen -----------------------------------------------------------------------------------------------


async def _behinderung(session: AsyncSession, projekt_id: UUID, behinderung_id: UUID) -> BautagebuchBehinderung:
    b = await session.get(BautagebuchBehinderung, behinderung_id)
    if b is None or b.projekt_id != projekt_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Behinderung nicht gefunden")
    return b


async def _aufgabe_im_projekt(session: AsyncSession, projekt_id: UUID, aufgabe_id: UUID | None) -> None:
    if aufgabe_id is None:
        return
    if await session.scalar(
        select(ProjektAufgabe.id).where(ProjektAufgabe.id == aufgabe_id, ProjektAufgabe.projekt_id == projekt_id)
    ) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Die Aufgabe gehört nicht zu diesem Projekt")


@router.get("/behinderungen", response_model=list[BehinderungRead])
async def list_behinderungen(
    projekt_id: UUID,
    offen: bool | None = Query(default=None),
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[BautagebuchBehinderung]:
    await _zugang(session, auth, projekt_id, "sehen", feld=True)
    stmt = select(BautagebuchBehinderung).where(BautagebuchBehinderung.projekt_id == projekt_id)
    if offen is True:
        stmt = stmt.where(BautagebuchBehinderung.ende.is_(None))
    elif offen is False:
        stmt = stmt.where(BautagebuchBehinderung.ende.is_not(None))
    return list((await session.execute(stmt.order_by(BautagebuchBehinderung.beginn.desc()))).scalars().all())


@router.post("/behinderungen", response_model=BehinderungRead, status_code=status.HTTP_201_CREATED)
async def create_behinderung(
    projekt_id: UUID,
    body: BehinderungCreate,
    response: Response,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchBehinderung:
    await _zugang(session, auth, projekt_id, "bearbeiten", feld=True)
    if body.ende is not None and body.ende < body.beginn:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Das Ende liegt vor dem Beginn")
    if body.client_uuid is not None:
        vorhanden = await session.scalar(
            select(BautagebuchBehinderung).where(
                BautagebuchBehinderung.projekt_id == projekt_id, BautagebuchBehinderung.client_uuid == body.client_uuid
            )
        )
        if vorhanden is not None:
            response.status_code = status.HTTP_200_OK
            return vorhanden
    await _aufgabe_im_projekt(session, projekt_id, body.aufgabe_id)
    b = BautagebuchBehinderung(mandant_id=auth.mandant_id, projekt_id=projekt_id, erstellt_von=auth.user_id, **body.model_dump())
    session.add(b)
    await session.flush()
    await session.refresh(b)
    return b


@router.patch("/behinderungen/{behinderung_id}", response_model=BehinderungRead)
async def update_behinderung(
    projekt_id: UUID,
    behinderung_id: UUID,
    body: BehinderungUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BautagebuchBehinderung:
    await _zugang(session, auth, projekt_id, "bearbeiten")
    b = await _behinderung(session, projekt_id, behinderung_id)
    aenderungen = body.model_dump(exclude_unset=True)
    if "ursache" in aenderungen and aenderungen["ursache"] is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Die Ursache darf nicht leer sein")
    if aenderungen.get("beginn", "x") is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Der Beginn darf nicht leer sein")
    await _aufgabe_im_projekt(session, projekt_id, aenderungen.get("aufgabe_id"))
    for feld, wert in aenderungen.items():
        setattr(b, feld, wert)
    if b.ende is not None and b.ende < b.beginn:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Das Ende liegt vor dem Beginn")
    await session.flush()
    await session.refresh(b)
    return b


@router.delete("/behinderungen/{behinderung_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_behinderung(
    projekt_id: UUID,
    behinderung_id: UUID,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    await _zugang(session, auth, projekt_id, "bearbeiten")
    await session.delete(await _behinderung(session, projekt_id, behinderung_id))
    await session.flush()
