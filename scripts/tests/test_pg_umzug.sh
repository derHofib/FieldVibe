#!/usr/bin/env bash
set -euo pipefail

# Tests fuer den Postgres-Major-Umzug (16 -> 18) in scripts/deploy-lib.sh
# (deploy_postgres_umzug_ansteht / _ausfuehren / _umzug). docker und die Rollen-Einrichtung sind
# gestubbt: geprueft werden Erkennung, Reihenfolge, Abbruchbedingungen und der Rueckweg bei Fehlern
# (altes Volume unveraendert, neues verworfen, alter Stand wieder gestartet), nicht echte Container.

# shellcheck source=scripts/tests/helfer.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/helfer.sh"

echo "test_pg_umzug.sh"

ALT="socialcrm_postgres-data"
NEU="socialcrm_postgres-data-18"

umgebung() {
  testumgebung_anlegen
  cp "$FV_SCRIPTS_DIR/deploy-lib.sh" "$REPO/scripts/"
  mkdir -p "$T/vol"
  cat >"$REPO/treiber.sh" <<'TREIBER'
#!/usr/bin/env bash
set -euo pipefail
REPO_DIR="$(cd "$(dirname "$0")" && pwd)"
COMPOSE=(docker compose -f docker-compose.yml)
# shellcheck source=/dev/null
source "$REPO_DIR/scripts/deploy-lib.sh"
"$@"
TREIBER
  cat >"$REPO/scripts/app_rolle_einrichten.sh" <<'STUB'
#!/usr/bin/env bash
echo "app_rolle_einrichten $*" >>"$FV_STUB_LOG"
[[ "$1" == "--nur-rolle" && "${STUB_ROLLE_FAIL:-0}" == "1" ]] && exit 1
[[ "$1" == "--nur-besitz" && "${STUB_BESITZ_SETZEN_FAIL:-0}" == "1" ]] && exit 1
exit 0
STUB
  # docker: Zustand als Dateien unter $FV_T (vol/<name>.version|.cluster, pg-container, temp-laeuft).
  cat >"$BIN/docker" <<'STUB'
#!/usr/bin/env bash
vol="$FV_T/vol"
if [[ "$1" == "compose" ]]; then
  shift
  while [[ "${1:-}" == "-f" ]]; do shift 2; done
  sub="$1"; shift
  echo "compose $sub ${POSTGRES_IMAGE:+[override:$POSTGRES_IMAGE $POSTGRES_DATEN_MOUNT]} $*" >>"$FV_STUB_LOG"
  case "$sub" in
    ps)
      [[ -f "$FV_T/pg-container" ]] && echo pgcid
      exit 0 ;;
    up)
      [[ "${STUB_UP_FAIL:-0}" == "1" && -z "${POSTGRES_IMAGE:-}" ]] && exit 1
      if [[ -z "${POSTGRES_IMAGE:-}" ]]; then : >"$vol/$STUB_NEU.cluster"; : >"$vol/$STUB_NEU.da"; else echo alt-wieder >"$FV_T/zustand"; fi
      : >"$FV_T/pg-container"; exit 0 ;;
    exec)
      shift  # -T
      shift  # postgres
      cmd="$1"; shift
      case "$cmd" in
        pg_isready) [[ "${STUB_NEU_NICHT_BEREIT:-0}" == "1" && -z "${POSTGRES_IMAGE:-}" ]] && exit 1; exit 0 ;;
        pg_restore)
          echo "pg_restore $*" >>"$FV_T/pgrestore-args"
          cat >"$FV_T/pgrestore-stdin.bin"
          [[ "${STUB_RESTORE_FAIL:-0}" == "1" ]] && { echo "pg_restore: stub-fehler" >&2; exit 1; }
          exit 0 ;;
        psql)
          all="$*"
          if [[ "$all" == *"-f -"* ]]; then
            cat >/dev/null
            [[ "${STUB_BESITZ_FAIL:-0}" == "1" ]] && { echo "Besitzpruefung fehlgeschlagen: stub" >&2; exit 3; }
            echo "ok|fieldvibe_owner|110|12|5|4"; exit 0
          fi
          if [[ "$all" == *alembic_version_stand* ]]; then echo "alembic_version_stand|0099_stub"; exit 0; fi
          printf 'mandanten|3\nusers|%s\nalembic_version|1\n' "${STUB_NEU_USERS:-5}"; exit 0 ;;
      esac
      exit 0 ;;
    rm) rm -f "$FV_T/pg-container"; exit 0 ;;
    stop) [[ "$*" == *backend* && "${STUB_STOP_APP_FAIL:-0}" == "1" ]] && exit 1; exit 0 ;;
    *) exit 0 ;;
  esac
