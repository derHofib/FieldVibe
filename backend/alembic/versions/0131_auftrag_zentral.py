"""Auftrag als zentrale Einheit: Auftragsnummer, Pflicht-Auftrag je Vorgang (Einsatz), Auftrag am Verlauf.

- auftraege: auftragsnummer (Belegzaehler "auftrag", 'A-00001', eindeutig je Mandant), Status um 'angebot' und
  'abgerechnet' erweitert, erstellt_von nullable (Portal-/Systemanlage).
- vorgaenge: einsatz_position, auftrag_id NOT NULL.
- vorgang_events: auftrag_id NOT NULL (Index mit created_at), vorgang_id nullable (Eintraege direkt am Auftrag, nur
  Kommentare).
- angebote/rechnungen: auftrag_id (nullable, Index), aus dem Vorgang abgeleitet.
- Trigger (plpgsql, SECURITY INVOKER, laufen unter der RLS der aufrufenden Rolle): Auftrag je neuem Vorgang
  (bzw. der des Eltern-Vorgangs), Auftragsnummer, Statusableitung, auftrag_id an Events/Angeboten/Rechnungen.
  Damit gilt die Regel fuer jeden Anlageweg, auch fuer Dauerauftrag, Portal, Partner, Offline-Outbox.
- Backfill siehe app/db/auftrag_zentral_backfill.py (Ketten ueber parent_vorgang_id in einen Auftrag).

Downgrade: Spalten/Trigger/Funktionen weg, die angelegten Auftraege bleiben als normale Auftraege. Auftragskommentare
(vorgang_id NULL) gehen verloren, 'angebot' wird 'offen', 'abgerechnet' wird 'abgeschlossen'.

Revision ID: 0131
Revises: 0130
Create Date: 2026-12-05
"""
import logging
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.auftrag_zentral_backfill import BACKFILL_TABELLEN, backfill_ausfuehren
from app.db.migrations_helfer import rls_fuer_backfill_aufheben

revision: str = "0131"
down_revision: Union[str, None] = "0130"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

log = logging.getLogger("alembic.runtime.migration")

_NEUE_STATUS = ("angebot", "offen", "in_arbeit", "abgeschlossen", "abgerechnet", "storniert")
_ALTE_STATUS = ("offen", "in_arbeit", "abgeschlossen", "storniert")

_FN_STATUS_ABLEITEN = """
CREATE FUNCTION auftrag_status_ableiten(p_auftrag_id uuid) RETURNS text AS $$
DECLARE
  v_alt text;
  v_gesamt integer;
  v_abgerechnet integer;
  v_fertig integer;
  v_aktiv integer;
BEGIN
  SELECT status INTO v_alt FROM auftraege WHERE id = p_auftrag_id;
  IF v_alt IS NULL OR v_alt = 'storniert' THEN
    RETURN v_alt;
  END IF;
  SELECT count(*),
         count(*) FILTER (WHERE status = 'abgerechnet'),
         count(*) FILTER (WHERE status IN ('abgeschlossen', 'abgerechnet')),
         count(*) FILTER (WHERE status IN ('in_arbeit', 'wartet_kunde', 'abgeschlossen', 'abgerechnet'))
    INTO v_gesamt, v_abgerechnet, v_fertig, v_aktiv
    FROM vorgaenge
   WHERE auftrag_id = p_auftrag_id AND geloescht_am IS NULL AND status <> 'storniert';
  IF v_gesamt = 0 THEN
    RETURN v_alt;
  ELSIF v_abgerechnet = v_gesamt THEN
    RETURN 'abgerechnet';
  ELSIF v_fertig = v_gesamt THEN
    RETURN 'abgeschlossen';
  ELSIF v_aktiv > 0 THEN
    RETURN 'in_arbeit';
  ELSIF v_alt = 'angebot' THEN
    RETURN 'angebot';
  END IF;
  RETURN 'offen';
END;
$$ LANGUAGE plpgsql
"""

