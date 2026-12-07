from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class ProjektDateiRead(BaseModel):
    id: UUID
    ordner: str
    dateiname: str
    mime: str | None = None
    groesse: int
    stand: str | None = None
    auftrag_id: UUID | None = None
    auftragsnummer: str | None = None
    sichtbar_feld: bool
    sichtbar_portal: bool
    hochgeladen_von_name: str | None = None
    created_at: datetime
    # Anzahl aelterer Staende dieser Datei (Kette ueber vorgaenger_id).
    aeltere_staende: int = 0


class OrdnerEintrag(BaseModel):
    pfad: str
    anzahl: int


class DateiAuftragGruppe(BaseModel):
    auftrag_id: UUID
    auftragsnummer: str
    titel: str
    anzahl: int


class ProjektDateienRead(BaseModel):
    ordner: list[OrdnerEintrag]
    auftraege: list[DateiAuftragGruppe]
    dateien: list[ProjektDateiRead]


class ProjektDateiUpdate(BaseModel):
    ordner: str | None = None
    stand: str | None = None
    # null = Bezug zum Auftrag loesen (nur ueber model_fields_set unterscheidbar).
    auftrag_id: UUID | None = None
    sichtbar_feld: bool | None = None
    sichtbar_portal: bool | None = None
    dateiname: str | None = None


class ProjektDateiUrl(BaseModel):
    url: str
    # Nur fuer PDF und Bilder, sonst null.
    vorschau_url: str | None = None


class OrdnerCreate(BaseModel):
    pfad: str
