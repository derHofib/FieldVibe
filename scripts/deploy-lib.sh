#!/usr/bin/env bash
# Funktionen des Release-Ablaufs von scripts/deploy.sh -- eigene Datei, damit der
# Ablauf mit gestubbtem docker getestet werden kann (scripts/tests/test_deploy.sh).
# Wird gesourct, nicht ausgefuehrt. Erwartet vom Aufrufer:
#   REPO_DIR   Repo-Wurzel
#   COMPOSE    Array mit dem compose-Aufruf (docker compose -f ... -f ...)
#
# Ablauf (deploy_release):
#   Backup (Abbruch bei Fehlschlag) -> Images bauen -> Datenbank + Objektspeicher
#   starten -> Migration -> Rollout -> Health-Gate (/health/ready) -> bei Fehlschlag
#   automatischer Rollback auf den vorherigen Image-Tag (.deploy-state).
# Die Migration laeuft VOR dem Rollout: scheitert sie, laeuft die alte Version
# unveraendert weiter (alembic migriert transaktional).

DEPLOY_STATE_DATEI="${DEPLOY_STATE_DATEI:-${REPO_DIR:-.}/.deploy-state}"
DEPLOY_OHNE_BACKUP="${DEPLOY_OHNE_BACKUP:-0}"
DEPLOY_HEALTH_TIMEOUT="${DEPLOY_HEALTH_TIMEOUT:-300}"
DEPLOY_HEALTH_INTERVALL="${DEPLOY_HEALTH_INTERVALL:-5}"

# Rueckgabecodes von deploy_release
DEPLOY_RC_BACKUP=10
DEPLOY_RC_MIGRATION=11
DEPLOY_RC_ROLLBACK_OK=12
DEPLOY_RC_ROLLBACK_FEHLT=13
DEPLOY_RC_BAUEN=14

_dl() { printf '\n\033[1;36m==>\033[0m %s\n' "$*"; }
_dw() { printf '\033[1;33mWarnung:\033[0m %s\n' "$*" >&2; }
_de() { printf '\033[1;31mFehler:\033[0m %s\n' "$*" >&2; }

# --- Zustand (.deploy-state: KEY=VALUE, keine Geheimnisse) ------------------------------

deploy_state_lesen() { # key
  [[ -f "$DEPLOY_STATE_DATEI" ]] || return 0
  grep -E "^${1}=" "$DEPLOY_STATE_DATEI" | head -n1 | cut -d= -f2- || true
}

deploy_state_setzen() { # key value
  local tmp="$DEPLOY_STATE_DATEI.tmp"
  {
    if [[ -f "$DEPLOY_STATE_DATEI" ]]; then grep -vE "^${1}=" "$DEPLOY_STATE_DATEI" || true; fi
    printf '%s=%s\n' "$1" "$2"
  } >"$tmp"
  mv -f -- "$tmp" "$DEPLOY_STATE_DATEI"
}

deploy_image_name() { # dienst
  printf '%sfieldvibe-%s' "${IMAGE_REGISTRY:-}" "$1"
}

deploy_image_vorhanden() { # tag
  docker image inspect "$(deploy_image_name backend):$1" >/dev/null 2>&1 \
    && docker image inspect "$(deploy_image_name frontend):$1" >/dev/null 2>&1
}

# --- Bausteine ---------------------------------------------------------------------------

# Prueft vor jeder Aenderung, ob ein Deployment ueberhaupt gelingen kann.
deploy_vorabcheck() {
  local frei_mb mindest="${DEPLOY_MIN_FREI_MB:-2048}"
  if ! docker info >/dev/null 2>&1; then
    _de "Der Docker-Daemon ist nicht erreichbar."
    return 1
  fi
  if ! "${COMPOSE[@]}" config -q >/dev/null 2>&1; then
    _de "Die Compose-Konfiguration ist ungueltig (fehlende .env-Werte oder Syntaxfehler): ${COMPOSE[*]} config"
    return 1
  fi
  frei_mb="$(df -Pm "${DEPLOY_DISK_PFAD:-/var/lib/docker}" 2>/dev/null | awk 'NR==2 {print $4}')"
  [[ -n "$frei_mb" ]] || frei_mb="$(df -Pm "$REPO_DIR" | awk 'NR==2 {print $4}')"
  if [[ -n "$frei_mb" && "$frei_mb" -lt "$mindest" ]]; then
    _de "Zu wenig freier Plattenplatz: ${frei_mb} MB, benoetigt mindestens ${mindest} MB (Images bauen, Backup)."
    return 1
  fi
}

