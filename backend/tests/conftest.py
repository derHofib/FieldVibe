import asyncio
from contextlib import asynccontextmanager
import os
import socket
import uuid
from urllib.parse import urlparse

from sqlalchemy.engine import url as sqlalchemy_url

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+asyncpg://fieldvibe:fieldvibe@localhost:5432/fieldvibe_test",
)
os.environ.setdefault(
    "DATABASE_URL_SYNC",
    "postgresql+psycopg2://fieldvibe:fieldvibe@localhost:5432/fieldvibe_test",
)
os.environ.setdefault(
    "DATABASE_URL_SYSTEM",
    "postgresql+asyncpg://fieldvibe_test_system:fieldvibe_test_system@localhost:5432/fieldvibe_test",
)


def _worker_index() -> int | None:
    # pytest-xdist setzt PYTEST_XDIST_WORKER (gw0, gw1, ...) vor dem Import der
    # conftest in jedem Worker; im Hauptprozess und ohne xdist ist er leer.
    worker = os.environ.get("PYTEST_XDIST_WORKER", "")
    return int(worker[2:]) if worker.startswith("gw") and worker[2:].isdigit() else None


def _db_je_worker() -> None:
    # Jeder Worker migriert und leert (TRUNCATE) seine eigene Datenbank, sonst
    # zerstoeren sich die Worker gegenseitig den Zustand. Alle drei URLs zeigen
    # auf dieselbe DB und muessen gemeinsam umgestellt werden; die Settings
    # lesen sie beim Import der App.
    if _worker_index() is None:
        return
    worker = os.environ["PYTEST_XDIST_WORKER"]
    for name in ("DATABASE_URL", "DATABASE_URL_SYNC", "DATABASE_URL_SYSTEM"):
        url = sqlalchemy_url.make_url(os.environ[name])
        os.environ[name] = url.set(database=f"{url.database}_{worker}").render_as_string(hide_password=False)


_db_je_worker()
os.environ.setdefault("JWT_SECRET", "test-only-secret-do-not-use-in-prod")
# Ohne explizite Dev/Test-Umgebung bricht die Settings-Pruefung bei den
# Test-Secrets ab (app/core/config.py).
os.environ.setdefault("ENVIRONMENT", "test")
# Bestehende Tests nutzen das Refresh-Token aus dem Body -- die Uebergangsfrist
# (config.refresh_body_bis) darf sie nicht mit dem Kalender kippen lassen.
os.environ.setdefault("FIELDVIBE_REFRESH_BODY_BIS", "2999-12-31")
# Der Audit-Eintrag je system_session() wuerde bestehende Audit-Zaehltests
# verfaelschen; tests/test_system_session_audit.py schaltet ihn gezielt ein.
os.environ["FIELDVIBE_SYSTEM_SESSION_AUDIT"] = "false"


def _freier_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _moto_port_ermitteln() -> int:
    # Explizit gesetzt (TEST_MOTO_PORT oder vorhandene S3_ENDPOINT_URL) gewinnt;
    # sonst einen vom OS vergebenen freien Port nehmen, damit parallele
    # pytest-Laeufe nicht um denselben Port konkurrieren. Muss vor dem Import
    # der App passieren: storage_service baut seine boto3-Clients zur
    # Importzeit gegen S3_ENDPOINT_URL/S3_PUBLIC_URL_BASE.
    worker = _worker_index()
    if os.environ.get("TEST_MOTO_PORT"):
        # Je xdist-Worker ein eigener Port, sonst bindet nur der erste.
        return int(os.environ["TEST_MOTO_PORT"]) + (worker or 0)
    # Der Hauptprozess hat S3_ENDPOINT_URL per setdefault gesetzt und vererbt es
    # an die Worker; diesen automatisch gewaehlten Port darf kein Worker erben.
    automatisch = os.environ.get("_FIELDVIBE_MOTO_AUTO") == "1"
    vorhanden = urlparse(os.environ.get("S3_ENDPOINT_URL", "")).port
    if vorhanden and not (worker is not None and automatisch):
        return vorhanden + (worker or 0)
    if worker is None:
        os.environ["_FIELDVIBE_MOTO_AUTO"] = "1"
    return _freier_port()


