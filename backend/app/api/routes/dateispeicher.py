"""Externer Dateispeicher (S3) einstellen, pruefen und Dateien umziehen -- nur super_admin, gilt fuer
die ganze Installation. Der Umzug selbst laeuft im Worker (app/services/speicher_umzug_service.py);
die Routen legen ihn nur an und steuern ihn. Vertrag: docs/phases bzw. das Frontend-Gegenstueck
frontend/src/types (DateispeicherStatus)."""
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.deps import AuthContext, get_db, require_roles
from app.core.config import get_settings
from app.core.security import encrypt_secret
from app.models.plattform_integration import PlattformIntegration
from app.models.speicher_umzug import SPEICHER_UMZUG_OFFEN, SpeicherUmzug
from app.schemas.dateispeicher import (
    DateispeicherKonfig,
    DateispeicherKonfigEingabe,
    DateispeicherStatus,
    LokalLoeschen,
    Umzug,
    UmzugStarten,
)
from app.services import dateispeicher_service, storage_service
from app.services.audit_service import log_action
from app.services.dateispeicher_pruefung import pruefe_ziel
from app.services.dateispeicher_vorlagen import VORLAGEN

router = APIRouter(
    prefix="/api/plattform/dateispeicher",
    tags=["plattform"],
)
_super_admin = Depends(require_roles("super_admin"))

LOKAL_LOESCHBAR_NACH_TAGEN = 14
# "kopiert" gilt als laufend: der Umzug wartet dann auf "Umschalten" oder "Abbrechen"; eine zweite
# Einstellung oder ein zweiter Umzug daneben wuerde ihn unterlaufen.
_LAUFEND = (*SPEICHER_UMZUG_OFFEN, "kopiert")


def _konflikt(text: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=text)


def _nur_env_sperre() -> None:
    if get_settings().speicher_nur_env:
        raise _konflikt(
            "Der Dateispeicher ist per SPEICHER_NUR_ENV=1 in der .env festgelegt; die Einstellung hier wird ignoriert."
        )


async def _letzter_umzug(session: AsyncSession) -> SpeicherUmzug | None:
    return (
        await session.execute(select(SpeicherUmzug).order_by(SpeicherUmzug.gestartet_am.desc()).limit(1))
    ).scalar_one_or_none()


async def _laufender_umzug(session: AsyncSession) -> SpeicherUmzug | None:
    return (
        await session.execute(
            select(SpeicherUmzug).where(SpeicherUmzug.phase.in_(_LAUFEND)).order_by(SpeicherUmzug.gestartet_am.desc()).limit(1)
        )
    ).scalars().first()


def _zeit(wert: str | None) -> datetime | None:
    return datetime.fromisoformat(wert) if wert else None


async def _status(session: AsyncSession) -> DateispeicherStatus:
    zeile = await dateispeicher_service.zeile_holen(session)
    config = zeile.config if zeile is not None else {}
    zustand = dateispeicher_service.zustand_aus(config)
    nur_env = get_settings().speicher_nur_env
    aktiv = "extern" if (zustand["aktiv"] == "extern" and not nur_env) else "lokal"
    konfig = None
    if zeile is not None and config.get("endpoint_url"):
        konfig = DateispeicherKonfig(
            vorlage=config.get("vorlage", "sonstiger"),
            endpoint_url=config["endpoint_url"],
            public_url_base=config.get("public_url_base") or config["endpoint_url"],
            region=config.get("region", ""),
            bucket=config.get("bucket", ""),
            access_key=config.get("access_key", ""),
            hat_secret=zeile.secret_ref is not None,
            addressing_style=config.get("addressing_style", "path"),
            verschluesselung=config.get("verschluesselung", "aes256"),
            rechnungen_sperre=config.get("rechnungen_sperre", "off"),
        )
    umgeschaltet = _zeit(zustand["umgeschaltet_am"])
    umzug = await _letzter_umzug(session)
    return DateispeicherStatus(
        aktiv=aktiv,
        nur_env=nur_env,
        konfig=konfig,
        pruefung=zustand["pruefung"],
        umzug=Umzug.model_validate(umzug) if umzug is not None else None,
        umgeschaltet_am=umgeschaltet,
        lokal_loeschbar_ab=(
            umgeschaltet + timedelta(days=LOKAL_LOESCHBAR_NACH_TAGEN) if aktiv == "extern" and umgeschaltet else None
        ),
        lokal_geloescht_am=_zeit(zustand["lokal_geloescht_am"]),
        uploads_gesperrt=bool(zustand["uploads_gesperrt"]),
        vorlagen=VORLAGEN,
    )


