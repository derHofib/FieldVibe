"""Projekt als Akte der Projektleitung, Etappe A: Projektnummer, Phase, Boards, Projektablage, Kommentare.

- projekte: projektnummer (Belegzaehler "projekt", 'P-0001', eindeutig je Mandant, Trigger wie auftraege in 0131),
  phase, projektleiter_id, start_am, ende_am, projektart.
- projekt_boards: mehrere Kanban-Boards je Projekt (Etiketten als JSONB). projekt_spalten/projekt_aufgaben haengen
  an einem Board, projekt_aufgaben bekommen position und etiketten.
- boards.projekt_id: Whiteboard gehoert zu einem Projekt (Rechte ueber den Bereich "projekte").
- projekt_dateien/projekt_ordner: Projektablage mit Staenden (vorgaenger_id), Sichtbarkeit fuer Feld-App und Portal.
- projekt_kommentare: Kommentare direkt am Projekt (vorgang_events.auftrag_id bleibt NOT NULL).
- Backfill: je Projekt mit Spalten/Karten ein Board "Aufgaben"; Spalten und Karten (typ 'aufgabe') ziehen dorthin,
  Position = Rang nach created_at je Spalte. Zeitplan-Elemente und private Aufgaben bekommen kein Board. Projektnummern
  nach created_at, Vorschlagsordner fuer Bestandsprojekte.

Downgrade: Tabellen/Spalten/Trigger weg. Objekte im Dateispeicher bleiben liegen (Aufraeumen ueber die Aufbewahrung).

Revision ID: 0133
Revises: 0132
Create Date: 2026-12-06
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.migrations_helfer import rls_fuer_backfill_aufheben

revision: str = "0133"
down_revision: Union[str, None] = "0132"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_PHASEN = ("planung", "umsetzung", "abnahme", "abgeschlossen")
_VORSCHLAG_ORDNER = ("Pläne", "Verträge und Genehmigungen", "Besprechungen", "Fotos")

_FN_NUMMER = """
CREATE FUNCTION projekte_nummer_vergeben() RETURNS trigger AS $$
DECLARE
  v_n integer;
  v_nummer text;
  v_versuche integer := 0;
BEGIN
  IF NEW.projektnummer IS NOT NULL THEN
    RETURN NEW;
  END IF;
  LOOP
    INSERT INTO beleg_zaehler (mandant_id, belegart, naechste_nummer)
    VALUES (NEW.mandant_id, 'projekt', 2)
    ON CONFLICT (mandant_id, belegart) DO UPDATE SET naechste_nummer = beleg_zaehler.naechste_nummer + 1
    RETURNING naechste_nummer - 1 INTO v_n;
    v_nummer := 'P-' || CASE WHEN length(v_n::text) >= 4 THEN v_n::text ELSE lpad(v_n::text, 4, '0') END;
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM projekte WHERE mandant_id = NEW.mandant_id AND projektnummer = v_nummer
    );
    v_versuche := v_versuche + 1;
    IF v_versuche >= 1000 THEN
      RAISE EXCEPTION 'Keine freie Projektnummer fuer Mandant % gefunden', NEW.mandant_id;
    END IF;
  END LOOP;
  NEW.projektnummer := v_nummer;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql
