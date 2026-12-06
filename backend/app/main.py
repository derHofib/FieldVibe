import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import (
    fehlerberichte,
    health,
    ki,
    rechte,
    organigramm,
    account_typen,
    abwesenheiten,
    arbeitszeit,
    angebote,
    anlagen,
    aufbewahrung,
    anlagen_feld_definitionen,
    audit,
    audit_log,
    auftraege,
    auswertung,
    auth,
    bestellungen,
    boards,
    datenimport,
    dateispeicher,
    dauerauftraege,
    dsgvo,
    eingangsrechnungen,
    exporte,
    fahrzeug_zuweisungen,
    feed,
    form_modul,
    gespeicherte_filter,
    highlights,
    impersonation,
    insights,
    integrationen,
    inventurzyklen,
    kennzahlen,
    kunden,
    kundenportal,
    kundenportal_auth,
    leistungsverzeichnis,
    leistungsverzeichnisse,
    lieferanten,
    maengel,
    mail_accounts,
    mail_outbox,
    mail_messages,
    mandant_einstellungen,
    mfa,
    public_rechtliches,
    mandanten,
    material,
    material_bedarfe,
    nav_kategorien,
    notifications,
    papierkorb,
    partner,
    partner_auth,
    partner_portal,
    plan_symbole,
    plattform_integrationen,
    projekt_akte,
    projekt_plan,
    bautagebuch,
    projekt_budget,
    projekt_dateien,
    projekte,
    pruefmittel,
    pruefzyklen,
    rechnungen,
    search,
    standorte,
    telefonate,
    vor_ort_kontakte,
    statistik,
    stories,
    stream,
    system_resources,
    tags,
    termine,
    users,
    version,
    vertraege,
    vorgaenge,
    vorgang_anfragen,
    vorgang_events,
    zeiterfassung,
    zeitplan,
)
from app.core.audit_kontext import AuditKontextMiddleware
from app.core.config import get_settings
from app.services.audit_service import siegel_vor_antwort
from app.core.error_tracking import init_error_tracking
from app.core.logging_config import konfiguriere_logging
from app.core.request_middleware import REQUEST_ID_HEADER, RequestKontextMiddleware
from app.mcp.server import McpWeiche, integration as mcp_integration
from app.db.rollen_pruefung import pruefe_db_rolle
from app.db.session import engine, system_engine
from app.services.health_service import watchdog_schleife
from app.services.storage_service import SpeicherUmzugLaeuft, ensure_bucket, speicher_aktualisieren_schleife, ziel_aktualisieren
from app.services.system_resources_service import resource_sampler_loop

settings = get_settings()
# Unter pytest (ENVIRONMENT=test) nicht anfassen: pytest/caplog haengen eigene
# Handler an den Root-Logger.
if not settings.ist_dev_umgebung or settings.log_format:
    konfiguriere_logging(format=settings.log_format_aktiv, level=settings.log_level)
init_error_tracking(komponente="backend")


@asynccontextmanager
async def lifespan(_: FastAPI):
    await pruefe_db_rolle(engine, system_engine)
    # Vor ensure_bucket: sonst wuerde beim Start der lokale Bucket geprueft, obwohl extern aktiv ist.
    await ziel_aktualisieren()
    await ensure_bucket()
    speicher_task = asyncio.create_task(speicher_aktualisieren_schleife())
    sampler_task = asyncio.create_task(resource_sampler_loop())
    # Erkennt auch einen toten Worker: die Auswertung laeuft im Backend-Prozess.
    watchdog_task = asyncio.create_task(watchdog_schleife())
    # Der Session-Manager des MCP-Servers braucht seine Task-Gruppe waehrend der gesamten Laufzeit.
    async with mcp_integration.lebenszeit():
        yield
    sampler_task.cancel()
    watchdog_task.cancel()
    speicher_task.cancel()


def docs_optionen(einstellungen) -> dict:
    """Ohne API-Doku liefern /docs, /redoc und /openapi.json schlicht 404."""
    if einstellungen.api_docs_aktiv:
        return {}
    return {"docs_url": None, "redoc_url": None, "openapi_url": None}


app = FastAPI(
    title="FieldVibe API",
    description=(
        "Mandantenfähiges Auftragsmanagement- und CRM-System für den "
        "Elektro-Handwerksbetrieb – Phase 7: Ausbau."
    ),
    version="0.7.0",
    lifespan=lifespan,
    dependencies=[Depends(siegel_vor_antwort, scope="function")],
    **docs_optionen(settings),
)

