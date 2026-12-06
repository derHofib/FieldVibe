import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Numeric,
    SmallInteger,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.erstellt_via import erstellt_via_check, erstellt_via_spalte
from app.db.base import Base, SoftDeleteMixin, TimestampMixin

RECHNUNG_STATUS = ("entwurf", "versendet", "teilweise_bezahlt", "bezahlt", "storniert")
# Muss mit der CHECK-Constraint aus Migration 0108 uebereinstimmen. Storno-
# Belege behalten 'rechnung' und sind ueber ist_storno gekennzeichnet.
RECHNUNGSARTEN = ("rechnung", "abschlag", "schluss", "gutschrift")
# Muss mit der CHECK-Constraint aus Migration 0109 uebereinstimmen.
E_RECHNUNG_PROFILE = ("en16931", "xrechnung")
RECHNUNG_ZAHLUNGSARTEN = ("ueberweisung", "bar", "karte", "lastschrift", "sonstiges")

# Muss mit der CHECK-Constraint ck_rechnung_positionen_quelle_valid
# (Migration 0086) uebereinstimmen. NULL = manuell eingetragene Position.
RECHNUNG_POSITION_QUELLEN = ("material", "zeit", "fahrzeit", "fahrtkosten", "leistung")

# Steuerkategorien nach EN 16931 / UNTDID 5305: S = Regel-/ermaessigter Satz,
# Z = 0 % (z. B. PV nach § 12 Abs. 3 UStG), E = steuerbefreit (z. B.
# Kleinunternehmer § 19), AE = Reverse Charge (§ 13b UStG). Muss mit den
# CHECK-Constraints aus Migration 0104 uebereinstimmen.
RECHNUNG_STEUER_KATEGORIEN = ("S", "Z", "E", "AE")
# Muss mit den Schluesseln von steuer_service.STEUER_GRUENDE uebereinstimmen.
RECHNUNG_STEUER_GRUENDE = ("pv_12_3", "reverse_charge_13b", "kleinunternehmer_19", "sonstige_befreiung")
# Muss mit der CHECK-Constraint aus Migration 0136 uebereinstimmen.
RECHNUNG_ZEILENTYPEN = ("position", "titel")