_MOTO_PORT = _moto_port_ermitteln()
if _worker_index() is None:
    os.environ.setdefault("S3_ENDPOINT_URL", f"http://localhost:{_MOTO_PORT}")
    os.environ.setdefault("S3_PUBLIC_URL_BASE", f"http://localhost:{_MOTO_PORT}")
else:
    os.environ["S3_ENDPOINT_URL"] = f"http://localhost:{_MOTO_PORT}"
    os.environ["S3_PUBLIC_URL_BASE"] = f"http://localhost:{_MOTO_PORT}"
os.environ.setdefault("S3_BUCKET_FOTOS", "fieldvibe-fotos-test")

import pytest
import pytest_asyncio
import sqlalchemy
from alembic import command
from alembic.config import Config
from httpx import ASGITransport, AsyncClient
from moto.moto_server.threaded_moto_server import ThreadedMotoServer
from sqlalchemy import create_engine, select, text

from app.core.config import get_settings
from app.core.rate_limit import (
    login_account_limiter,
    login_ip_limiter,
    password_reset_ip_limiter,
    fehlerbericht_user_limiter,
    fehlerbericht_service_ip_limiter,
)
from argon2 import PasswordHasher

from app.core import security as _security
from app.core.security import hash_password
from app.db.session import engine, system_engine, system_session
from app.main import app
from app.models.account_typ import AccountTyp, AccountTypRecht, aktionen_fuer_bereich
from app.services.organigramm_sync_service import (
    besetzung_pflegen,
    position_fuer_account_typ_anlegen,
    scope_fuer_neues_recht,
    wurzel_fuer_mandant_anlegen,
)
from app.models.anlage import Anlage
from app.models.kunde import Kunde
from app.models.kunde_zuweisung import KundeZuweisung
from app.models.mandant import Mandant
from app.models.partner import Partner
from app.models.user import User
from app.models.vertrag import Vertrag
from app.models.vorgang import Vorgang
from app.services import storage_service

# Default-Parameter (64 MiB, t=3) kosten pro Hash ~50 ms; die Tests brauchen nur
# die Hash-/Verify-Semantik, nicht die Brute-Force-Haertung.
_security._hasher = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)

_settings = get_settings()
_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Best-effort-Nachbildung der vier vormals fest verdrahteten Rollen als
# Account-Typen fuer Tests, die noch den alten Rollennamen als `role=`
# uebergeben (siehe make_user unten) -- identisch zu LEGACY_DEFAULTS in
# alembic/versions/0037_account_typen.py, damit bestehende Tests weiterhin
# dasselbe Zugriffsverhalten pruefen wie vor dem Umbau auf frei definierbare
# Account-Typen.
_LEGACY_ROLLEN = ("disponent", "techniker", "controller", "mitarbeiter")
_LEGACY_RECHTE: dict[str, dict[str, set[str]]] = {
    "disponent": {
        "vorgaenge": {"sehen", "erstellen", "bearbeiten", "loeschen"},
        "kunden": {"sehen", "erstellen", "bearbeiten", "loeschen"},
        "material": {"sehen", "erstellen", "bearbeiten", "loeschen"},
        "dispo": {"sehen", "erstellen", "bearbeiten", "loeschen"},
        "abrechnung": {"sehen", "erstellen", "bearbeiten", "loeschen"},
        "statistik": {"sehen"},
        "mitarbeiterverwaltung": {"sehen", "bearbeiten"},
    },
    "techniker": {
        "vorgaenge": {"sehen", "erstellen", "bearbeiten"},
        "kunden": {"sehen"},
        "material": {"sehen"},
        "dispo": {"sehen"},
        "abrechnung": {"sehen"},
        "statistik": {"sehen"},
        "mitarbeiterverwaltung": {"sehen"},
        "projekte": {"zeitplan_sehen", "zeitplan_beantragen"},
    },
    "controller": {
        "vorgaenge": {"sehen"},
        "kunden": {"sehen"},
        "material": {"sehen"},
        "dispo": {"sehen"},
        "abrechnung": {"sehen"},
        "statistik": {"sehen"},
        "mitarbeiterverwaltung": {"sehen", "bearbeiten"},
    },
    "mitarbeiter": {
        "vorgaenge": {"sehen", "erstellen", "bearbeiten"},
        "kunden": {"sehen", "erstellen", "bearbeiten"},
        "material": {"sehen", "erstellen", "bearbeiten"},
        "dispo": {"sehen"},
        "abrechnung": set(),
        "statistik": {"sehen"},
        "mitarbeiterverwaltung": {"bearbeiten"},
    },
}
_LEGACY_LABEL = {
    "disponent": "Disponent",
    "techniker": "Techniker",
    "controller": "Controller",
    "mitarbeiter": "Mitarbeiter",
}


