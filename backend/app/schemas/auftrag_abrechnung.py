"""Abrechnungsstand eines Auftrags (Reiter "Abrechnung", Assistent "Rechnung aus Auftrag") und die Arbeitsliste
"Abrechenbar" der Rechnungen. Alles abgeleitet, nichts davon ist persistiert."""
from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.schemas.rechnung import RechnungPositionQuelle, RechnungVorgangAuswahlPosten


class AbrechenbarerPosten(BaseModel):
    quelle: RechnungPositionQuelle
    beschreibung: str
    menge: Decimal
    einheit: str
    # Zeit ohne SVS-Kopplung hat keinen Preis (0); der Stundensatz kommt erst beim Uebernehmen.
    einzelpreis: Decimal
    netto: Decimal
    lv_position_id: UUID | None = None
    material_id: UUID | None = None
    # Gleiche LV-Position bzw. gleiches Material steht im angenommenen Angebot; alles andere ist Mehraufwand.
    im_angebot: bool = False


class EinsatzAbrechnung(BaseModel):
    vorgang_id: UUID
    vorgangsnummer: str
    titel: str
    status: str
    fertig: bool
    naechster_termin_start: datetime | None = None
    stunden_ohne_satz: Decimal = Decimal("0")
    lohn_netto: Decimal = Decimal("0")
    material_netto: Decimal = Decimal("0")
    netto: Decimal = Decimal("0")
    posten: list[AbrechenbarerPosten] = Field(default_factory=list)


class AuftragBeleg(BaseModel):
    art: Literal["angebot", "rechnung"]
    id: UUID
    nummer: str
    # Nur Rechnungen: rechnung | abschlag | schluss | gutschrift.
    rechnungsart: str | None = None
    status: str
    created_at: datetime
    versendet_am: datetime | None = None
    # Angebot: angenommen_am, Rechnung: bezahlt_am.
    erledigt_am: datetime | None = None
    netto: Decimal
    brutto: Decimal
    offen: Decimal | None = None
    ist_ueberfaellig: bool = False
    ist_storno: bool = False


class AuftragErgebnis(BaseModel):
    """Deckungsbeitrag bisher; nur mit Recht projekte.budget_sehen (wie das Projektbudget)."""

    erloes_netto: Decimal
    material_kosten: Decimal
    lohn_kosten: Decimal
    lohn_minuten: int
    deckungsbeitrag: Decimal
    prozent: float | None = None
    kostensatz_fehlt: bool = False


class AuftragAbrechnung(BaseModel):
    angebot_id: UUID | None = None
    angebot_nummer: str | None = None
    angebot_status: str | None = None
    # Netto des angenommenen (sonst neuesten) Angebots; ohne Angebot None.
    auftragswert_netto: Decimal | None = None
    # Versendete, nicht stornierte Rechnungen (Entwuerfe zaehlen getrennt).
    abgerechnet_netto: Decimal = Decimal("0")
    entwurf_netto: Decimal = Decimal("0")
    bezahlt_netto: Decimal = Decimal("0")
    offen_brutto: Decimal = Decimal("0")
    noch_abzurechnen_netto: Decimal | None = None
    offene_posten_netto: Decimal = Decimal("0")
    offene_stunden_ohne_satz: Decimal = Decimal("0")
    belege: list[AuftragBeleg] = Field(default_factory=list)
    einsaetze: list[EinsatzAbrechnung] = Field(default_factory=list)
    # Schlussrechnung im Entwurf zum Angebot, in die Mehraufwand uebernommen werden kann.
    schluss_entwurf_id: UUID | None = None
    ergebnis: AuftragErgebnis | None = None


class RechnungAusAuftragPosten(RechnungVorgangAuswahlPosten):
    vorgang_id: UUID


class RechnungAusAuftragCreate(BaseModel):
    auftrag_id: UUID
    rechnungsart: Literal["rechnung", "abschlag", "schluss"] = "rechnung"
    # "angebot": Positionen aus dem angenommenen Angebot; Abschlag und Schlussrechnung gehen immer darueber.
    grundlage: Literal["aufwand", "angebot"] = "aufwand"
    # Alle offenen Posten dieser Einsaetze uebernehmen ...
    vorgang_ids: list[UUID] = Field(default_factory=list)
    # ... oder nur diese (z. B. Mehraufwand in die Schlussrechnung). Schliesst vorgang_ids aus.
    auswahl: list[RechnungAusAuftragPosten] | None = None
    stundensatz: Decimal = Field(default=Decimal("0"), ge=0)
    abschlag_prozent: Decimal | None = Field(default=None, gt=0, le=100)
    abschlag_netto: Decimal | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def _pruefen(self) -> "RechnungAusAuftragCreate":
        if self.auswahl is not None and self.vorgang_ids:
            raise ValueError("Entweder vorgang_ids oder auswahl angeben")
        angaben = (self.abschlag_prozent is not None) + (self.abschlag_netto is not None)
        if self.rechnungsart == "abschlag" and angaben != 1:
            raise ValueError("Für einen Abschlag genau eines von abschlag_prozent und abschlag_netto angeben")
        if self.rechnungsart != "abschlag" and angaben:
            raise ValueError("abschlag_prozent und abschlag_netto gelten nur bei rechnungsart abschlag")
        if self.rechnungsart == "abschlag" and (self.vorgang_ids or self.auswahl):
            raise ValueError("Ein Abschlag übernimmt keine Einsätze")
        return self


class AbrechenbarerAuftrag(BaseModel):
    auftrag_id: UUID
    auftragsnummer: str
    titel: str
    kunde_id: UUID | None = None
    kunde_name: str | None = None
    einsaetze_fertig: int
    netto: Decimal
    stunden_ohne_satz: Decimal
    # Juengster Abschluss eines fertigen Einsatzes mit offenen Posten.
    fertig_seit: datetime | None = None
    # Abrechnungsart des ersten Einsatzes (z. B. aufwand, festpreis).
    abrechnungsart: str | None = None
    hat_angebot: bool = False


class RechnungKennzahl(BaseModel):
    anzahl: int = 0
    betrag: Decimal = Decimal("0")


class RechnungKennzahlen(BaseModel):
    # Entwuerfe: Brutto; offen/ueberfaellig: noch offener Betrag; bezahlt_monat: Brutto der im laufenden Monat
    # vollstaendig bezahlten Rechnungen.
    entwuerfe: RechnungKennzahl
    offen: RechnungKennzahl
    ueberfaellig: RechnungKennzahl
    ueberfaellig_aelteste_tage: int = 0
    bezahlt_monat: RechnungKennzahl