class Rechnung(SoftDeleteMixin, TimestampMixin, Base):
    __tablename__ = "rechnungen"
    __table_args__ = (
        UniqueConstraint("mandant_id", "rechnungsnummer", name="uq_rechnungen_mandant_rechnungsnummer"),
        CheckConstraint(f"status IN {RECHNUNG_STATUS}", name="ck_rechnungen_status_valid"),
        erstellt_via_check(),
        CheckConstraint(f"rechnungsart IN {RECHNUNGSARTEN}", name="ck_rechnungen_rechnungsart_valid"),
        CheckConstraint(
            "gutschrift_grund IS NULL OR char_length(gutschrift_grund) <= 200",
            name="ck_rechnungen_gutschrift_grund_laenge",
        ),
        CheckConstraint(
            f"e_rechnung_profil IS NULL OR e_rechnung_profil IN {E_RECHNUNG_PROFILE}",
            name="ck_rechnungen_e_rechnung_profil_valid",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    mandant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False
    )
    kunde_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("kunden.id"), nullable=False
    )
    vorgang_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("vorgaenge.id"), nullable=True
    )
    # Aus dem Vorgang abgeleitet (Trigger beleg_auftrag_fuellen), kann aber auch direkt gesetzt werden.
    auftrag_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("auftraege.id"), nullable=True, index=True
    )
    rechnungsnummer: Mapped[str] = mapped_column(Text, nullable=False)
    # Zeitpunkt der Leistung/Lieferung (§14 Abs. 4 Nr. 6 UStG) -- kann vom
    # Rechnungsdatum abweichen (z.B. Rechnung erst Tage nach Auftragsende).
    leistungsdatum: Mapped[date | None] = mapped_column(Date, nullable=True)
    betrag_netto: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    mwst_satz: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("19.00"))
    status: Mapped[str] = mapped_column(Text, nullable=False, default="entwurf")
    faellig_am: Mapped[date | None] = mapped_column(Date)
    erstellt_via: Mapped[str] = erstellt_via_spalte()
    erstellt_von: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    versendet_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    bezahlt_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Mahnwesen (Nacharbeit): 0 = keine Mahnung, steigt mit jedem Eskalations-
    # Lauf des Workers fuer weiterhin ueberfaellige, unbezahlte Rechnungen.
    mahnstufe: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    letzte_mahnung_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # True auf dem Storno-Beleg selbst (negative Positionen, storniert eine
    # andere Rechnung) -- nie auf der urspruenglichen Rechnung gesetzt.
    ist_storno: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Nur auf dem Storno-Beleg gesetzt: welche Rechnung er stornoriert. GoBD
    # verbietet, eine einmal versendete Rechnung zu aendern oder zu loeschen
    # -- die Korrektur braucht einen eigenen, referenzierten Gegenbeleg statt
    # eines simplen Status-Flips (siehe rechnung_service.erstelle_stornorechnung).
    storniert_rechnung_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rechnungen.id"), nullable=True
    )
    # Unveraenderliches Abbild des tatsaechlich versendeten PDFs (S3/MinIO-
    # Objektschluessel) -- ab dem Versand-Zeitpunkt archiviert statt bei
    # jedem Abruf neu erzeugt, damit spaetere Aenderungen an Firmendaten/Logo
    # das bereits verschickte Dokument nicht nachtraeglich veraendern.
    pdf_object_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Analog zu pdf_object_key: die zum Versand-Zeitpunkt eingebettete
    # ZUGFeRD-XML wird zusaetzlich einzeln archiviert, damit sie auch ohne
    # das PDF abrufbar ist (siehe GET /rechnungen/{id}/xml). NULL, wenn
    # E-Rechnung fuer den Mandanten nicht aktiv war oder die
    # EN16931-Vollstaendigkeitspruefung zum Versand-Zeitpunkt fehlschlug --
    # in beiden Faellen wurde stillschweigend nur ein normales PDF erzeugt.
    xml_object_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    # SHA-256 der beim Versand archivierten Objekte (Migration 0114); NULL bei Altbestand.
    # Der Pruef-Endpoint vergleicht sie mit dem tatsaechlichen S3-Inhalt.
    pdf_sha256: Mapped[str | None] = mapped_column(Text, nullable=True)
    xml_sha256: Mapped[str | None] = mapped_column(Text, nullable=True)
    rechnungsart: Mapped[str] = mapped_column(Text, nullable=False, default="rechnung", server_default="rechnung")
    # Angebot, aus dem Rechnung/Abschlag/Schlussrechnung entstanden ist; die
    # Summe der Abschlaege je Angebot und die Anrechnung laufen darueber.
    angebot_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("angebote.id"), nullable=True, index=True
    )
    # Nur bei Gutschriften: die Ursprungsrechnung.
    bezug_rechnung_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rechnungen.id"), nullable=True, index=True
    )
    # Nur bei Gutschriften: Grund, steht auf dem Beleg (PDF und E-Rechnung).
    gutschrift_grund: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Beim Versand festgehalten (GoBD): Profil der erzeugten E-Rechnung und die
    # Leitweg-ID, die darin stand. NULL bei Entwuerfen und Belegen ohne E-Rechnung.
    e_rechnung_profil: Mapped[str | None] = mapped_column(Text, nullable=True)
    leitweg_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    # "Ihr Zeichen" des Kunden (BT-13) und Leistungsort-Snapshot {bezeichnung, strasse, plz, ort, land};
    # im Entwurf aenderbar, ab Versand fest (GoBD).
    kunden_referenz: Mapped[str | None] = mapped_column(Text, nullable=True)
    leistungsort: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    # "Ihr Zeichen" des Kunden (BT-13) und Leistungsort-Snapshot {bezeichnung, strasse, plz, ort, land};
    # im Entwurf aenderbar, ab Versand fest (GoBD).
    kunden_referenz: Mapped[str | None] = mapped_column(Text, nullable=True)
    leistungsort: Mapped[dict | None] = mapped_column(JSONB, nullable=True)


