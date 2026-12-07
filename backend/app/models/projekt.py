import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    FetchedValue,
    ForeignKey,
    Integer,
    Numeric,
    SmallInteger,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.erstellt_via import erstellt_via_check, erstellt_via_spalte
from app.db.base import Base, SoftDeleteMixin, TimestampMixin

PROJEKT_AUFGABE_PRIORITAETEN = ("niedrig", "mittel", "hoch")
# 'aufgabe' = bisherige Kanban-/private Aufgabe ohne Zeitplan; die uebrigen
# Typen bilden den Gantt-Zeitplan (siehe app/services/zeitplan_service.py).
PROJEKT_AUFGABE_TYPEN = ("aufgabe", "phase", "schritt", "meilenstein")
PROJEKT_VERSCHIEBE_MODI = ("bei_konflikt", "immer")
PROJEKT_PHASEN = ("planung", "umsetzung", "abnahme", "abgeschlossen")
PROJEKT_ABHAENGIGKEIT_ARTEN = ("ende_anfang", "anfang_anfang", "ende_ende")


class Projekt(SoftDeleteMixin, TimestampMixin, Base):
    """Asana-artiges Kanban-Projekt fuer die Office-Oberflaeche -- eigene
    Aufgaben statt der bereits bestehenden, statusgetriebenen
    Vorgaenge-Kanban (siehe office/vorgaenge/VorgaengeKanban.tsx). Eine
    Aufgabe kann optional auf einen Vorgang verweisen (ProjektAufgabe.
    vorgang_id), ohne dass Projekte/Vorgaenge sonst irgendetwas
    miteinander zu tun haben.

    vertrag_id (optional) und die Vorgang-seitige Gegenstelle
    Vorgang.projekt_id (app/models/vorgang.py) sind eine zweite, davon
    unabhaengige Verwendung derselben Tabelle: ein Projekt kann zusaetzlich
    als Sammelklammer fuer mehrere Vorgaenge eines Vertrags dienen, ganz
    ohne eigene Kanban-Aufgaben zu haben. Beide Verwendungen schliessen sich
    nicht aus, sind aber unabhaengig voneinander nutzbar."""

    __tablename__ = "projekte"
    __table_args__ = (
        erstellt_via_check(),
        CheckConstraint(f"phase IN {PROJEKT_PHASEN}", name="phase_valid"),
        UniqueConstraint("mandant_id", "projektnummer", name="uq_projekte_mandant_projektnummer"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    vertrag_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("vertraege.id"), nullable=True
    )
    # Auftraggeber und Baustelle (optional): ohne kunde_id lassen sich am Projekt keine Kontakte vor Ort
    # anlegen.
    kunde_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("kunden.id"), nullable=True)
    standort_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("standorte.id", ondelete="SET NULL"), nullable=True
    )
    # Abweichender Rechnungsempfaenger (z. B. WEG); NULL = Auftraggeber.
    rechnung_an_kunde_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("kunden.id"), nullable=True
    )
    # Vom Trigger projekte_nummer_vergeben gesetzt ('P-0001'), wie auftraege.auftragsnummer.
    projektnummer: Mapped[str] = mapped_column(Text, nullable=False, server_default=FetchedValue())
    name: Mapped[str] = mapped_column(Text, nullable=False)
    beschreibung: Mapped[str | None] = mapped_column(Text, nullable=True)
    archiviert: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    phase: Mapped[str] = mapped_column(Text, nullable=False, default="umsetzung", server_default="umsetzung")
    projektleiter_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )
    start_am: Mapped[date | None] = mapped_column(nullable=True)
    ende_am: Mapped[date | None] = mapped_column(nullable=True)
    # Freitext-Tag (z. B. "Sanierung"), keine feste Liste.
    projektart: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Reserve im Projektbudget (seit 0134), nur mit projekte.budget_sehen les-/schreibbar.
    budget_reserve: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    # Zeitplan: ob Nachfolger nur bei Konflikt oder immer mitgezogen werden.
    verschiebe_modus: Mapped[str] = mapped_column(
        Text, nullable=False, default="bei_konflikt", server_default="bei_konflikt"
    )
    erstellt_via: Mapped[str] = erstellt_via_spalte()
    erstellt_von: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)


