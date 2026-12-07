"""rechnung_positionen: Zeilentyp (Titelzeilen) und Gliederungsebene, analog zu angebot_positionen (0116).

Titel sind normale Zeilen mit zeilentyp "titel", damit Umordnen und Nummerierung mit einer Liste
auskommen. Der CHECK haelt Titel betragsfrei (Menge/Preis 0, keine Quelle, kein Abzug): so bleiben
Summen, Steuergruppen und Sperren der Zeiterfassung auch dort richtig, wo eine Stelle den Zeilentyp
nicht eigens beachtet. Ordnungszahlen und Zwischensummen werden berechnet, nicht gespeichert.

Kein Backfill: Altzeilen bekommen per server_default "position" und Ebene 1. Die Tabelle hat seit
0006 RLS-Policy und Trigger; neue Spalten brauchen nichts.

Downgrade loescht Titelzeilen (ohne die Spalte waeren sie 0-Euro-Positionen auf dem Beleg).

Revision ID: 0136
Revises: 0135
Create Date: 2026-12-06
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

from app.db.migrations_helfer import rls_fuer_backfill_aufheben

revision: str = "0136"
down_revision: Union[str, None] = "0135"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "rechnung_positionen",
        sa.Column("zeilentyp", sa.Text(), nullable=False, server_default="position"),
    )
    op.add_column(
        "rechnung_positionen",
        sa.Column("ebene", sa.SmallInteger(), nullable=False, server_default="1"),
    )
    op.create_check_constraint(
        "ck_rechnung_positionen_zeilentyp_valid", "rechnung_positionen", "zeilentyp IN ('position','titel')"
    )
    op.create_check_constraint("ck_rechnung_positionen_ebene_valid", "rechnung_positionen", "ebene IN (1,2)")
    op.create_check_constraint(
        "ck_rechnung_positionen_titel_ohne_betrag",
        "rechnung_positionen",
        "zeilentyp = 'position' OR (menge = 0 AND einzelpreis = 0 AND quelle IS NULL"
        " AND abschlag_rechnung_id IS NULL AND bezug_position_id IS NULL)",
    )


def downgrade() -> None:
    with rls_fuer_backfill_aufheben("rechnung_positionen"):
        op.execute("DELETE FROM rechnung_positionen WHERE zeilentyp = 'titel'")
    op.drop_constraint("ck_rechnung_positionen_titel_ohne_betrag", "rechnung_positionen", type_="check")
    op.drop_constraint("ck_rechnung_positionen_ebene_valid", "rechnung_positionen", type_="check")
    op.drop_constraint("ck_rechnung_positionen_zeilentyp_valid", "rechnung_positionen", type_="check")
    op.drop_column("rechnung_positionen", "ebene")
    op.drop_column("rechnung_positionen", "zeilentyp")
