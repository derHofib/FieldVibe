from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_current_user, get_db, require_roles
from app.core.config import get_settings
from app.models.mandant import Mandant
from app.services.audit_service import log_action, log_aenderung
from app.schemas.mandant_einstellungen import (
    MandantEinstellungenRead,
    MandantEinstellungenUpdate,
    MandantLogoUrl,
)
from app.services import storage_service

router = APIRouter(
    prefix="/api/mandant/einstellungen",
    tags=["mandant-einstellungen"],
    dependencies=[Depends(require_roles("mandant_admin"))],
)

_LOGO_MAX_BYTES = 3 * 1024 * 1024

# Schluessel in Mandant.firmendaten, deren Aenderung steuerlich relevant ist
# (Rechnungsangaben, Konten/DATEV, E-Rechnung-Modus) und deshalb mit Vorher/
# Nachher ins Protokoll geht.
STEUERRELEVANTE_FIRMENDATEN = (
    "steuernummer",
    "ust_idnr",
    "ist_kleinunternehmer",
    "buchhaltung",
    "e_rechnung_modus",
    "e_rechnung_aktiv",
)


def _to_read_model(mandant: Mandant) -> MandantEinstellungenRead:
    settings = get_settings()
    return MandantEinstellungenRead(
        scheduler_stunde_utc=mandant.scheduler_stunde_utc,
        effektive_scheduler_stunde_utc=(
            mandant.scheduler_stunde_utc
            if mandant.scheduler_stunde_utc is not None
            else settings.scheduler_default_stunde_utc
        ),
        wiedervorlage_standard_tage=mandant.wiedervorlage_standard_tage,
        effektive_wiedervorlage_standard_tage=(
            mandant.wiedervorlage_standard_tage
            if mandant.wiedervorlage_standard_tage is not None
            else settings.wiedervorlage_default_tage
        ),
        firmendaten=mandant.firmendaten,
        logo_object_key=mandant.logo_object_key,
        standard_lohn_gemeinkosten_prozent=mandant.standard_lohn_gemeinkosten_prozent,
        standard_gewinn_wagnis_prozent=mandant.standard_gewinn_wagnis_prozent,
        km_satz_netto=mandant.km_satz_netto,
        fahrzeit_satz_netto=mandant.fahrzeit_satz_netto,
        fahrzeit_abrechnung=mandant.fahrzeit_abrechnung,
        bundesland=mandant.bundesland,
        vor_ort_kontakte_anonymisieren_monate=mandant.vor_ort_kontakte_anonymisieren_monate,
        kostensatz_stunde=mandant.kostensatz_stunde,
    )


@router.get("", response_model=MandantEinstellungenRead)
async def get_einstellungen(
    auth: AuthContext = Depends(get_current_user), session: AsyncSession = Depends(get_db)
) -> MandantEinstellungenRead:
    mandant = await session.get(Mandant, auth.mandant_id)
    return _to_read_model(mandant)