_FN_STATUS_SETZEN = """
CREATE FUNCTION auftrag_status_setzen(p_auftrag_id uuid) RETURNS void AS $$
DECLARE
  v_neu text;
BEGIN
  v_neu := auftrag_status_ableiten(p_auftrag_id);
  UPDATE auftraege SET status = v_neu WHERE id = p_auftrag_id AND v_neu IS NOT NULL AND status IS DISTINCT FROM v_neu;
END;
$$ LANGUAGE plpgsql
"""

_FN_VORGANG_ZUORDNEN = """
CREATE FUNCTION vorgaenge_auftrag_zuordnen() RETURNS trigger AS $$
BEGIN
  IF NEW.auftrag_id IS NULL AND NEW.parent_vorgang_id IS NOT NULL THEN
    SELECT auftrag_id INTO NEW.auftrag_id FROM vorgaenge WHERE id = NEW.parent_vorgang_id;
  END IF;
  IF NEW.auftrag_id IS NULL THEN
    INSERT INTO auftraege (mandant_id, kunde_id, standort_id, einheit, projekt_id, titel, beschreibung,
                           erstellt_von, erstellt_via, status)
    VALUES (NEW.mandant_id, NEW.kunde_id, NEW.standort_id, NEW.einheit, NEW.projekt_id, NEW.titel, NEW.beschreibung,
            NEW.erstellt_von, NEW.erstellt_via, 'offen')
    RETURNING id INTO NEW.auftrag_id;
  END IF;
  IF NEW.einsatz_position IS NULL OR NEW.einsatz_position = 0 THEN
    SELECT coalesce(max(einsatz_position), 0) + 1 INTO NEW.einsatz_position
      FROM vorgaenge WHERE auftrag_id = NEW.auftrag_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql
"""

# Bestandspruefung wie numbering_service._vergebe_nummer: eine von Hand/Import schon vergebene Nummer wird
# uebersprungen, der Zaehler laeuft weiter.
_FN_NUMMER = """
CREATE FUNCTION auftraege_nummer_vergeben() RETURNS trigger AS $$
DECLARE
  v_n integer;
  v_nummer text;
  v_versuche integer := 0;
BEGIN
  IF NEW.auftragsnummer IS NOT NULL THEN
    RETURN NEW;
  END IF;
  LOOP
    INSERT INTO beleg_zaehler (mandant_id, belegart, naechste_nummer)
    VALUES (NEW.mandant_id, 'auftrag', 2)
    ON CONFLICT (mandant_id, belegart) DO UPDATE SET naechste_nummer = beleg_zaehler.naechste_nummer + 1
    RETURNING naechste_nummer - 1 INTO v_n;
    v_nummer := 'A-' || lpad(v_n::text, 5, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM auftraege WHERE mandant_id = NEW.mandant_id AND auftragsnummer = v_nummer
    );
    v_versuche := v_versuche + 1;
    IF v_versuche >= 1000 THEN
      RAISE EXCEPTION 'Keine freie Auftragsnummer fuer Mandant % gefunden', NEW.mandant_id;
    END IF;
  END LOOP;
  NEW.auftragsnummer := v_nummer;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql
"""

_FN_VORGANG_STATUS = """
CREATE FUNCTION vorgaenge_auftrag_status() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'DELETE' THEN
    PERFORM auftrag_status_setzen(NEW.auftrag_id);
  END IF;
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.auftrag_id IS DISTINCT FROM NEW.auftrag_id) THEN
    PERFORM auftrag_status_setzen(OLD.auftrag_id);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql
"""

_FN_EVENT_AUFTRAG = """
CREATE FUNCTION vorgang_events_auftrag_fuellen() RETURNS trigger AS $$
BEGIN
  IF NEW.auftrag_id IS NULL AND NEW.vorgang_id IS NOT NULL THEN
    SELECT auftrag_id INTO NEW.auftrag_id FROM vorgaenge WHERE id = NEW.vorgang_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql
"""

