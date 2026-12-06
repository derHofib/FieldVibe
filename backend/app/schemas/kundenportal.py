from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.auftrag import AuftragStatus
from app.schemas.vor_ort_kontakt import VorOrtRolle
from app.schemas.vorgang import Leistungstyp, VorgangStatus
from app.schemas.vorgang_anfrage import VorgangAnfrageKontakt, VorgangAnfrageStatus
from app.schemas.vorgang_event import EventType


class KundenportalLinkInfo(BaseModel):
    """Oeffentliche Antwort fuer den personalisierten Login-Link (kein Auth
    noetig, keine sensiblen Daten): ein Link pro Kunde, den jeder
    Mitarbeiter dieses Kunden nutzen kann -- zeigt nur Name/Logo des Kunden
    zur Wiedererkennung, das Passwort bleibt in jedem Fall Pflicht und ist
    weiterhin an den jeweils eigenen KundenportalZugang gebunden."""

    kunde_name: str
    mandant_name: str
    hat_logo: bool


class CurrentKunde(BaseModel):
    zugang_id: UUID
    kunde_id: UUID
    kunde_name: str
    name: str
    email: str
    # Mandanten-Kontext fuer die Impressum-/Datenschutz-Links im angemeldeten
    # Portal (GET /api/public/rechtliches?portal_slug=...).
    portal_slug: str | None = None
    # Kundentyp (z. B. hausverwaltung): steuert im Portal die Wortwahl (Liegenschaft statt Standort).
    kunde_typ: str | None = None


class KundenportalZugangUpdate(BaseModel):
    name: str | None = None
    aktiv: bool | None = None
    # Fallback ohne konfiguriertes SMTP (siehe app/services/email_service.py):
    # ein Mitarbeiter kann das Passwort direkt neu setzen, statt den Zugang
    # deaktivieren und neu anlegen zu muessen.
    password: str | None = None


class KundenAngebotAntwort(BaseModel):
    status: str
    # Nur im B2C-Ablauf Pflicht (Button-Loesung § 312j Abs. 3 BGB): der Kunde
    # bestaetigt die Zahlungspflicht und die Kenntnisnahme der Belehrung, die
    # er in genau dieser Version gesehen hat.
    bestaetigung: bool | None = None
    belehrung_version: str | None = None
    # Hash der Fassung, die der Kunde auf dem Bildschirm hatte; weicht sie ab,
    # wurde das Angebot zwischenzeitlich geaendert (409).
    fassung_sha256: str | None = None


class KundenAngebotWiderruf(BaseModel):
    # Zweite Stufe des Widerrufsbuttons: ohne ausdrueckliche Bestaetigung
    # (Seite "Widerruf bestaetigen") kein Widerruf.
    bestaetigung: bool = False


class KundenPasswortVergessenRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class KundenPasswortResetRequest(BaseModel):
    token: str
    new_password: str


class KundenportalZugangRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    kunde_id: UUID
    email: str
    name: str
    aktiv: bool
    created_at: datetime
    updated_at: datetime


class KundenStandortCreate(BaseModel):
    bezeichnung: str
    adresse: dict = Field(default_factory=dict)
    geo_lat: float | None = None
    geo_lng: float | None = None


class KundenAnlageCreate(BaseModel):
    standort_id: UUID | None = None
    bezeichnung: str
    adresse: dict = Field(default_factory=dict)
    anlagentyp: str | None = None
    geo_lat: float | None = None
    geo_lng: float | None = None


class VorOrtKontaktPortalRead(BaseModel):
    """Kontakt vor Ort aus Sicht des Auftraggebers: nur eigene, nicht anonymisierte Kontakte, ohne E-Mail."""

    name: str | None
    rolle: VorOrtRolle
    einheit: str | None
    telefon: str | None
    erreichbarkeit: str | None
    hinweis: str | None