@app.exception_handler(SpeicherUmzugLaeuft)
async def _speicher_umzug_laeuft(_: Request, __: SpeicherUmzugLaeuft) -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={"detail": "Der Dateispeicher wird gerade umgezogen. Bitte in einer Minute erneut versuchen."},
        headers={"Retry-After": "60"},
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=[REQUEST_ID_HEADER],
)
# Zwischen CORS und Request-Kontext: MCP-/OAuth-Pfade laufen durch Request-ID und Audit-Kontext,
# aber nicht durch CORS (das SDK setzt fuer seine Endpunkte eigene Header, siehe app/mcp/server.py).
app.add_middleware(McpWeiche)
# Zuletzt hinzugefuegt = aeusserste Schicht: die Request-ID gilt auch fuer
# CORS-Preflights und Fehlerantworten der inneren Schichten.
app.add_middleware(RequestKontextMiddleware)

app.add_middleware(AuditKontextMiddleware)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(mfa.router)
app.include_router(account_typen.router)
app.include_router(rechte.router)
app.include_router(organigramm.router)
app.include_router(angebote.router)
app.include_router(mandanten.router)
app.include_router(users.router)
app.include_router(impersonation.router)
app.include_router(audit_log.router)
app.include_router(audit.router)
app.include_router(aufbewahrung.router)
app.include_router(exporte.router)
app.include_router(version.router)
app.include_router(dsgvo.router)
app.include_router(kunden.router)
app.include_router(telefonate.kontaktverlauf_router)
app.include_router(telefonate.router)
app.include_router(vor_ort_kontakte.router)
app.include_router(anlagen.router)
app.include_router(anlagen_feld_definitionen.router)
app.include_router(standorte.router)
app.include_router(dauerauftraege.router)
app.include_router(vertraege.router)
app.include_router(vorgaenge.router)
app.include_router(auftraege.router)
app.include_router(vorgang_anfragen.router)
app.include_router(vorgang_events.router)
app.include_router(form_modul.router)
app.include_router(form_modul.submissions_router)
app.include_router(plan_symbole.router)
app.include_router(tags.router)
app.include_router(feed.router)
app.include_router(gespeicherte_filter.router)
app.include_router(boards.router)
app.include_router(stories.router)
app.include_router(search.router)
app.include_router(statistik.router)
app.include_router(kennzahlen.router)
app.include_router(notifications.router)
app.include_router(stream.router)
app.include_router(zeiterfassung.router)
app.include_router(arbeitszeit.router)
app.include_router(abwesenheiten.router)
app.include_router(termine.router)
app.include_router(pruefzyklen.router)
app.include_router(pruefmittel.router)
app.include_router(maengel.router)
app.include_router(rechnungen.router)
app.include_router(eingangsrechnungen.router)
app.include_router(auswertung.router)
app.include_router(kundenportal_auth.router)
app.include_router(kundenportal.router)
app.include_router(leistungsverzeichnis.router)
app.include_router(leistungsverzeichnisse.router)
app.include_router(highlights.router)
app.include_router(material.router)
app.include_router(lieferanten.router)
app.include_router(material_bedarfe.router)
app.include_router(bestellungen.router)
app.include_router(insights.router)
app.include_router(integrationen.router)
app.include_router(mandant_einstellungen.router)
app.include_router(public_rechtliches.router)
app.include_router(fahrzeug_zuweisungen.router)
app.include_router(inventurzyklen.router)
app.include_router(papierkorb.router)
app.include_router(datenimport.router)
app.include_router(system_resources.router)
app.include_router(mail_accounts.router)
app.include_router(mail_outbox.router)
app.include_router(mail_messages.router)
app.include_router(partner.router)
app.include_router(partner_auth.router)
app.include_router(partner_portal.router)
app.include_router(plattform_integrationen.router)
app.include_router(dateispeicher.router)
app.include_router(nav_kategorien.router)
app.include_router(zeitplan.meine_router)
app.include_router(projekt_plan.router)
app.include_router(projekt_akte.router)
app.include_router(projekt_akte.feld_router)
app.include_router(projekt_dateien.router)
app.include_router(projekt_budget.router)
app.include_router(bautagebuch.router)
app.include_router(projekte.router)
app.include_router(projekte.aufgaben_router)
app.include_router(zeitplan.router)
app.include_router(zeitplan.vorlagen_router)
app.include_router(fehlerberichte.router)
app.include_router(fehlerberichte.service_router)
app.include_router(ki.router)
