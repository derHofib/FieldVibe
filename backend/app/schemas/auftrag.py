from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.kontakt import AnsprechpartnerEintrag
from app.schemas.kunde_kurz import RechnungAnKurz
from app.schemas.vorgang import VorgangCreate, VorgangStatus
from app.schemas.vorgang_event import VorgangEventRead

AuftragStatus = Literal["angebot", "offen", "in_arbeit", "abgeschlossen", "abgerechnet", "storniert"]
# Der Status wird aus den Einsaetzen abgeleitet (DB-Trigger); manuell nur diese: "angebot" (noch nicht beauftragt),
# "offen" (stornierten Auftrag wieder oeffnen) und "storniert". "in_arbeit"/"abgeschlossen"/"abgerechnet"
# ergeben sich aus den Einsaetzen bzw. dem Rechnungs-Workflow (Vorbild VorgangStatusSetzbar).
AuftragStatusSetzbar = Literal["angebot", "offen", "storniert"]


def _text_oder_none(v: str | None) -> str | None:
    if v is None:
        return v
    return v.strip() or None


class EinsatzErstellen(VorgangCreate):
    """Erster Einsatz beim Anlegen eines Auftrags: der Auftrag steht dann schon fest, auftrag_id ist nicht setzbar."""

    auftrag_id: None = None


