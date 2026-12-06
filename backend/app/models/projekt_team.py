import uuid
from datetime import date, datetime, time

from sqlalchemy import DateTime, CheckConstraint, Date, ForeignKey, Integer, Text, Time, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin

BAUTAGEBUCH_STATUS = ("entwurf", "abgeschlossen")


class ProjektMitglied(Base):
    """Team eines Projekts: Mitarbeiter (user_id) oder Partner (partner_id), genau eins von beiden. Die Projektleitung
    steht in projekte.projektleiter_id und braucht keine Mitgliedszeile."""

    __tablename__ = "projekt_mitglieder"
    __table_args__ = (
        CheckConstraint("num_nonnulls(user_id, partner_id) = 1", name="user_oder_partner"),
        UniqueConstraint("projekt_id", "user_id", name="uq_projekt_mitglieder_projekt_user"),
        UniqueConstraint("projekt_id", "partner_id", name="uq_projekt_mitglieder_projekt_partner"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    partner_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("partner.id", ondelete="CASCADE"), nullable=True
    )
    rolle: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class BautagebuchEintrag(TimestampMixin, Base):
    """Ein Tag im Bautagebuch. personal: [{art: user|partner|frei, user_id?, partner_id?, name, rolle?, anzahl?, von?,
    bis?}], leistungen: [{vorgang_id?, text, person?, dauer_min?}], foto_refs: [{quelle: vorgang_event|projekt_datei,
    id}]. Nach dem Abschluss aendert sich nichts mehr ausser angehaengten nachtraegen [{text, von, am}]."""

    __tablename__ = "bautagebuch_eintraege"
    __table_args__ = (
        CheckConstraint(f"status IN {BAUTAGEBUCH_STATUS}", name="status_valid"),
        UniqueConstraint("projekt_id", "datum", name="uq_bautagebuch_eintraege_projekt_datum"),
        UniqueConstraint("projekt_id", "nummer", name="uq_bautagebuch_eintraege_projekt_nummer"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
    )
    datum: Mapped[date] = mapped_column(Date, nullable=False)
    nummer: Mapped[int] = mapped_column(Integer, nullable=False)
    wetter: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    beginn: Mapped[time | None] = mapped_column(Time, nullable=True)
    ende: Mapped[time | None] = mapped_column(Time, nullable=True)
    personal: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    leistungen: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    anordnungen: Mapped[str | None] = mapped_column(Text, nullable=True)
    foto_refs: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="entwurf", server_default="entwurf")
    abgeschlossen_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    abgeschlossen_von: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    unterschrift: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    nachtraege: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    # client_uuids bereits uebernommener Feld-Notizen (Outbox-Idempotenz): Notizen haben keine eigene Zeile.
    notiz_client_uuids: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    erstellt_von: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)


class BautagebuchBehinderung(TimestampMixin, Base):
    """Behinderungsanzeige (VOB/B § 6): offen, solange ende NULL ist."""

    __tablename__ = "bautagebuch_behinderungen"
    __table_args__ = (CheckConstraint("ende IS NULL OR ende >= beginn", name="zeitraum_valid"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False, index=True
    )
    beginn: Mapped[date] = mapped_column(Date, nullable=False)
    ende: Mapped[date | None] = mapped_column(Date, nullable=True)
    ursache: Mapped[str] = mapped_column(Text, nullable=False)
    folgen: Mapped[str | None] = mapped_column(Text, nullable=True)
    angezeigt_an: Mapped[str | None] = mapped_column(Text, nullable=True)
    angezeigt_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    mail_message_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("mail_messages.id", ondelete="SET NULL"), nullable=True
    )
    aufgabe_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_aufgaben.id", ondelete="SET NULL"), nullable=True
    )
    # Idempotenz der Feld-Outbox: gleiche client_uuid im Projekt = derselbe Datensatz.
    client_uuid: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    erstellt_von: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
