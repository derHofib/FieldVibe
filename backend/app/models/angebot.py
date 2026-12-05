import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Numeric,
    SmallInteger,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.erstellt_via import erstellt_via_check, erstellt_via_spalte
from app.db.base import Base, SoftDeleteMixin, TimestampMixin

ANGEBOT_STATUS = ("entwurf", "versendet", "angenommen", "abgelehnt", "widerrufen")
ANGEBOT_POSITIONSTYPEN = ("material", "arbeitszeit")
ANGEBOT_ZEILENTYPEN = ("position", "titel")


class Angebot(SoftDeleteMixin, TimestampMixin, Base):
    __tablename__ = "angebote"
    __table_args__ = (
        UniqueConstraint("mandant_id", "angebotsnummer", name="uq_angebote_mandant_angebotsnummer"),
        CheckConstraint(f"status IN {ANGEBOT_STATUS}", name="ck_angebote_status_valid"),
        erstellt_via_check(),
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
    angebotsnummer: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="entwurf")
    mwst_satz: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("19.00"))
    gueltig_bis: Mapped[date | None] = mapped_column(Date)
    erstellt_via: Mapped[str] = erstellt_via_spalte()
    erstellt_von: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    versendet_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    angenommen_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    abgelehnt_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Vorgang aus der Annahme (neu angelegt oder der bereits verknuepfte);
    # beim Mangel-Pfad bleibt er leer, siehe Mangel.reparatur_vorgang_id.
    auftrag_vorgang_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("vorgaenge.id"), nullable=True
    )
    nachgefasst_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Nur ueber den Widerrufsbutton im Portal gesetzt -- nie per PATCH,
    # "widerrufen" steht in keiner Uebergangstabelle.
    widerrufen_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # "Ihr Zeichen" und Leistungsort ({bezeichnung, strasse, plz, ort, land}), nur im Entwurf aenderbar.
    kunden_referenz: Mapped[str | None] = mapped_column(Text, nullable=True)
    leistungsort: Mapped[dict | None] = mapped_column(JSONB, nullable=True)


class AngebotPosition(Base):
    __tablename__ = "angebot_positionen"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    mandant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False
    )
    angebot_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("angebote.id", ondelete="CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    artikelnummer: Mapped[str | None] = mapped_column(Text)
    beschreibung: Mapped[str] = mapped_column(Text, nullable=False)
    menge: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=Decimal("1"))
    einheit: Mapped[str] = mapped_column(Text, nullable=False, default="Stk")
    einzelpreis: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    positionstyp: Mapped[str] = mapped_column(Text, nullable=False, default="material")
    # Titel gliedern nur (Menge/Preis 0); Ordnungszahl und Zwischensumme werden
    # berechnet, siehe angebot_gliederung.
    zeilentyp: Mapped[str] = mapped_column(Text, nullable=False, default="position")
    ebene: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=1)
    # Nur Herkunft; der Preis ist beim Uebernehmen kopiert (Snapshot).
    lv_position_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("leistungsverzeichnis_positionen.id", ondelete="SET NULL"), nullable=True
    )
    einzelpreis_lohn: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    einzelpreis_material: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
