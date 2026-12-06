"""Optionales Error-Tracking (Sentry-kompatibel, z. B. selbst gehostetes GlitchTip).

Ohne SENTRY_DSN passiert nichts: das SDK wird nicht importiert und es entsteht
kein Netzverkehr. Mit DSN gilt Datenschutz zuerst: keine PII, keine Request-
Bodies, keine Query-Strings (Reset-Links tragen Tokens), keine Header ausser
einer kleinen Positivliste, keine SQL-Breadcrumbs/-Spans, keine lokalen Variablen,
kein Source-Context, Geheimnisse im Text werden geschwaerzt. Nur EU-gehostet/selbst
betrieben einsetzen (AVV, docs/BETRIEB.md).

Sentry 3 sammelt standardmaessig alles (`data_collection`-Default); deshalb wird dort
jede Kategorie ausdruecklich abgeschaltet bzw. auf die Positivliste beschraenkt.
`before_send`/`before_breadcrumb`/`before_send_span` bleiben als zweite Schicht, falls
eine Integration kuenftig an `data_collection` vorbei Daten anhaengt.
"""
import logging
from typing import Any

from app.core.config import get_settings
from app.core.logging_config import kontext_holen, schwaerze

logger = logging.getLogger("app.error_tracking")

# Positivliste: alles andere (authorization, cookie, x-api-key, ...) fliegt raus.
_ERLAUBTE_HEADER = frozenset({"content-type", "content-length", "user-agent", "accept", "x-request-id", "host"})
# Schluessel, deren Wert geschwaerzt wird (exakter Vergleich, klein geschrieben). Sentry 3 hat den
# EventScrubber samt Standardliste entfernt; die Standardbegriffe sind hier nachgebaut.
_DENYLIST = frozenset({
    "password", "passwd", "secret", "api_key", "apikey", "auth", "credentials", "mysql_pwd",
    "privatekey", "private_key", "token", "session", "csrftoken", "sessionid", "remote_addr",
    "x_csrftoken", "x_forwarded_for", "set_cookie", "cookie", "authorization", "x_api_key",
    "x_real_ip", "csrf_token", "_csrf", "_csrf_token", "csrf", "xsrf-token", "access_token",
    "refresh_token",
    "iban", "bic", "passwort", "kennwort", "pin", "refresh", "mfa", "otp", "email", "e-mail",
})


def _schwaerze_schluessel(wert: Any) -> Any:
    if isinstance(wert, dict):
        return {
            k: "[Filtered]" if isinstance(k, str) and k.lower() in _DENYLIST else _schwaerze_schluessel(v)
            for k, v in wert.items()
        }
    if isinstance(wert, list):
        return [_schwaerze_schluessel(v) for v in wert]
    return wert


def _schwaerze_text(wert: Any) -> Any:
    return schwaerze(wert) if isinstance(wert, str) else wert


def scrub_event(event: dict, hint: dict | None = None) -> dict | None:
    """before_send: letzte Reinigung, unabhaengig von den SDK-Voreinstellungen."""
    request = event.get("request")
    if isinstance(request, dict):
        request.pop("data", None)
        request.pop("cookies", None)
        request.pop("query_string", None)
        url = request.get("url")
        if isinstance(url, str):
            request["url"] = url.split("?", 1)[0].split("#", 1)[0]
        headers = request.get("headers")
        if isinstance(headers, dict):
            request["headers"] = {k: v for k, v in headers.items() if k.lower() in _ERLAUBTE_HEADER}
        request.pop("env", None)
    event.pop("user", None)
    event.pop("server_name", None)

    for exc in (event.get("exception") or {}).get("values", []) or []:
        exc["value"] = _schwaerze_text(exc.get("value"))
        # Lokale Variablen koennen alles enthalten; stack_frame_variables ist aus,
        # hier zur Sicherheit trotzdem entfernen (auch pre/post_context).
        for frame in (exc.get("stacktrace") or {}).get("frames", []) or []:
            for feld in ("vars", "pre_context", "context_line", "post_context"):
                frame.pop(feld, None)
    if isinstance(event.get("message"), str):
        event["message"] = _schwaerze_text(event["message"])
    logentry = event.get("logentry")
    if isinstance(logentry, dict):
        logentry["message"] = _schwaerze_text(logentry.get("message"))
        if "formatted" in logentry:
            logentry["formatted"] = _schwaerze_text(logentry["formatted"])
        logentry.pop("params", None)
    extra = event.get("extra")
    if isinstance(extra, dict):
        extra.pop("sys.argv", None)

    breadcrumbs = event.get("breadcrumbs")
    if isinstance(breadcrumbs, dict):
        werte = [b for b in breadcrumbs.get("values", []) if b.get("category") not in ("query", "httplib")]
        for b in werte:
            b["message"] = _schwaerze_text(b.get("message"))
            b.pop("data", None)
        breadcrumbs["values"] = werte

    # In-place, damit der vom SDK uebergebene Event derselbe bleibt.
    event.update(_schwaerze_schluessel(event))

    tags = event.setdefault("tags", {})
    for key in ("request_id", "mandant_id", "job"):
        wert = kontext_holen().get(key)
        if wert:
            tags[key] = wert
    return event


