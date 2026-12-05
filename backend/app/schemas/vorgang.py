from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.kontakt import AnsprechpartnerEintrag
from app.schemas.vor_ort_kontakt import VorOrtHauptkontaktKurz, VorOrtKontaktZugeordnet

PartnerFreigabeStatus = Literal["vorgeschlagen", "angenommen", "abgelehnt"]

VorgangAbrechnungsart = Literal[
    "pauschale", "aufwand", "festpreis", "wartungsvertrag", "gewaehrleistung"
]
Leistungstyp = Literal["installation", "pruefung", "wartung", "stoerung", "beratung", "planung"]
VorgangStatus = Literal[
    "neu", "geplant", "in_arbeit", "wartet_kunde", "abgeschlossen", "abgerechnet", "storniert"
]
# "abgerechnet" bewusst ausgenommen: dieser Status wird ausschliesslich vom
# Rechnungs-Workflow gesetzt (app/api/routes/rechnungen.py, beim Bezahlen
# einer verknuepften Rechnung), nicht per direktem PATCH auf den Vorgang --
# sonst liesse sich ein Vorgang als abgerechnet markieren, ohne dass je eine
# bezahlte Rechnung dafuer existiert.
VorgangStatusSetzbar = Literal[
    "neu", "geplant", "in_arbeit", "wartet_kunde", "abgeschlossen", "storniert"
]


def _einheit_trimmen(v: str | None) -> str | None:
    return v.strip() or None if v is not None else None