def _url_pruefen(wert: str, feld: str) -> str:
    wert = wert.strip().rstrip("/")
    teile = urlparse(wert)
    if teile.scheme not in ("http", "https") or not teile.netloc or teile.path or teile.query:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{feld} muss eine Adresse wie https://s3.beispiel.de sein (ohne Pfad).",
        )
    return wert


@router.get("", response_model=DateispeicherStatus, dependencies=[_super_admin])
async def dateispeicher_status(session: AsyncSession = Depends(get_db)) -> DateispeicherStatus:
    return await _status(session)


@router.put("/konfig", response_model=DateispeicherStatus)
async def konfig_speichern(
    body: DateispeicherKonfigEingabe,
    auth: AuthContext = Depends(require_roles("super_admin")),
    session: AsyncSession = Depends(get_db),
) -> DateispeicherStatus:
    _nur_env_sperre()
    if await _laufender_umzug(session) is not None:
        raise _konflikt("Während ein Umzug läuft, lässt sich die Einstellung nicht ändern.")
    zeile = await dateispeicher_service.zeile_holen(session, sperren=True)
    alt = dict(zeile.config) if zeile is not None else {}
    zustand = dateispeicher_service.zustand_aus(alt)

    neu = {
        "vorlage": body.vorlage,
        "endpoint_url": _url_pruefen(body.endpoint_url, "Der Endpunkt"),
        "region": body.region.strip(),
        "bucket": body.bucket.strip(),
        "access_key": body.access_key.strip(),
        "addressing_style": body.addressing_style,
        "verschluesselung": body.verschluesselung,
        "rechnungen_sperre": body.rechnungen_sperre,
    }
    neu["public_url_base"] = _url_pruefen(body.public_url_base, "Die öffentliche Adresse") if (
        body.public_url_base and body.public_url_base.strip()
    ) else neu["endpoint_url"]

    if zustand["aktiv"] == "extern" and any(neu[k] != alt.get(k) for k in ("endpoint_url", "bucket", "region")):
        raise _konflikt(
            "Der externe Speicher ist aktiv: Endpunkt, Bucket und Region lassen sich nicht mehr ändern. "
            "Zugangsschlüssel, Secret und Rechnungssperre schon."
        )
    secret = body.secret if body.secret and body.secret.strip() else None
    if secret is None and (zeile is None or zeile.secret_ref is None):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bitte das Secret (Geheimer Zugangsschlüssel) angeben.")

    nur_sperre_geaendert = (
        zeile is not None and secret is None
        and all(neu[k] == alt.get(k) for k in neu if k != "rechnungen_sperre")
    )
    if zeile is None:
        zeile = PlattformIntegration(typ=dateispeicher_service.TYP, config={}, aktiv=True)
        session.add(zeile)
    if secret is not None:
        zeile.secret_ref = encrypt_secret(secret)
    zeile.config = {**neu, "zustand": {**zustand, "pruefung": zustand["pruefung"] if nur_sperre_geaendert else None}}
    await session.flush()
    await log_action(
        session,
        aktion="dateispeicher_konfig_geaendert",
        actor_user_id=auth.user_id,
        entity_type="dateispeicher",
        payload={"endpoint_url": neu["endpoint_url"], "bucket": neu["bucket"], "secret_geaendert": secret is not None},
    )
    if zustand["aktiv"] == "extern":
        # Neuer Schluessel/neue Sperre gelten im eigenen Prozess sofort; die anderen Prozesse
        # (Worker, weitere Backends) lesen sie im naechsten Aktualisierungstakt.
        storage_service._aktivieren(dateispeicher_service.ziel_aus_zeile(zeile))
    return await _status(session)


@router.post("/pruefen", response_model=DateispeicherStatus, dependencies=[_super_admin])
async def verbindung_pruefen(session: AsyncSession = Depends(get_db)) -> DateispeicherStatus:
    _nur_env_sperre()
    zeile = await dateispeicher_service.zeile_holen(session, sperren=True)
    ziel = dateispeicher_service.ziel_aus_zeile(zeile)
    if zeile is None or ziel is None:
        raise _konflikt("Bitte zuerst die Einstellung speichern (inklusive Secret).")
    ergebnis = await run_in_threadpool(pruefe_ziel, ziel)
    zeile.config = {**zeile.config, "zustand": {**dateispeicher_service.zustand_aus(zeile.config), "pruefung": ergebnis}}
    await session.flush()
    return await _status(session)