def scrub_breadcrumb(crumb: dict, hint: dict | None = None) -> dict | None:
    if crumb.get("category") in ("query", "httplib"):
        return None
    crumb["message"] = _schwaerze_text(crumb.get("message"))
    crumb.pop("data", None)
    return crumb


# Span-Attribute mit Nutzdaten: SQL-Text/-Parameter, Query-String/Fragment der URL.
_VERBOTENE_SPAN_ATTRIBUTE = frozenset({
    "db.query.text", "db.statement", "db.params", "db.paramstyle", "db.cursor",
    "url.query", "url.fragment", "http.query", "http.fragment",
})


def scrub_span(span: dict, hint: dict | None = None) -> dict:
    """before_send_span: Spans duerfen nur Name/Attribute aendern, nicht verworfen werden."""
    attribute = span.get("attributes")
    if isinstance(attribute, dict):
        if "db.query.text" in attribute or "db.statement" in attribute:
            # Der Span-Name ist bei DB-Spans der SQL-Text.
            span["name"] = "db"
        for key in list(attribute):
            if key in _VERBOTENE_SPAN_ATTRIBUTE:
                del attribute[key]
        for key in ("url.full", "http.url"):
            eintrag = attribute.get(key)
            wert = eintrag.get("value") if isinstance(eintrag, dict) else eintrag
            if isinstance(wert, str):
                sauber = wert.split("?", 1)[0].split("#", 1)[0]
                attribute[key] = {**eintrag, "value": sauber} if isinstance(eintrag, dict) else sauber
    return span


def _transport_aus_funktion(funktion: Any) -> Any:
    """Funktions-Transports gibt es in 3.x nicht mehr; fuer Tests wird eine Transport-Klasse umhuellt."""
    from sentry_sdk.transport import Transport

    class _FunktionsTransport(Transport):
        def capture_envelope(self, envelope: Any) -> None:
            event = envelope.get_event()
            if event is not None:
                funktion(event)

    return _FunktionsTransport()


def init_error_tracking(*, komponente: str, transport: Any = None) -> bool:
    """Initialisiert das SDK, falls SENTRY_DSN gesetzt ist. `transport` nur fuer Tests."""
    s = get_settings()
    if not s.sentry_dsn or not s.sentry_dsn.strip():
        return False

    import sentry_sdk
    from sentry_sdk.integrations.fastapi import FastApiIntegration
    from sentry_sdk.integrations.logging import LoggingIntegration, ignore_logger_for_events
    from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration
    from sentry_sdk.integrations.starlette import StarletteIntegration

    sentry_sdk.init(
        dsn=s.sentry_dsn.strip(),
        release=s.sentry_release or s.git_commit,
        environment=s.sentry_environment or s.environment,
        sample_rate=s.sentry_sample_rate,
        traces_sample_rate=s.sentry_traces_sample_rate,
        max_request_body_size="never",
        server_name="",
        data_collection={
            "user_info": False,
            "http_bodies": [],
            # Allowlist-Modus vergleicht per Teilstring; scrub_event erzwingt die exakte Liste.
            "http_headers": {"request": {"mode": "allowlist", "terms": sorted(_ERLAUBTE_HEADER)}},
            "cookies": {"mode": "off"},
            "url_query_params": {"mode": "off"},
            "database_query_data": False,
            "queues": False,
            "graphql": {"document": False, "variables": False},
            "gen_ai": {"inputs": False, "outputs": False},
            "mcp": {"inputs": False, "outputs": False},
            "stack_frame_variables": False,
            "frame_context_lines": 0,
        },
        before_send=scrub_event,
        before_breadcrumb=scrub_breadcrumb,
        before_send_span=scrub_span,
        integrations=[
            StarletteIntegration(),
            FastApiIntegration(),
            SqlalchemyIntegration(),
            # Fehler-Logs (logger.exception) werden Events; INFO/WARNING nur Breadcrumb-Text.
            # level=None: in 3.x wuerde level sonst jeden Log-Satz als Sentry-Log versenden.
            LoggingIntegration(level=None, event_level=logging.ERROR, breadcrumb_level=logging.INFO),
        ],
        **({"transport": _transport_aus_funktion(transport)} if transport is not None else {}),
    )
    # Das Zugriffs-Log meldet 5xx auf ERROR-Ebene; der Fehler selbst kommt schon als
    # Exception-Event, ein zweites Event je Request waere nur Dopplung.
    ignore_logger_for_events("app.access")
    sentry_sdk.set_tag("komponente", komponente)
    logger.info("Error-Tracking aktiv (Komponente %s, Release %s)", komponente, s.sentry_release or s.git_commit)
    return True
