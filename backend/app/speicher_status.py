"""Meldet fuer scripts/backup.sh, wo die Dateien gerade liegen: "lokal" (MinIO aus der .env) oder
"extern" (externer S3-Anbieter). Aufruf im Backend-Container: python -m app.speicher_status

Exit 0 + lokal|extern, sonst Exit 1 + "unbekannt" (z. B. Datenbank nicht erreichbar) -- das Backup
sichert dann wie bisher das MinIO-Archiv, statt eine Sicherung stillschweigend auszulassen."""
import asyncio
import sys

from app.core.config import get_settings


async def _ermitteln() -> str:
    # SPEICHER_NUR_ENV gilt wie in der App: die DB-Einstellung wird dann ignoriert.
    if get_settings().speicher_nur_env:
        return "lokal"
    from app.db.session import system_engine, system_session
    from app.services import dateispeicher_service

    # Nur der Zustand, ohne Secret zu entschluesseln: "extern" muss auch ohne gueltigen Schluessel
    # erkennbar sein.
    try:
        async with system_session(grund="dateispeicher: status fuer backup", drosselung_s=3600) as session:
            zeile = await dateispeicher_service.zeile_holen(session)
            zustand = dateispeicher_service.zustand_aus(zeile.config if zeile is not None else {})
    finally:
        await system_engine.dispose()
    return "extern" if zustand["aktiv"] == "extern" else "lokal"


def main() -> int:
    try:
        ergebnis = asyncio.run(_ermitteln())
    except Exception:  # noqa: BLE001 -- jede Ursache heisst fuer das Backup: unbekannt
        print("unbekannt")
        return 1
    print(ergebnis)
    return 0


if __name__ == "__main__":
    sys.exit(main())
