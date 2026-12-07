"""projekt_vorlagen: Boards und Ordner, die ein Projekt aus der Vorlage mitbekommt ("Neues Projekt", Etappe C).

boards = Liste {name, spalten: [Text], etiketten: [{name, farbe}]}, ordner = Liste von Pfaden. NULL heisst "nicht
festgelegt": Das Projekt bekommt dann die Standard-Ausstattung (Board "Aufgaben", Vorschlagsordner) wie bisher.
Bestehende Vorlagen behalten so ihr Verhalten, kein Backfill. Die Tabelle hat seit 0093 RLS-Policy und Trigger;
neue Spalten brauchen nichts.

Revision ID: 0137
Revises: 0136
Create Date: 2026-12-06
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0137"
down_revision: Union[str, None] = "0136"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("projekt_vorlagen", sa.Column("boards", JSONB(), nullable=True))
    op.add_column("projekt_vorlagen", sa.Column("ordner", JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("projekt_vorlagen", "ordner")
    op.drop_column("projekt_vorlagen", "boards")
