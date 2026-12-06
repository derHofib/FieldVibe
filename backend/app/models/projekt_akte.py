import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, Integer, Text, UniqueConstraint, false, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, SoftDeleteMixin, TimestampMixin

BOARD_ARTEN = ("kanban",)
ETIKETT_FARBEN = ("neu", "geplant", "arbeit", "wartet", "erledigt", "fehlt")
# Vorschlagsordner der Projektablage; jeder ist frei loeschbar, solange er leer ist.
VORSCHLAG_ORDNER = ("Pläne", "Verträge und Genehmigungen", "Besprechungen", "Fotos")


class ProjektBoard(TimestampMixin, Base):
    """Ein Kanban-Board eines Projekts. etiketten = Liste {id, name, farbe} (farbe aus ETIKETT_FARBEN); die Karten
    verweisen ueber projekt_aufgaben.etiketten auf die IDs. Spalten und Karten kaskadieren beim Loeschen mit."""

    __tablename__ = "projekt_boards"
    __table_args__ = (CheckConstraint(f"art IN {BOARD_ARTEN}", name="art_valid"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    art: Mapped[str] = mapped_column(Text, nullable=False, default="kanban", server_default="kanban")
    reihenfolge: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    etiketten: Mapped[list] = mapped_column(JSONB, nullable=False, default=list, server_default="[]")
    erstellt_von: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)


class ProjektDatei(SoftDeleteMixin, TimestampMixin, Base):
    """Datei in der Projektablage. Ein neuer Stand einer Datei zeigt ueber vorgaenger_id auf den alten Stand
    (Kette); "aktuell" ist die Version, auf die keine neuere zeigt."""

    __tablename__ = "projekt_dateien"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # Pfad mit '/' getrennt ('' = Wurzel).
    ordner: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    dateiname: Mapped[str] = mapped_column(Text, nullable=False)
    object_key: Mapped[str] = mapped_column(Text, nullable=False)
    mime: Mapped[str | None] = mapped_column(Text, nullable=True)
    groesse: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0, server_default="0")
    stand: Mapped[str | None] = mapped_column(Text, nullable=True)
    vorgaenger_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekt_dateien.id", ondelete="SET NULL"), nullable=True, index=True
    )
    auftrag_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("auftraege.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Idempotenz der Feld-Outbox (Bautagebuch-Foto): gleiche client_uuid im Projekt = dieselbe Datei.
    client_uuid: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    sichtbar_feld: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())
    sichtbar_portal: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())
    hochgeladen_von: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)


class ProjektOrdner(Base):
    """Damit auch leere Ordner existieren; Ordner mit Dateien ergeben sich zusaetzlich aus projekt_dateien.ordner."""

    __tablename__ = "projekt_ordner"
    __table_args__ = (UniqueConstraint("projekt_id", "pfad", name="uq_projekt_ordner_projekt_pfad"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
    )
    pfad: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class ProjektKommentar(Base):
    """Kommentar direkt am Projekt (vorgang_events haengt zwingend an einem Auftrag)."""

    __tablename__ = "projekt_kommentare"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mandant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False)
    projekt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    autor_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    geloescht_am: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