class ProjektSpalte(Base):
    """Frei benennbare/sortierbare Kanban-Spalte eines Projekts. Bewusst
    nicht papierkorbfaehig -- reine Konfiguration wie NavKategorie, kein
    fachlicher Inhalt. ON DELETE RESTRICT auf projekt_aufgaben.spalte_id
    verhindert, dass eine Spalte mit noch offenen Aufgaben verschwindet."""

    __tablename__ = "projekt_spalten"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
    )
    board_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_boards.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    reihenfolge: Mapped[int] = mapped_column(Integer, nullable=False)


class ProjektAufgabe(SoftDeleteMixin, TimestampMixin, Base):
    """Die Kanban-Karte -- UND die private Aufgabe: projekt_id/spalte_id
    sind nullable, eine Zeile ohne Projekt ist eine private Aufgabe, fuer
    jeden Nutzer unabhaengig vom Rechte-Bereich "projekte" nutzbar (der
    ausschliesslich die Kanban-Funktion schuetzt, siehe
    app/api/routes/projekte.py). Sichtbarkeit privater Aufgaben ist auf
    zugewiesen_an/erstellt_von == aktueller Nutzer beschraenkt -- das ist
    keine RLS-Frage (Mandantentrennung bleibt unveraendert), sondern eine
    Anwendungsfall-Filterung in den Listen-Endpunkten.

    eltern_aufgabe_id (selbstreferenzierend) macht eine Zeile zur
    Unteraufgabe -- bewusst nur eine Ebene tief, Unteraufgaben von
    Unteraufgaben werden applikationsseitig abgelehnt. Eine Unteraufgabe
    einer Kanban-Aufgabe erscheint nicht als eigene Karte auf dem Board,
    nur im Detail-Panel der Elternaufgabe.

    anlage_id/kunde_id/standort_id sind wie vorgang_id rein referenzielle
    Schnellzugriffe, kein Status-Sync. erledigt_am ist der Abhak-Status fuer
    private Aufgaben/Unteraufgaben, die keine Kanban-Spalte haben.

    Die Reihenfolge innerhalb einer Spalte steht in position (seit 0133,
    Sortierung dann nach created_at). checkliste/zusatzfelder sind JSONB und
    werden komplett ersetzt statt einzeln bearbeitet (gleiches Prinzip wie
    Board.inhalt_json oder MandantIntegration.config)."""

    __tablename__ = "projekt_aufgaben"
    __table_args__ = (
        CheckConstraint(
            f"prioritaet IN {PROJEKT_AUFGABE_PRIORITAETEN}", name="ck_projekt_aufgaben_prioritaet_valid"
        ),
        CheckConstraint(
            "spalte_id IS NULL OR projekt_id IS NOT NULL", name="ck_projekt_aufgaben_spalte_erfordert_projekt"
        ),
        CheckConstraint(f"typ IN {PROJEKT_AUFGABE_TYPEN}", name="ck_projekt_aufgaben_typ_valid"),
        CheckConstraint(
            "ende_am IS NULL OR start_am IS NULL OR ende_am >= start_am",
            name="ck_projekt_aufgaben_zeitraum_valid",
        ),
        CheckConstraint(
            "typ <> 'meilenstein' OR start_am IS NULL OR ende_am = start_am",
            name="ck_projekt_aufgaben_meilenstein_eintaegig",
        ),
        CheckConstraint("fortschritt BETWEEN 0 AND 100", name="ck_projekt_aufgaben_fortschritt_valid"),
        CheckConstraint(
            "auftrag_id IS NULL OR vorgang_id IS NULL", name="ck_projekt_aufgaben_auftrag_oder_vorgang"
        ),
        CheckConstraint(
            "typ <> 'aufgabe' OR projekt_id IS NULL OR board_id IS NOT NULL", name="ck_projekt_aufgaben_karte_hat_board"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=True
    )
    spalte_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_spalten.id", ondelete="RESTRICT"), nullable=True
    )
    # Board der Karte (typ 'aufgabe' mit Projekt); Zeitplan-Elemente und private Aufgaben haben keins.
    board_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_boards.id", ondelete="CASCADE"), nullable=True, index=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    # Etikett-IDs aus projekt_boards.etiketten des Boards.
    etiketten: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, default=list, server_default="{}"
    )
    eltern_aufgabe_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_aufgaben.id", ondelete="CASCADE"), nullable=True
    )
    titel: Mapped[str] = mapped_column(Text, nullable=False)
    beschreibung: Mapped[str | None] = mapped_column(Text, nullable=True)
    faelligkeit_am: Mapped[date | None] = mapped_column(nullable=True)
    prioritaet: Mapped[str] = mapped_column(Text, nullable=False, default="mittel")
    zugewiesen_an: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )
    # Explizit timezone=True wie SoftDeleteMixin.geloescht_am -- wird direkt
    # aus Python mit datetime.now(UTC) befuellt (siehe
    # app/api/routes/projekte.py), ohne den expliziten Typ bindet asyncpg als
    # TIMESTAMP WITHOUT TIME ZONE und die Query schlaegt fehl.
    erledigt_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Rein referenzielle, optionale Verknuepfungen -- kein Zwei-Wege-Status-
    # Sync in irgendeine Richtung (siehe app/api/routes/projekte.py).
    vorgang_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("vorgaenge.id"), nullable=True
    )
    # Entweder Auftrag oder Vorgang: der Auftrag eines Vorgangs ergibt sich
    # ueber den Vorgang, ein zweiter direkter Bezug waere widerspruechlich.
    auftrag_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("auftraege.id", ondelete="SET NULL"), nullable=True, index=True
    )
    anlage_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("anlagen.id", ondelete="SET NULL"), nullable=True
    )
    kunde_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("kunden.id", ondelete="SET NULL"), nullable=True
    )
    standort_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("standorte.id", ondelete="SET NULL"), nullable=True
    )
    checkliste: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    zusatzfelder: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    erstellt_von: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    typ: Mapped[str] = mapped_column(Text, nullable=False, default="aufgabe", server_default="aufgabe")
    # Zeitplan-Spanne, inklusiv; bei Phasen aus den Elementen abgeleitet und
    # nur zum billigen Lesen gespeichert.
    start_am: Mapped[date | None] = mapped_column(nullable=True)
    ende_am: Mapped[date | None] = mapped_column(nullable=True)
    fortschritt: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0, server_default="0")
    # Gantt-Gruppierung -- bewusst nicht eltern_aufgabe_id (Unteraufgaben).
    plan_phase_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_aufgaben.id", ondelete="SET NULL"), nullable=True
    )
    plan_reihenfolge: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    # Zeitplan-Verknuepfungen: Meilenstein <- Bestellung (Liefertermin liefert
    # das Datum), Schritt <- Partner (Fremdgewerk, sichtbar im Partnerportal).
    bestellung_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("bestellungen.id", ondelete="SET NULL"), nullable=True
    )
    partner_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("partner.id", ondelete="SET NULL"), nullable=True
    )


