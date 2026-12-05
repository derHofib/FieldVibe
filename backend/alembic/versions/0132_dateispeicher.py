"""Dateispeicher: externer S3-Anbieter einstellbar (Super-Admin-Karte "Dateispeicher").

- plattform_integrationen: neuer Typ "objektspeicher" (Konfiguration + Zustand in config, Secret in
  secret_ref). Eine Zeile je Installation.
- speicher_umzuege: Umzuege zwischen lokalem und externem Objektspeicher (Kopieren, Umschalten,
  Rueckweg, lokales Leeren), vom Worker abgearbeitet. Ohne Mandantenbezug; RLS wie
  plattform_integrationen nach 0117: ENABLE + FORCE ohne Policy, nur die System-Rolle
  (system_session) kommt heran.

Hinweis zur Nummerierung: 0131 ("Auftrag zentral") entsteht parallel in einem anderen Branch. Beim
Zusammenfuehren down_revision dieser Migration auf "0131" umhaengen.

Downgrade loescht die objektspeicher-Zeile (die Einstellung geht verloren, die App faellt auf den
Speicher aus der .env zurueck) und die Tabelle speicher_umzuege.

Revision ID: 0132
Revises: 0130
Create Date: 2026-12-05
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.migrations_helfer import rls_fuer_backfill_aufheben

revision: str = "0132"
down_revision: Union[str, None] = "0130"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# Voller Name inkl. doppeltem Praefix: 0064 hat den Namen ohne op.f() angelegt, die Namenskonvention
# hat ihn ein zweites Mal vorangestellt.
def _typ_constraint_setzen(typen: tuple[str, ...]) -> None:
    op.execute("ALTER TABLE plattform_integrationen DROP CONSTRAINT ck_plattform_integrationen_ck_plattform_integrationen_typ_valid")
    op.execute(
        "ALTER TABLE plattform_integrationen ADD CONSTRAINT ck_plattform_integrationen_ck_plattform_integrationen_typ_valid "
        "CHECK (typ IN (" + ", ".join(f"'{t}'" for t in typen) + "))"
    )


def upgrade() -> None:
    _typ_constraint_setzen(("smtp", "objektspeicher"))
    # Es gibt genau eine Speicher-Einstellung je Installation.
    op.execute(
        "CREATE UNIQUE INDEX uq_plattform_integrationen_objektspeicher ON plattform_integrationen (typ) "
        "WHERE typ = 'objektspeicher'"
    )

    op.create_table(
        "speicher_umzuege",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("richtung", sa.Text(), nullable=False),
        sa.Column("phase", sa.Text(), nullable=False, server_default="kopieren"),
        sa.Column("dateien_gesamt", sa.Integer(), nullable=True),
        sa.Column("dateien_kopiert", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("bytes_gesamt", sa.BigInteger(), nullable=True),
        sa.Column("bytes_kopiert", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("fehler_anzahl", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("fehler_text", sa.Text(), nullable=True),
        sa.Column("abbruch_angefordert", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("gestartet_am", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("aktualisiert_am", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("fertig_am", sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "richtung IN ('nach_extern', 'nach_lokal', 'lokal_loeschen')", name=op.f("ck_speicher_umzuege_richtung_valid")
        ),
        sa.CheckConstraint(
            "phase IN ('kopieren', 'kopiert', 'umschalten', 'fertig', 'abgebrochen', 'fehler')",
            name=op.f("ck_speicher_umzuege_phase_valid"),
        ),
    )
    op.create_index("ix_speicher_umzuege_gestartet_am", "speicher_umzuege", ["gestartet_am"])
    op.execute(
        "CREATE TRIGGER trg_speicher_umzuege_updated_at BEFORE UPDATE ON speicher_umzuege "
        "FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
    )
    op.execute("ALTER TABLE speicher_umzuege ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE speicher_umzuege FORCE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("speicher_umzuege")
    op.execute("DROP INDEX uq_plattform_integrationen_objektspeicher")
    with rls_fuer_backfill_aufheben("plattform_integrationen"):
        op.execute("DELETE FROM plattform_integrationen WHERE typ = 'objektspeicher'")
    _typ_constraint_setzen(("smtp",))