class RechnungPosition(Base):
    __tablename__ = "rechnung_positionen"
    __table_args__ = (
        CheckConstraint(
            f"quelle IS NULL OR quelle IN {RECHNUNG_POSITION_QUELLEN}", name="ck_rechnung_positionen_quelle_valid"
        ),
        CheckConstraint(
            f"steuer_kategorie IN {RECHNUNG_STEUER_KATEGORIEN}",
            name="ck_rechnung_positionen_steuer_kategorie_valid",
        ),
        CheckConstraint(
            "steuer_kategorie = 'S' OR steuer_satz = 0", name="ck_rechnung_positionen_steuer_satz_zu_kategorie"
        ),
        CheckConstraint(
            "steuer_satz >= 0 AND steuer_satz <= 100", name="ck_rechnung_positionen_steuer_satz_bereich"
        ),
        CheckConstraint(
            f"steuer_grund IS NULL OR steuer_grund IN {RECHNUNG_STEUER_GRUENDE}",
            name="ck_rechnung_positionen_steuer_grund_valid",
        ),
        CheckConstraint(
            "steuer_grund_text IS NULL OR char_length(steuer_grund_text) <= 200",
            name="ck_rechnung_positionen_steuer_grund_text_laenge",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    mandant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False
    )
    rechnung_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rechnungen.id", ondelete="CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    beschreibung: Mapped[str] = mapped_column(Text, nullable=False)
    menge: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=Decimal("1"))
    einheit: Mapped[str] = mapped_column(Text, nullable=False, default="Stk")
    einzelpreis: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    # Titel gliedern nur (Menge/Preis 0, per CHECK erzwungen); Ordnungszahl und
    # Zwischensumme werden berechnet, siehe angebot_gliederung.
    zeilentyp: Mapped[str] = mapped_column(Text, nullable=False, default="position", server_default="position")
    ebene: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=1, server_default="1")
    # Steuer je Position (Migration 0104). Die Anlage-Stellen setzen beides
    # bewusst (Vorbelegung aus dem Beleg siehe steuer_service); der ORM-Default
    # spiegelt nur Rechnung.mwst_satz und faengt direkt gebaute Positionen
    # (Tests, Skripte) ab. Kein DB-Default fuer den Satz.
    steuer_kategorie: Mapped[str] = mapped_column(Text, nullable=False, default="S", server_default="S")
    steuer_satz: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("19.00"))
    # Grund fuer Z/E/AE (Migration 0105); NULL bei S und bei Altbestand E/0.
    steuer_grund: Mapped[str | None] = mapped_column(Text)
    steuer_grund_text: Mapped[str | None] = mapped_column(Text)
    # Stufe 4 (docs/konzepte/ZEITERFASSUNG.md Abschnitt 8): woher diese
    # Position stammt -- steuert beim Entfernen, welche Zeiterfassung-
    # Eintraege wieder auf 'gebucht' zurueckgesetzt werden (siehe
    # app/services/rechnung_service.py). NULL bei manuell eingetragenen
    # Positionen.
    quelle: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Sammelrechnung: aus welchem Vorgang die Position stammt -- Grundlage
    # fuers gezielte Entsperren der Zeiterfassung dieses einen Vorgangs.
    # NULL bei manuellen Positionen und Altbestand ohne Vorgangsbezug.
    vorgang_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("vorgaenge.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Nur bei quelle="leistung": Grundlage fuers gezielte Freigeben der
    # SVS-gekoppelten Zeit dieser LV-Position beim Entfernen der Position.
    lv_position_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("leistungsverzeichnis_positionen.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    # Nur bei quelle="material": Grundlage fuers gezielte Freigeben der
    # MaterialVerwendungen dieses Materials am Vorgang beim Entfernen.
    material_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("material.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Nur bei der Abzugsposition einer Schlussrechnung: die angerechnete
    # Abschlagsrechnung. Steuerfelder der Position sind identisch zu denen des
    # Abschlags, damit die Gruppenrechnung die Reststeuer von selbst ergibt.
    abschlag_rechnung_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rechnungen.id"), nullable=True, index=True
    )
    # Nur bei Gutschriftspositionen: die Originalposition, die sie zuruecknehmen.
    bezug_position_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rechnung_positionen.id"), nullable=True, index=True
    )


class RechnungZahlung(Base):
    """Buchungsprotokoll fuer Zahlungseingaenge -- rein additiv (kein Update/
    Delete auf einer Zeile), analog zu EingangsrechnungZahlung/MaterialBewegung:
    eine Zahlung ist ein Ereignis mit eigenem Zeitstempel, keine nachtraeglich
    editierbare Belegzeile. Zahlungen sind Bewegungsdaten, kein Belegtinhalt --
    sie duerfen daher auch nach dem GoBD-Versandzeitpunkt der Rechnung
    hinzukommen, ohne das archivierte PDF zu beruehren (siehe
    rechnung_service.archiviere_pdf/pdf_bytes_fuer, die nur betrag_netto/
    mwst_satz/Positionen lesen).

    Abweichend von EingangsrechnungZahlung (dort betrag > 0): hier
    betrag <> 0, weil eine Fehlbuchung als negative Gegenbuchung mit
    storniert_zahlung_id korrigiert wird statt geloescht/geaendert zu werden --
    Ruecklastschriften und Fehlerfassungen sind auf der Debitorenseite real."""

    __tablename__ = "rechnung_zahlungen"
    __table_args__ = (
        CheckConstraint("betrag <> 0", name="ck_rechnung_zahlungen_betrag_nicht_null"),
        CheckConstraint(
            f"zahlungsart IS NULL OR zahlungsart IN {RECHNUNG_ZAHLUNGSARTEN}",
            name="ck_rechnung_zahlungen_zahlungsart_valid",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    mandant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False
    )
    rechnung_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rechnungen.id", ondelete="CASCADE"), nullable=False
    )
    betrag: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    # Frei waehlbar (nicht zwingend "heute") -- das ist der Kernpunkt: ein
    # Kontoauszug von letzter Woche muss rueckdatiert buchbar sein.
    datum: Mapped[date] = mapped_column(Date, nullable=False, default=date.today)
    zahlungsart: Mapped[str | None] = mapped_column(Text, nullable=True)
    notiz: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Nur auf der Gegenbuchung gesetzt: welche Zahlung sie korrigiert.
    storniert_zahlung_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rechnung_zahlungen.id"), nullable=True
    )
    erstellt_von: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
