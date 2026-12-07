"""Projektliste als Steuerpult und Reiter "Plan" (Konzept Bedienung Kernseiten, Etappe C).

Geldbetraege als String mit 2 Nachkommastellen, wie im Budget der Projektakte."""
from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class ListenMeilenstein(BaseModel):
    titel: str
    datum: date
    ueberfaellig: bool


class BrauchtDichZaehler(BaseModel):
    """Dieselben Arten wie "Braucht dich" in der Projektuebersicht, nur gezaehlt."""

    gesamt: int = 0
    behinderungen: int = 0
    etiketten: int = 0
    meilensteine_ueberfaellig: int = 0
    angebote_offen: int = 0
    budget_ueberschritten: int = 0


class ListenBudget(BaseModel):
    kosten_ist: str
    kosten_plan: str
    auftragswert: str
    abgerechnet: str
    ueber_plan: bool


class ProjektListenKennzahlen(BaseModel):
    projekt_id: UUID
    naechster_meilenstein: ListenMeilenstein | None = None
    braucht_dich: BrauchtDichZaehler
    # Nur mit projekte.budget_sehen.
    budget: ListenBudget | None = None


class PlanWoche(BaseModel):
    montag: date
    kw: int
    # Feiertage Mo-Fr in dieser Woche; 5 = die ganze Arbeitswoche ist frei.
    feiertage: int


class AuslastungZelle(BaseModel):
    montag: date
    # Geplante Stunden aus Dispo-Terminen ueber alle Projekte.
    stunden: float
    # Soll laut Arbeitszeitmodell abzueglich genehmigter Abwesenheit; None = kein Arbeitszeitmodell hinterlegt.
    soll_stunden: float | None
    abwesend_tage: float


class AuslastungPerson(BaseModel):
    user_id: UUID
    name: str
    zellen: list[AuslastungZelle]


class NichtEingeplant(BaseModel):
    art: Literal["einsatz", "angebot"]
    id: UUID
    nummer: str | None
    titel: str
    auftrag_id: UUID | None = None
    auftragsnummer: str | None = None
    zugewiesener_name: str | None = None


class PlanHinweis(BaseModel):
    art: Literal["ueberplant", "meilenstein_ueberfaellig", "meilensteine_ok"]
    text: str
    ok: bool = False


class ProjektPlanRead(BaseModel):
    wochen: list[PlanWoche]
    auslastung: list[AuslastungPerson]
    nicht_eingeplant: list[NichtEingeplant]
    hinweise: list[PlanHinweis]