async def _get_or_create_legacy_account_typ(session, *, mandant_id: uuid.UUID, rolle: str) -> AccountTyp:
    name = _LEGACY_LABEL[rolle]
    result = await session.execute(
        select(AccountTyp).where(AccountTyp.mandant_id == mandant_id, AccountTyp.name == name)
    )
    account_typ = result.scalar_one_or_none()
    if account_typ is not None:
        return account_typ

    account_typ = AccountTyp(
        mandant_id=mandant_id, name=name, nur_zugewiesene_kunden=(rolle == "techniker")
    )
    session.add(account_typ)
    await session.flush()
    rechte = _LEGACY_RECHTE[rolle]
    for bereich, aktionen in rechte.items():
        for aktion in aktionen_fuer_bereich(bereich):
            session.add(
                AccountTypRecht(
                    account_typ_id=account_typ.id,
                    bereich=bereich,
                    aktion=aktion,
                    erlaubt=aktion in aktionen,
                    scope=scope_fuer_neues_recht(account_typ, bereich),
                )
            )
    await session.flush()
    await position_fuer_account_typ_anlegen(session, account_typ)
    return account_typ


def _ensure_test_database_exists() -> None:
    sync_url = sqlalchemy.engine.make_url(_settings.database_url_sync)
    admin_url = sync_url.set(database="postgres")
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    with admin_engine.connect() as conn:
        exists = conn.execute(
            text("SELECT 1 FROM pg_database WHERE datname = :name"),
            {"name": sync_url.database},
        ).scalar_one_or_none()
        if not exists:
            conn.execute(text(f'CREATE DATABASE "{sync_url.database}"'))
    admin_engine.dispose()


@pytest_asyncio.fixture(autouse=True)
async def _fresh_engine_pool_per_test():
    """Disposes the app's async engine pool before every test.

    asyncpg connections are bound to the event loop that created them, and
    pytest-asyncio opens a new loop per test function by default. Without
    this, a connection pooled during one test gets handed to a query
    running on the next test's (different) loop and asyncpg raises
    "attached to a different loop". Disposing invalidates the pool so the
    next checkout opens a fresh connection on the loop actually running.
    """
    await engine.dispose()
    await system_engine.dispose()
    yield