_FN_BELEG_AUFTRAG = """
CREATE FUNCTION beleg_auftrag_fuellen() RETURNS trigger AS $$
BEGIN
  IF NEW.auftrag_id IS NULL AND NEW.vorgang_id IS NOT NULL THEN
    SELECT auftrag_id INTO NEW.auftrag_id FROM vorgaenge WHERE id = NEW.vorgang_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql
"""

_TRIGGER = (
    ("trg_vorgaenge_auftrag_zuordnen", "vorgaenge", "BEFORE INSERT", "vorgaenge_auftrag_zuordnen"),
    ("trg_auftraege_nummer", "auftraege", "BEFORE INSERT", "auftraege_nummer_vergeben"),
    (
        "trg_vorgaenge_auftrag_status",
        "vorgaenge",
        "AFTER INSERT OR UPDATE OF status, auftrag_id, geloescht_am OR DELETE",
        "vorgaenge_auftrag_status",
    ),
    ("trg_vorgang_events_auftrag", "vorgang_events", "BEFORE INSERT", "vorgang_events_auftrag_fuellen"),
    ("trg_angebote_auftrag", "angebote", "BEFORE INSERT OR UPDATE OF vorgang_id", "beleg_auftrag_fuellen"),
    ("trg_rechnungen_auftrag", "rechnungen", "BEFORE INSERT OR UPDATE OF vorgang_id", "beleg_auftrag_fuellen"),
)
_FUNKTIONEN = (
    "vorgaenge_auftrag_zuordnen",
    "auftraege_nummer_vergeben",
    "vorgaenge_auftrag_status",
    "vorgang_events_auftrag_fuellen",
    "beleg_auftrag_fuellen",
    "auftrag_status_setzen",
    "auftrag_status_ableiten",
)


def _status_check(status: tuple[str, ...]) -> None:
    op.execute("ALTER TABLE auftraege DROP CONSTRAINT ck_auftraege_ck_auftraege_status_valid")
    op.execute(f"ALTER TABLE auftraege ADD CONSTRAINT ck_auftraege_ck_auftraege_status_valid CHECK (status IN {status})")


def _auftrag_spalte(tabelle: str, *, nullable: bool = True) -> None:
    op.add_column(
        tabelle,
        sa.Column(
            "auftrag_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auftraege.id", name=f"fk_{tabelle}_auftrag_id_auftraege"),
            nullable=nullable,
        ),
    )


def upgrade() -> None:
    op.add_column("auftraege", sa.Column("auftragsnummer", sa.Text(), nullable=True))
    op.alter_column("auftraege", "erstellt_von", existing_type=postgresql.UUID(as_uuid=True), nullable=True)
    _status_check(_NEUE_STATUS)
    op.add_column("vorgaenge", sa.Column("einsatz_position", sa.Integer(), nullable=False, server_default="0"))
    op.add_column(
        "vorgang_events",
        sa.Column(
            "auftrag_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auftraege.id", ondelete="CASCADE", name="fk_vorgang_events_auftrag_id_auftraege"),
            nullable=True,
        ),
    )
    _auftrag_spalte("angebote")
    _auftrag_spalte("rechnungen")
    op.create_index("ix_angebote_auftrag_id", "angebote", ["auftrag_id"])
    op.create_index("ix_rechnungen_auftrag_id", "rechnungen", ["auftrag_id"])

    for sql in (_FN_STATUS_ABLEITEN, _FN_STATUS_SETZEN, _FN_VORGANG_ZUORDNEN, _FN_NUMMER, _FN_VORGANG_STATUS,
                _FN_EVENT_AUFTRAG, _FN_BELEG_AUFTRAG):
        op.execute(sql)

    with rls_fuer_backfill_aufheben(*BACKFILL_TABELLEN):
        ergebnis = backfill_ausfuehren(lambda sql: op.get_bind().execute(sa.text(sql)))
    log.info(
        "0131 Backfill: %(auftraege_angelegt)d Auftraege angelegt, %(ketten_zusammengefuehrt)d Ketten "
        "zusammengefuehrt, %(vorgaenge_zugeordnet)d Vorgaenge zugeordnet",
        ergebnis,
    )

    op.alter_column("auftraege", "auftragsnummer", existing_type=sa.Text(), nullable=False)
    op.create_unique_constraint("uq_auftraege_mandant_auftragsnummer", "auftraege", ["mandant_id", "auftragsnummer"])
    op.alter_column("vorgaenge", "auftrag_id", existing_type=postgresql.UUID(as_uuid=True), nullable=False)
    op.alter_column("vorgang_events", "auftrag_id", existing_type=postgresql.UUID(as_uuid=True), nullable=False)
    op.alter_column("vorgang_events", "vorgang_id", existing_type=postgresql.UUID(as_uuid=True), nullable=True)
    op.create_check_constraint(
        op.f("ck_vorgang_events_vorgang_oder_kommentar"),
        "vorgang_events",
        "vorgang_id IS NOT NULL OR event_type = 'kommentar'",
    )
    op.create_index("idx_events_auftrag", "vorgang_events", ["auftrag_id", "created_at"])

    for name, tabelle, zeitpunkt, funktion in _TRIGGER:
        op.execute(f"CREATE TRIGGER {name} {zeitpunkt} ON {tabelle} FOR EACH ROW EXECUTE FUNCTION {funktion}()")