# Bestandsinstallation ohne .deploy-state: die gerade laufenden Images unter einem Tag
# festhalten, damit schon das ERSTE Update mit dem neuen Skript zurueckrollbar ist.
deploy_vorgaenger_sichern() {
  [[ -z "$(deploy_state_lesen CURRENT_TAG)" ]] || return 0
  local be fe tag
  be="$("${COMPOSE[@]}" ps -q backend 2>/dev/null | head -n1 || true)"
  fe="$("${COMPOSE[@]}" ps -q frontend 2>/dev/null | head -n1 || true)"
  [[ -n "$be" && -n "$fe" ]] || return 0
  tag="vorher-$(date +%Y%m%d%H%M%S)"
  if docker tag "$(docker inspect -f '{{.Image}}' "$be")" "$(deploy_image_name backend):$tag" \
    && docker tag "$(docker inspect -f '{{.Image}}' "$fe")" "$(deploy_image_name frontend):$tag"; then
    deploy_state_setzen CURRENT_TAG "$tag"
    _dl "Laufender Stand als Rollback-Ziel gesichert (Tag $tag)."
  else
    _dw "Der laufende Stand liess sich nicht als Rollback-Ziel sichern -- das erste Update ist nicht automatisch zurueckrollbar."
  fi
}

# Bestandsinstallation = Postgres-Container laeuft schon; sonst Erstinstallation.
deploy_postgres_laeuft() {
  [[ -n "$("${COMPOSE[@]}" ps -q postgres 2>/dev/null || true)" ]]
}

_dl_env() { # key, aus .env
  grep -E "^${1}=" "$REPO_DIR/.env" 2>/dev/null | head -n1 | cut -d= -f2- || true
}

# Steht die Umstellung auf die getrennte Owner-Rolle (scripts/app_rolle_einrichten.sh) noch
# an? Nein, wenn bewusst abgeschaltet (DB_GETRENNTER_OWNER=0) oder schon umgestellt
# (.env.migration vorhanden und Marker bzw. Strikt-Schalter gesetzt).
deploy_owner_umstellung_ansteht() {
  local marker
  marker="$(_dl_env DB_GETRENNTER_OWNER)"
  [[ "$marker" == "0" ]] && return 1
  if [[ -f "$REPO_DIR/.env.migration" ]] && [[ "$marker" == "1" || "$(_dl_env FIELDVIBE_DB_BESITZ_VERBOTEN)" == "1" ]]; then
    return 1
  fi
  return 0
}

# Fuehrt scripts/sql/besitz_pruefen.sql gegen die Produktions-Datenbank aus. stdout =
# Ergebniszeile (ok|<eigentuemer>|...) bzw. die Fehlermeldung, Rueckgabe != 0 bei Verstoss.
deploy_besitz_pruefen() {
  local pg_user pg_db app sys owner="" args
  pg_user="$(_dl_env POSTGRES_USER)"; pg_user="${pg_user:-fieldvibe}"
  pg_db="$(_dl_env POSTGRES_DB)"; pg_db="${pg_db:-fieldvibe}"
  app="$(_dl_env APP_DB_USER)"; app="${app:-fieldvibe_app}"
  sys="$(_dl_env APP_DB_SYSTEM_USER)"; sys="${sys:-fieldvibe_system}"
  if [[ "$(_dl_env DB_GETRENNTER_OWNER)" == "1" ]]; then
    owner="$(grep -E '^APP_DB_OWNER_USER=' "$REPO_DIR/.env.migration" 2>/dev/null | head -n1 | cut -d= -f2- || true)"
    owner="${owner:-fieldvibe_owner}"
  fi
  args=(-v "app_rolle=$app" -v "system_rolle=$sys")
  [[ -z "$owner" ]] || args+=(-v "owner_rolle=$owner")
  "${COMPOSE[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -Atq -U "$pg_user" -d "$pg_db" "${args[@]}" -f - \
    <"$REPO_DIR/scripts/sql/besitz_pruefen.sql" 2>&1
}

# --- PostgreSQL-Major-Umzug (16 -> 18) ------------------------------------------------------
# Das 18er-Image kann das Datenverzeichnis des 16ers nicht oeffnen und hat ein anderes
# Layout (Mount /var/lib/postgresql, PGDATA darunter). Bestandsdaten liegen im alten Volume
# <projekt>_postgres-data; der Umzug ist dump/restore in das neue Volume <projekt>_postgres-data-18.
# Das alte Volume wird nie veraendert (nur lesend gemountet bzw. vom alten Server geoeffnet) und
# bleibt als Rueckfallweg liegen. Ablauf und Notausgang: docs/DEPLOYMENT.md, "PostgreSQL 16 -> 18".

PG_UMZUG_CONTAINER="fieldvibe-pg-umzug-alt"
PG_UMZUG_ALT=""
PG_UMZUG_NEU=""
PG_UMZUG_VERSION=""
PG_UMZUG_ALT_IMAGE=""
PG_UMZUG_DUMP=""

# Alle Tabellen in public mit exakter Zeilenzahl, dazu der alembic-Stand; wird auf dem alten und dem
# neuen Server ausgefuehrt und verglichen. Als Superuser, der RLS (auch FORCE) umgeht.
PG_UMZUG_ZAEHL_SQL="SELECT table_name || '|' || (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
PG_UMZUG_ALEMBIC_SQL="SELECT 'alembic_version_stand|' || coalesce(string_agg(version_num, ','), '') FROM alembic_version"