def _ensure_db_role_is_not_superuser() -> None:
    """Postgres-Superuser umgehen Row-Level-Security immer, unabhaengig von
    FORCE ROW LEVEL SECURITY und den Policies selbst -- das ist eingebautes
    Postgres-Verhalten, keine Anwendungslogik. Das offizielle postgres-Image
    macht POSTGRES_USER beim allerersten Start zum Bootstrap-Superuser, der
    sich nicht herabstufen laesst; Produktion und CI nutzen deshalb eine
    eigene Rolle (scripts/app_rolle_einrichten.sh bzw. ci.yml). Lokale und
    Test-Datenbanken durchlaufen deploy.sh nie -- ohne diesen Check
    wuerden alle RLS-Isolations-Tests grau/gruen bleiben, obwohl sie faktisch
    nichts mehr pruefen, weil die Rolle jede Policy ignoriert.
    """
    sync_url = sqlalchemy.engine.make_url(_settings.database_url_sync)
    check_engine = create_engine(sync_url)
    with check_engine.connect() as conn:
        row = conn.execute(
            text("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user")
        ).one()
    check_engine.dispose()
    if row.rolsuper or row.rolbypassrls:
        raise RuntimeError(
            f"Die DB-Rolle '{sync_url.username}' ist Superuser oder hat BYPASSRLS -- "
            "Row-Level-Security-Policies werden fuer diese Rolle komplett ignoriert, "
            "RLS-Isolations-Tests wuerden also grundlos gruen sein. Fix: DATABASE_URL/"
            "DATABASE_URL_SYNC auf eine Rolle ohne diese Rechte mit CREATEDB zeigen lassen, "
            "z. B. CREATE ROLE fieldvibe_test LOGIN PASSWORD '...' NOSUPERUSER NOBYPASSRLS "
            "CREATEDB; (siehe .github/workflows/ci.yml). Der Bootstrap-User des "
            "postgres-Images laesst sich nicht herabstufen."
        )


@asynccontextmanager
async def trigger_aus(tabelle: str, trigger: str):
    """Setzt einen Trigger in eigenen, committeten Transaktionen aus und wieder an.
    ALTER TABLE darf nur die Eigentuemerin (Test-Rolle); die System-Rolle besitzt
    keine Tabellen und kann es nicht."""
    async with engine.begin() as conn:
        await conn.execute(text(f"ALTER TABLE {tabelle} DISABLE TRIGGER {trigger}"))
    try:
        yield
    finally:
        async with engine.begin() as conn:
            await conn.execute(text(f"ALTER TABLE {tabelle} ENABLE TRIGGER {trigger}"))


def sync_system_engine():
    """Synchrone Verbindung der System-Rolle (BYPASSRLS) fuer rohes SQL in Tests,
    wo frueher app.is_super_admin gesetzt wurde."""
    return create_engine(_settings.database_url_system.replace("+asyncpg", "+psycopg2"))


def _ensure_system_role_ok() -> None:
    """Die System-Rolle (DATABASE_URL_SYSTEM) muss BYPASSRLS haben, darf aber
    kein Superuser sein und keine Tabellen besitzen; angelegt wird sie vorab
    (CI-Schritt bzw. lokal einmalig), nur die Tabellenrechte vergibt
    _grant_system_role nach der Migration."""
    url = sqlalchemy.engine.make_url(_settings.database_url_system)
    rolle = url.username
    sync_url = sqlalchemy.engine.make_url(_settings.database_url_sync)
    check_engine = create_engine(sync_url)
    with check_engine.connect() as conn:
        row = conn.execute(
            text("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = :r"), {"r": rolle}
        ).one_or_none()
    check_engine.dispose()
    if row is None or row.rolsuper or not row.rolbypassrls:
        raise RuntimeError(
            f"Die System-Rolle '{rolle}' (DATABASE_URL_SYSTEM) fehlt, ist Superuser oder hat "
            f"kein BYPASSRLS. Fix: CREATE ROLE {rolle} LOGIN PASSWORD '...' NOSUPERUSER "
            "BYPASSRLS; (siehe .github/workflows/ci.yml)."
        )