fi
echo "docker $*" >>"$FV_STUB_LOG"
case "$1" in
  inspect)
    if [[ "$*" == *Mounts* ]]; then [[ -f "$FV_T/pg-container" && -n "${STUB_MOUNT_ALT:-}" ]] && printf '%s' "$STUB_ALT"; exit 0; fi
    if [[ "$*" == *Config.Image* ]]; then echo "${STUB_ALT_IMAGE:-postgres:16-alpine}"; exit 0; fi
    if [[ "$*" == *com.docker.compose.project* ]]; then echo socialcrm; exit 0; fi
    [[ -f "$FV_T/temp-laeuft" ]] && exit 0; exit 1 ;;
  volume)
    case "$2" in
      inspect) [[ -e "$vol/$3.da" ]] && exit 0; exit 1 ;;
      rm) rm -f "$vol/$3".*; echo "volume-geloescht $3" >>"$FV_T/volume-rm"; exit 0 ;;
    esac ;;
  run)
    all="$*"
    if [[ "$2" == "-d" ]]; then
      [[ "${STUB_TEMP_START_FAIL:-0}" == "1" ]] && exit 1
      : >"$FV_T/temp-laeuft"; echo tempcid; exit 0
    fi
    v=""; for a in "$@"; do [[ "$a" == *:/v:ro ]] && v="${a%:/v:ro}"; done
    case "$all" in
      *"cat /v/PG_VERSION"*)
        [[ "${STUB_VOLUME_UNLESBAR:-0}" == "1" ]] && exit 125
        if [[ -f "$vol/$v.version" ]]; then cat "$vol/$v.version"; else echo LEER; fi
        exit 0 ;;
      *"ls -d"*) [[ -f "$vol/$v.cluster" ]] && echo "/v/18/docker/PG_VERSION"; exit 0 ;;
      *"du -sm"*) echo "${STUB_GROESSE_MB:-100}	/v"; exit 0 ;;
    esac
    exit 0 ;;
  exec)
    shift; shift  # exec <name>
    cmd="$1"; shift
    case "$cmd" in
      pg_isready) exit 0 ;;
      pg_dump)
        [[ "${STUB_DUMP_FAIL:-0}" == "1" ]] && { echo "pg_dump: stub-fehler" >&2; exit 1; }
        printf 'PGDMP\nalt-dump\n'; exit 0 ;;
      psql)
        all="$*"
        if [[ "$all" == *alembic_version_stand* ]]; then echo "alembic_version_stand|0099_stub"; exit 0; fi
        printf 'mandanten|3\nusers|5\nalembic_version|1\n'; exit 0 ;;
    esac
    exit 0 ;;
  stop) exit 0 ;;
  rm) rm -f "$FV_T/temp-laeuft"; exit 0 ;;
esac
exit 0
STUB
  chmod +x "$BIN/docker" "$REPO/scripts/app_rolle_einrichten.sh" "$REPO/treiber.sh"
  env_schreiben
  LAUF_ENV=(STUB_ALT="$ALT" STUB_NEU="$NEU" DEPLOY_PG_WARTE_INTERVALL=0 DEPLOY_PG_WARTE_VERSUCHE=2 DEPLOY_MIN_FREI_MB=1 DEPLOY_DISK_PFAD="$T")
}

# Bestandsinstallation: alter 16er-Container mit altem Volume laeuft.
bestand_16() {
  printf '16\n' >"$T/vol/$ALT.version"; : >"$T/vol/$ALT.da"
  : >"$T/pg-container"
  LAUF_ENV+=(STUB_MOUNT_ALT=1)
}

treiber() { lauf bash "$REPO/treiber.sh" "$@"; }
zeile() { local z; z="$(grep -nF -- "$1" "$T/stub.log" | head -n1 | cut -d: -f1 || true)"; echo "${z:-0}"; }

# --------------------------------------------------------------------------------------