# Compose-Projektname: Label eines vorhandenen Containers, sonst COMPOSE_PROJECT_NAME, sonst
# Verzeichnisname (Compose-Standard, normalisiert).
deploy_compose_projekt() {
  local cid p=""
  cid="$("${COMPOSE[@]}" ps -a -q 2>/dev/null | head -n1 || true)"
  if [[ -n "$cid" ]]; then
    p="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$cid" 2>/dev/null || true)"
  fi
  [[ -n "$p" ]] || p="$(_dl_env COMPOSE_PROJECT_NAME)"
  [[ -n "$p" ]] || p="$(basename "$REPO_DIR" | tr 'A-Z' 'a-z' | tr -cd 'a-z0-9_-')"
  printf '%s' "$p"
}

# Name des alten Datenvolumes (Mount /var/lib/postgresql/data): vom vorhandenen Container, sonst
# <projekt>_postgres-data. Leer = es gibt keins.
deploy_pg_altes_volume() {
  local cid name
  cid="$("${COMPOSE[@]}" ps -a -q postgres 2>/dev/null | head -n1 || true)"
  if [[ -n "$cid" ]]; then
    name="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' "$cid" 2>/dev/null || true)"
    if [[ -n "$name" ]]; then printf '%s' "$name"; return 0; fi
  fi
  name="$(deploy_compose_projekt)_postgres-data"
  if docker volume inspect "$name" >/dev/null 2>&1; then printf '%s' "$name"; fi
  return 0
}

# Major aus PG_VERSION im Volume-Wurzelverzeichnis (altes Layout), "LEER" fuer ein leeres Volume.
# Leere Ausgabe heisst "nicht lesbar" (z. B. alpine nicht ladbar) und darf NICHT als leer gelten:
# sonst startete Compose 18 auf einem leeren Volume und die Migration legte eine leere DB an.
deploy_pg_volume_version() {
  docker run --rm -v "$1":/v:ro alpine sh -c \
    'if [ -f /v/PG_VERSION ]; then cat /v/PG_VERSION; elif [ -z "$(ls -A /v)" ]; then echo LEER; else echo UNBEKANNT; fi' \
    2>/dev/null | tr -d '[:space:]' || true
}

# Enthaelt das Volume einen Cluster (altes oder neues Layout)?
deploy_pg_volume_hat_cluster() {
  [[ -n "$(docker run --rm -v "$1":/v:ro alpine sh -c 'ls -d /v/PG_VERSION /v/*/docker/PG_VERSION 2>/dev/null' || true)" ]]
}

# Rueckgabe: 0 = Umzug steht an (setzt PG_UMZUG_ALT/_NEU/_VERSION), 1 = nichts zu tun
# (Erstinstallation, schon umgezogen, bewusst auf altem Image), 2 = unklarer Zustand (Abbruch).
deploy_postgres_umzug_ansteht() {
  local img alt ver neu
  PG_UMZUG_ALT=""; PG_UMZUG_NEU=""; PG_UMZUG_VERSION=""
  img="$(_dl_env POSTGRES_IMAGE)"
  if [[ -n "$img" ]]; then
    _dl "POSTGRES_IMAGE=$img in .env: Postgres bleibt auf diesem Image, kein Umzug."
    return 1
  fi
  [[ -z "$(deploy_state_lesen POSTGRES_UMZUG_18_AM)" ]] || return 1
  alt="$(deploy_pg_altes_volume)"
  [[ -n "$alt" ]] || return 1
  ver="$(deploy_pg_volume_version "$alt")"
  # Leeres altes Volume (z. B. von Compose angelegt): nichts umzuziehen.
  [[ "$ver" == "LEER" ]] && return 1
  if [[ ! "$ver" =~ ^[0-9]+$ ]]; then
    _de "Inhalt des alten Datenvolumes $alt nicht bestimmbar (${ver:-Pruefcontainer mit dem Image alpine liess sich nicht starten})."
    _de "Abbruch, damit Postgres 18 nicht auf einem leeren Volume startet. Pruefen: docker run --rm -v $alt:/v:ro alpine ls -la /v"
    return 2
  fi
  (( ver < 18 )) || return 1
  if [[ "$alt" != *postgres-data ]]; then
    _de "Unerwarteter Name des alten Datenvolumes: $alt (erwartet <projekt>_postgres-data) -- automatischer Umzug nicht moeglich, siehe docs/DEPLOYMENT.md (PostgreSQL 16 -> 18)."
    return 2
  fi
  neu="${alt}-18"
  if docker volume inspect "$neu" >/dev/null 2>&1 && deploy_pg_volume_hat_cluster "$neu"; then
    _de "Das neue Volume $neu enthaelt schon einen Postgres-Cluster, der Umzug ist aber nicht vermerkt (.deploy-state: POSTGRES_UMZUG_18_AM), und das alte Volume $alt (Postgres $ver) existiert noch."
    _de "Es ist nicht erkennbar, welches die aktuellen Daten haelt -- es wird nichts veraendert. Pruefen:"
    _de "  War der Umzug schon erfolgreich:           echo 'POSTGRES_UMZUG_18_AM=manuell' >> .deploy-state"
    _de "  Wurde $neu nur leer angelegt (Start ohne deploy.sh): ${COMPOSE[*]} stop postgres && docker volume rm $neu  (erst pruefen, dass dort keine Daten liegen!)"
    return 2
  fi
  PG_UMZUG_ALT="$alt"; PG_UMZUG_NEU="$neu"; PG_UMZUG_VERSION="$ver"
  return 0
}