class AuftragCreate(BaseModel):
    projekt_id: UUID | None = None
    kunde_id: UUID | None = None
    # Leistungsort: Standort muss zum Kunden gehoeren, ansprechpartner_id in kunden.ansprechpartner stehen.
    standort_id: UUID | None = None
    einheit: str | None = None
    ansprechpartner_id: UUID | None = None
    kunden_referenz: str | None = None
    # Abweichender Rechnungsempfaenger (z. B. WEG); None = Auftraggeber.
    rechnung_an_kunde_id: UUID | None = None
    titel: str
    beschreibung: str | None = None
    # Legt Auftrag und ersten Einsatz in einem Schritt an (Antwort dann mit Einsatz).
    erster_einsatz: EinsatzErstellen | None = None

    _trimmen = field_validator("einheit", "kunden_referenz")(_text_oder_none)

    @field_validator("titel")
    @classmethod
    def _titel_nicht_leer(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Titel darf nicht leer sein")
        return v


class AuftragUpdate(BaseModel):
    projekt_id: UUID | None = None
    kunde_id: UUID | None = None
    standort_id: UUID | None = None
    einheit: str | None = None
    ansprechpartner_id: UUID | None = None
    kunden_referenz: str | None = None
    rechnung_an_kunde_id: UUID | None = None
    titel: str | None = None
    beschreibung: str | None = None
    status: AuftragStatusSetzbar | None = None
    ist_nachtrag: bool | None = None
    # Nur mit projekte.budget_sehen setzbar (sonst 403).
    kosten_plan: Decimal | None = Field(default=None, ge=0)

    _trimmen = field_validator("einheit", "kunden_referenz")(_text_oder_none)

    @field_validator("titel")
    @classmethod
    def _titel_nicht_leer(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip()
        if not v:
            raise ValueError("Titel darf nicht leer sein")
        return v


class AuftragStandortKurz(BaseModel):
    id: UUID
    bezeichnung: str
    adresse: dict


class AuftragPerson(BaseModel):
    user_id: UUID
    name: str


class AuftragLaeuft(BaseModel):
    user_id: UUID
    name: str
    start_at: datetime
    vorgang_id: UUID


class AuftragNaechsterTermin(BaseModel):
    start_at: datetime
    ende_at: datetime | None = None
    vorgang_id: UUID
    einsatz_titel: str
    user_name: str | None = None


class AuftragRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    auftragsnummer: str
    # Herkunft: "ki" bei Anlage per KI-Assistent (MCP), sonst "app" (Migration 0129).
    erstellt_via: Literal["app", "ki"] = "app"
    projekt_id: UUID | None
    kunde_id: UUID | None
    standort_id: UUID | None
    einheit: str | None
    ansprechpartner_id: UUID | None
    kunden_referenz: str | None
    rechnung_an_kunde_id: UUID | None = None
    titel: str
    beschreibung: str | None
    status: AuftragStatus
    erstellt_von: UUID | None = None
    # Nachtrag zu einem Hauptauftrag (Projektbudget, seit 0134); die Plankosten stehen nur im Budget.
    ist_nachtrag: bool = False
    created_at: datetime
    updated_at: datetime
    # Nicht persistiert, sondern in den Routen transient gesetzt (gleiches
    # Muster wie VorgangRead.zugewiesener_name) -- erspart dem Frontend
    # zusaetzliche Kunde/Vorgang-Anzahl-Abfragen fuer die Tabellen-Ansicht.
    kunde_name: str | None = None
    vorgaenge_gesamt: int = 0
    projekt_name: str | None = None
    # Geschlossene Vorgaenge (abgeschlossen/abgerechnet/storniert, also
    # VORGANG_STATUS_GESCHLOSSEN). Bewusst inklusive storniert, weil
    # vorgaenge_gesamt stornierte mitzaehlt -- sonst erreichte ein Auftrag mit
    # einem stornierten Vorgang nie "alle erledigt".
    vorgaenge_erledigt: int = 0
    # Aufgeloest aus standort_id bzw. kunden.ansprechpartner; nicht gefunden (z. B. Ansprechpartner
    # inzwischen entfernt) -> None.
    standort: AuftragStandortKurz | None = None
    ansprechpartner: AnsprechpartnerEintrag | None = None
    rechnung_an: RechnungAnKurz | None = None
    # Aus den (sichtbaren, nicht stornierten) Einsaetzen abgeleitet; Alias der beiden vorgaenge_*-Zaehler.
    einsaetze_gesamt: int = 0
    einsaetze_erledigt: int = 0
    # Fruehste Faelligkeit bzw. hoechste Prioritaet (5 = dringend) der noch offenen Einsaetze.
    faelligkeit_am: datetime | None = None
    prioritaet: int | None = None
    # Vom ersten Einsatz (kleinste einsatz_position).
    leistungstyp: str | None = None
    abrechnungsart: str | None = None
    zustaendige: list[AuftragPerson] = Field(default_factory=list)
    laeuft: AuftragLaeuft | None = None
    naechster_termin: AuftragNaechsterTermin | None = None
    # Fuer die flache Ansicht eines Ein-Einsatz-Auftrags.
    erster_einsatz_id: UUID | None = None


class EinsatzKurz(BaseModel):
    id: UUID
    vorgangsnummer: str
    titel: str
    status: VorgangStatus
    einsatz_position: int
    zugewiesener_user_id: UUID | None = None
    zugewiesener_name: str | None = None
    partner_name: str | None = None
    faelligkeit_am: datetime | None = None
    prioritaet: int
    leistungstyp: str
    naechster_termin_start: datetime | None = None
    # Erster und letzter Termin (auch vergangene), damit erledigte Einsätze ihr Datum behalten.
    termin_von: datetime | None = None
    termin_bis: datetime | None = None
    zeit_minuten: int = 0
    laeuft: bool = False
    # Einsatz, den der Nutzer nicht sehen darf: nur Nummer, Titel, Status und Position.
    nur_kurz: bool = False


class AuftragSummen(BaseModel):
    zeit_minuten: int = 0
    # Heute ohne eigene Quelle im Auftrag, bleibt null (Vertrag 3).
    positionen_netto: str | None = None
    angebot_netto: str | None = None
    abgerechnet_netto: str = "0.00"
    offene_maengel: int = 0
    anlagen: int = 0
    dokumente: int = 0
    verlauf: int = 0


class AuftragDetail(AuftragRead):
    einsaetze: list[EinsatzKurz] = Field(default_factory=list)
    summen: AuftragSummen = Field(default_factory=AuftragSummen)


AuftragDokumentArt = Literal["angebot", "rechnung", "abschlag", "formular", "foto", "datei", "mail", "telefonat"]


class AuftragDokument(BaseModel):
    art: AuftragDokumentArt
    id: str
    titel: str
    untertitel: str | None = None
    datum: datetime
    status: str | None = None
    betrag_netto: str | None = None
    vorgang_id: UUID | None = None
    vorgangsnummer: str | None = None
    # Nur in der Projekt-Dateiliste "aus Auftraegen" gesetzt.
    auftragsnummer: str | None = None
    # Frontend-Pfad, wo es eine Seite gibt (z. B. /rechnungen/{id}), sonst null.
    link: str | None = None
    download_url: str | None = None
    vorschau_url: str | None = None


class AuftragVerlaufEintrag(VorgangEventRead):
    # None = Eintrag direkt am Auftrag (Kommentar), sonst der Einsatz, an dem das Ereignis hing.
    vorgang_id: UUID | None = None
    vorgangsnummer: str | None = None
    auftrag_id: UUID | None = None
    # Name des Autors (Nutzer); None bei System-/Portal-Eintraegen. Spart dem Office das Laden der Nutzerliste.
    autor_name: str | None = None


class AuftragKommentarCreate(BaseModel):
    body: str
    kundensichtbar: bool = False

    @field_validator("body")
    @classmethod
    def _body_nicht_leer(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Kommentar darf nicht leer sein")
        return v


class EinsatzReihenfolge(BaseModel):
    vorgang_ids: list[UUID]