szenario "Erkennung: Bestandsinstallation mit altem 16er-Volume und ohne Marker -> Umzug steht an"
umgebung; bestand_16
treiber deploy_postgres_umzug_ansteht
assert_rc 0 "Umzug steht an"
testumgebung_loeschen

szenario "Erkennung: Erstinstallation (kein altes Volume) -> nichts zu tun"
umgebung
treiber deploy_postgres_umzug_ansteht
assert_rc 1 "kein Umzug"
testumgebung_loeschen

szenario "Erkennung: leeres altes Volume (ohne PG_VERSION) -> nichts zu tun"
umgebung; : >"$T/vol/$ALT.da"
treiber deploy_postgres_umzug_ansteht
assert_rc 1 "kein Umzug"
testumgebung_loeschen

szenario "Erkennung: altes Volume nicht lesbar (alpine fehlt) -> Abbruch statt leerem 18er"
umgebung; bestand_16
LAUF_ENV+=(STUB_VOLUME_UNLESBAR=1)
treiber deploy_postgres_umzug_ansteht
assert_rc 2 "Abbruch bei unlesbarem Volume"
testumgebung_loeschen

szenario "Erkennung: alter Marker POSTGRES_UMZUG_18_AM gesetzt -> nichts zu tun, auch wenn das alte Volume noch da ist"
umgebung; bestand_16
printf 'POSTGRES_UMZUG_18_AM=2026-01-01T00:00:00Z\n' >"$REPO/.deploy-state"
treiber deploy_postgres_umzug_ansteht
assert_rc 1 "schon umgezogen"
testumgebung_loeschen

szenario "Erkennung: POSTGRES_IMAGE in der .env (Opt-out/Notausgang) -> kein Umzug, Hinweis"
umgebung; bestand_16
env_schreiben "POSTGRES_IMAGE=postgres:16-alpine"
treiber deploy_postgres_umzug_ansteht
assert_rc 1 "kein Umzug"
assert_enthaelt "$OUT" "bleibt auf diesem Image" "Hinweis"
testumgebung_loeschen

szenario "Erkennung: altes Volume schon mit 18 -> kein Umzug"
umgebung; bestand_16; printf '18\n' >"$T/vol/$ALT.version"
treiber deploy_postgres_umzug_ansteht
assert_rc 1 "kein Umzug"
testumgebung_loeschen

szenario "Erkennung: Container ohne Mount-Name, Volume nur ueber den Projektnamen gefunden"
umgebung; bestand_16
LAUF_ENV=(STUB_ALT="$ALT" STUB_NEU="$NEU")   # kein STUB_MOUNT_ALT
treiber deploy_postgres_umzug_ansteht
assert_rc 0 "Umzug steht an (Fallback ueber <projekt>_postgres-data)"
testumgebung_loeschen

szenario "Erkennung: neues Volume hat schon einen Cluster, Marker fehlt -> unklarer Zustand (Exit 2), nichts veraendert"
umgebung; bestand_16
: >"$T/vol/$NEU.da"; : >"$T/vol/$NEU.cluster"
treiber deploy_postgres_umzug_ansteht
assert_rc 2 "unklar"
assert_enthaelt "$OUT" "nicht erkennbar" "Erklaerung"
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 1 "Abbruch"
assert_enthaelt_nicht "$T/stub.log" "compose stop" "nichts gestoppt"
testumgebung_loeschen

szenario "--ohne-backup: Abbruch vor jeder Aenderung, mit Hinweis auf POSTGRES_IMAGE/-Mount"
umgebung; bestand_16
LAUF_ENV+=(DEPLOY_OHNE_BACKUP=1)
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 1 "Abbruch"
assert_enthaelt "$OUT" "braucht ein Backup" "Meldung"
assert_enthaelt "$OUT" "POSTGRES_IMAGE=postgres:16-alpine" "Opt-out-Hinweis"
assert_enthaelt_nicht "$T/stub.log" "compose stop" "nichts gestoppt"
assert_enthaelt_nicht "$T/stub.log" "compose build" "nichts gebaut"
testumgebung_loeschen

szenario "Erstinstallation: _ausfuehren ist ein No-op (Exit 0, kein docker-Eingriff)"
umgebung
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 0 "No-op"
assert_enthaelt_nicht "$T/stub.log" "compose stop" "nichts gestoppt"
assert_enthaelt_nicht "$T/stub.log" "compose up" "nichts gestartet"
testumgebung_loeschen