# Plattenplatz fuer den Umzug: neues Volume (etwa so gross wie das alte) und der Dump.
deploy_pg_platz_pruefen() { # altes-volume
  local mb frei bdir
  mb="$(docker run --rm -v "$1":/v:ro alpine du -sm /v 2>/dev/null | awk '{print $1}' || true)"
  if [[ ! "$mb" =~ ^[0-9]+$ ]]; then
    _dw "Groesse des alten Volumes nicht ermittelbar -- Plattenplatzpruefung fuer den Umzug uebersprungen."
    return 0
  fi
  frei="$(df -Pm "${DEPLOY_DISK_PFAD:-/var/lib/docker}" 2>/dev/null | awk 'NR==2 {print $4}')"
  if [[ -n "$frei" && "$frei" -lt $(( mb + mb / 2 + 512 )) ]]; then
    _de "Zu wenig Plattenplatz fuer den Umzug: ${frei} MB frei, gebraucht werden etwa $(( mb + mb / 2 + 512 )) MB (neues Volume neben dem alten, Alt: ${mb} MB)."
    return 1
  fi
  bdir="$(_dl_env BACKUP_DIR)"; bdir="${bdir:-/opt/fieldvibe-backups}"
  frei="$(df -Pm "$bdir" 2>/dev/null | awk 'NR==2 {print $4}')"
  if [[ -n "$frei" && "$frei" -lt $(( mb + 256 )) ]]; then
    _de "Zu wenig Platz in $bdir fuer den Umzugs-Dump: ${frei} MB frei, gebraucht werden vorsichtig geschaetzt $(( mb + 256 )) MB."
    return 1
  fi
}

_pg_warten() { # kommando ...: wartet, bis es gelingt
  local i
  for ((i = 0; i < ${DEPLOY_PG_WARTE_VERSUCHE:-60}; i++)); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep "${DEPLOY_PG_WARTE_INTERVALL:-2}"
  done
  return 1
}

# Bei jedem Fehler im Umzug: temporaeren Altserver und den (halben) neuen Server wegraeumen, das
# neue Volume verwerfen (es gehoert dem Umzug) und den alten Stand wieder starten -- Postgres mit dem
# alten Image auf dem unveraenderten alten Volume, danach Backend/Worker. Nur env-Overrides fuer
# diesen Aufruf, die .env bleibt unveraendert.
deploy_pg_umzug_zurueck() { # grund
  local alt="$PG_UMZUG_ALT" neu="$PG_UMZUG_NEU" img="${PG_UMZUG_ALT_IMAGE:-postgres:${PG_UMZUG_VERSION}-alpine}"
  local manuell="POSTGRES_IMAGE=$img POSTGRES_DATEN_MOUNT=postgres-data:/var/lib/postgresql/data ${COMPOSE[*]} up -d --no-build --no-deps postgres && ${COMPOSE[*]} start backend worker"
  _de "$1"
  _dw "Der Umzug ist fehlgeschlagen und wird zurueckgenommen: das alte Volume $alt wurde nicht veraendert."
  if docker inspect "$PG_UMZUG_CONTAINER" >/dev/null 2>&1; then
    docker stop -t 60 "$PG_UMZUG_CONTAINER" >/dev/null 2>&1 || true
    docker rm -f "$PG_UMZUG_CONTAINER" >/dev/null 2>&1 || true
  fi
  "${COMPOSE[@]}" rm -sf postgres >/dev/null 2>&1 || true
  docker volume rm "$neu" >/dev/null 2>&1 || true
  _dl "Starte den alten Stand wieder (Postgres ${PG_UMZUG_VERSION} auf $alt)..."
  if POSTGRES_IMAGE="$img" POSTGRES_DATEN_MOUNT="postgres-data:/var/lib/postgresql/data" \
       "${COMPOSE[@]}" up -d --no-build --no-deps postgres \
     && _pg_warten "${COMPOSE[@]}" exec -T postgres pg_isready \
     && "${COMPOSE[@]}" start backend worker; then
    _dw "Alter Stand laeuft wieder, das Deployment wurde abgebrochen. Ursache beheben (Meldung oben) und ./scripts/deploy.sh erneut starten; der Umzug beginnt dann von vorn."
  else
    _de "Der alte Stand liess sich nicht automatisch wieder starten. Von Hand (Daten sind unversehrt):"
    _de "  $manuell"
  fi
  [[ -z "${PG_UMZUG_DUMP:-}" ]] || _dw "Der Dump des Umzugs liegt weiterhin unter ${PG_UMZUG_DUMP}."
  _dw "Dauerhaft auf dem alten Stand bleiben: in die .env schreiben: POSTGRES_IMAGE=$img und POSTGRES_DATEN_MOUNT=postgres-data:/var/lib/postgresql/data"
}