def _grant_system_role() -> None:
    """Als Eigentuemerin (Test-Rolle) die Rechte der System-Rolle auf Tabellen
    und Sequenzen setzen -- im Betrieb erledigt das scripts/sql/app_rolle_einrichten.sql."""
    rolle = sqlalchemy.engine.make_url(_settings.database_url_system).username
    sync_url = sqlalchemy.engine.make_url(_settings.database_url_sync)
    grant_engine = create_engine(sync_url, isolation_level="AUTOCOMMIT")
    with grant_engine.connect() as conn:
        conn.execute(text(f'GRANT USAGE ON SCHEMA public TO "{rolle}"'))
        conn.execute(text(f'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "{rolle}"'))
        conn.execute(text(f'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "{rolle}"'))
        conn.execute(text(f'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO "{rolle}"'))
        conn.execute(
            text(
                f'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE '
                f'ON TABLES TO "{rolle}"'
            )
        )
        conn.execute(
            text(f'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO "{rolle}"')
        )
    grant_engine.dispose()


@pytest.fixture(scope="session", autouse=True)
def _migrated_database():
    _ensure_test_database_exists()
    _ensure_db_role_is_not_superuser()
    cfg = Config(os.path.join(_BACKEND_DIR, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(_BACKEND_DIR, "alembic"))
    command.upgrade(cfg, "head")
    _ensure_system_role_ok()
    _grant_system_role()
    yield


@pytest.fixture(scope="session", autouse=True)
def _s3_test_server():
    """Stands in for MinIO: a real local S3-compatible HTTP server (moto's
    server mode, not its request-mocking decorator -- the latter only
    intercepts calls to actual AWS hostnames, not a custom endpoint_url like
    ours). storage_service's module-level boto3 clients were already built
    against S3_ENDPOINT_URL/S3_PUBLIC_URL_BASE at import time, so this just
    has to listen on that same port (_MOTO_PORT).
    """
    server = ThreadedMotoServer(port=_MOTO_PORT)
    server.start()
    try:
        storage_service._internal_client.create_bucket(Bucket=storage_service.BUCKET)
        yield
    finally:
        server.stop()


@pytest.fixture(autouse=True)
def _mail_dns_ohne_netz(monkeypatch):
    # Mail-Hosts in Tests (imap.example.de ...) sind nicht aufloesbar; ohne
    # diese Stub-Aufloesung scheitert die SSRF-Zielpruefung (mail_netz) schon
    # vor dem gemockten Verbindungsaufbau. Tests zur Zielpruefung ueberschreiben
    # _aufloesen selbst.
    monkeypatch.setattr("app.services.mail_netz._aufloesen", lambda host, port: ["93.184.216.34"])


@pytest.fixture(autouse=True)
def _reset_rate_limiters():
    # Alle Test-Requests laufen ueber httpx' ASGITransport mit derselben
    # festen Client-IP (127.0.0.1) -- ohne Reset wuerden sich Fehlversuche
    # aus verschiedenen, voneinander unabhaengigen Tests im selben
    # In-Memory-Rate-Limiter aufsummieren und irgendwann faelschlich einen
    # spaeteren Test mit 429 blockieren.
    login_account_limiter._failures.clear()
    login_ip_limiter._failures.clear()
    password_reset_ip_limiter._failures.clear()
    fehlerbericht_user_limiter._failures.clear()
    fehlerbericht_service_ip_limiter._failures.clear()
    yield


_TRUNCATE_BASIS = (
    "audit_log, notifications, tag_assignments, tags, zeiterfassung, "
    "termine, pruefzyklen, pruefmittel, maengel, angebot_positionen, angebote, "
    "mail_attachments, mail_messages, mail_folders, mail_accounts, "
    "rechnung_positionen, rechnungen, highlights, "
    "bestellung_positionen, material_bedarfe, bestellungen, lieferanten, "
    "material_verwendungen, material, "
    "kundenportal_zugaenge, kunde_zuweisungen, "
    "einladungen, partner_zugaenge, partner_nachweise, partner, "
    "plattform_integrationen, speicher_umzuege, "
    "vorgang_events, vorgaenge, vertraege, "
    "anlagen, kunden, mandant_integrationen, users, mandanten"
)

# Sitzungsweit gecacht: (Kandidatentabellen, SQL der Existenzpruefung, Tabelle -> Sequenzen).
_aufraeum_plan: tuple[list[str], str, dict[str, list[str]]] | None = None


async def _aufraeum_plan_ermitteln(conn) -> tuple[list[str], str, dict[str, list[str]]]:
    global _aufraeum_plan
    if _aufraeum_plan is not None:
        return _aufraeum_plan
    basis = [t.strip() for t in _TRUNCATE_BASIS.split(",")]
    # Genau die Menge, die TRUNCATE ... CASCADE trifft: Basisliste plus transitiv
    # alle per FK darauf verweisenden Tabellen. Von Migrationen befuellte
    # Stammdaten ausserhalb davon duerfen nie angefasst werden.
    kandidaten = (
        await conn.execute(
            text(
                """
                WITH RECURSIVE t(oid) AS (
                    SELECT c.oid FROM pg_class c
                    WHERE c.relnamespace = 'public'::regnamespace AND c.relname = ANY(:basis)
                    UNION
                    SELECT con.conrelid FROM pg_constraint con JOIN t ON con.confrelid = t.oid
                    WHERE con.contype = 'f'
                )
                SELECT c.relname FROM t JOIN pg_class c ON c.oid = t.oid ORDER BY c.relname
                """
            ),
            {"basis": basis},
        )
    ).scalars().all()
    # Eigene (serial/identity) Sequenzen: RESTART IDENTITY muss auch greifen, wenn
    # ein Test Zeilen eingefuegt und selbst wieder geloescht hat.
    seq_zeilen = (
        await conn.execute(
            text(
                """
                SELECT c.relname, s.relname FROM pg_depend d
                JOIN pg_class s ON s.oid = d.objid AND s.relkind = 'S'
                JOIN pg_class c ON c.oid = d.refobjid
                WHERE d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_class'::regclass
                  AND d.deptype IN ('a', 'i') AND c.relname = ANY(:kand)
                  AND c.relnamespace = 'public'::regnamespace
                """
            ),
            {"kand": list(kandidaten)},
        )
    ).all()
    sequenzen: dict[str, list[str]] = {}
    for tabelle, seq in seq_zeilen:
        sequenzen.setdefault(tabelle, []).append(seq)
    exists_sql = " UNION ALL ".join(
        f"SELECT '{t}' WHERE EXISTS (SELECT 1 FROM public.\"{t}\")" for t in kandidaten
    )
    _aufraeum_plan = (list(kandidaten), exists_sql, sequenzen)
    return _aufraeum_plan


@pytest_asyncio.fixture(autouse=True)
async def _clean_tables():
    yield
    # Die Existenzpruefung laeuft ueber die System-Rolle (BYPASSRLS): die Test-Rolle
    # sieht unter FORCE RLS ohne Mandanten-Kontext keine Zeilen und wuerde befuellte
    # Tabellen faelschlich als leer melden. TRUNCATE selbst braucht die Eigentuemerin.
    async with system_engine.connect() as sconn:
        kandidaten, exists_sql, sequenzen = await _aufraeum_plan_ermitteln(sconn)
        alle_seqs = {seq: t for t, seqs in sequenzen.items() for seq in seqs}
        benutzt = {
            alle_seqs[seq]
            for seq in (
                await sconn.execute(
                    text("SELECT sequencename FROM pg_sequences WHERE schemaname = 'public' AND last_value IS NOT NULL")
                )
            ).scalars()
            if seq in alle_seqs
        }
        mit_zeilen = set((await sconn.execute(text(exists_sql))).scalars().all()) if exists_sql else set()
        await sconn.rollback()
    zu_leeren = sorted(mit_zeilen | benutzt)
    if not zu_leeren:
        return
    async with engine.begin() as conn:
        await conn.execute(
            text("TRUNCATE " + ", ".join(f'"{t}"' for t in zu_leeren) + " RESTART IDENTITY CASCADE")
        )


@pytest_asyncio.fixture(autouse=True)
async def _hintergrund_tasks_abwarten(_clean_tables):
    """Export- und S3-Aufraeum-Tasks starten nach dem COMMIT im Hintergrund (after_commit). Sie
    muessen vor dem TRUNCATE von _clean_tables fertig sein, sonst blockieren sich beide (Deadlock);
    die Abhaengigkeit stellt die Abbau-Reihenfolge sicher."""
    yield
    from app.services import export_job_service, s3_aufraeumen_service

    tasks = [*export_job_service.hintergrund_tasks(), *s3_aufraeumen_service.hintergrund_tasks()]
    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)