class ProjektAufgabeAbhaengigkeit(Base):
    """Verbindung im Zeitplan (Vorgaenger -> Nachfolger) mit art
    ende_anfang/anfang_anfang/ende_ende. Bewusst nicht papierkorbfaehig -- reine Planungs-
    Konfiguration, wird beim Loeschen eines Elements hart entfernt."""

    __tablename__ = "projekt_aufgabe_abhaengigkeiten"
    __table_args__ = (
        UniqueConstraint("vorgaenger_id", "nachfolger_id", name="uq_projekt_abh_paar"),
        CheckConstraint(f"art IN {PROJEKT_ABHAENGIGKEIT_ARTEN}", name="ck_projekt_abh_art_valid"),
        CheckConstraint("vorgaenger_id <> nachfolger_id", name="ck_projekt_abh_kein_selbstbezug"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
    )
    vorgaenger_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_aufgaben.id", ondelete="CASCADE"), nullable=False
    )
    nachfolger_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_aufgaben.id", ondelete="CASCADE"), nullable=False
    )
    art: Mapped[str] = mapped_column(Text, nullable=False, default="ende_anfang", server_default="ende_anfang")
    versatz_tage: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), nullable=False)
    erstellt_von: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )


class ProjektBasisplan(Base):
    """Eingefrorener Soll-Stand des Zeitplans (Snapshot der Daten aller
    datierten Elemente) zum Soll/Ist-Vergleich. Unveraenderlich -- es gibt nur
    Anlegen und Loeschen."""

    __tablename__ = "projekt_basisplaene"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    erstellt_von: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), nullable=False)


