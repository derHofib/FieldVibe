"""Migration 0131 (Auftrag zentral): Schema, Trigger und der Backfill gegen selbst aufgebaute Altdaten."""
import asyncio
import os
import uuid

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

from app.core.config import get_settings
from app.db.auftrag_zentral_backfill import BACKFILL_TABELLEN, backfill_ausfuehren
from app.db.session import system_session
from app.models.auftrag import Auftrag
from app.models.vorgang_event import VorgangEvent
from tests.conftest import sync_system_engine

_BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_TRIGGER = (
    ("vorgaenge", "trg_vorgaenge_auftrag_zuordnen"),
    ("auftraege", "trg_auftraege_nummer"),
    ("vorgaenge", "trg_vorgaenge_auftrag_status"),
    ("vorgang_events", "trg_vorgang_events_auftrag"),
    ("angebote", "trg_angebote_auftrag"),
    ("rechnungen", "trg_rechnungen_auftrag"),
)


def _cfg() -> Config:
    cfg = Config(os.path.join(_BACKEND, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(_BACKEND, "alembic"))
    return cfg


async def _migrieren(richtung: str, ziel: str) -> None:
    await asyncio.to_thread(getattr(command, richtung), _cfg(), ziel)


def _nullable(conn, tabelle: str, spalte: str) -> bool:
    return conn.execute(
        text("SELECT is_nullable = 'YES' FROM information_schema.columns WHERE table_name = :t AND column_name = :c"),
        {"t": tabelle, "c": spalte},
    ).scalar_one()


@pytest.mark.asyncio
async def test_migration_0131_schema_trigger_und_downgrade():
    engine = sync_system_engine()
    try:
        with engine.connect() as conn:
            assert not _nullable(conn, "auftraege", "auftragsnummer") and _nullable(conn, "auftraege", "erstellt_von")
            assert not _nullable(conn, "vorgaenge", "auftrag_id") and not _nullable(conn, "vorgang_events", "auftrag_id")
            assert _nullable(conn, "vorgang_events", "vorgang_id")
            assert _nullable(conn, "angebote", "auftrag_id") and _nullable(conn, "rechnungen", "auftrag_id")
            assert "einsatz_position" in {c["name"] for c in inspect(conn).get_columns("vorgaenge")}
            trigger = {r[0] for r in conn.execute(text("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal"))}
            assert {name for _, name in _TRIGGER} <= trigger
            # SECURITY INVOKER: laeuft unter der RLS der aufrufenden Rolle
            assert not conn.execute(
                text("SELECT bool_or(prosecdef) FROM pg_proc WHERE proname IN ('vorgaenge_auftrag_zuordnen', 'auftraege_nummer_vergeben')")
            ).scalar_one()
            assert "abgerechnet" in conn.execute(
                text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_auftraege_ck_auftraege_status_valid'")
            ).scalar_one()

        await _migrieren("downgrade", "0130")
        with engine.connect() as conn:
            assert "auftragsnummer" not in {c["name"] for c in inspect(conn).get_columns("auftraege")}
            assert "einsatz_position" not in {c["name"] for c in inspect(conn).get_columns("vorgaenge")}
            assert "auftrag_id" not in {c["name"] for c in inspect(conn).get_columns("vorgang_events")}
            assert _nullable(conn, "vorgaenge", "auftrag_id") and not _nullable(conn, "vorgang_events", "vorgang_id")
            assert not conn.execute(text("SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_vorgaenge_auftrag_zuordnen'")).scalar_one()
    finally:
        await _migrieren("upgrade", "head")
        engine.dispose()


@pytest.mark.asyncio
async def test_migration_0131_upgrade_mit_bestandsdaten(make_mandant, make_user, make_kunde, make_vorgang):
    """Downgrade auf 0130 und wieder hoch mit Daten: Aufträge bleiben, Nummern werden nachvergeben, Auftragskommentare
    gehen beim Downgrade verloren."""
    m = await make_mandant()
    await make_user(mandant=m, role="mandant_admin")
    k = await make_kunde(mandant=m)
    v1 = await make_vorgang(mandant=m, kunde=k, titel="Eins")
    v2 = await make_vorgang(mandant=m, kunde=k, titel="Zwei", parent_vorgang_id=v1.id)
    async with system_session(grund="test") as session:
        session.add(VorgangEvent(mandant_id=m.id, vorgang_id=None, auftrag_id=v1.auftrag_id, event_type="kommentar", body="am Auftrag"))
        session.add(VorgangEvent(mandant_id=m.id, vorgang_id=v1.id, event_type="system", body="am Vorgang"))
        await session.flush()
    try:
        await _migrieren("downgrade", "0130")
        with sync_system_engine().connect() as conn:
            assert conn.execute(text("SELECT count(*) FROM vorgang_events WHERE body = 'am Auftrag'")).scalar_one() == 0
            assert conn.execute(text("SELECT count(*) FROM auftraege WHERE mandant_id = :m"), {"m": m.id}).scalar_one() == 1
    finally:
        await _migrieren("upgrade", "head")
    with sync_system_engine().connect() as conn:
        zeilen = conn.execute(
            text("SELECT auftrag_id, einsatz_position FROM vorgaenge WHERE mandant_id = :m ORDER BY einsatz_position"),
            {"m": m.id},
        ).all()
        assert len({z[0] for z in zeilen}) == 1 and [z[1] for z in zeilen] == [1, 2]
        assert conn.execute(
            text("SELECT auftragsnummer FROM auftraege WHERE mandant_id = :m"), {"m": m.id}
        ).scalars().all() == ["A-00001"]
        assert conn.execute(
            text("SELECT naechste_nummer FROM beleg_zaehler WHERE mandant_id = :m AND belegart = 'auftrag'"), {"m": m.id}
        ).scalar_one() == 2
        assert conn.execute(
            text("SELECT count(*) FROM vorgang_events WHERE auftrag_id IS NULL AND mandant_id = :m"), {"m": m.id}
        ).scalar_one() == 0
        assert v2.id  # Kette bleibt in einem Auftrag


@pytest.mark.asyncio
async def test_backfill_ketten_nummern_status_mandanten(make_mandant, make_user, make_kunde, make_vorgang):
    """Der Backfill gegen Altdaten: Auftraege und Auftragsbezug werden aus den fertig angelegten Daten entfernt
    (Trigger aus, NOT NULL aus), dann laeuft backfill_ausfuehren; alles in einer Transaktion, am Ende Rollback."""
    m1, m2 = await make_mandant(name="Alt1"), await make_mandant(name="Alt2")
    await make_user(mandant=m1, role="mandant_admin")
    k1, k2 = await make_kunde(mandant=m1), await make_kunde(mandant=m2)
    einzel = await make_vorgang(mandant=m1, kunde=k1, titel="Einzel")
    k_wurzel = await make_vorgang(mandant=m1, kunde=k1, titel="Kette")
    k_mitte = await make_vorgang(mandant=m1, kunde=k1, titel="Kette 2", parent_vorgang_id=k_wurzel.id, status="in_arbeit")
    k_ende = await make_vorgang(mandant=m1, kunde=k1, titel="Kette 3", parent_vorgang_id=k_mitte.id)
    d_wurzel = await make_vorgang(mandant=m1, kunde=k1, titel="Mit Bestand")
    d_kind = await make_vorgang(mandant=m1, kunde=k1, titel="Mit Bestand 2", parent_vorgang_id=d_wurzel.id)
    anderer_kunde_kind = await make_vorgang(mandant=m1, kunde=await make_kunde(mandant=m1), titel="Anderer Kunde", parent_vorgang_id=k_wurzel.id)
    fremd = await make_vorgang(mandant=m2, kunde=k2, titel="Anderer Mandant")
    async with system_session(grund="test") as session:
        session.add(VorgangEvent(mandant_id=m1.id, vorgang_id=einzel.id, event_type="system", body="x"))
        await session.flush()

    owner = create_engine(get_settings().database_url_sync)
    try:
        with owner.connect() as conn:
            for tabelle in BACKFILL_TABELLEN:
                conn.execute(text(f"ALTER TABLE {tabelle} NO FORCE ROW LEVEL SECURITY"))
            for tabelle, name in _TRIGGER:
                conn.execute(text(f"ALTER TABLE {tabelle} DISABLE TRIGGER {name}"))
            conn.execute(text("ALTER TABLE vorgaenge ALTER COLUMN auftrag_id DROP NOT NULL"))
            conn.execute(text("ALTER TABLE vorgang_events ALTER COLUMN auftrag_id DROP NOT NULL"))
            conn.execute(text("ALTER TABLE auftraege ALTER COLUMN auftragsnummer DROP NOT NULL"))
            # Bestand: d_kind hat schon einen Auftrag (der der Kette), d_wurzel nicht.
            bestand_id = conn.execute(text("SELECT auftrag_id FROM vorgaenge WHERE id = :i"), {"i": d_kind.id}).scalar_one()
            conn.execute(text("UPDATE vorgaenge SET auftrag_id = NULL, einsatz_position = 0 WHERE id <> :i"), {"i": d_kind.id})
            conn.execute(text("UPDATE vorgang_events SET auftrag_id = NULL"))
            conn.execute(text("DELETE FROM auftraege WHERE id <> :i"), {"i": bestand_id})
            conn.execute(text("UPDATE auftraege SET auftragsnummer = NULL, titel = 'Bestand'"))
            conn.execute(text("DELETE FROM beleg_zaehler WHERE belegart = 'auftrag'"))

            ergebnis = backfill_ausfuehren(lambda sql: conn.execute(text(sql)))

            def spalte(vorgang, name):
                return conn.execute(text(f"SELECT {name} FROM vorgaenge WHERE id = :i"), {"i": vorgang.id}).scalar_one()

            auftraege_je_mandant = {
                mid: conn.execute(
                    text("SELECT count(*) FROM auftraege WHERE mandant_id = :m"), {"m": mid}
                ).scalar_one()
                for mid in (m1.id, m2.id)
            }
            # M1: Einzel, Kette (3), Bestand (d_wurzel + d_kind), anderer Kunde (eigene Kette) -> 4; M2 -> 1
            assert auftraege_je_mandant == {m1.id: 4, m2.id: 1}
            assert ergebnis == {"auftraege_angelegt": 4, "ketten_zusammengefuehrt": 2, "vorgaenge_zugeordnet": 7}

            kette = {spalte(v, "auftrag_id") for v in (k_wurzel, k_mitte, k_ende)}
            assert len(kette) == 1
            assert [spalte(v, "einsatz_position") for v in (k_wurzel, k_mitte, k_ende)] == [1, 2, 3]
            auftrag_kette = conn.execute(
                text("SELECT titel, kunde_id, status, auftragsnummer FROM auftraege WHERE id = :i"), {"i": kette.pop()}
            ).one()
            assert auftrag_kette.titel == "Kette" and auftrag_kette.kunde_id == k1.id
            assert auftrag_kette.status == "in_arbeit"  # abgeleitet aus dem mittleren Einsatz

            assert spalte(d_wurzel, "auftrag_id") == spalte(d_kind, "auftrag_id") == bestand_id
            assert (spalte(d_wurzel, "einsatz_position"), spalte(d_kind, "einsatz_position")) == (1, 2)
            assert spalte(anderer_kunde_kind, "auftrag_id") != spalte(k_wurzel, "auftrag_id")  # anderer Kunde: eigene Kette
            assert spalte(einzel, "auftrag_id") not in (spalte(k_wurzel, "auftrag_id"), bestand_id)

            # Nummern je Mandant lueckenlos nach Anlagedatum, Zaehler setzt danach fort
            nummern = conn.execute(
                text("SELECT auftragsnummer FROM auftraege WHERE mandant_id = :m ORDER BY created_at, id"), {"m": m1.id}
            ).scalars().all()
            assert sorted(nummern) == ["A-00001", "A-00002", "A-00003", "A-00004"]
            assert nummern[0] == "A-00001"
            assert conn.execute(
                text("SELECT naechste_nummer FROM beleg_zaehler WHERE mandant_id = :m AND belegart = 'auftrag'"), {"m": m1.id}
            ).scalar_one() == 5
            assert conn.execute(
                text("SELECT auftragsnummer FROM auftraege WHERE mandant_id = :m"), {"m": m2.id}
            ).scalar_one() == "A-00001"
            assert spalte(fremd, "auftrag_id") is not None
            # Events/Auftrag abgeleitet
            assert conn.execute(
                text("SELECT auftrag_id FROM vorgang_events WHERE body = 'x'")
            ).scalar_one() == spalte(einzel, "auftrag_id")
            assert conn.execute(text("SELECT count(*) FROM vorgang_events WHERE auftrag_id IS NULL")).scalar_one() == 0
            # Der Backfill ist wiederholbar: nichts mehr zu tun
            assert backfill_ausfuehren(lambda sql: conn.execute(text(sql)))["auftraege_angelegt"] == 0
            conn.rollback()
    finally:
        owner.dispose()
    # Rollback hat Schema und Daten unveraendert gelassen
    async with system_session(grund="test") as session:
        assert (await session.get(Auftrag, bestand_id)) is not None
        assert uuid.UUID(str(bestand_id))