@pytest_asyncio.fixture
async def client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


@pytest_asyncio.fixture
async def make_mandant():
    async def _make(name: str = "Testbetrieb", status: str = "aktiv") -> Mandant:
        async with system_session(grund="test") as session:
            mandant = Mandant(name=name, slug=f"{name.lower()}-{uuid.uuid4().hex[:8]}", status=status)
            session.add(mandant)
            await session.flush()
            await wurzel_fuer_mandant_anlegen(session, mandant.id)
            # Spiegelt app/api/routes/mandanten.py:create_mandant -- jeder
            # Mandant bekommt sofort einen Lagerort fuer die Materialwirtschaft.
            session.add(
                Anlage(
                    mandant_id=mandant.id,
                    kunde_id=None,
                    objekttyp="lager",
                    bezeichnung="Zentrallager",
                    adresse={},
                    stammdaten={},
                )
            )
            await session.flush()
            await session.refresh(mandant)
            return mandant

    return _make


@pytest_asyncio.fixture
async def make_user():
    async def _make(
        *,
        mandant: Mandant | None,
        role: str,
        email: str | None = None,
        password: str = "hunter2!!",
        name: str = "Test User",
        aktiv: bool = True,
    ) -> User:
        async with system_session(grund="test") as session:
            account_typ_id = None
            effective_role = role
            if role in _LEGACY_ROLLEN:
                if mandant is None:
                    raise ValueError(f"role={role!r} braucht einen Mandanten (Account-Typ ist mandantengebunden)")
                account_typ = await _get_or_create_legacy_account_typ(
                    session, mandant_id=mandant.id, rolle=role
                )
                effective_role = "custom"
                account_typ_id = account_typ.id
            user = User(
                mandant_id=mandant.id if mandant else None,
                email=email or f"{uuid.uuid4().hex[:10]}@example.de",
                password_hash=hash_password(password),
                role=effective_role,
                account_typ_id=account_typ_id,
                name=name,
                aktiv=aktiv,
            )
            session.add(user)
            await session.flush()
            await besetzung_pflegen(session, user, neu=True)
            await session.refresh(user)
            user._plaintext_password = password  # convenience for tests
            return user

    return _make