def downgrade() -> None:
    for name, tabelle, _, _ in _TRIGGER:
        op.execute(f"DROP TRIGGER IF EXISTS {name} ON {tabelle}")
    for funktion in _FUNKTIONEN:
        op.execute(f"DROP FUNCTION IF EXISTS {funktion}")

    op.drop_index("idx_events_auftrag", table_name="vorgang_events")
    op.drop_constraint(op.f("ck_vorgang_events_vorgang_oder_kommentar"), "vorgang_events", type_="check")
    with rls_fuer_backfill_aufheben("vorgang_events", "auftraege", "users"):
        op.execute("DELETE FROM vorgang_events WHERE vorgang_id IS NULL")
        op.execute("UPDATE auftraege SET status = 'offen' WHERE status = 'angebot'")
        op.execute("UPDATE auftraege SET status = 'abgeschlossen' WHERE status = 'abgerechnet'")
        # Alte Schemaregel: erstellt_von Pflicht -- Portal-/Systemauftraege bekommen den aeltesten Nutzer des Mandanten.
        op.execute(
            "UPDATE auftraege a SET erstellt_von = (SELECT u.id FROM users u WHERE u.mandant_id = a.mandant_id "
            "ORDER BY u.created_at, u.id LIMIT 1) WHERE a.erstellt_von IS NULL"
        )
    op.alter_column("vorgang_events", "vorgang_id", existing_type=postgresql.UUID(as_uuid=True), nullable=False)
    op.drop_column("vorgang_events", "auftrag_id")

    op.drop_index("ix_rechnungen_auftrag_id", table_name="rechnungen")
    op.drop_index("ix_angebote_auftrag_id", table_name="angebote")
    op.drop_column("rechnungen", "auftrag_id")
    op.drop_column("angebote", "auftrag_id")

    op.alter_column("vorgaenge", "auftrag_id", existing_type=postgresql.UUID(as_uuid=True), nullable=True)
    op.drop_column("vorgaenge", "einsatz_position")

    _status_check(_ALTE_STATUS)
    op.alter_column("auftraege", "erstellt_von", existing_type=postgresql.UUID(as_uuid=True), nullable=False)
    op.drop_constraint("uq_auftraege_mandant_auftragsnummer", "auftraege", type_="unique")
    op.drop_column("auftraege", "auftragsnummer")
    with rls_fuer_backfill_aufheben("beleg_zaehler"):
        op.execute("DELETE FROM beleg_zaehler WHERE belegart = 'auftrag'")
