"""Migration 0130 (Anlagen im Vorgang): neue Spalten mit Defaults, Index, Event-Typ, Downgrade."""
import asyncio
import os

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, text

from tests.conftest import sync_system_engine

_BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _cfg() -> Config:
    cfg = Config(os.path.join(_BACKEND, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(_BACKEND, "alembic"))
    return cfg


async def _migrieren(richtung: str, ziel: str) -> None:
    await asyncio.to_thread(getattr(command, richtung), _cfg(), ziel)


def _default(conn, tabelle: str, spalte: str) -> str:
    return conn.execute(
        text("SELECT column_default FROM information_schema.columns WHERE table_name = :t AND column_name = :c"),
        {"t": tabelle, "c": spalte},
    ).scalar_one()


@pytest.mark.asyncio
async def test_migration_0130_upgrade_defaults_und_downgrade():
    engine = sync_system_engine()
    try:
        with engine.connect() as conn:
            assert "erstellt_in_vorgang_id" in {c["name"] for c in inspect(conn).get_columns("anlagen")}
            assert "ix_anlagen_erstellt_in_vorgang_id" in {i["name"] for i in inspect(conn).get_indexes("anlagen")}
            # Bestand: Anlagen anhaengen aus, Typ-Felder an, je_anlage aus
            assert _default(conn, "form_schemas", "anlagen_anhaengen") == "false"
            assert _default(conn, "form_schemas", "anlagen_typfelder") == "true"
            assert _default(conn, "form_groups", "je_anlage") == "false"
            # ON DELETE SET NULL: ein endgueltig geloeschter Vorgang nimmt die Anlage nicht mit
            assert conn.execute(
                text(
                    "SELECT confdeltype FROM pg_constraint WHERE contype = 'f' "
                    "AND conrelid = 'anlagen'::regclass AND confrelid = 'vorgaenge'::regclass"
                )
            ).scalar_one() == "n"
            definition = conn.execute(
                text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_vorgang_events_event_type_valid'")
            ).scalar_one()
            assert "anlage_angelegt" in definition and "telefonat" in definition

        await _migrieren("downgrade", "0129")
        with engine.connect() as conn:
            assert "erstellt_in_vorgang_id" not in {c["name"] for c in inspect(conn).get_columns("anlagen")}
            assert "anlagen_anhaengen" not in {c["name"] for c in inspect(conn).get_columns("form_schemas")}
            assert "je_anlage" not in {c["name"] for c in inspect(conn).get_columns("form_groups")}
            definition = conn.execute(
                text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_vorgang_events_event_type_valid'")
            ).scalar_one()
            assert "anlage_angelegt" not in definition and "telefonat" in definition
    finally:
        await _migrieren("upgrade", "head")
        engine.dispose()