@pytest_asyncio.fixture
async def make_kunde():
    async def _make(*, mandant: Mandant, name: str = "Testkunde", **kwargs) -> Kunde:
        async with system_session(grund="test") as session:
            kunde = Kunde(
                mandant_id=mandant.id,
                kundennummer=kwargs.pop("kundennummer", f"K-{uuid.uuid4().hex[:6]}"),
                name=name,
                portal_slug=kwargs.pop("portal_slug", uuid.uuid4().hex),
                **kwargs,
            )
            session.add(kunde)
            await session.flush()
            await session.refresh(kunde)
            return kunde

    return _make


@pytest_asyncio.fixture
async def make_anlage():
    async def _make(
        *, mandant: Mandant, kunde: Kunde | None = None, bezeichnung: str = "Hauptverteilung", **kwargs
    ) -> Anlage:
        async with system_session(grund="test") as session:
            anlage = Anlage(
                mandant_id=mandant.id,
                kunde_id=kunde.id if kunde is not None else None,
                bezeichnung=bezeichnung,
                adresse=kwargs.pop("adresse", {"strasse": "Teststr. 1", "ort": "Musterstadt"} if kunde else {}),
                **kwargs,
            )
            session.add(anlage)
            await session.flush()
            await session.refresh(anlage)
            return anlage

    return _make