# Der eigentliche Umzug; Voraussetzung: deploy_postgres_umzug_ansteht == 0, Backup erledigt, Images
# gebaut. Ausfallzeit: ab dem Stoppen von Backend/Worker bis zum Rollout (Dump, initdb, Restore,
# Pruefung, danach Migration). Rueckgabe 0 = umgezogen, 1 = Fehler (alter Stand ist wieder hergestellt).
deploy_postgres_umzug() {
  local alt="$PG_UMZUG_ALT" neu="$PG_UMZUG_NEU" ver="$PG_UMZUG_VERSION"
  local pg_user pg_db bdir stamp dump arbeits cid
  pg_user="$(_dl_env POSTGRES_USER)"; pg_user="${pg_user:-fieldvibe}"
  pg_db="$(_dl_env POSTGRES_DB)"; pg_db="${pg_db:-fieldvibe}"
  bdir="$(_dl_env BACKUP_DIR)"; bdir="${bdir:-/opt/fieldvibe-backups}"
  stamp="$(date +%Y%m%d-%H%M%S)"
  dump="$bdir/umzug-pg${ver}-${stamp}.dump"
  PG_UMZUG_DUMP=""
  PG_UMZUG_ALT_IMAGE=""

  deploy_pg_platz_pruefen "$alt" || return 1
  mkdir -p "$bdir"
  arbeits="$(mktemp -d "$bdir/.umzug.XXXXXX")"

  # Image des alten Servers: das des vorhandenen Containers, wenn es zur Major passt (sonst haette
  # ein zwischendurch neu erzeugter Container schon das 18er-Image), andernfalls das Standard-Tag.
  cid="$("${COMPOSE[@]}" ps -a -q postgres 2>/dev/null | head -n1 || true)"
  if [[ -n "$cid" ]]; then
    PG_UMZUG_ALT_IMAGE="$(docker inspect -f '{{.Config.Image}}' "$cid" 2>/dev/null || true)"
  fi
  [[ "$PG_UMZUG_ALT_IMAGE" == postgres:${ver}* ]] || PG_UMZUG_ALT_IMAGE="postgres:${ver}-alpine"

  _dl "PostgreSQL-Umzug $ver -> 18: Backend und Worker stehen ab jetzt bis zum Rollout still (Ausfallzeit)."
  "${COMPOSE[@]}" stop backend worker \
    || { rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Backend/Worker liessen sich nicht stoppen."; return 1; }
  "${COMPOSE[@]}" stop -t 60 postgres \
    || { rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Der alte Postgres liess sich nicht stoppen."; return 1; }

  _dl "Starte den alten Server ($PG_UMZUG_ALT_IMAGE) isoliert auf $alt und sichere die Daten (Dump $dump)..."
  docker rm -f "$PG_UMZUG_CONTAINER" >/dev/null 2>&1 || true
  if ! docker run -d --name "$PG_UMZUG_CONTAINER" --network none \
        -v "$alt":/var/lib/postgresql/data "$PG_UMZUG_ALT_IMAGE" >/dev/null; then
    rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Der alte Server liess sich nicht isoliert starten."; return 1
  fi
  if ! _pg_warten docker exec "$PG_UMZUG_CONTAINER" pg_isready -U "$pg_user" -d "$pg_db"; then
    rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Der alte Server wurde nicht bereit (docker logs $PG_UMZUG_CONTAINER)."; return 1
  fi
  if ! ( umask 077; docker exec "$PG_UMZUG_CONTAINER" pg_dump -Fc -U "$pg_user" "$pg_db" </dev/null >"$dump.tmp" ) \
     || [[ ! -s "$dump.tmp" ]]; then
    rm -f "$dump.tmp"; rm -rf "$arbeits"; deploy_pg_umzug_zurueck "pg_dump auf dem alten Server ist fehlgeschlagen."; return 1
  fi
  mv -f -- "$dump.tmp" "$dump"
  PG_UMZUG_DUMP="$dump"
  if ! { docker exec "$PG_UMZUG_CONTAINER" psql -U "$pg_user" -d "$pg_db" -Atq -v ON_ERROR_STOP=1 -c "$PG_UMZUG_ZAEHL_SQL" </dev/null \
         && { docker exec "$PG_UMZUG_CONTAINER" psql -U "$pg_user" -d "$pg_db" -Atq -v ON_ERROR_STOP=1 -c "$PG_UMZUG_ALEMBIC_SQL" </dev/null 2>/dev/null \
              || echo 'alembic_version_stand|(fehlt)'; } ; } | LC_ALL=C sort >"$arbeits/alt.txt"; then
    rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Zeilenzaehlung auf dem alten Server ist fehlgeschlagen."; return 1
  fi
  docker stop -t 60 "$PG_UMZUG_CONTAINER" >/dev/null && docker rm "$PG_UMZUG_CONTAINER" >/dev/null \
    || { rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Der alte Server liess sich nicht sauber beenden."; return 1; }

  _dl "Starte PostgreSQL 18 mit dem neuen Volume $neu..."
  "${COMPOSE[@]}" rm -sf postgres >/dev/null 2>&1 || true
  if ! "${COMPOSE[@]}" up -d postgres \
     || ! _pg_warten "${COMPOSE[@]}" exec -T postgres pg_isready -U "$pg_user" -d "$pg_db"; then
    rm -rf "$arbeits"; deploy_pg_umzug_zurueck "PostgreSQL 18 wurde nicht bereit (${COMPOSE[*]} logs postgres)."; return 1
  fi

  # Rollen vor dem Restore: der Besitz wird danach per --nur-besitz zugeordnet.
  _dl "Richte die Datenbank-Rollen im neuen Cluster ein..."
  if ! "$REPO_DIR/scripts/app_rolle_einrichten.sh" --nur-rolle --compose "${COMPOSE[*]}"; then
    rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Einrichtung der Rollen im neuen Cluster fehlgeschlagen."; return 1
  fi
  _dl "Spiele den Dump ein (pg_restore, eine Transaktion)..."
  if ! "${COMPOSE[@]}" exec -T postgres pg_restore -U "$pg_user" -d "$pg_db" \
        --exit-on-error --single-transaction --no-owner --no-acl <"$dump"; then
    rm -rf "$arbeits"; deploy_pg_umzug_zurueck "pg_restore in PostgreSQL 18 ist fehlgeschlagen."; return 1
  fi
  _dl "Setze Eigentum und Rechte (Owner-/App-/System-Rolle)..."
  if ! "$REPO_DIR/scripts/app_rolle_einrichten.sh" --nur-besitz --compose "${COMPOSE[*]}"; then
    rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Eigentum/Rechte konnten im neuen Cluster nicht gesetzt werden."; return 1
  fi
  local besitz
  if ! besitz="$(deploy_besitz_pruefen)"; then
    rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Besitzpruefung im neuen Cluster meldet eine Abweichung: $besitz"; return 1
  fi
  _dl "Besitzpruefung: $besitz"

  if ! { "${COMPOSE[@]}" exec -T postgres psql -U "$pg_user" -d "$pg_db" -Atq -v ON_ERROR_STOP=1 -c "$PG_UMZUG_ZAEHL_SQL" </dev/null \
         && { "${COMPOSE[@]}" exec -T postgres psql -U "$pg_user" -d "$pg_db" -Atq -v ON_ERROR_STOP=1 -c "$PG_UMZUG_ALEMBIC_SQL" </dev/null 2>/dev/null \
              || echo 'alembic_version_stand|(fehlt)'; } ; } | LC_ALL=C sort >"$arbeits/neu.txt"; then
    rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Zeilenzaehlung im neuen Cluster fehlgeschlagen."; return 1
  fi
  if ! diff -u "$arbeits/alt.txt" "$arbeits/neu.txt" >"$arbeits/diff.txt"; then
    local d; d="$(head -n 20 "$arbeits/diff.txt")"
    rm -rf "$arbeits"; deploy_pg_umzug_zurueck "Zeilenzahlen bzw. alembic-Stand weichen zwischen altem und neuem Cluster ab:
$d"; return 1
  fi
  _dl "Abgleich ok: $(grep -vc '^alembic_version_stand|' "$arbeits/neu.txt") Tabellen mit identischen Zeilenzahlen, $(grep '^alembic_version_stand|' "$arbeits/neu.txt")."
  rm -rf "$arbeits"

  deploy_state_setzen POSTGRES_UMZUG_18_AM "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  deploy_state_setzen POSTGRES_UMZUG_18_ALTES_VOLUME "$alt"
  deploy_state_setzen POSTGRES_UMZUG_18_DUMP "$dump"
  _dl "PostgreSQL-Umzug $ver -> 18 abgeschlossen."
  _dl "Das alte Volume $alt (Postgres $ver) bleibt als Rueckfallweg liegen und belegt Platz. Nach einigen Tagen Betrieb ohne Auffaelligkeiten loeschen:"
  _dl "  docker volume rm $alt     (Dump: $dump kann ebenfalls weg)"
}

# Gesamtschritt fuer deploy.sh (Abschnitt 7d, nach dem Backup). Rueckgabe 0 = nichts zu tun oder
# umgezogen, 1 = Abbruch (Meldungen schon ausgegeben, der alte Stand laeuft bzw. nichts wurde veraendert).
deploy_postgres_umzug_ausfuehren() { # image-tag
  local rc=0
  deploy_postgres_umzug_ansteht || rc=$?
  case "$rc" in
    0) ;;
    1) return 0 ;;
    *) _de "Abbruch wegen unklarem Datenbank-Zustand (siehe oben). Es wurde nichts veraendert."; return 1 ;;
  esac
  if [[ "$DEPLOY_OHNE_BACKUP" == "1" ]]; then
    _de "Der einmalige Umzug der Datenbank auf PostgreSQL 18 (alt: Version ${PG_UMZUG_VERSION}) braucht ein Backup. Ohne --ohne-backup erneut starten."
    _de "Auf dem alten Stand bleiben: in die .env schreiben: POSTGRES_IMAGE=postgres:${PG_UMZUG_VERSION}-alpine und POSTGRES_DATEN_MOUNT=postgres-data:/var/lib/postgresql/data"
    return 1
  fi
  _dl "Bestandsinstallation mit PostgreSQL ${PG_UMZUG_VERSION}: Umzug auf PostgreSQL 18 (Backup liegt vor)."
  # Images vorab bauen (spaeter im Release Cache-Treffer): die Ausfallzeit soll nur Dump,
  # Restore und Pruefung umfassen, nicht den Build.
  deploy_bauen "$1" || { _de "Build fehlgeschlagen -- der Umzug wurde noch nicht begonnen, es wurde nichts veraendert."; return 1; }
  deploy_postgres_umzug
}

