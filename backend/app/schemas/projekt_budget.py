from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

BudgetAmpel = Literal["im_plan", "ueber_plan", "fertig", "angebot", "offen"]


class BudgetKennzahlen(BaseModel):
    # Geldbetraege als String mit zwei Nachkommastellen (wie AuftragDokument.betrag_netto).
    beauftragt: str
    nachtrag_offen: str
    nachtrag_beauftragt: str
    kosten_plan: str
    kosten_ist: str
    abgerechnet: str
    offen: str
    ergebnis_prognose: str
    # Prozent mit einer Nachkommastelle; None, wenn die Bezugsgroesse 0 ist.
    ergebnis_prozent: float | None = None
    # Fortschritt des Projekts in Prozent (Einsaetze erledigt) -- Marke, an der sich der Kostenverbrauch misst.
    plan_prozent: float | None = None


class BudgetAuftrag(BaseModel):
    auftrag_id: UUID
    auftragsnummer: str
    titel: str
    status: str
    ist_nachtrag: bool
    auftragswert: str
    # None = nicht erfasst (UI zeigt "-").
    kosten_plan: str | None = None
    kosten_ist: str
    abgerechnet: str
    fortschritt: float
    ampel: BudgetAmpel
    ergebnis_prozent: float | None = None


class BudgetLohn(BaseModel):
    betrag: str
    stunden: float


class BudgetMaterial(BaseModel):
    betrag: str
    anzahl: int


class BudgetBetrag(BaseModel):
    betrag: str


class BudgetKostenarten(BaseModel):
    lohn: BudgetLohn
    material: BudgetMaterial
    fremdleistung: BudgetBetrag
    sonstiges: BudgetBetrag


class BudgetVerlaufPunkt(BaseModel):
    # Wochenstart (Montag).
    datum: date
    plan_kumuliert: str
    # None fuer Wochen nach der laufenden.
    ist_kumuliert: str | None = None


class BudgetRead(BaseModel):
    kennzahlen: BudgetKennzahlen
    auftraege: list[BudgetAuftrag]
    kostenarten: BudgetKostenarten
    verlauf: list[BudgetVerlaufPunkt]
    kostensatz_stunde: str | None = None
    kostensatz_fehlt: bool
    budget_reserve: str | None = None