class ProjektBasisplanEintrag(Base):
    __tablename__ = "projekt_basisplan_eintraege"
    __table_args__ = (UniqueConstraint("basisplan_id", "element_id", name="uq_projekt_basisplan_eintrag"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    basisplan_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_basisplaene.id", ondelete="CASCADE"), nullable=False
    )
    element_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_aufgaben.id", ondelete="CASCADE"), nullable=False
    )
    start_am: Mapped[date] = mapped_column(nullable=False)
    ende_am: Mapped[date] = mapped_column(nullable=False)


class ProjektVorlage(TimestampMixin, Base):
    """Wiederverwendbare Zeitplan-Vorlage (mandantenweit, nicht an ein Projekt
    gebunden). Hart loeschbar -- reine Konfiguration wie ProjektSpalte."""

    __tablename__ = "projekt_vorlagen"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    beschreibung: Mapped[str | None] = mapped_column(Text, nullable=True)
    erstellt_von: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )
    # Ausstattung neuer Projekte (Migration 0137): boards = [{name, spalten, etiketten: [{name, farbe}]}],
    # ordner = [pfad]. NULL = Standard-Ausstattung wie bei einem Projekt ohne Vorlage.
    boards: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    ordner: Mapped[list | None] = mapped_column(JSONB, nullable=True)


class ProjektVorlageElement(Base):
    """ref ist die stabile lokale Kennung innerhalb der Vorlage (Ziel der
    Abhaengigkeiten und von phase_ref), unabhaengig von echten Element-IDs."""

    __tablename__ = "projekt_vorlage_elemente"
    __table_args__ = (
        UniqueConstraint("vorlage_id", "ref", name="uq_projekt_vorlage_element_ref"),
        CheckConstraint("typ IN ('phase', 'schritt', 'meilenstein')", name="ck_projekt_vorlage_element_typ_valid"),
        CheckConstraint("dauer_tage >= 1", name="ck_projekt_vorlage_element_dauer_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    vorlage_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_vorlagen.id", ondelete="CASCADE"), nullable=False
    )
    ref: Mapped[str] = mapped_column(Text, nullable=False)
    typ: Mapped[str] = mapped_column(Text, nullable=False)
    titel: Mapped[str] = mapped_column(Text, nullable=False)
    phase_ref: Mapped[str | None] = mapped_column(Text, nullable=True)
    offset_tage: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    dauer_tage: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    reihenfolge: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")


class ProjektVorlageAbhaengigkeit(Base):
    __tablename__ = "projekt_vorlage_abhaengigkeiten"
    __table_args__ = (
        UniqueConstraint("vorlage_id", "vorgaenger_ref", "nachfolger_ref", name="uq_projekt_vorlage_abh_paar"),
        CheckConstraint(f"art IN {PROJEKT_ABHAENGIGKEIT_ARTEN}", name="ck_projekt_vorlage_abh_art_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    vorlage_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_vorlagen.id", ondelete="CASCADE"), nullable=False
    )
    vorgaenger_ref: Mapped[str] = mapped_column(Text, nullable=False)
    nachfolger_ref: Mapped[str] = mapped_column(Text, nullable=False)
    art: Mapped[str] = mapped_column(Text, nullable=False, default="ende_anfang", server_default="ende_anfang")
    versatz_tage: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