deploy_backup() {
  if [[ "$DEPLOY_OHNE_BACKUP" == "1" ]]; then
    _dw "Backup uebersprungen (--ohne-backup): bei einer fehlgeschlagenen Migration gibt es keinen frischen Wiederherstellungspunkt."
    return 0
  fi
  if ! deploy_postgres_laeuft; then
    _dl "Noch keine laufende Datenbank (Erstinstallation) -- kein Backup noetig."
    return 0
  fi
  _dl "Sichere Datenbank, Objektspeicher und Secrets vor dem Update (scripts/backup.sh)..."
  if ! "$REPO_DIR/scripts/backup.sh"; then
    _de "Backup fehlgeschlagen -- Deployment abgebrochen, es wurde nichts veraendert."
    _de "Ursache beheben (Log oben) und erneut starten; nur wenn bewusst gewollt: --ohne-backup."
    return 1
  fi
}

deploy_letzter_backup_stamp() {
  local dir datei
  dir="$(grep -E '^BACKUP_DIR=' "$REPO_DIR/.env" 2>/dev/null | head -n1 | cut -d= -f2- || true)"
  datei="${dir:-/opt/fieldvibe-backups}/letzter-lauf.json"
  [[ -f "$datei" ]] || return 0
  sed -n 's/.*"stamp": *"\([^"]*\)".*/\1/p' "$datei" | head -n1
}

