from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.models.projekt_akte import ETIKETT_FARBEN
from app.schemas.auftrag import AuftragRead, EinsatzKurz
from app.schemas.board import BoardTyp

EtikettFarbe = Literal[tuple(ETIKETT_FARBEN)]  # type: ignore[valid-type]
BoardVorlage = Literal["gewerke", "maengel", "einkauf", "offene_punkte", "leer"]


def _name_nicht_leer(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Name darf nicht leer sein")
    return v


# --- Boards ---------------------------------------------------------------------------------------------------


class Etikett(BaseModel):
    # Fehlt die ID, vergibt der Server eine.
    id: str | None = None
    name: str
    farbe: EtikettFarbe

    _trimmen = field_validator("name")(_name_nicht_leer)


class EtikettRead(BaseModel):
    id: str
    name: str
    farbe: str


class KanbanBoardRead(BaseModel):
    id: UUID
    name: str
    reihenfolge: int
    etiketten: list[EtikettRead]
    karten_anzahl: int = 0


class WhiteboardKurz(BaseModel):
    id: UUID
    name: str
    board_typ: BoardTyp
    updated_at: datetime


class ProjektBoardsRead(BaseModel):
    kanban: list[KanbanBoardRead]
    whiteboards: list[WhiteboardKurz]


class KanbanBoardCreate(BaseModel):
    name: str
    art: Literal["kanban"] = "kanban"
    vorlage: BoardVorlage = "leer"

    _trimmen = field_validator("name")(_name_nicht_leer)


class KanbanBoardUpdate(BaseModel):
    name: str | None = None
    reihenfolge: int | None = Field(default=None, ge=0)
    etiketten: list[Etikett] | None = None

    @field_validator("name")
    @classmethod
    def _name(cls, v: str | None) -> str | None:
        return None if v is None else _name_nicht_leer(v)


class WhiteboardCreate(BaseModel):
    name: str
    board_typ: BoardTyp = "frei"

    _trimmen = field_validator("name")(_name_nicht_leer)


# --- Kommentare, Aktivitaet -----------------------------------------------------------------------------------


class ProjektKommentarCreate(BaseModel):
    text: str

    @field_validator("text")
    @classmethod
    def _text(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Kommentar darf nicht leer sein")
        return v


class ProjektKommentarRead(BaseModel):
    id: UUID
    text: str
    autor_id: UUID | None
    autor_name: str | None = None
    created_at: datetime


AktivitaetArt = Literal["kommentar", "auftrag_verlauf", "datei", "karte_erledigt", "bautagebuch"]


class AktivitaetEintrag(BaseModel):
    art: AktivitaetArt
    zeit: datetime
    autor_name: str | None = None
    titel: str
    text: str | None = None
    auftragsnummer: str | None = None
    link: str | None = None
    # Nur bei art "kommentar": zum Loeschen eigener Kommentare im Frontend.
    id: UUID | None = None
    autor_id: UUID | None = None


# --- Team -----------------------------------------------------------------------------------------------------


class TeamEintrag(BaseModel):
    # None bei der Projektleitung ohne eigene Mitgliedszeile und bei Kontakten vor Ort ist es die Kontakt-ID.
    id: UUID | None = None
    art: Literal["user", "partner", "kontakt"]
    user_id: UUID | None = None
    partner_id: UUID | None = None
    name: str
    rolle: str | None = None
    ist_projektleitung: bool = False
    stunden_woche: float = 0.0
    telefon: str | None = None
    email: str | None = None


class TeamMitgliedCreate(BaseModel):
    user_id: UUID | None = None
    partner_id: UUID | None = None
    rolle: str | None = None


class TeamMitgliedUpdate(BaseModel):
    rolle: str | None = None


# --- Auftraege im Projekt -------------------------------------------------------------------------------------


class ProjektAuftragZeile(AuftragRead):
    # Geldbetraege nur mit Recht abrechnung.sehen (sonst null), String mit zwei Nachkommastellen.
    auftragswert: str | None = None
    abgerechnet: str | None = None
    zeit_minuten: int = 0
    einsaetze: list[EinsatzKurz] = Field(default_factory=list)


class ProjektAuftragSummen(BaseModel):
    zeit_minuten: int = 0
    auftragswert: str | None = None
    abgerechnet: str | None = None
    einsaetze_gesamt: int = 0
    einsaetze_erledigt: int = 0


class ProjektAuftraegeRead(BaseModel):
    auftraege: list[ProjektAuftragZeile]
    summen: ProjektAuftragSummen


class AuftraegeZuordnen(BaseModel):
    auftrag_ids: list[UUID] = Field(min_length=1)


# --- Uebersicht -----------------------------------------------------------------------------------------------


class UebersichtZaehler(BaseModel):
    gesamt: int = 0
    fertig: int = 0


class UebersichtEinsaetze(BaseModel):
    gesamt: int = 0
    erledigt: int = 0


class UebersichtBudget(BaseModel):
    kosten_ist: str
    kosten_plan: str
    prozent: float | None = None


class UebersichtMeilenstein(BaseModel):
    id: UUID
    titel: str
    datum: date | None
    tage_bis: int | None = None


class UebersichtMeilensteinZeile(BaseModel):
    id: UUID
    titel: str
    datum: date | None
    status: Literal["erreicht", "laeuft", "offen", "ueberfaellig"]


class UebersichtAufgaben(BaseModel):
    offen: int = 0
    ueberfaellig: int = 0
    boards: int = 0


class BrauchtDichEintrag(BaseModel):
    art: Literal["behinderung", "etikett", "meilenstein_ueberfaellig", "angebot_offen", "budget_ueberschritten"]
    titel: str
    untertitel: str | None = None
    farbe: str
    link: str | None = None


class ProjektUebersichtRead(BaseModel):
    auftraege: UebersichtZaehler
    einsaetze: UebersichtEinsaetze
    budget: UebersichtBudget | None = None
    naechster_meilenstein: UebersichtMeilenstein | None = None
    aufgaben: UebersichtAufgaben
    meilensteine: list[UebersichtMeilensteinZeile]
    team: list[TeamEintrag]
    braucht_dich: list[BrauchtDichEintrag]
