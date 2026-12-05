"""Einstellung und Zustand des externen Dateispeichers (Zeile plattform_integrationen, typ
"objektspeicher"). Gilt fuer die ganze Installation; Zugriff nur ueber system_session, weil die
App-Rolle plattform_integrationen nicht lesen darf (Migration 0117).

config = Nutzerfelder (vorlage, endpoint_url, ...) + config["zustand"]; das Secret liegt
verschluesselt in secret_ref und verlaesst den Server nie."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decrypt_secret
from app.db.session import system_session
from app.models.plattform_integration import PlattformIntegration
from app.services.storage_service import SpeicherZiel

TYP = "objektspeicher"
NUTZERFELDER = (
    "vorlage", "endpoint_url", "public_url_base", "region", "bucket", "access_key",
    "addressing_style", "verschluesselung", "rechnungen_sperre",
)
_ZUSTAND_STANDARD: dict[str, Any] = {
    "aktiv": "lokal",
    "umgeschaltet_am": None,
    "lokal_geloescht_am": None,
    "uploads_gesperrt": False,
    "pruefung": None,
}


def zustand_aus(config: dict | None) -> dict:
    return {**_ZUSTAND_STANDARD, **((config or {}).get("zustand") or {})}


def jetzt_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def zeile_holen(session: AsyncSession, *, sperren: bool = False) -> PlattformIntegration | None:
    stmt = select(PlattformIntegration).where(PlattformIntegration.typ == TYP).order_by(PlattformIntegration.created_at).limit(1)
    if sperren:
        stmt = stmt.with_for_update()
    return (await session.execute(stmt)).scalar_one_or_none()


def ziel_aus_zeile(zeile: PlattformIntegration | None) -> SpeicherZiel | None:
    """Die gespeicherte Konfiguration als Ziel; None, solange sie unvollstaendig ist (z. B. ohne Secret)."""
    if zeile is None or not zeile.secret_ref:
        return None
    c = zeile.config or {}
    if not all(c.get(k) for k in ("endpoint_url", "region", "bucket", "access_key")):
        return None
    return SpeicherZiel(
        endpoint_url=c["endpoint_url"],
        public_url_base=c.get("public_url_base") or c["endpoint_url"],
        region=c["region"],
        access_key=c["access_key"],
        secret_key=decrypt_secret(zeile.secret_ref),
        bucket=c["bucket"],
        addressing_style=c.get("addressing_style", "path"),
        verschluesselung=c.get("verschluesselung", "aes256"),
        rechnungen_sperre=c.get("rechnungen_sperre", "off"),
        extern=True,
    )


async def aktives_ziel_lesen() -> tuple[SpeicherZiel | None, bool]:
    """(externes Ziel, falls aktiv; Upload-Sperre). Wirft bei kaputter Konfiguration -- der Aufrufer
    (storage_service.ziel_aktualisieren) behaelt dann das bisherige Ziel."""
    async with system_session(grund="dateispeicher: einstellung lesen", drosselung_s=3600) as session:
        zeile = await zeile_holen(session)
        if zeile is None:
            return None, False
        zustand = zustand_aus(zeile.config)
        gesperrt = bool(zustand["uploads_gesperrt"])
        if zustand["aktiv"] != "extern":
            return None, gesperrt
        ziel = ziel_aus_zeile(zeile)
        if ziel is None:
            raise RuntimeError("Dateispeicher ist auf extern gestellt, die Konfiguration ist aber unvollstaendig")
        return ziel, gesperrt


async def gespeichertes_ziel() -> SpeicherZiel | None:
    async with system_session(grund="dateispeicher: konfiguration lesen", drosselung_s=60) as session:
        return ziel_aus_zeile(await zeile_holen(session))


async def zustand_setzen(grund: str, **felder: Any) -> None:
    """Aendert nur Zustandsfelder, mit Zeilensperre -- Worker und API schreiben dieselbe config."""
    async with system_session(grund=f"dateispeicher: {grund}") as session:
        zeile = await zeile_holen(session, sperren=True)
        if zeile is None:
            raise RuntimeError("Keine Dateispeicher-Einstellung vorhanden")
        zeile.config = {**zeile.config, "zustand": {**zustand_aus(zeile.config), **felder}}
