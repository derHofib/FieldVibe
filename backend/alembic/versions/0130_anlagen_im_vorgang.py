"""Anlagen im Vorgang anlegen und im Arbeitsschein mitgeben.

- anlagen.erstellt_in_vorgang_id: Vorgang, in dem die Anlage direkt angelegt wurde (ON DELETE SET NULL, damit ein
  endgueltig geloeschter Vorgang die Anlage nicht mitnimmt).
- form_schemas.anlagen_anhaengen / anlagen_typfelder: Arbeitsschein-Einstellungen. Bestand bleibt aus
  (anlagen_anhaengen) bzw. an (anlagen_typfelder), damit sich schon veroeffentlichte Scheine nicht unbemerkt aendern.
- form_groups.je_anlage: Gruppe bekommt beim Start eine Zeile je Anlage.
- vorgang_events: Check-Constraint um 'anlage_angelegt' erweitert (Verlaufs-Event beim Anlegen im Vorgang).

Keine neue Tabelle, RLS-Policies/Trigger gelten unveraendert; kein Backfill.

Downgrade: Events vom Typ 'anlage_angelegt' werden geloescht (wie in 0052/0118/0121), bevor der alte Constraint
zurueckkommt.

Revision ID: 0130
Revises: 0129
Create Date: 2026-12-01
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.migrations_helfer import rls_fuer_backfill_aufheben

revision: str = "0130"
down_revision: Union[str, None] = "0129"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_ALTE_EVENT_TYPEN = (
    "kommentar", "status_change", "foto", "dokument", "mangel", "angebot", "material",
    "zeit_start", "zeit_stop", "termin", "rechnung_status", "system", "unterschrift",
    "eingangsrechnung_status", "formular", "leistung",
    "zuordnung_geaendert", "eigenstaendig_gesetzt", "eigenstaendig_aufgehoben",
    "telefonat",
)
_NEUE_EVENT_TYPEN = _ALTE_EVENT_TYPEN + ("anlage_angelegt",)


def _event_constraint_setzen(typen: tuple[str, ...]) -> None:
    op.execute("ALTER TABLE vorgang_events DROP CONSTRAINT ck_vorgang_events_event_type_valid")
    op.execute(
        "ALTER TABLE vorgang_events ADD CONSTRAINT ck_vorgang_events_event_type_valid "
        f"CHECK (event_type IN {typen})"
    )


def upgrade() -> None:
    op.add_column(
        "anlagen",
        sa.Column(
            "erstellt_in_vorgang_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("vorgaenge.id", ondelete="SET NULL", name="fk_anlagen_erstellt_in_vorgang_id_vorgaenge"),
            nullable=True,
        ),
    )
    op.create_index("ix_anlagen_erstellt_in_vorgang_id", "anlagen", ["erstellt_in_vorgang_id"])
    op.add_column(
        "form_schemas",
        sa.Column("anlagen_anhaengen", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "form_schemas",
        sa.Column("anlagen_typfelder", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.add_column(
        "form_groups",
        sa.Column("je_anlage", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    _event_constraint_setzen(_NEUE_EVENT_TYPEN)


def downgrade() -> None:
    with rls_fuer_backfill_aufheben("vorgang_events"):
        op.execute("DELETE FROM vorgang_events WHERE event_type = 'anlage_angelegt'")
    _event_constraint_setzen(_ALTE_EVENT_TYPEN)
    op.drop_column("form_groups", "je_anlage")
    op.drop_column("form_schemas", "anlagen_typfelder")
    op.drop_column("form_schemas", "anlagen_anhaengen")
    op.drop_index("ix_anlagen_erstellt_in_vorgang_id", table_name="anlagen")
    op.drop_column("anlagen", "erstellt_in_vorgang_id")
