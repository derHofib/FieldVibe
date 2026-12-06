"""Projekt als Akte der Projektleitung, Etappe C: Bautagebuch und Behinderungsanzeigen.

- bautagebuch_eintraege: ein Eintrag je Projekt und Tag (Nummer fortlaufend je Projekt), Wetter/Personal/Leistungen/
  Fotoverweise als JSONB, Status entwurf/abgeschlossen; nach dem Abschluss nur noch Nachtraege (JSONB-Liste).
- bautagebuch_behinderungen: Behinderungsanzeigen mit Zeitraum, Ursache, Folgen und Verweisen auf Mail und Aufgabe.
Beide mit RLS-Policy und updated_at-Trigger.
- Idempotenz fuer die Feld-Outbox (client_uuid): projekt_dateien.client_uuid (Foto) und
  bautagebuch_behinderungen.client_uuid mit Unique-Index (projekt_id, client_uuid) WHERE NOT NULL;
  Notizen haben keine eigene Zeile, ihre client_uuids stehen in bautagebuch_eintraege.notiz_client_uuids.

Downgrade: beide Tabellen entfallen (mit allen Eintraegen), projekt_dateien verliert client_uuid.

Revision ID: 0135
Revises: 0134
Create Date: 2026-12-06
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0135"
down_revision: Union[str, None] = "0134"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _enable_rls(table: str) -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
    op.execute(
        f"""
        CREATE POLICY mandant_isolation ON {table}
        USING (mandant_id = NULLIF(current_setting('app.current_mandant', true), '')::uuid)
        WITH CHECK (mandant_id = NULLIF(current_setting('app.current_mandant', true), '')::uuid)
        """
    )


def _json_liste(name: str) -> sa.Column:
    return sa.Column(name, postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb"))


def upgrade() -> None:
    op.create_table(
        "bautagebuch_eintraege",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("mandant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("mandanten.id"), nullable=False),
        sa.Column(
            "projekt_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("datum", sa.Date(), nullable=False),
        sa.Column("nummer", sa.Integer(), nullable=False),
        sa.Column("wetter", postgresql.JSONB(), nullable=True),
        sa.Column("beginn", sa.Time(), nullable=True),
        sa.Column("ende", sa.Time(), nullable=True),
        _json_liste("personal"),
        _json_liste("leistungen"),
        sa.Column("anordnungen", sa.Text(), nullable=True),
        _json_liste("foto_refs"),
        sa.Column("status", sa.Text(), nullable=False, server_default="entwurf"),
        sa.Column("abgeschlossen_am", sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column("abgeschlossen_von", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("unterschrift", postgresql.JSONB(), nullable=True),
        _json_liste("nachtraege"),
        _json_liste("notiz_client_uuids"),
        sa.Column("erstellt_von", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint("status IN ('entwurf', 'abgeschlossen')", name=op.f("ck_bautagebuch_eintraege_status_valid")),
        sa.UniqueConstraint("projekt_id", "datum", name="uq_bautagebuch_eintraege_projekt_datum"),
        sa.UniqueConstraint("projekt_id", "nummer", name="uq_bautagebuch_eintraege_projekt_nummer"),
    )
    op.execute(
        "CREATE TRIGGER trg_bautagebuch_eintraege_updated_at BEFORE UPDATE ON bautagebuch_eintraege "
        "FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
    )
    _enable_rls("bautagebuch_eintraege")

    op.create_table(
        "bautagebuch_behinderungen",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("mandant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("mandanten.id"), nullable=False),
        sa.Column(
            "projekt_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("beginn", sa.Date(), nullable=False),
        sa.Column("ende", sa.Date(), nullable=True),
        sa.Column("ursache", sa.Text(), nullable=False),
        sa.Column("folgen", sa.Text(), nullable=True),
        sa.Column("angezeigt_an", sa.Text(), nullable=True),
        sa.Column("angezeigt_am", sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column(
            "mail_message_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("mail_messages.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "aufgabe_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("projekt_aufgaben.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("client_uuid", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("erstellt_von", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint("ende IS NULL OR ende >= beginn", name=op.f("ck_bautagebuch_behinderungen_zeitraum_valid")),
    )
    op.create_index("ix_bautagebuch_behinderungen_projekt_id", "bautagebuch_behinderungen", ["projekt_id"])
    op.execute(
        "CREATE TRIGGER trg_bautagebuch_behinderungen_updated_at BEFORE UPDATE ON bautagebuch_behinderungen "
        "FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
    )
    _enable_rls("bautagebuch_behinderungen")
    op.create_index(
        "uq_bautagebuch_behinderungen_projekt_client_uuid",
        "bautagebuch_behinderungen",
        ["projekt_id", "client_uuid"],
        unique=True,
        postgresql_where=sa.text("client_uuid IS NOT NULL"),
    )

    op.add_column("projekt_dateien", sa.Column("client_uuid", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_index(
        "uq_projekt_dateien_projekt_client_uuid",
        "projekt_dateien",
        ["projekt_id", "client_uuid"],
        unique=True,
        postgresql_where=sa.text("client_uuid IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_projekt_dateien_projekt_client_uuid", table_name="projekt_dateien")
    op.drop_column("projekt_dateien", "client_uuid")
    op.drop_table("bautagebuch_behinderungen")
    op.drop_table("bautagebuch_eintraege")