szenario "Erfolg: Reihenfolge Build, Stopp, Altserver-Dump, 18er-Start, Rollen, Restore, Besitz; Marker; altes Volume bleibt"
umgebung; bestand_16
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 0 "Umzug"
bau="$(zeile "compose build")"; stopp="$(zeile "compose stop")"; lauf_alt="$(zeile "docker run -d --name fieldvibe-pg-umzug-alt")"
dump="$(zeile "pg_dump -Fc")"; up="$(zeile "compose up")"; rolle="$(zeile "app_rolle_einrichten --nur-rolle")"
rest="$(zeile "pg_restore")"; besitz="$(zeile "app_rolle_einrichten --nur-besitz")"
[[ "$bau" -gt 0 && "$bau" -lt "$stopp" && "$stopp" -lt "$lauf_alt" && "$lauf_alt" -lt "$dump" && "$dump" -lt "$up" && "$up" -lt "$rolle" && "$rolle" -lt "$rest" && "$rest" -lt "$besitz" ]] \
  && _fv_ok || _fv_schlecht "Reihenfolge build($bau) stop($stopp) alt($lauf_alt) dump($dump) up($up) rolle($rolle) restore($rest) besitz($besitz)" "$(cat "$T/stub.log")"
assert_enthaelt "$T/stub.log" "docker run -d --name fieldvibe-pg-umzug-alt --network none -v $ALT:/var/lib/postgresql/data postgres:16-alpine" "Altserver isoliert auf dem alten Volume, Image des alten Containers"
assert_enthaelt "$T/pgrestore-args" "--exit-on-error --single-transaction --no-owner --no-acl" "pg_restore-Optionen"
assert_enthaelt "$REPO/.deploy-state" "POSTGRES_UMZUG_18_AM=" "Marker gesetzt"
assert_enthaelt "$REPO/.deploy-state" "POSTGRES_UMZUG_18_ALTES_VOLUME=$ALT" "altes Volume vermerkt"
assert_enthaelt_nicht "$T/stub.log" "volume rm $ALT" "altes Volume nicht geloescht"
assert_keine_datei "$T/volume-rm" "kein Volume entfernt"
assert_enthaelt "$OUT" "docker volume rm $ALT" "Hinweis zum Loeschen des alten Volumes"
dumpdatei="$(sed -n 's/^POSTGRES_UMZUG_18_DUMP=//p' "$REPO/.deploy-state")"
assert_datei "$dumpdatei" "Dump aufbewahrt"
assert_eq "$(sha256sum <"$dumpdatei")" "$(sha256sum <"$T/pgrestore-stdin.bin")" "pg_restore bekam genau den Dump vom alten Server"
assert_eq "600" "$(stat -c %a "$dumpdatei")" "Dump nur fuer den Besitzer lesbar"
testumgebung_loeschen

szenario "Nach dem Erfolg: erneute Erkennung -> nichts mehr zu tun (idempotent)"
umgebung; bestand_16
treiber deploy_postgres_umzug_ausfuehren neu
treiber deploy_postgres_umzug_ansteht
assert_rc 1 "kein zweiter Umzug"
testumgebung_loeschen

szenario "Restore scheitert: Abbruch, neues Volume verworfen, altes unveraendert, alter Stand (16, altes Volume) wird gestartet"
umgebung; bestand_16
LAUF_ENV+=(STUB_RESTORE_FAIL=1)
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 1 "Abbruch"
assert_enthaelt "$OUT" "pg_restore in PostgreSQL 18 ist fehlgeschlagen" "Fehlerursache"
assert_enthaelt "$T/volume-rm" "volume-geloescht $NEU" "neues Volume verworfen"
if grep -qx "volume-geloescht $ALT" "$T/volume-rm"; then _fv_schlecht "altes Volume wurde geloescht"; else _fv_ok; fi
assert_datei "$T/vol/$ALT.da" "altes Volume besteht"
assert_enthaelt "$T/stub.log" "compose up [override:postgres:16-alpine postgres-data:/var/lib/postgresql/data]" "alter Stand per env-Override gestartet"
assert_enthaelt "$T/stub.log" "compose start  backend worker" "Backend/Worker wieder gestartet"
assert_enthaelt "$OUT" "Alter Stand laeuft wieder" "Meldung"
assert_enthaelt "$OUT" "POSTGRES_DATEN_MOUNT=postgres-data:/var/lib/postgresql/data" "Anleitung fuer dauerhaft alten Stand"
assert_keine_datei "$REPO/.deploy-state" "kein Marker"
testumgebung_loeschen

