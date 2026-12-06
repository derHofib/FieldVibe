from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from app.schemas.vor_ort_kontakt import VorOrtHauptkontaktKurz


class FeedCard(BaseModel):
    id: UUID
    vorgangsnummer: str
    titel: str
    kunde_name: str
    anlage_kurzadresse: str | None
    anlage_bezeichnung: str | None = None
    standort_bezeichnung: str | None = None
    einheit: str | None = None
    # Hauptkontakt vor Ort (naechste Ebene Vorgang > Auftrag > Projekt), None ohne Kontakt.
    hauptkontakt_vor_ort: VorOrtHauptkontaktKurz | None = None
    ersteller_name: str | None = None
    status: str
    leistungstyp: str
    abrechnungsart: str
    prioritaet: int
    faelligkeit_am: datetime | None = None
    last_activity_at: datetime
    letztes_event_vorschau: str | None
    tags: list[str]
    timer_laeuft: bool = False
    dauerauftrag_id: UUID | None = None
    geo_lat: float | None = None
    geo_lng: float | None = None
    zugewiesener_name: str | None = None
    # Null bei eigenstaendig gefuehrten Vorgaengen fuer Nutzer ohne Recht
    # vorgaenge.eigenstaendig_setzen (siehe vorgang_verknuepfung_service).
    projekt_name: str | None = None
    auftrag_titel: str | None = None
    auftrag_id: UUID | None = None
    auftragsnummer: str | None = None
    einsatz_position: int = 0
    auftrag_einsaetze_gesamt: int = 0
    # Naechster nicht abgesagter Termin des Einsatzes, der heute oder spaeter endet (Feld "Heute": 07:30-15:00).
    termin_start: datetime | None = None
    termin_ende: datetime | None = None


class FeedResponse(BaseModel):
    items: list[FeedCard]
    next_cursor: str | None
