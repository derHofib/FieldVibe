import uuid

from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, FetchedValue, ForeignKey, Numeric, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.erstellt_via import erstellt_via_check, erstellt_via_spalte
from app.db.base import Base, SoftDeleteMixin, TimestampMixin

AUFTRAG_STATUS = ("angebot", "offen", "in_arbeit", "abgeschlossen", "abgerechnet", "storniert")


class Auftrag(SoftDeleteMixin, TimestampMixin, Base):
    """Buendelt mehrere Vorgaenge zu einem Kundenauftrag -- Ebene zwischen
    Projekt und Vorgang: Projekt --* Auftrag --* Vorgang, wobei ein Vorgang
    weiterhin auch ohne Auftrag direkt an einem Projekt haengen kann
    (Vorgang.projekt_id bleibt unabhaengig davon bestehen, siehe
    app/models/vorgang.py). projekt_id und kunde_id sind beide optional --
    ein Auftrag muss keinem Projekt zugeordnet sein.

    Seit 0131 ist der Auftrag die zentrale Akte: jeder Vorgang (Einsatz) gehoert
    zu genau einem Auftrag, die Nummer und der Status (aus den Einsaetzen
    abgeleitet) kommen aus DB-Triggern. Rechte-Bereich ist "vorgaenge"."""

    __tablename__ = "auftraege"
    __table_args__ = (
        CheckConstraint(f"status IN {AUFTRAG_STATUS}", name="ck_auftraege_status_valid"),
        UniqueConstraint("mandant_id", "auftragsnummer", name="uq_auftraege_mandant_auftragsnummer"),
        erstellt_via_check(),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    # Vom Trigger auftraege_nummer_vergeben gesetzt; FetchedValue, damit SQLAlchemy sie weder sendet noch
    # nach dem INSERT unbekannt laesst.
    auftragsnummer: Mapped[str] = mapped_column(Text, nullable=False, server_default=FetchedValue())
    projekt_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id"), nullable=True
    )
    kunde_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("kunden.id"), nullable=True
    )
    # Leistungsort/Liegenschaft; muss zum Kunden des Auftrags gehoeren (App-Pruefung).
    standort_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("standorte.id", ondelete="SET NULL"), nullable=True
    )
    # Lage innerhalb der Liegenschaft ("Whg. 3, 2. OG links").
    einheit: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Sachbearbeitung beim Auftraggeber: Id aus kunden.ansprechpartner (JSONB), kein FK
    # (Muster Telefonat.ansprechpartner_id).
    ansprechpartner_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    # "Ihr Zeichen" / Auftragsnummer des Auftraggebers.
    kunden_referenz: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Abweichender Rechnungsempfaenger (z. B. WEG); NULL = Auftraggeber.
    rechnung_an_kunde_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("kunden.id"), nullable=True
    )
    titel: Mapped[str] = mapped_column(Text, nullable=False)
    beschreibung: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="offen")
    erstellt_via: Mapped[str] = erstellt_via_spalte()
    # NULL bei Anlage ueber Portal/System (Vorgang ohne Mitarbeiter als Ersteller).
    erstellt_von: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    # Projektbudget (seit 0134): geplante Kosten (Eingabe mit projekte.budget_sehen) und Kennzeichen Nachtrag.
    kosten_plan: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    ist_nachtrag: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
