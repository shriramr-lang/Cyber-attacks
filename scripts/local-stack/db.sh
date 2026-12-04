#!/usr/bin/env bash
# Lightweight local database for environments without Docker.
# Usage: scripts/local-stack/db.sh {init|start|stop|reset|psql}
# Prefer `supabase start` (Supabase CLI + Docker) when available.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DATA="${LOCAL_PG_DATA:-$ROOT/.local-stack/pgdata}"
PORT="${LOCAL_PG_PORT:-54329}"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DB=cyberattacks
as_pg() { if [ "$(id -u)" = "0" ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }

case "${1:-}" in
  init)
    mkdir -p "$(dirname "$DATA")"; [ "$(id -u)" = "0" ] && chown postgres "$(dirname "$DATA")"
    as_pg "$PGBIN/initdb -D '$DATA' -U postgres --auth=trust >/dev/null"
    "$0" start
    as_pg "psql -h 127.0.0.1 -p $PORT -U postgres -qc 'create database $DB'"
    "$0" migrate
    ;;
  start)
    as_pg "$PGBIN/pg_ctl -D '$DATA' -o '-p $PORT -k /tmp' -l '$DATA/../postgres.log' -w start >/dev/null"
    echo "postgres listening on 127.0.0.1:$PORT"
    ;;
  stop) as_pg "$PGBIN/pg_ctl -D '$DATA' -m fast stop" ;;
  migrate)
    PSQL="psql -h 127.0.0.1 -p $PORT -U postgres -d $DB -v ON_ERROR_STOP=1 -q"
    $PSQL -f "$ROOT/scripts/local-stack/bootstrap.sql"
    for f in "$ROOT"/supabase/migrations/*.sql; do echo "applying $(basename "$f")"; $PSQL -f "$f"; done
    ;;
  reset) "$0" stop || true; rm -rf "$DATA"; "$0" init ;;
  psql) shift; psql -h 127.0.0.1 -p "$PORT" -U postgres -d "$DB" "$@" ;;
  *) echo "usage: $0 {init|start|stop|migrate|reset|psql}"; exit 1 ;;
esac
