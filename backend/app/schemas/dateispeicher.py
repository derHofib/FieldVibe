from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

AddressingStyle = Literal["path", "virtual"]
Verschluesselung = Literal["aes256", "aus"]
RechnungenSperre = Literal["off", "governance", "compliance"]


class DateispeicherVorlage(BaseModel):
    schluessel: str
    name: str
    endpoint_url: str
    region: str
    addressing_style: AddressingStyle
    verschluesselung: Verschluesselung
    hinweis: str | None = None


class DateispeicherKonfig(BaseModel):
    vorlage: str
    endpoint_url: str
    public_url_base: str
    region: str
    bucket: str
    access_key: str
    hat_secret: bool
    addressing_style: AddressingStyle
    verschluesselung: Verschluesselung
    rechnungen_sperre: RechnungenSperre


class PruefSchritt(BaseModel):
    schluessel: str
    titel: str
    ok: bool
    warnung: bool = False
    meldung: str | None = None


class Pruefung(BaseModel):
    geprueft_am: datetime
    ok: bool
    schritte: list[PruefSchritt]


class Umzug(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    richtung: Literal["nach_extern", "nach_lokal", "lokal_loeschen"]
    phase: Literal["kopieren", "kopiert", "umschalten", "fertig", "abgebrochen", "fehler"]
    dateien_gesamt: int | None
    dateien_kopiert: int
    bytes_gesamt: int | None
    bytes_kopiert: int
    fehler_anzahl: int
    fehler_text: str | None
    gestartet_am: datetime
    aktualisiert_am: datetime
    fertig_am: datetime | None


class DateispeicherStatus(BaseModel):
    aktiv: Literal["lokal", "extern"]
    nur_env: bool
    konfig: DateispeicherKonfig | None
    pruefung: Pruefung | None
    umzug: Umzug | None
    umgeschaltet_am: datetime | None
    lokal_loeschbar_ab: datetime | None
    lokal_geloescht_am: datetime | None
    uploads_gesperrt: bool
    vorlagen: list[DateispeicherVorlage]


class DateispeicherKonfigEingabe(BaseModel):
    vorlage: str = Field(min_length=1, max_length=40)
    endpoint_url: str = Field(min_length=1, max_length=300)
    public_url_base: str | None = Field(default=None, max_length=300)
    region: str = Field(min_length=1, max_length=60)
    bucket: str = Field(min_length=1, max_length=120)
    access_key: str = Field(min_length=1, max_length=300)
    secret: str | None = Field(default=None, max_length=500)
    addressing_style: AddressingStyle
    verschluesselung: Verschluesselung
    rechnungen_sperre: RechnungenSperre


class UmzugStarten(BaseModel):
    richtung: Literal["nach_extern", "nach_lokal"]


class LokalLoeschen(BaseModel):
    bestaetigung: str