deploy_bauen() { # tag
  IMAGE_TAG="$1" "${COMPOSE[@]}" build backend frontend worker
}

deploy_infrastruktur() { # tag
  IMAGE_TAG="$1" "${COMPOSE[@]}" up -d postgres minio
}

deploy_migrieren() { # tag
  # Worker ruhend stellen: keine Jobs gegen ein halb migriertes Schema.
  "${COMPOSE[@]}" stop worker >/dev/null 2>&1 || true
  IMAGE_TAG="$1" "$REPO_DIR/scripts/migrieren.sh" --compose "${COMPOSE[*]}"
}

deploy_ausrollen() { # tag
  IMAGE_TAG="$1" "${COMPOSE[@]}" up -d --no-build --remove-orphans
}

# Wartet, bis Backend (/health/ready: DB, Objektspeicher, Migrationsstand), Worker
# (Heartbeat) und Frontend antworten. 0 = gesund, 1 = Zeitueberschreitung.
deploy_gate() {
  local ende=$((SECONDS + DEPLOY_HEALTH_TIMEOUT)) fehlt
  while :; do
    fehlt=""
    "${COMPOSE[@]}" exec -T backend python -m app.healthcheck backend >/dev/null 2>&1 || fehlt+=" backend"
    "${COMPOSE[@]}" exec -T worker python -m app.healthcheck worker >/dev/null 2>&1 || fehlt+=" worker"
    "${COMPOSE[@]}" exec -T frontend wget -q --spider http://127.0.0.1:4173/ >/dev/null 2>&1 || fehlt+=" frontend"
    [[ -z "$fehlt" ]] && return 0
    if (( SECONDS >= ende )); then
      _de "Health-Gate nach ${DEPLOY_HEALTH_TIMEOUT}s nicht bestanden. Nicht bereit:${fehlt}"
      "${COMPOSE[@]}" logs --tail 40 backend worker 2>&1 | sed 's/^/    | /' >&2 || true
      return 1
    fi
    sleep "$DEPLOY_HEALTH_INTERVALL"
  done
}

