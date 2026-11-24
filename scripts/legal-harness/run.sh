#!/usr/bin/env bash
# Stawia lokalny PostgreSQL, aplikuje migracje zapisu akceptacji regulaminu
# i uruchamia testy runtime. Ten sam wzorzec i te same powody co
# scripts/pg-harness (patrz README): bramki check:sql-* czytają migracje jako
# TEKST, więc nie łapią błędów wykonania (kolizja parametru OUT z kolumną,
# wyzwalacz, który nigdy nie odpala, kolejność wyzwalaczy na auth.users,
# polityka RLS przepuszczająca obcego najemcę).
#
# Użycie:
#   bash scripts/legal-harness/run.sh          # migracje + testy
#   bash scripts/legal-harness/run.sh --keep   # zostaw bazę do oglądania
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
SHARED="$REPO/scripts/pg-harness"
PGDIR="${LEGAL_HARNESS_DIR:-/tmp/neslegal}"
KEEP=0
for arg in "$@"; do
  case "$arg" in --keep) KEEP=1 ;; esac
done

PGBIN=""
for d in /usr/lib/postgresql/*/bin; do [ -x "$d/initdb" ] && PGBIN="$d"; done
if [ -z "$PGBIN" ]; then echo "Brak PostgreSQL. Zainstaluj postgresql-16." >&2; exit 2; fi
export PATH="$PGBIN:$PATH"

RUNAS="$(id -un)"
if [ "$RUNAS" = "root" ]; then
  id -un postgres >/dev/null 2>&1 || useradd -m -s /bin/bash postgres
  RUNAS=postgres
fi

pg_ctl -D "$PGDIR/data" stop >/dev/null 2>&1 || true
rm -rf "$PGDIR"; mkdir -p "$PGDIR/data" "$PGDIR/run"
[ "$(id -un)" = "root" ] && chown -R "$RUNAS" "$PGDIR"

run_as() { if [ "$(id -un)" = "root" ]; then su "$RUNAS" -c "PATH=$PGBIN:\$PATH $*"; else eval "$*"; fi; }
run_as "initdb -D $PGDIR/data -U postgres --auth=trust -E UTF8 --locale=C" >/dev/null
run_as "pg_ctl -D $PGDIR/data -o '-k $PGDIR/run -p 5436 -c listen_addresses=\"\"' -l $PGDIR/pg.log start" >/dev/null
sleep 2

export PGHOST="$PGDIR/run" PGPORT=5436 PGUSER=postgres
cleanup() { [ "$KEEP" -eq 1 ] || run_as "pg_ctl -D $PGDIR/data stop" >/dev/null 2>&1 || true; }
trap cleanup EXIT

psql -q -d postgres -c "CREATE DATABASE nes;" >/dev/null

psql -q -d nes -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
SQL

psql -q -d nes -v ON_ERROR_STOP=1 -f "$SHARED/harness.sql" >/dev/null
psql -q -d nes -v ON_ERROR_STOP=1 -f "$HERE/harness.sql" >/dev/null
psql -q -d nes -v ON_ERROR_STOP=1 -c "GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;" >/dev/null
echo "harness: OK"

# Dobór po TREŚCI, nie po nazwie: każda migracja, która tworzy albo zmienia
# tabele zapisu akceptacji. Sortowanie odtwarza kolejność Supabase CLI.
MIGRATIONS="$(grep -lE "public\.legal_(acceptances|notices|acceptance_rollout)" \
                "$REPO"/supabase/migrations/*.sql | sort -u)"

fail=0
applied=0
for f in $MIGRATIONS; do
  name="$(basename "$f")"
  if out="$(psql -q -d nes -v ON_ERROR_STOP=1 -f "$f" 2>&1)"; then
    printf '  OK   %s\n' "$name"
    applied=$((applied + 1))
  else
    printf '  FAIL %s\n' "$name"
    echo "$out" | grep -E "ERROR|LINE [0-9]|DETAIL|HINT" | head -8 | sed 's/^/       /'
    fail=1
  fi
done
[ "$applied" -gt 0 ] || { echo "Żadna migracja nie została wybrana - selektor jest zepsuty."; exit 1; }
[ "$fail" -eq 0 ] || { echo "Migracje nie przeszły."; exit 1; }

echo
echo "== testy runtime =="
set +e
psql -d nes -v ON_ERROR_STOP=1 -f "$HERE/runtime_test.sql" >"$PGDIR/runtime.log" 2>&1
rc=$?
set -e
grep -vE '^(SET|INSERT|UPDATE|DELETE|SELECT|CREATE|DROP|BEGIN|COMMIT|ROLLBACK|DO|RESET|ALTER|GRANT)' \
  "$PGDIR/runtime.log" || true
if [ "$rc" -ne 0 ]; then
  echo "legal-harness: testy runtime NIE przeszły."
  exit 1
fi
echo
echo "legal-harness: OK ($applied migracji)"
