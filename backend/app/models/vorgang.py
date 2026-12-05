import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    FetchedValue,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    Text,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.erstellt_via import erstellt_via_check, erstellt_via_spalte
from app.db.base import Base, SoftDeleteMixin, TimestampMixin

ABRECHNUNGSARTEN_VORGANG = (
    "pauschale",
    "aufwand",
    "festpreis",
    "wartungsvertrag",
    "gewaehrleistung",
)
LEISTUNGSTYPEN = ("installation", "pruefung", "wartung", "stoerung", "beratung", "planung")
VORGANG_STATUS = (
    "neu",
    "geplant",
    "in_arbeit",
    "wartet_kunde",
    "abgeschlossen",
    "abgerechnet",
    "storniert",
)
# Nachunternehmer muessen eine Delegation aktiv annehmen/ablehnen statt
# stillschweigend disponiert zu werden -- rechtlich relevant (Indiz gegen
# Scheinselbststaendigkeit), siehe app/services/partner_service.py.
PARTNER_FREIGABE_STATUS = ("vorgeschlagen", "angenommen", "abgelehnt")


class Vorgang(SoftDeleteMixin, TimestampMixin, Base):
    __tablename__ = "vorgaenge"
    __table_args__ = (
        UniqueConstraint(
            "mandant_id", "vorgangsnummer", name="uq_vorgaenge_mandant_vorgangsnummer"
        ),
        UniqueConstraint("client_uuid", name="uq_vorgaenge_client_uuid"),
        CheckConstraint(
            f"abrechnungsart IN {ABRECHNUNGSARTEN_VORGANG}",
            name="ck_vorgaenge_abrechnungsart_valid",
        ),
        CheckConstraint(
            f"leistungstyp IN {LEISTUNGSTYPEN}", name="ck_vorgaenge_leistungstyp_valid"
        ),
        CheckConstraint(f"status IN {VORGANG_STATUS}", name="ck_vorgaenge_status_valid"),
        CheckConstraint(
            f"partner_freigabe_status IS NULL OR partner_freigabe_status IN {PARTNER_FREIGABE_STATUS}",
            name="ck_vorgaenge_partner_freigabe_status_valid",
        ),
        Index("idx_vorgaenge_feed", "mandant_id", "last_activity_at", "id"),
        Index("ix_vorgaenge_partner_id", "partner_id"),
        erstellt_via_check(),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    mandant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("mandanten.id"), nullable=False
    )
    vorgangsnummer: Mapped[str] = mapped_column(Text, nullable=False)
    kunde_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("kunden.id"), nullable=False
    )
    anlage_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("anlagen.id"), nullable=True
    )
    standort_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("standorte.id"), nullable=True
    )
    vertrag_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("vertraege.id"), nullable=True
    )
    parent_vorgang_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("vorgaenge.id"), nullable=True
    )
    dauerauftrag_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("dauerauftraege.id"), nullable=True
    )
    # Optionale Gruppierung mehrerer Vorgaenge unter einem Kanban-Projekt
    # (app/models/projekt.py) -- rein referenziell, kein Status-Sync mit den
    # Kanban-Spalten, analog zu ProjektAufgabe.vorgang_id dort.
    projekt_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projekte.id"), nullable=True
    )
    # Jeder Vorgang (Einsatz) gehoert zu einem Auftrag. In der DB NOT NULL; bleibt der Wert beim Anlegen leer,
    # legt der Trigger vorgaenge_auftrag_zuordnen einen Auftrag an (bzw. nimmt den des Eltern-Vorgangs) -- daher
    # FetchedValue und im ORM nullable, damit SQLAlchemy den Wert nach dem INSERT nachlaedt.
    auftrag_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("auftraege.id"), nullable=True, server_default=FetchedValue()
    )
    # Reihenfolge im Auftrag; 0 = der Trigger setzt max+1.
    einsatz_position: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    # "Eigenstaendig fuehren": Zuordnung zu Projekt/Auftrag ist eingefroren
    # (kein Mitziehen beim Projektwechsel des Auftrags, kein Zuordnungswechsel)
    # und wird Nutzern ohne Recht vorgaenge.eigenstaendig_setzen ausgeblendet.
    # Zeit/Positionen/Maengel zaehlen im Auftrag/Projekt unveraendert mit.
    verknuepfung_eigenstaendig: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    verknuepfung_eigenstaendig_am: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    verknuepfung_eigenstaendig_von: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )
    # Lage innerhalb des Standorts ("Whg. 3, 2. OG links"); beim Anlegen im Auftrag daraus vorbelegt.
    einheit: Mapped[str | None] = mapped_column(Text, nullable=True)
    titel: Mapped[str] = mapped_column(Text, nullable=False)
    beschreibung: Mapped[str | None] = mapped_column(Text)
    abrechnungsart: Mapped[str] = mapped_column(Text, nullable=False)
    leistungstyp: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="neu")
    prioritaet: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=3)
    last_activity_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    abgeschlossen_am: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Von der Offline-Outbox vergebene Idempotenz-ID (Nacharbeit): erlaubt
    # einen sicheren Sync-Retry der Neuanlage eines Vorgangs, ohne bei
    # doppeltem Versand versehentlich zwei Vorgaenge zu erzeugen -- exakt
    # dasselbe Muster wie VorgangEvent.client_uuid.
    client_uuid: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)

    # Ansprechpartner beim Kunden, falls dieser Vorgang aus einer per
    # Kundenportal gestellten und angenommenen Auftragsanfrage entstanden ist
    # (siehe app/models/vorgang_anfrage.py). NULL bei intern erstellten
    # Vorgaengen.
    erstellt_von_kundenportal_zugang_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("kundenportal_zugaenge.id"), nullable=True
    )
    # Mitarbeiter, der den Vorgang angelegt hat -- NULL bei Vorgaengen aus
    # einer Kundenportal-Anfrage (siehe erstellt_von_kundenportal_zugang_id
    # oben) oder bei sehr alten, vor Einfuehrung dieses Felds erstellten
    # Vorgaengen.
    erstellt_via: Mapped[str] = erstellt_via_spalte()
    erstellt_von: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )
    # Faelligkeitsdatum, ueber das Aufträge im Feed/Filter priorisiert werden
    # koennen -- optional, da nicht jeder Vorgang eine feste Frist hat.
    faelligkeit_am: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Adresse direkt am Vorgang, falls kein Standort angelegt werden soll
    # (z.B. einmaliger Auftrag) -- der Ausfuehrende muss trotzdem wissen,
    # wo er hin muss.
    adresse: Mapped[dict | None] = mapped_column(JSONB)
    # Wer ist gerade fuer diesen Vorgang zustaendig -- per Selbst-Zuweisung
    # ("Ticket übernehmen", siehe app/api/routes/vorgaenge.py:uebernehmen) oder
    # manuell per PATCH durch mandant_admin/Dispo gesetzt. NULL = unzugewiesen.
    zugewiesener_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )
    # Erinnerungszeitpunkt bei status="wartet_kunde" -- vom Scheduler
    # ausgewertet (siehe app/services/scheduler_service.py), der danach
    # wieder auf NULL setzt (Einmal-Trigger). NULL = keine Wiedervorlage
    # gesetzt oder bereits gefeuert.
    wiedervorlage_am: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Delegation an einen Nachunternehmer: entweder dieser Vorgang komplett,
    # oder -- ueber einen Kind-Vorgang mit parent_vorgang_id -- nur eine
    # Teilleistung. partner_honorar_netto ist die mit dem Partner
    # vereinbarte Verguetung, komplett getrennt vom Angebots-/
    # Rechnungsbetrag, den der Endkunde zahlt (der Partner sieht diesen nie,
    # siehe app/api/routes/partner_portal.py).
    partner_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("partner.id"), nullable=True
    )
    partner_freigabe_status: Mapped[str | None] = mapped_column(Text, nullable=True)
    partner_ablehnung_grund: Mapped[str | None] = mapped_column(Text, nullable=True)
    partner_honorar_netto: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
