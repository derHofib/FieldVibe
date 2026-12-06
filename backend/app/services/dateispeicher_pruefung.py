"""Verbindungspruefung fuer den externen Dateispeicher (Karte "Dateispeicher", Schritt 1).

Synchron (boto3), daher im Threadpool aufrufen. Jeder Schritt meldet ok/warnung/meldung; ein Schritt
mit ok=False und warnung=True blockiert den Umzug nicht, ein Fehler schon."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import get_settings
from app.services import storage_service
from app.services.storage_service import SpeicherZiel

_PRAEFIX = "fieldvibe-verbindungstest/"
_AUFBEWAHRUNG_TAGE = 30


def fehlertext(exc: Exception) -> str:
    if isinstance(exc, ClientError):
        fehler = exc.response.get("Error", {})
        text = f"{fehler.get('Code', 'Fehler')}: {fehler.get('Message', '')}".strip(": ")
    elif isinstance(exc, BotoCoreError):
        text = str(exc)
    else:
        text = f"{type(exc).__name__}: {exc}"
    return text[:300]


def _schritt(schluessel: str, titel: str, ok: bool, meldung: str | None = None, *, warnung: bool = False) -> dict:
    return {"schluessel": schluessel, "titel": titel, "ok": ok, "warnung": warnung, "meldung": meldung}


def _lock_vorhanden(client, bucket: str) -> bool:
    try:
        konfig = client.get_object_lock_configuration(Bucket=bucket)
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ObjectLockConfigurationNotFoundError":
            return False
        raise
    return konfig.get("ObjectLockConfiguration", {}).get("ObjectLockEnabled") == "Enabled"


def _alle_versionen_loeschen(client, bucket: str, key: str) -> None:
    for seite in client.get_paginator("list_object_versions").paginate(Bucket=bucket, Prefix=key):
        for eintrag in [*seite.get("Versions", []), *seite.get("DeleteMarkers", [])]:
            if eintrag["Key"] != key:
                continue
            args = {"Bucket": bucket, "Key": key}
            if eintrag.get("VersionId") not in (None, "null"):
                args["VersionId"] = eintrag["VersionId"]
            client.delete_object(**args)


def pruefe_ziel(ziel: SpeicherZiel) -> dict:
    intern, oeffentlich = storage_service.client_fuer(ziel, kurze_timeouts=True)
    bucket = ziel.bucket
    key = f"{_PRAEFIX}{uuid.uuid4()}.txt"
    inhalt = f"fieldvibe-verbindungstest {uuid.uuid4()}".encode()
    schritte: list[dict] = []

    # 1 Bucket erreichbar -- scheitert das, sind alle weiteren Schritte sinnlos (und wuerden je
    # bis zum Timeout warten).
    try:
        intern.head_bucket(Bucket=bucket)
        schritte.append(_schritt("verbindung", "Bucket erreichbar", True))
    except Exception as exc:  # noqa: BLE001 -- jede Ursache wird dem Admin als Text gezeigt
        schritte.append(_schritt("verbindung", "Bucket erreichbar", False, fehlertext(exc)))
        for schluessel, titel in (
            ("schreiben", "Datei schreiben"), ("lesen", "Datei lesen"), ("link", "Download-Link erzeugen"),
            ("versionierung", "Versionierung aktiv"), ("object_lock", "Rechnungssperre (Object Lock)"),
            ("aufraeumregel", "Alte Versionen nach 30 Tagen löschen"),
            ("cors", "Zugriff aus dem Browser (CORS)"), ("loeschen", "Testdatei löschen"),
        ):
            schritte.append(_schritt(schluessel, titel, False, "Übersprungen, weil der Bucket nicht erreichbar ist."))
        return _ergebnis(schritte)

    # 2 schreiben
    geschrieben = False
    try:
        intern.put_object(
            Bucket=bucket, Key=key, Body=inhalt, ContentType="text/plain", **storage_service.sse_args(ziel)
        )
        geschrieben = True
        schritte.append(_schritt("schreiben", "Datei schreiben", True))
    except Exception as exc:  # noqa: BLE001
        schritte.append(_schritt("schreiben", "Datei schreiben", False, fehlertext(exc)))

    # 3 lesen
    if not geschrieben:
        schritte.append(_schritt("lesen", "Datei lesen", False, "Übersprungen, weil das Schreiben fehlschlug."))
    else:
        try:
            gelesen = intern.get_object(Bucket=bucket, Key=key)["Body"].read()
            if gelesen == inhalt:
                schritte.append(_schritt("lesen", "Datei lesen", True))
            else:
                schritte.append(_schritt("lesen", "Datei lesen", False, "Gelesener Inhalt weicht vom geschriebenen ab."))
        except Exception as exc:  # noqa: BLE001
            schritte.append(_schritt("lesen", "Datei lesen", False, fehlertext(exc)))

    # 4 Download-Link (nur erzeugen: reine Signatur ohne Netzwerkzugriff)
    try:
        url = oeffentlich.generate_presigned_url("get_object", Params={"Bucket": bucket, "Key": key}, ExpiresIn=300)
        schritte.append(_schritt("link", "Download-Link erzeugen", url.startswith(("http://", "https://")),
                                 None if url.startswith(("http://", "https://")) else "Ungültige öffentliche URL."))
    except Exception as exc:  # noqa: BLE001
        schritte.append(_schritt("link", "Download-Link erzeugen", False, fehlertext(exc)))

    # 5 Versionierung
    try:
        status = intern.get_bucket_versioning(Bucket=bucket).get("Status")
        if status == "Enabled":
            schritte.append(_schritt("versionierung", "Versionierung aktiv", True))
        else:
            intern.put_bucket_versioning(Bucket=bucket, VersioningConfiguration={"Status": "Enabled"})
            nachher = intern.get_bucket_versioning(Bucket=bucket).get("Status")
            schritte.append(_schritt(
                "versionierung", "Versionierung aktiv", nachher == "Enabled",
                "Versionierung wurde eingeschaltet." if nachher == "Enabled" else "Versionierung ließ sich nicht einschalten.",
            ))
    except Exception as exc:  # noqa: BLE001
        schritte.append(_schritt("versionierung", "Versionierung aktiv", False, fehlertext(exc)))

    # 6 Object Lock
    titel_lock = "Rechnungssperre (Object Lock)"
    sperre_noetig = ziel.rechnungen_sperre != "off"
    try:
        if _lock_vorhanden(intern, bucket):
            schritte.append(_schritt("object_lock", titel_lock, True))
        elif sperre_noetig:
            schritte.append(_schritt(
                "object_lock", titel_lock, False,
                "Der Bucket hat kein Object Lock, die Rechnungssperre ist aber eingeschaltet. "
                "Object Lock lässt sich nur beim Anlegen des Buckets aktivieren.",
            ))
        else:
            schritte.append(_schritt(
                "object_lock", titel_lock, False,
                "Der Bucket hat kein Object Lock: versendete Rechnungen sind nicht gegen Löschen gesperrt.",
                warnung=True,
            ))
    except Exception as exc:  # noqa: BLE001
        schritte.append(_schritt("object_lock", titel_lock, False, fehlertext(exc), warnung=not sperre_noetig))

    # 7 Aufraeumregel -- ueberschreibt eine vorhandene Regelkonfiguration des Buckets (Bucket gehoert FieldVibe)
    try:
        intern.put_bucket_lifecycle_configuration(
            Bucket=bucket,
            LifecycleConfiguration={"Rules": [{
                "ID": "fieldvibe-alte-versionen",
                "Status": "Enabled",
                "Filter": {"Prefix": ""},
                "NoncurrentVersionExpiration": {"NoncurrentDays": _AUFBEWAHRUNG_TAGE},
                "AbortIncompleteMultipartUpload": {"DaysAfterInitiation": 7},
            }]},
        )
        schritte.append(_schritt("aufraeumregel", "Alte Versionen nach 30 Tagen löschen", True))
    except Exception as exc:  # noqa: BLE001
        schritte.append(_schritt("aufraeumregel", "Alte Versionen nach 30 Tagen löschen", False,
                                 f"Regel konnte nicht gesetzt werden, bitte beim Anbieter einrichten. {fehlertext(exc)}",
                                 warnung=True))

    # 8 CORS
    try:
        intern.put_bucket_cors(
            Bucket=bucket,
            CORSConfiguration={"CORSRules": [{
                "AllowedOrigins": list(get_settings().cors_origins),
                "AllowedMethods": ["GET", "HEAD"],
                "AllowedHeaders": ["*"],
                "ExposeHeaders": ["ETag", "Content-Disposition", "Content-Length"],
                "MaxAgeSeconds": 3000,
            }]},
        )
        schritte.append(_schritt("cors", "Zugriff aus dem Browser (CORS)", True))
    except Exception as exc:  # noqa: BLE001
        schritte.append(_schritt("cors", "Zugriff aus dem Browser (CORS)", False,
                                 f"CORS konnte nicht gesetzt werden, bitte beim Anbieter einrichten. {fehlertext(exc)}",
                                 warnung=True))

    # 9 Testdatei loeschen (alle Versionen, sonst bliebe in einem versionierten Bucket ein Rest)
    try:
        _alle_versionen_loeschen(intern, bucket, key)
        schritte.append(_schritt("loeschen", "Testdatei löschen", True))
    except Exception as exc:  # noqa: BLE001
        schritte.append(_schritt("loeschen", "Testdatei löschen", False, fehlertext(exc)))

    return _ergebnis(schritte)


def _ergebnis(schritte: list[dict]) -> dict:
    return {
        "geprueft_am": datetime.now(timezone.utc).isoformat(),
        "ok": not any(not s["ok"] and not s["warnung"] for s in schritte),
        "schritte": schritte,
    }
