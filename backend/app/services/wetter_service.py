"""Tageswetter fuers Bautagebuch ueber Open-Meteo (kein API-Key, nur Koordinaten).

Feste Host-URLs, kein Nutzer-Host (SSRF); kurzer Timeout; jeder Fehler wird zu None, damit der Eintrag ohne Wetter
(Hand-Eingabe) angelegt werden kann. Zurueckliegende Tage kommen aus dem Archiv, die letzten Wochen und der heutige Tag
aus der Vorhersage-API (das Archiv hinkt einige Tage hinterher)."""
import logging
from datetime import date, timedelta

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_VORHERSAGE_URL = "https://api.open-meteo.com/v1/forecast"
_ARCHIV_URL = "https://archive-api.open-meteo.com/v1/archive"
_TAGESWERTE = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max"
_TIMEOUT_SEKUNDEN = 4.0
# Die Vorhersage-API liefert zurueckliegende Tage nur begrenzt (past_days max. 92); sicherer Abstand.
_VORHERSAGE_TAGE_ZURUECK = 60


def lage_und_icon(code: int | None) -> tuple[str, str]:
    """WMO-Wettercode -> (deutsche Lage, Icon-Schluessel)."""
    if code is None:
        return "unbekannt", "wolke"
    if code == 0:
        return "klar", "sonne"
    if code in (1, 2):
        return "heiter bis wolkig", "teils_bewoelkt"
    if code == 3:
        return "bedeckt", "wolke"
    if code in (45, 48):
        return "Nebel", "nebel"
    if 51 <= code <= 57:
        return "Nieselregen", "regen"
    if 61 <= code <= 67 or 80 <= code <= 82:
        return "Regen", "regen"
    if 71 <= code <= 77 or code in (85, 86):
        return "Schnee", "schnee"
    if code >= 95:
        return "Gewitter", "gewitter"
    return "wechselhaft", "wolke"


async def tageswetter(lat: float | None, lng: float | None, tag: date) -> dict | None:
    """{temperatur (Tagesmaximum), temperatur_min, lage, icon, niederschlag_mm, wind_kmh, quelle:'auto'} oder None."""
    if lat is None or lng is None:
        return None
    heute = date.today()
    url = _ARCHIV_URL if tag < heute - timedelta(days=_VORHERSAGE_TAGE_ZURUECK) else _VORHERSAGE_URL
    params = {
        "latitude": f"{lat:.4f}",
        "longitude": f"{lng:.4f}",
        "start_date": tag.isoformat(),
        "end_date": tag.isoformat(),
        "daily": _TAGESWERTE,
        "timezone": get_settings().zeitzone,
    }
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT_SEKUNDEN) as client:
            antwort = await client.get(url, params=params)
            antwort.raise_for_status()
            tag_daten = antwort.json()["daily"]

        def wert(name: str):
            reihe = tag_daten.get(name) or []
            return reihe[0] if reihe else None

        hoechst = wert("temperature_2m_max")
        if hoechst is None:
            return None
        code = wert("weather_code")
        lage, icon = lage_und_icon(int(code) if code is not None else None)
        tiefst = wert("temperature_2m_min")
        regen = wert("precipitation_sum")
        wind = wert("wind_speed_10m_max")
        return {
            "temperatur": round(float(hoechst)),
            "temperatur_min": round(float(tiefst)) if tiefst is not None else None,
            "lage": lage,
            "icon": icon,
            "niederschlag_mm": round(float(regen), 1) if regen is not None else None,
            "wind_kmh": round(float(wind)) if wind is not None else None,
            "quelle": "auto",
        }
    except Exception:
        logger.warning("Wetterabfrage fehlgeschlagen", exc_info=True)
        return None