class VorgangPortalRead(BaseModel):
    """Whitelist fuer den Endkunden: bewusst ohne Honorar-/Partner-Felder,
    Abrechnungsart, Prioritaet, Wiedervorlage und interne Nutzer-IDs
    (Datenminimierung, Einkaufspreise des Betriebs sind Geschaeftsgeheimnis).
    Neue Vorgang-Felder erscheinen hier nie automatisch."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    vorgangsnummer: str
    titel: str
    beschreibung: str | None
    leistungstyp: Leistungstyp
    status: VorgangStatus
    faelligkeit_am: datetime | None
    anlage_id: UUID | None
    standort_id: UUID | None
    abgeschlossen_am: datetime | None
    last_activity_at: datetime
    created_at: datetime
    updated_at: datetime
    # Nur im Detail befuellt (Whitelist, ohne E-Mail); in der Liste leer.
    vor_ort_kontakte: list[VorOrtKontaktPortalRead] = Field(default_factory=list)


# Nur Ereignistypen, die fuer den Kunden eine Bedeutung haben -- zusaetzlich
# zum kundensichtbar-Flag, damit ein versehentlich freigegebenes
# Zeit-/Material-/Eingangsrechnungs-Event nie beim Kunden landet. Maengel
# und Rechnungsstatus sind ausdruecklich fuer den Kunden gewuenscht.
PORTAL_EVENT_TYPEN: tuple[str, ...] = (
    "kommentar",
    "status_change",
    "foto",
    "dokument",
    "angebot",
    "termin",
    "unterschrift",
    "formular",
    "leistung",
    "mangel",
    "rechnung_status",
    "system",
)


class VorgangEventPortalRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vorgang_id: UUID
    event_type: EventType
    is_system: bool
    body: str | None
    created_at: datetime
    foto_url: str | None = None
    foto_thumbnail_url: str | None = None
    unterschrift_url: str | None = None
    dokument_url: str | None = None
    dokument_dateiname: str | None = None


class AngebotPositionPortalRead(BaseModel):
    """Whitelist: ohne artikelnummer (interne Artikelstamm-Referenz) und
    positionstyp (interne Kalkulationsart)."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    position: int
    beschreibung: str
    menge: Decimal
    einheit: str
    einzelpreis: Decimal
    gesamt: Decimal
    # Gliederung ja, interne Kalkulation (Lohn-/Materialanteil, LV-Herkunft) nein.
    zeilentyp: str = "position"
    ebene: int = 1
    ordnungszahl: str | None = None
    zwischensumme: Decimal | None = None


class AngebotPortalRead(BaseModel):
    """Whitelist fuer den Endkunden: ohne erstellt_von, vorgang_id, kunde_id
    und updated_at."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    angebotsnummer: str
    status: str
    mwst_satz: Decimal
    gueltig_bis: date | None
    versendet_am: datetime | None
    angenommen_am: datetime | None
    abgelehnt_am: datetime | None
    created_at: datetime
    positionen: list[AngebotPositionPortalRead]
    gesamt_netto: Decimal
    gesamt_brutto: Decimal
    ist_abgelaufen: bool
    widerrufen_am: datetime | None = None
    fassung_sha256: str = ""
    # B2C-Ablauf gilt fuer diesen Kunden (Mandanteneinstellung + Kundentyp).
    verbraucherschutz: bool = False
    # Widerrufsbutton: moeglich = Button zeigen; Frist/Hinweis erklaeren, warum
    # er fehlt (abgelaufen, Rechnung schon versendet).
    widerruf_moeglich: bool = False
    widerruf_frist_bis: datetime | None = None
    widerruf_hinweis: str | None = None
    nachweis_referenz: str | None = None


class BelehrungPortalRead(BaseModel):
    version: str
    text: str
    # True = Mustertext des Systems, noch nicht vom Betrieb hinterlegt.
    ist_platzhalter: bool


class VerbraucherschutzPortalRead(BaseModel):
    """Angaben fuer den B2C-Annahmedialog. Auch fuer Nicht-Verbraucher
    abrufbar (verbraucherschutz=false), dann ohne Texte."""

    verbraucherschutz: bool
    widerrufsfrist_tage: int
    belehrung: BelehrungPortalRead | None = None
    widerrufsformular_text: str | None = None


class RechnungPositionPortalRead(BaseModel):
    """Whitelist: ohne quelle/vorgang_id/lv_position_id/material_id -- sie
    verraten die interne Herkunft (Zeiterfassung, Material, LV) der Zeile."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    position: int
    beschreibung: str
    menge: Decimal
    einheit: str
    einzelpreis: Decimal
    gesamt: Decimal


