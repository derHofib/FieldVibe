import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, Integer, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin

# Muessen mit den CHECK-Constraints aus Migration 0132 uebereinstimmen.
SPEICHER_UMZUG_RICHTUNGEN = ("nach_extern", "nach_lokal", "lokal_loeschen")
SPEICHER_UMZUG_PHASEN = ("kopieren", "kopiert", "umschalten", "fertig", "abgebrochen", "fehler")
# Phasen, in denen der Worker noch arbeitet bzw. der Umzug als laufend gilt.
SPEICHER_UMZUG_OFFEN = ("kopieren", "umschalten")


class SpeicherUmzug(TimestampMixin, Base):
    """Ein Umzug der Dateien zwischen lokalem und externem Objektspeicher (oder das Leeren des
    lokalen Speichers). Gilt fuer die ganze Installation, daher ohne Mandantenbezug; Zugriff nur
    ueber system_session (siehe app/services/speicher_umzug_service.py)."""

    __tablename__ = "speicher_umzuege"
    __table_args__ = (
        CheckConstraint(f"richtung IN {SPEICHER_UMZUG_RICHTUNGEN}", name="richtung_valid"),
        CheckConstraint(f"phase IN {SPEICHER_UMZUG_PHASEN}", name="phase_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    richtung: Mapped[str] = mapped_column(Text, nullable=False)
    phase: Mapped[str] = mapped_column(Text, nullable=False, default="kopieren", server_default="kopieren")
    dateien_gesamt: Mapped[int | None] = mapped_column(Integer)
    dateien_kopiert: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    bytes_gesamt: Mapped[int | None] = mapped_column(BigInteger)
    bytes_kopiert: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0, server_default="0")
    fehler_anzahl: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    fehler_text: Mapped[str | None] = mapped_column(Text)
    abbruch_angefordert: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    gestartet_am: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    aktualisiert_am: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
    fertig_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