"""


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


def _updated_at_trigger(table: str) -> None:
    op.execute(
        f"CREATE TRIGGER trg_{table}_updated_at BEFORE UPDATE ON {table} "
        "FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
    )


def _uuid_pk() -> sa.Column:
    return sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()"))


def _ts(name: str, *, nullable: bool = False) -> sa.Column:
    return sa.Column(
        name, sa.TIMESTAMP(timezone=True), nullable=nullable, server_default=None if nullable else sa.text("now()")
    )


def upgrade() -> None:
    # --- projekte ---
    op.add_column("projekte", sa.Column("projektnummer", sa.Text(), nullable=True))
    op.add_column("projekte", sa.Column("phase", sa.Text(), nullable=False, server_default="umsetzung"))
    op.add_column(
        "projekte",
        sa.Column(
            "projektleiter_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", name="fk_projekte_projektleiter_id_users"),
            nullable=True,
        ),
    )
    op.add_column("projekte", sa.Column("start_am", sa.Date(), nullable=True))
    op.add_column("projekte", sa.Column("ende_am", sa.Date(), nullable=True))
    op.add_column("projekte", sa.Column("projektart", sa.Text(), nullable=True))
    op.create_check_constraint(op.f("ck_projekte_phase_valid"), "projekte", f"phase IN {_PHASEN}")
    op.create_index("ix_projekte_projektleiter_id", "projekte", ["projektleiter_id"])

    # --- Boards ---
    op.create_table(
        "projekt_boards",
        _uuid_pk(),
        sa.Column("mandant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("mandanten.id"), nullable=False),
        sa.Column(
            "projekt_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("art", sa.Text(), nullable=False, server_default="kanban"),
        sa.Column("reihenfolge", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("etiketten", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("erstellt_von", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        _ts("created_at"),
        _ts("updated_at"),
        sa.CheckConstraint("art IN ('kanban')", name=op.f("ck_projekt_boards_art_valid")),
    )
    op.create_index("ix_projekt_boards_projekt_id", "projekt_boards", ["projekt_id"])
    _updated_at_trigger("projekt_boards")
    _enable_rls("projekt_boards")

    op.add_column(
        "projekt_spalten",
        sa.Column(
            "board_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("projekt_boards.id", ondelete="CASCADE", name="fk_projekt_spalten_board_id_projekt_boards"),
            nullable=True,
        ),
    )
    op.create_index("ix_projekt_spalten_board_id", "projekt_spalten", ["board_id"])
    op.add_column(
        "projekt_aufgaben",
        sa.Column(
            "board_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("projekt_boards.id", ondelete="CASCADE", name="fk_projekt_aufgaben_board_id_projekt_boards"),
            nullable=True,
        ),
    )
    op.create_index("ix_projekt_aufgaben_board_id", "projekt_aufgaben", ["board_id"])
    op.add_column("projekt_aufgaben", sa.Column("position", sa.Integer(), nullable=False, server_default="0"))
    op.add_column(
        "projekt_aufgaben",
        sa.Column("etiketten", postgresql.ARRAY(sa.Text()), nullable=False, server_default=sa.text("'{}'::text[]")),
    )

    op.add_column(
        "boards",
        sa.Column(
            "projekt_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("projekte.id", ondelete="CASCADE", name="fk_boards_projekt_id_projekte"),
            nullable=True,
        ),
    )
    op.create_index("ix_boards_projekt_id", "boards", ["projekt_id"])

    # --- Projektablage ---
    op.create_table(
        "projekt_dateien",
        _uuid_pk(),
        sa.Column("mandant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("mandanten.id"), nullable=False),
        sa.Column(
            "projekt_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("ordner", sa.Text(), nullable=False, server_default=""),
        sa.Column("dateiname", sa.Text(), nullable=False),
        sa.Column("object_key", sa.Text(), nullable=False),
        sa.Column("mime", sa.Text(), nullable=True),
        sa.Column("groesse", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("stand", sa.Text(), nullable=True),
        sa.Column(
            "vorgaenger_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("projekt_dateien.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "auftrag_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("auftraege.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("sichtbar_feld", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sichtbar_portal", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("hochgeladen_von", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        _ts("created_at"),
        _ts("updated_at"),
        _ts("geloescht_am", nullable=True),
        sa.Column("geloescht_von", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
    )
    op.create_index("ix_projekt_dateien_projekt_id", "projekt_dateien", ["projekt_id"])
    op.create_index("ix_projekt_dateien_vorgaenger_id", "projekt_dateien", ["vorgaenger_id"])
    op.create_index("ix_projekt_dateien_auftrag_id", "projekt_dateien", ["auftrag_id"])
    _updated_at_trigger("projekt_dateien")
    _enable_rls("projekt_dateien")

    op.create_table(
        "projekt_ordner",
        _uuid_pk(),
        sa.Column("mandant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("mandanten.id"), nullable=False),
        sa.Column(
            "projekt_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("pfad", sa.Text(), nullable=False),
        _ts("created_at"),
        sa.UniqueConstraint("projekt_id", "pfad", name="uq_projekt_ordner_projekt_pfad"),
    )
    _enable_rls("projekt_ordner")

    op.create_table(
        "projekt_kommentare",
        _uuid_pk(),
        sa.Column("mandant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("mandanten.id"), nullable=False),
        sa.Column(
            "projekt_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("projekte.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("autor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        _ts("created_at"),
        _ts("geloescht_am", nullable=True),
    )
    op.create_index("ix_projekt_kommentare_projekt_id", "projekt_kommentare", ["projekt_id", "created_at"])
    _enable_rls("projekt_kommentare")

    # --- Backfill ---
    # Die updated_at-Trigger bleiben fuer den Backfill aus, sonst gaelten alle Bestandskarten als eben geaendert.
    op.execute("ALTER TABLE projekte DISABLE TRIGGER trg_projekte_updated_at")
    op.execute("ALTER TABLE projekt_aufgaben DISABLE TRIGGER trg_projekt_aufgaben_updated_at")
    with rls_fuer_backfill_aufheben(
        "projekte", "projekt_spalten", "projekt_aufgaben", "projekt_boards", "projekt_ordner", "beleg_zaehler"
    ):
        op.execute(
            """
            UPDATE projekte p SET projektnummer = 'P-' || CASE WHEN length(r.rn::text) >= 4 THEN r.rn::text
                                                              ELSE lpad(r.rn::text, 4, '0') END
              FROM (SELECT id, row_number() OVER (PARTITION BY mandant_id ORDER BY created_at, id) AS rn
                      FROM projekte) r
             WHERE r.id = p.id
            """
        )
        op.execute(
            """
            INSERT INTO beleg_zaehler (mandant_id, belegart, naechste_nummer)
            SELECT mandant_id, 'projekt', count(*) + 1 FROM projekte GROUP BY mandant_id
            ON CONFLICT (mandant_id, belegart) DO UPDATE SET naechste_nummer = EXCLUDED.naechste_nummer
            """
        )
        op.execute(
            """
            INSERT INTO projekt_boards (mandant_id, projekt_id, name, art, reihenfolge, etiketten, erstellt_von)
            SELECT p.mandant_id, p.id, 'Aufgaben', 'kanban', 0, '[]'::jsonb, p.erstellt_von
              FROM projekte p
             WHERE EXISTS (SELECT 1 FROM projekt_spalten s WHERE s.projekt_id = p.id)
                OR EXISTS (SELECT 1 FROM projekt_aufgaben a WHERE a.projekt_id = p.id AND a.typ = 'aufgabe')
            """
        )
        op.execute("UPDATE projekt_spalten s SET board_id = b.id FROM projekt_boards b WHERE b.projekt_id = s.projekt_id")
        op.execute(
            "UPDATE projekt_aufgaben a SET board_id = b.id FROM projekt_boards b "
            "WHERE b.projekt_id = a.projekt_id AND a.typ = 'aufgabe'"
        )
        op.execute(
            """
            UPDATE projekt_aufgaben a SET position = r.rn - 1
              FROM (SELECT id, row_number() OVER (PARTITION BY spalte_id ORDER BY created_at, id) AS rn
                      FROM projekt_aufgaben WHERE board_id IS NOT NULL AND spalte_id IS NOT NULL) r
             WHERE r.id = a.id
            """
        )
        for pfad in _VORSCHLAG_ORDNER:
            op.execute(
                sa.text(
                    "INSERT INTO projekt_ordner (mandant_id, projekt_id, pfad) "
                    "SELECT mandant_id, id, :pfad FROM projekte"
                ).bindparams(pfad=pfad)
            )
    op.execute("ALTER TABLE projekte ENABLE TRIGGER trg_projekte_updated_at")
    op.execute("ALTER TABLE projekt_aufgaben ENABLE TRIGGER trg_projekt_aufgaben_updated_at")

    op.alter_column("projekte", "projektnummer", existing_type=sa.Text(), nullable=False)
    op.create_unique_constraint("uq_projekte_mandant_projektnummer", "projekte", ["mandant_id", "projektnummer"])
    op.alter_column("projekt_spalten", "board_id", existing_type=postgresql.UUID(as_uuid=True), nullable=False)
    op.create_check_constraint(
        op.f("ck_projekt_aufgaben_karte_hat_board"),
        "projekt_aufgaben",
        "typ <> 'aufgabe' OR projekt_id IS NULL OR board_id IS NOT NULL",
    )

    op.execute(_FN_NUMMER)
    op.execute(
        "CREATE TRIGGER trg_projekte_nummer BEFORE INSERT ON projekte FOR EACH ROW "
        "EXECUTE FUNCTION projekte_nummer_vergeben()"
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_projekte_nummer ON projekte")
    op.execute("DROP FUNCTION IF EXISTS projekte_nummer_vergeben")

    op.drop_table("projekt_kommentare")
    op.drop_table("projekt_ordner")
    op.drop_table("projekt_dateien")

    op.drop_index("ix_boards_projekt_id", table_name="boards")
    op.drop_column("boards", "projekt_id")

    op.drop_constraint(op.f("ck_projekt_aufgaben_karte_hat_board"), "projekt_aufgaben", type_="check")
    op.drop_column("projekt_aufgaben", "etiketten")
    op.drop_column("projekt_aufgaben", "position")
    op.drop_index("ix_projekt_aufgaben_board_id", table_name="projekt_aufgaben")
    op.drop_column("projekt_aufgaben", "board_id")
    op.drop_index("ix_projekt_spalten_board_id", table_name="projekt_spalten")
    op.drop_column("projekt_spalten", "board_id")
    op.drop_table("projekt_boards")

    op.drop_constraint("uq_projekte_mandant_projektnummer", "projekte", type_="unique")
    op.drop_index("ix_projekte_projektleiter_id", table_name="projekte")
    op.drop_constraint(op.f("ck_projekte_phase_valid"), "projekte", type_="check")
    for spalte in ("projektart", "ende_am", "start_am", "projektleiter_id", "phase", "projektnummer"):
        op.drop_column("projekte", spalte)
    with rls_fuer_backfill_aufheben("beleg_zaehler"):
        op.execute("DELETE FROM beleg_zaehler WHERE belegart = 'projekt'")