szenario "Zeilenzahlen weichen ab: Abbruch mit Diff, Rueckweg"
umgebung; bestand_16
LAUF_ENV+=(STUB_NEU_USERS=4)
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 1 "Abbruch"
assert_enthaelt "$OUT" "weichen zwischen altem und neuem Cluster ab" "Meldung"
assert_enthaelt "$OUT" "-users|5" "Diff zeigt alt"
assert_enthaelt "$T/volume-rm" "volume-geloescht $NEU" "neues Volume verworfen"
assert_keine_datei "$REPO/.deploy-state" "kein Marker"
testumgebung_loeschen

szenario "Besitzpruefung schlaegt fehl: Abbruch und Rueckweg"
umgebung; bestand_16
LAUF_ENV+=(STUB_BESITZ_FAIL=1)
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 1 "Abbruch"
assert_enthaelt "$OUT" "Besitzpruefung im neuen Cluster" "Meldung"
assert_keine_datei "$REPO/.deploy-state" "kein Marker"
testumgebung_loeschen

szenario "Rollen-Einrichtung scheitert: Abbruch vor dem Restore"
umgebung; bestand_16
LAUF_ENV+=(STUB_ROLLE_FAIL=1)
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 1 "Abbruch"
assert_keine_datei "$T/pgrestore-args" "kein Restore versucht"
assert_enthaelt "$T/volume-rm" "volume-geloescht $NEU" "neues Volume verworfen"
testumgebung_loeschen

szenario "pg_dump auf dem alten Server scheitert: Abbruch, nichts gestartet ausser dem alten Stand, kein neues Volume angelegt"
umgebung; bestand_16
LAUF_ENV+=(STUB_DUMP_FAIL=1)
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 1 "Abbruch"
assert_enthaelt "$OUT" "pg_dump auf dem alten Server ist fehlgeschlagen" "Meldung"
assert_enthaelt_nicht "$T/stub.log" "app_rolle_einrichten" "keine Rollen-Einrichtung"
assert_keine_datei "$T/vol/$NEU.cluster" "kein neuer Cluster"
assert_enthaelt "$T/stub.log" "docker stop -t 60 fieldvibe-pg-umzug-alt" "Temp-Altserver beendet"
assert_enthaelt "$T/stub.log" "compose start  backend worker" "Backend/Worker wieder gestartet"
testumgebung_loeschen

szenario "PostgreSQL 18 startet nicht: Rueckweg"
umgebung; bestand_16
LAUF_ENV+=(STUB_UP_FAIL=1)
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 1 "Abbruch"
assert_enthaelt "$T/stub.log" "compose up [override:postgres:16-alpine" "alter Stand gestartet"
testumgebung_loeschen

szenario "Backend/Worker lassen sich nicht stoppen: Abbruch ohne Altserver-Start"
umgebung; bestand_16
LAUF_ENV+=(STUB_ALT_DUMMY=1 STUB_STOP_APP_FAIL=1)
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 1 "Abbruch"
assert_enthaelt_nicht "$T/stub.log" "docker run -d" "kein Altserver gestartet"
testumgebung_loeschen

szenario "Zu wenig Plattenplatz: Abbruch vor dem Stoppen der Anwendung"
umgebung; bestand_16
LAUF_ENV+=(STUB_GROESSE_MB=999999999)
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 1 "Abbruch"
assert_enthaelt "$OUT" "Zu wenig Plattenplatz fuer den Umzug" "Meldung"
assert_enthaelt_nicht "$T/stub.log" "compose stop" "nichts gestoppt"
testumgebung_loeschen

szenario "Image-Wahl: ein zwischenzeitlich neu erzeugter Container (18er-Image) wird nicht fuer den Altserver benutzt"
umgebung; bestand_16
LAUF_ENV+=(STUB_ALT_IMAGE=postgres:18-alpine)
treiber deploy_postgres_umzug_ausfuehren neu
assert_rc 0 "Umzug"
assert_enthaelt "$T/stub.log" "-v $ALT:/var/lib/postgresql/data postgres:16-alpine" "Standard-Tag postgres:16-alpine"
testumgebung_loeschen

test_ende
