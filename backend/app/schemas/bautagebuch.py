import base64
import binascii
from datetime import date, datetime, time
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

BautagebuchStatus = Literal["entwurf", "abgeschlossen"]
# Unterschrift als PNG-Data-URL; grosszuegig, aber nicht unbegrenzt (liegt in einer jsonb-Spalte).
MAX_UNTERSCHRIFT_BYTES = 400 * 1024
_PNG_KOPF = b"\x89PNG\r\n\x1a\n"


class Wetter(BaseModel):
    model_config = ConfigDict(extra="allow")

    temperatur: float | None = None
    lage: str | None = Field(default=None, max_length=80)
    icon: str | None = Field(default=None, max_length=40)
    quelle: Literal["auto", "hand"] = "hand"


class PersonalZeile(BaseModel):
    art: Literal["user", "partner", "frei"]
    user_id: UUID | None = None
    partner_id: UUID | None = None
    name: str = Field(min_length=1, max_length=200)
    rolle: str | None = Field(default=None, max_length=100)
    anzahl: int | None = Field(default=None, ge=1, le=999)
    von: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    bis: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")


class LeistungZeile(BaseModel):
    vorgang_id: UUID | None = None
    text: str = Field(min_length=1, max_length=2000)
    person: str | None = Field(default=None, max_length=200)
    dauer_min: int | None = Field(default=None, ge=0, le=24 * 60)


class FotoRef(BaseModel):
    quelle: Literal["vorgang_event", "projekt_datei"]
    # vorgang_events haben ganzzahlige IDs, projekt_dateien UUIDs -- als String gefuehrt.
    id: str = Field(min_length=1, max_length=64)


class FotoAnzeige(FotoRef):
    titel: str | None = None
    url: str | None = None
    vorschau_url: str | None = None


class BautagebuchAuftrag(BaseModel):
    auftrag_id: UUID
    auftragsnummer: str | None
    titel: str
    # Einsaetze des Auftrags mit Aktivitaet (Zeit, Kommentar oder Foto) an dem Tag.
    einsaetze: int


class BautagebuchListeEintrag(BaseModel):
    id: UUID
    datum: date
    nummer: int
    wetter: dict | None
    personen_anzahl: int
    hat_behinderung: bool
    status: BautagebuchStatus


class BautagebuchRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    projekt_id: UUID
    datum: date
    nummer: int
    wetter: dict | None
    beginn: time | None
    ende: time | None
    personal: list[dict]
    leistungen: list[dict]
    anordnungen: str | None
    foto_refs: list[dict]
    fotos: list[FotoAnzeige] = []
    status: BautagebuchStatus
    abgeschlossen_am: datetime | None
    abgeschlossen_von: UUID | None
    abgeschlossen_von_name: str | None = None
    unterschrift: dict | None
    nachtraege: list[dict]
    behinderungen: list["BehinderungRead"] = []
    auftraege: list[BautagebuchAuftrag] = []
    erstellt_von: UUID | None
    created_at: datetime
    updated_at: datetime


class BautagebuchCreate(BaseModel):
    datum: date


class BautagebuchUpdate(BaseModel):
    wetter: Wetter | None = None
    beginn: time | None = None
    ende: time | None = None
    personal: list[PersonalZeile] | None = None
    leistungen: list[LeistungZeile] | None = None
    anordnungen: str | None = Field(default=None, max_length=10000)
    foto_refs: list[FotoRef] | None = None


class NachtragCreate(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


class UnterschriftCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    bild_base64: str = Field(min_length=1)

    @field_validator("bild_base64")
    @classmethod
    def _png_data_url(cls, wert: str) -> str:
        praefix = "data:image/png;base64,"
        if not wert.startswith(praefix):
            raise ValueError("Die Unterschrift muss eine PNG-Data-URL sein")
        try:
            daten = base64.b64decode(wert[len(praefix):], validate=True)
        except (binascii.Error, ValueError):
            raise ValueError("Die Unterschrift ist kein gültiges Base64") from None
        if not daten.startswith(_PNG_KOPF):
            raise ValueError("Die Unterschrift ist kein PNG-Bild")
        if len(daten) > MAX_UNTERSCHRIFT_BYTES:
            raise ValueError("Die Unterschrift ist zu groß")
        return wert


class HeuteNotiz(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    # "anordnung" haengt an anordnungen, "leistung" legt eine Leistungszeile an.
    art: Literal["anordnung", "leistung"] = "leistung"
    person: str | None = Field(default=None, max_length=200)
    # Aufnahmetag (max. 7 Tage zurueck, nicht Zukunft); leer = heute. client_uuid: Idempotenz der Feld-Outbox.
    datum: date | None = None
    client_uuid: UUID | None = None


class BehinderungCreate(BaseModel):
    beginn: date
    ende: date | None = None
    ursache: str = Field(min_length=1, max_length=2000)
    folgen: str | None = Field(default=None, max_length=2000)
    angezeigt_an: str | None = Field(default=None, max_length=300)
    angezeigt_am: datetime | None = None
    aufgabe_id: UUID | None = None
    client_uuid: UUID | None = None


class BehinderungUpdate(BaseModel):
    beginn: date | None = None
    ende: date | None = None
    ursache: str | None = Field(default=None, min_length=1, max_length=2000)
    folgen: str | None = Field(default=None, max_length=2000)
    angezeigt_an: str | None = Field(default=None, max_length=300)
    angezeigt_am: datetime | None = None
    aufgabe_id: UUID | None = None


class BehinderungRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    projekt_id: UUID
    beginn: date
    ende: date | None
    ursache: str
    folgen: str | None
    angezeigt_an: str | None
    angezeigt_am: datetime | None
    mail_message_id: UUID | None
    aufgabe_id: UUID | None
    erstellt_von: UUID | None
    created_at: datetime
    updated_at: datetime


BautagebuchRead.model_rebuild()