class VorgangCreate(BaseModel):
    vorgangsnummer: str | None = None
    kunde_id: UUID
    anlage_id: UUID | None = None
    # Weitere Anlagen zusaetzlich zur einzelnen anlage_id (der "Haupt-
    # Anlage") -- v.a. wenn beim Standort mehrere Anlagen automatisch mit
    # in den Vorgang uebernommen werden (siehe app/models/vorgang_anlage.py).
    weitere_anlage_ids: list[UUID] = Field(default_factory=list)
    standort_id: UUID | None = None
    # Lage innerhalb des Standorts; bei auftrag_id aus dem Auftrag vorbelegt, wenn nicht gesetzt.
    einheit: str | None = None
    vertrag_id: UUID | None = None
    parent_vorgang_id: UUID | None = None
    projekt_id: UUID | None = None
    auftrag_id: UUID | None = None
    titel: str
    beschreibung: str | None = None
    abrechnungsart: VorgangAbrechnungsart
    leistungstyp: Leistungstyp
    prioritaet: int = Field(default=3, ge=1, le=5)
    faelligkeit_am: datetime | None = None
    # Optionale Adresse direkt am Vorgang, falls kein Standort angelegt
    # werden soll (z.B. einmaliger Auftrag).
    adresse: dict | None = None
    # Von der Offline-Outbox vergeben (Nacharbeit): macht einen Sync-Retry
    # sicher idempotent, dasselbe Muster wie VorgangEventCreate.client_uuid.
    client_uuid: UUID | None = None

    _einheit_trimmen = field_validator("einheit")(_einheit_trimmen)

    @field_validator("titel")
    @classmethod
    def _titel_nicht_leer(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Titel darf nicht leer sein")
        return v


class VorgangAnlagenHinzufuegen(BaseModel):
    anlage_ids: list[UUID]


class VorgangFolgeAuftragErstellen(BaseModel):
    leistungstyp: Leistungstyp


class VorgangUpdate(BaseModel):
    titel: str | None = None
    beschreibung: str | None = None
    kunde_id: UUID | None = None
    anlage_id: UUID | None = None
    standort_id: UUID | None = None
    einheit: str | None = None
    vertrag_id: UUID | None = None
    projekt_id: UUID | None = None
    auftrag_id: UUID | None = None
    abrechnungsart: VorgangAbrechnungsart | None = None
    leistungstyp: Leistungstyp | None = None
    status: VorgangStatusSetzbar | None = None
    prioritaet: int | None = Field(default=None, ge=1, le=5)
    faelligkeit_am: datetime | None = None
    adresse: dict | None = None
    # Manuelle (Neu-)Zuweisung durch mandant_admin/Dispo -- unabhaengig vom
    # Selbst-Uebernehmen-Endpoint (siehe app/api/routes/vorgaenge.py:
    # uebernehmen). Explizit auf null setzbar, um die Zuweisung aufzuheben.
    zugewiesener_user_id: UUID | None = None
    # Nur zusammen mit status="wartet_kunde" gueltig: ueberschreibt die
    # Wiedervorlage-Frist (Tage ab jetzt) fuer diesen einen Vorgang. Fehlt
    # es, greift der Mandanten- bzw. globale Default (siehe
    # app/api/routes/vorgaenge.py und Mandant.wiedervorlage_standard_tage).
    wiedervorlage_tage: int | None = Field(default=None, gt=0)

    _einheit_trimmen = field_validator("einheit")(_einheit_trimmen)

    @field_validator("titel")
    @classmethod
    def _titel_nicht_leer(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip()
        if not v:
            raise ValueError("Titel darf nicht leer sein")
        return v


class VorgangRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    # Herkunft: "ki" bei Anlage per KI-Assistent (MCP), sonst "app" (Migration 0129).
    erstellt_via: Literal["app", "ki"] = "app"
    vorgangsnummer: str
    kunde_id: UUID
    anlage_id: UUID | None
    standort_id: UUID | None
    einheit: str | None
    vertrag_id: UUID | None
    parent_vorgang_id: UUID | None
    projekt_id: UUID | None
    auftrag_id: UUID | None
    dauerauftrag_id: UUID | None
    titel: str
    beschreibung: str | None
    abrechnungsart: VorgangAbrechnungsart
    leistungstyp: Leistungstyp
    status: VorgangStatus
    prioritaet: int
    faelligkeit_am: datetime | None
    adresse: dict | None
    zugewiesener_user_id: UUID | None
    # Nicht persistiert, sondern in get_vorgang/update_vorgang/uebernehmen
    # transient auf dem ORM-Objekt gesetzt -- erspart dem Frontend einen
    # zusaetzlichen User-Fetch nur fuer den Namen.
    zugewiesener_name: str | None = None
    # Ebenfalls transient (siehe app/services/vorgang_verknuepfung_service.py):
    # Namen fuer den Pfad Projekt > Auftrag. Bei einem eigenstaendig gefuehrten
    # Vorgang sind projekt_id/auftrag_id und beide Namen fuer Nutzer ohne Recht
    # vorgaenge.eigenstaendig_setzen serverseitig null.
    projekt_name: str | None = None
    auftrag_titel: str | None = None
    # Auftragsnummer (A-00001) und Stellung im Auftrag fuer "Einsatz 2 von 4"; wie auftrag_titel bei
    # eigenstaendig gefuehrten Vorgaengen ohne Recht ausgeblendet (auftragsnummer null, Anzahl 0).
    auftragsnummer: str | None = None
    einsatz_position: int = 0
    auftrag_einsaetze_gesamt: int = 0
    # Feed/Listen: Hauptkontakt der naechsten Ebene (Vorgang, Auftrag, Projekt), im Batch gesetzt.
    hauptkontakt_vor_ort: VorOrtHauptkontaktKurz | None = None
    # Nur im Detail (GET /api/vorgaenge/{id}): alle effektiven Kontakte vor Ort mit Herkunft sowie
    # Sachbearbeitung und Zeichen des Auftraggebers ueber den Auftrag.
    vor_ort_kontakte: list[VorOrtKontaktZugeordnet] = Field(default_factory=list)
    auftraggeber_ansprechpartner: AnsprechpartnerEintrag | None = None
    auftrag_kunden_referenz: str | None = None
    verknuepfung_eigenstaendig: bool = False
    verknuepfung_eigenstaendig_am: datetime | None = None
    verknuepfung_eigenstaendig_von_name: str | None = None
    # Darf der aktuelle Nutzer den Schalter "Eigenstaendig fuehren" an
    # DIESEM Vorgang bedienen (Recht + Scope)?
    darf_eigenstaendig_setzen: bool = False
    last_activity_at: datetime
    abgeschlossen_am: datetime | None
    erstellt_von_kundenportal_zugang_id: UUID | None
    erstellt_von: UUID | None
    wiedervorlage_am: datetime | None
    partner_id: UUID | None
    partner_freigabe_status: PartnerFreigabeStatus | None
    partner_ablehnung_grund: str | None
    partner_honorar_netto: Decimal | None
    created_at: datetime
    updated_at: datetime