@router.patch("", response_model=MandantEinstellungenRead)
async def update_einstellungen(
    body: MandantEinstellungenUpdate,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> MandantEinstellungenRead:
    mandant = await session.get(Mandant, auth.mandant_id)
    # exclude_unset statt blindem Ueberschreiben: seit firmendaten dazugekommen
    # ist, wuerde ein Aufruf, der nur firmendaten aendern will, sonst
    # scheduler_stunde_utc unbeabsichtigt auf den globalen Default
    # zuruecksetzen (fehlt das Feld im Request, waere body.scheduler_stunde_utc
    # sonst still auf seinen Pydantic-Default None gefallen).
    updates = body.model_dump(exclude_unset=True)
    if "scheduler_stunde_utc" in updates:
        mandant.scheduler_stunde_utc = updates["scheduler_stunde_utc"]
    if "wiedervorlage_standard_tage" in updates:
        mandant.wiedervorlage_standard_tage = updates["wiedervorlage_standard_tage"]
    if updates.get("firmendaten") is not None:
        # Mergen statt Ersetzen: mehrere unabhaengige Formulare (Firmenprofil,
        # Mahnwesen-Auto-Versand, ...) speichern jeweils nur ihren eigenen
        # Ausschnitt -- ein blindes Ueberschreiben wuerde sonst die zuletzt
        # gespeicherten Felder der anderen Formulare verwerfen.
        pflicht_vorher = (mandant.firmendaten or {}).get("mfa_pflicht") is True
        firmendaten_vorher = dict(mandant.firmendaten or {})
        mandant.firmendaten = {**(mandant.firmendaten or {}), **updates["firmendaten"]}
        geaendert = [
            k for k in STEUERRELEVANTE_FIRMENDATEN if firmendaten_vorher.get(k) != mandant.firmendaten.get(k)
        ]
        if geaendert:
            await log_aenderung(
                session,
                aktion="steuerdaten_geaendert",
                mandant_id=mandant.id,
                actor_user_id=auth.user_id,
                entity_type="mandant",
                entity_id=mandant.id,
                vorher={k: firmendaten_vorher.get(k) for k in geaendert},
                nachher={k: mandant.firmendaten.get(k) for k in geaendert},
            )
        pflicht_nachher = mandant.firmendaten.get("mfa_pflicht") is True
        if pflicht_vorher != pflicht_nachher:
            await log_action(
                session,
                aktion="mfa_pflicht_geaendert",
                mandant_id=mandant.id,
                actor_user_id=auth.user_id,
                entity_type="mandant",
                entity_id=mandant.id,
                payload={"mfa_pflicht": pflicht_nachher},
            )
    if updates.get("standard_lohn_gemeinkosten_prozent") is not None:
        mandant.standard_lohn_gemeinkosten_prozent = updates["standard_lohn_gemeinkosten_prozent"]
    if updates.get("standard_gewinn_wagnis_prozent") is not None:
        mandant.standard_gewinn_wagnis_prozent = updates["standard_gewinn_wagnis_prozent"]
    if "km_satz_netto" in updates:
        mandant.km_satz_netto = updates["km_satz_netto"]
    if "fahrzeit_satz_netto" in updates:
        mandant.fahrzeit_satz_netto = updates["fahrzeit_satz_netto"]
    if "kostensatz_stunde" in updates:
        mandant.kostensatz_stunde = updates["kostensatz_stunde"]
    if updates.get("fahrzeit_abrechnung") is not None:
        mandant.fahrzeit_abrechnung = updates["fahrzeit_abrechnung"]
    if "bundesland" in updates:
        mandant.bundesland = updates["bundesland"]
    if updates.get("vor_ort_kontakte_anonymisieren_monate") is not None:
        mandant.vor_ort_kontakte_anonymisieren_monate = updates["vor_ort_kontakte_anonymisieren_monate"]
    await session.flush()
    await session.refresh(mandant)
    return _to_read_model(mandant)


@router.post("/logo", response_model=MandantEinstellungenRead)
async def upload_mandant_logo(
    file: UploadFile,
    auth: AuthContext = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> MandantEinstellungenRead:
    mandant = await session.get(Mandant, auth.mandant_id)
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Nur Bilddateien werden unterstützt"
        )

    data = await file.read()
    if len(data) > _LOGO_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Datei zu groß (max. 3 MB)"
        )

    alter_key = mandant.logo_object_key
    key = storage_service.new_mandant_logo_key(mandant.id, file.filename or "logo.png")
    await storage_service.upload_bytes(key, data, file.content_type)
    mandant.logo_object_key = key
    await session.flush()
    await session.refresh(mandant)

    if alter_key is not None:
        await storage_service.delete_object(alter_key)
    return _to_read_model(mandant)


@router.delete("/logo", response_model=MandantEinstellungenRead)
async def remove_mandant_logo(
    auth: AuthContext = Depends(get_current_user), session: AsyncSession = Depends(get_db)
) -> MandantEinstellungenRead:
    mandant = await session.get(Mandant, auth.mandant_id)
    alter_key = mandant.logo_object_key
    mandant.logo_object_key = None
    await session.flush()
    await session.refresh(mandant)

    if alter_key is not None:
        await storage_service.delete_object(alter_key)
    return _to_read_model(mandant)


@router.get("/logo-url", response_model=MandantLogoUrl)
async def get_mandant_logo_url(
    auth: AuthContext = Depends(get_current_user), session: AsyncSession = Depends(get_db)
) -> MandantLogoUrl:
    mandant = await session.get(Mandant, auth.mandant_id)
    if mandant.logo_object_key is None:
        return MandantLogoUrl(url=None)
    return MandantLogoUrl(url=storage_service.presigned_get_url(mandant.logo_object_key))