@pytest_asyncio.fixture
async def make_vertrag():
    async def _make(
        *, mandant: Mandant, kunde: Kunde, abrechnungsart: str = "wartungsvertrag", **kwargs
    ) -> Vertrag:
        async with system_session(grund="test") as session:
            vertrag = Vertrag(
                mandant_id=mandant.id,
                kunde_id=kunde.id,
                bezeichnung=kwargs.pop("bezeichnung", "Wartungsvertrag"),
                abrechnungsart=abrechnungsart,
                **kwargs,
            )
            session.add(vertrag)
            await session.flush()
            await session.refresh(vertrag)
            return vertrag

    return _make


@pytest_asyncio.fixture
async def make_vorgang():
    async def _make(
        *,
        mandant: Mandant,
        kunde: Kunde,
        titel: str = "Testvorgang",
        abrechnungsart: str = "aufwand",
        leistungstyp: str = "stoerung",
        **kwargs,
    ) -> Vorgang:
        async with system_session(grund="test") as session:
            vorgang = Vorgang(
                mandant_id=mandant.id,
                vorgangsnummer=kwargs.pop("vorgangsnummer", f"V-{uuid.uuid4().hex[:6]}"),
                kunde_id=kunde.id,
                titel=titel,
                abrechnungsart=abrechnungsart,
                leistungstyp=leistungstyp,
                **kwargs,
            )
            session.add(vorgang)
            await session.flush()
            await session.refresh(vorgang)
            return vorgang

    return _make


@pytest_asyncio.fixture
async def make_partner():
    async def _make(*, mandant: Mandant, name: str = "Testpartner GmbH", **kwargs) -> Partner:
        async with system_session(grund="test") as session:
            partner = Partner(mandant_id=mandant.id, name=name, **kwargs)
            session.add(partner)
            await session.flush()
            await session.refresh(partner)
            return partner

    return _make


@pytest_asyncio.fixture
async def make_kunde_zuweisung():
    async def _make(*, mandant: Mandant, kunde: Kunde, techniker: User) -> KundeZuweisung:
        async with system_session(grund="test") as session:
            zuweisung = KundeZuweisung(
                mandant_id=mandant.id, kunde_id=kunde.id, user_id=techniker.id
            )
            session.add(zuweisung)
            await session.flush()
            await session.refresh(zuweisung)
            return zuweisung

    return _make


async def login(client: AsyncClient, email: str, password: str) -> str:
    resp = await client.post(
        "/api/auth/login", json={"email": email, "password": password}
    )
    resp.raise_for_status()
    return resp.json()["access_token"]


def auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def pytest_collection_modifyitems(config, items):
    # Sharding ueber mehrere CI-Runner: jeder Runner behaelt nur jedes N-te Item.
    # Sortiert nach nodeid, damit alle Runner (und alle xdist-Worker eines
    # Runners) dieselbe Reihenfolge sehen -- xdist verlangt identische Sammlungen.
    anzahl = os.environ.get("TEST_SHARD_ANZAHL")
    index = os.environ.get("TEST_SHARD_INDEX")
    if not anzahl or index is None:
        return
    anzahl, index = int(anzahl), int(index)
    items.sort(key=lambda item: item.nodeid)
    behalten = [item for i, item in enumerate(items) if i % anzahl == index]
    abgewaehlt = [item for i, item in enumerate(items) if i % anzahl != index]
    if abgewaehlt:
        config.hook.pytest_deselected(items=abgewaehlt)
    items[:] = behalten
