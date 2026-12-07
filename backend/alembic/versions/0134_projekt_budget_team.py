"""Projekt als Akte der Projektleitung, Etappe B: Budget und Team.

- auftraege.kosten_plan / ist_nachtrag: geplante Kosten und Kennzeichen Nachtrag je Auftrag.
- projekte.budget_reserve: Reserve im Projektbudget.
- mandanten.kostensatz_stunde: interner Kostensatz je Stunde (Lohnkosten im Budget).
- eingangsrechnungen.auftrag_id / projekt_id: Kostenzuordnung; Backfill aus dem Vorgang (auftrag_id) bzw. dem
  Auftrag (projekt_id).
- projekt_mitglieder: Team eines Projekts (Mitarbeiter oder Partner, genau eins von beiden), RLS + Trigger.

Downgrade: Spalten und die Tabelle werden entfernt.

Revision ID: 0134
Revises: 0133
Create Date: 2026-12-06
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.migrations_helfer import rls_fuer_backfill_aufheben

revision: str = "0134"
down_revision: Union[str, None] = "0133"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("auftraege", sa.Column("kosten_plan", sa.Numeric(12, 2), nullable=True))
    op.add_column("auftraege", sa.Column("ist_nachtrag", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("projekte", sa.Column("budget_reserve", sa.Numeric(12, 2), nullable=True))
    op.add_column("mandanten", sa.Column("kostensatz_stunde", sa.Numeric(8, 2), nullable=True))

    op.add_column(
        "eingangsrechnungen",
        sa.Column(
            "auftrag_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auftraege.id", ondelete="SET NULL", name="fk_eingangsrechnungen_auftrag_id_auftraege"),
            nullable=True,
        ),
    )
    op.add_column(
        "eingangsrechnungen",
        sa.Column(
            "projekt_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("projekte.id", ondelete="SET NULL", name="fk_eingangsrechnungen_projekt_id_projekte"),
            nullable=True,
        ),
    )
    op.create_index("ix_eingangsrechnungen_auftrag_id", "eingangsrechnungen", ["auftrag_id"])
    op.create_index("ix_eingangsrechnungen_projekt_id", "eingangsrechnungen", ["projekt_id"])
    with rls_fuer_backfill_aufheben("eingangsrechnungen"):
        op.execute(
            "UPDATE eingangsrechnungen e SET auftrag_id = v.auftrag_id "
            "FROM vorgaenge v WHERE e.vorgang_id = v.id"
        )
        op.execute(
            "UPDATE eingangsrechnungen e SET projekt_id = a.projekt_id "
            "FROM auftraege a WHERE e.auftrag_id = a.id AND a.projekt_id IS NOT NULL"
        )

    op.create_table(
        "projekt_mitglieder",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("mandant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("mandanten.id"), nullable=False),
        sa.Column(
            "projekt_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True),
        sa.Column(
            "partner_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("partner.id", ondelete="CASCADE"), nullable=True
        ),
        sa.Column("rolle", sa.Text(), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint("num_nonnulls(user_id, partner_id) = 1", name=op.f("ck_projekt_mitglieder_user_oder_partner")),
        sa.UniqueConstraint("projekt_id", "user_id", name="uq_projekt_mitglieder_projekt_user"),
        sa.UniqueConstraint("projekt_id", "partner_id", name="uq_projekt_mitglieder_projekt_partner"),
    )
    op.create_index("ix_projekt_mitglieder_user_id", "projekt_mitglieder", ["user_id"])
    op.execute("ALTER TABLE projekt_mitglieder ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE projekt_mitglieder FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY mandant_isolation ON projekt_mitglieder
        USING (mandant_id = NULLIF(current_setting('app.current_mandant', true), '')::uuid)
        WITH CHECK (mandant_id = NULLIF(current_setting('app.current_mandant', true), '')::uuid)
        """
    )


def downgrade() -> None:
    op.drop_table("projekt_mitglieder")
    op.drop_index("ix_eingangsrechnungen_projekt_id", table_name="eingangsrechnungen")
    op.drop_index("ix_eingangsrechnungen_auftrag_id", table_name="eingangsrechnungen")
    op.drop_column("eingangsrechnungen", "projekt_id")
    op.drop_column("eingangsrechnungen", "auftrag_id")
    op.drop_column("mandanten", "kostensatz_stunde")
    op.drop_column("projekte", "budget_reserve")
    op.drop_column("auftraege", "ist_nachtrag")
    op.drop_column("auftraege", "kosten_plan")