deploy_rollback() { # vorheriger tag
  local vorher="$1"
  if [[ -z "$vorher" ]]; then
    _dw "Kein vorheriger Stand bekannt (Erstinstallation) -- kein automatischer Rollback moeglich."
    return 2
  fi
  if ! deploy_image_vorhanden "$vorher"; then
    _dw "Die Images des vorherigen Stands ($vorher) sind nicht mehr vorhanden (docker image prune?) -- kein automatischer Rollback moeglich."
    return 2
  fi
  _dl "Rollback auf den vorherigen Stand ($vorher)..."
  deploy_ausrollen "$vorher" || return 1
  deploy_gate
}

deploy_hinweis_migration() { # backup-stamp
  _dw "Die Datenbank-Migrationen dieses Releases wurden bereits angewendet und NICHT zurueckgerollt."
  _dw "Waren sie abwaertskompatibel (nur hinzufuegen -- die Regel), laeuft die alte Version damit weiter."
  _dw "Sonst: Datenbank aus dem Backup vor dem Update wiederherstellen${1:+ (Stamp $1)}:"
  _dw "  scripts/restore.sh db --stamp ${1:-<stamp>}     (Ablauf: docs/BETRIEB.md, \"Migration scheitert\")"
}

# Gesamtablauf. $1 = neuer Image-Tag (Git-SHA). Rueckgabe siehe DEPLOY_RC_*.
deploy_release() {
  local neu="$1" vorher stamp
  deploy_vorgaenger_sichern
  vorher="$(deploy_state_lesen CURRENT_TAG)"

  # deploy.sh sichert schon vor der Rollen-Umstellung (DEPLOY_BACKUP_ERLEDIGT=1).
  if [[ "${DEPLOY_BACKUP_ERLEDIGT:-0}" != "1" ]]; then deploy_backup || return "$DEPLOY_RC_BACKUP"; fi
  stamp="$(deploy_letzter_backup_stamp)"

  _dl "Baue Images (Tag $neu)..."
  deploy_bauen "$neu" || { _de "Build fehlgeschlagen -- die laufende Version ist unveraendert."; return "$DEPLOY_RC_BAUEN"; }
  deploy_infrastruktur "$neu" || { _de "Datenbank/Objektspeicher liessen sich nicht starten."; return "$DEPLOY_RC_BAUEN"; }

  _dl "Wende Datenbank-Migrationen an (vor dem Rollout)..."
  if ! deploy_migrieren "$neu"; then
    _de "Migration fehlgeschlagen -- es wurde NICHT ausgerollt, die laufende Version bleibt aktiv."
    if [[ -n "$vorher" ]] && deploy_image_vorhanden "$vorher"; then
      IMAGE_TAG="$vorher" "${COMPOSE[@]}" up -d --no-build worker >/dev/null 2>&1 || true
    fi
    _dw "Alembic migriert transaktional; nach einem Fehler steht die Datenbank meist unveraendert da."
    _dw "Pruefen: scripts/migrieren.sh current; bei Zweifel Backup${stamp:+ (Stamp $stamp)} einspielen (docs/BETRIEB.md)."
    return "$DEPLOY_RC_MIGRATION"
  fi

  _dl "Rolle aus (Tag $neu)..."
  local gate_ok=0
  if deploy_ausrollen "$neu"; then
    _dl "Warte auf das Health-Gate (/health/ready, bis ${DEPLOY_HEALTH_TIMEOUT}s)..."
    deploy_gate && gate_ok=1
  else
    _de "Rollout fehlgeschlagen."
  fi

  if [[ "$gate_ok" == "1" ]]; then
    [[ -n "$vorher" && "$vorher" != "$neu" ]] && deploy_state_setzen PREVIOUS_TAG "$vorher"
    deploy_state_setzen CURRENT_TAG "$neu"
    deploy_state_setzen DEPLOYED_AT "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    deploy_state_setzen BACKUP_STAMP "${stamp:-}"
    _dl "Release $neu ist gesund."
    return 0
  fi

  deploy_hinweis_migration "$stamp"
  if deploy_rollback "$vorher"; then
    deploy_state_setzen FEHLGESCHLAGEN_TAG "$neu"
    _dw "Automatischer Rollback auf $vorher erfolgreich -- Release $neu ist NICHT live."
    return "$DEPLOY_RC_ROLLBACK_OK"
  fi
  _de "Rollback nicht moeglich oder ebenfalls fehlgeschlagen -- manuell eingreifen (docs/BETRIEB.md)."
  return "$DEPLOY_RC_ROLLBACK_FEHLT"
}