@router.post("/umzug", response_model=DateispeicherStatus)
async def umzug_starten(
    body: UmzugStarten,
    auth: AuthContext = Depends(require_roles("super_admin")),
    session: AsyncSession = Depends(get_db),
) -> DateispeicherStatus:
    _nur_env_sperre()
    zeile = await dateispeicher_service.zeile_holen(session, sperren=True)
    zustand = dateispeicher_service.zustand_aus(zeile.config if zeile is not None else {})
    if await _laufender_umzug(session) is not None:
        raise _konflikt("Es läuft bereits ein Umzug.")
    if body.richtung == "nach_extern":
        if zustand["aktiv"] != "lokal":
            raise _konflikt("Der Dateispeicher ist bereits extern.")
        if not (zustand["pruefung"] or {}).get("ok"):
            raise _konflikt("Bitte zuerst die Verbindung erfolgreich prüfen.")
    elif zustand["aktiv"] != "extern":
        raise _konflikt("Die Dateien liegen bereits auf dem lokalen Speicher.")
    umzug = SpeicherUmzug(richtung=body.richtung, phase="kopieren")
    session.add(umzug)
    await session.flush()
    await log_action(
        session, aktion="dateispeicher_umzug_gestartet", actor_user_id=auth.user_id,
        entity_type="speicher_umzug", entity_id=umzug.id, payload={"richtung": body.richtung},
    )
    return await _status(session)


@router.post("/umzug/abbrechen", response_model=DateispeicherStatus)
async def umzug_abbrechen(
    auth: AuthContext = Depends(require_roles("super_admin")),
    session: AsyncSession = Depends(get_db),
) -> DateispeicherStatus:
    _nur_env_sperre()
    umzug = await _laufender_umzug(session)
    if umzug is None or umzug.phase not in ("kopieren", "kopiert"):
        raise _konflikt("Es gibt keinen Umzug, der sich abbrechen lässt.")
    if umzug.phase == "kopiert":
        umzug.phase = "abgebrochen"
        umzug.fertig_am = datetime.now(timezone.utc)
        umzug.aktualisiert_am = umzug.fertig_am
    else:
        # Der Worker bricht beim naechsten Objekt ab und setzt die Phase selbst.
        umzug.abbruch_angefordert = True
    await session.flush()
    await log_action(
        session, aktion="dateispeicher_umzug_abgebrochen", actor_user_id=auth.user_id,
        entity_type="speicher_umzug", entity_id=umzug.id, payload={},
    )
    return await _status(session)


@router.post("/umschalten", response_model=DateispeicherStatus)
async def umschalten(
    auth: AuthContext = Depends(require_roles("super_admin")),
    session: AsyncSession = Depends(get_db),
) -> DateispeicherStatus:
    _nur_env_sperre()
    umzug = await _laufender_umzug(session)
    if umzug is None or umzug.phase != "kopiert" or umzug.richtung == "lokal_loeschen":
        raise _konflikt("Umschalten geht erst, wenn alle Dateien kopiert sind.")
    umzug.phase = "umschalten"
    await session.flush()
    await log_action(
        session, aktion="dateispeicher_umschalten", actor_user_id=auth.user_id,
        entity_type="speicher_umzug", entity_id=umzug.id, payload={"richtung": umzug.richtung},
    )
    return await _status(session)


@router.post("/lokal-loeschen", response_model=DateispeicherStatus)
async def lokal_loeschen(
    body: LokalLoeschen,
    auth: AuthContext = Depends(require_roles("super_admin")),
    session: AsyncSession = Depends(get_db),
) -> DateispeicherStatus:
    _nur_env_sperre()
    if body.bestaetigung != "LÖSCHEN":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Zur Bestätigung bitte LÖSCHEN eingeben.")
    zeile = await dateispeicher_service.zeile_holen(session, sperren=True)
    zustand = dateispeicher_service.zustand_aus(zeile.config if zeile is not None else {})
    if zustand["aktiv"] != "extern":
        raise _konflikt("Der lokale Speicher lässt sich nur löschen, solange der externe aktiv ist.")
    if zustand["lokal_geloescht_am"]:
        raise _konflikt("Der lokale Speicher wurde schon geleert.")
    umgeschaltet = _zeit(zustand["umgeschaltet_am"])
    if umgeschaltet is None or datetime.now(timezone.utc) < umgeschaltet + timedelta(days=LOKAL_LOESCHBAR_NACH_TAGEN):
        raise _konflikt(
            f"Der lokale Speicher lässt sich frühestens {LOKAL_LOESCHBAR_NACH_TAGEN} Tage nach dem Umschalten löschen."
        )
    if await _laufender_umzug(session) is not None:
        raise _konflikt("Es läuft bereits ein Umzug.")
    umzug = SpeicherUmzug(richtung="lokal_loeschen", phase="kopieren")
    session.add(umzug)
    await session.flush()
    await log_action(
        session, aktion="dateispeicher_lokal_loeschen", actor_user_id=auth.user_id,
        entity_type="speicher_umzug", entity_id=umzug.id, payload={},
    )
    return await _status(session)