class RechnungPortalRead(BaseModel):
    """Whitelist fuer den Endkunden: bezahlter/offener Betrag und
    ist_ueberfaellig werden aus RechnungRead uebernommen, die einzelnen
    Zahlungen (Notiz, Zahlungsart, Bearbeiter) und die Mahn-Interna
    (mahnstufe, letzte_mahnung_am) bleiben draussen."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    rechnungsnummer: str
    status: str
    betrag_netto: Decimal
    mwst_satz: Decimal
    betrag_brutto: Decimal
    bezahlter_betrag: Decimal
    offener_betrag: Decimal
    ist_ueberfaellig: bool
    faellig_am: date | None
    leistungsdatum: date | None
    versendet_am: datetime | None
    bezahlt_am: datetime | None
    ist_storno: bool
    rechnungsart: str = "rechnung"
    gutschrift_grund: str | None = None
    created_at: datetime
    positionen: list[RechnungPositionPortalRead]


class StandortPortalRead(BaseModel):
    """Whitelist: ohne kunde_id, Geokoordinaten, updated_at und
    erstellt_von_kundenportal_zugang_id (interne Zugangs-ID)."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    bezeichnung: str
    adresse: dict
    aktiv: bool
    created_at: datetime


class AnlagePortalRead(BaseModel):
    """Whitelist: ohne notiz, stammdaten (AnlagenFeldDefinition kennt kein
    kundensichtbar-Flag), qr_code, Geokoordinaten, anschaffungsdatum,
    objekttyp, kunde_id und erstellt_von_kundenportal_zugang_id."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    standort_id: UUID | None
    bezeichnung: str
    adresse: dict
    anlagentyp: str | None
    hersteller: str | None
    modell: str | None
    seriennummer: str | None
    aktiv: bool
    created_at: datetime


class VorgangAnfragePortalRead(BaseModel):
    """Whitelist: die Kundeneingaben plus Status/Ablehnungsgrund; ohne
    kunde_id, kundenportal_zugang_id, vorgang_id, bearbeitet_von/-am."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    standort_id: UUID | None
    anlage_id: UUID | None
    titel: str
    beschreibung: str | None
    leistungstyp: Leistungstyp
    einheit: str | None = None
    kunden_referenz: str | None = None
    vor_ort_kontakte: list[VorgangAnfrageKontakt] = Field(default_factory=list)
    status: VorgangAnfrageStatus
    ablehnungsgrund: str | None
    created_at: datetime
    updated_at: datetime


class AuftragPortalTermin(BaseModel):
    start_at: datetime
    einsatz_titel: str


class AuftragPortalEinsatz(BaseModel):
    """Der Kunde sieht Einsaetze nur als Termine (Titel, Status, Termin), nie als interne Arbeitsschritte mit
    Zustaendigen, Zeiten oder Beschreibung."""

    id: UUID
    titel: str
    status: VorgangStatus
    termin_start: datetime | None = None


class AuftragPortalDokument(BaseModel):
    art: Literal["angebot", "rechnung", "abschlag", "formular"]
    id: str
    titel: str
    untertitel: str | None = None
    datum: datetime
    status: str | None = None
    betrag_netto: str | None = None
    # Portal-Frontendpfad bzw. Portal-API-Pfad; null, wo es im Portal keine Route gibt (z. B. Formulare).
    link: str | None = None
    download_url: str | None = None
    vorschau_url: str | None = None
    # Vertragsform von AuftragDokument (Office/Feld), im Portal immer null.
    vorgang_id: UUID | None = None
    vorgangsnummer: str | None = None


class AuftragPortalRead(BaseModel):
    id: UUID
    auftragsnummer: str
    titel: str
    status: AuftragStatus
    naechster_termin: AuftragPortalTermin | None = None
    einsaetze: list[AuftragPortalEinsatz] = Field(default_factory=list)
    dokumente: list[AuftragPortalDokument] = Field(default_factory=list)


class ProjektDateiPortalRead(BaseModel):
    id: UUID
    projekt_id: UUID
    projektnummer: str
    projekt_name: str
    ordner: str
    dateiname: str
    mime: str | None = None
    groesse: int
    stand: str | None = None
    created_at: datetime


class ProjektDateiPortalUrl(BaseModel):
    url: str
