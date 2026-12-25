#!/usr/bin/env bash
# Baza porównania bramki niezmienności migracji w ci.yml (job migration-immutability).
#
# Wejście (env): EVENT_BASE (baza PR-a albo github.event.before), LAST_OK (plik
# z ostatnim zielonym commitem main), GH_TOKEN (porównanie przodków poza PR-ami),
# MIGRATION_IMMUTABILITY_REQUIRE_BASE. Wyjście: `compared=true` w $GITHUB_OUTPUT,
# gdy porównano z prawdziwą bazą, którą wolno zapamiętać.
set -euo pipefail

zero=0000000000000000000000000000000000000000
base="$EVENT_BASE"
from_last_ok=""
remember=true

if [ "$GITHUB_EVENT_NAME" != "pull_request" ] && [ -s "$LAST_OK" ]; then
  candidate="$(cat "$LAST_OK")"
  if [ "$candidate" = "$GITHUB_SHA" ]; then
    echo "Ten commit przeszedł już bramkę - porównanie z github.event.before, bez zapamiętywania."
    remember=false
  elif [ "$(gh api "repos/$GITHUB_REPOSITORY/compare/$candidate...$GITHUB_SHA?per_page=1" --jq .status 2>/dev/null || true)" = behind ]; then
    echo "::notice title=Niezmienność migracji::HEAD jest przodkiem zapamiętanej bazy $candidate (ponowny przebieg starszego commitu) - porównanie z github.event.before, bez zapamiętywania."
    remember=false
  else
    base="$candidate"
    from_last_ok=1
    echo "Baza porównania: ostatni commit main z zieloną bramką niezmienności ($base)."
  fi
fi

if [ -z "$base" ] && [ "$GITHUB_EVENT_NAME" = workflow_dispatch ]; then
  echo "::notice title=Niezmienność migracji::workflow_dispatch bez bazy porównania (gałąź inna niż main albo brak zapamiętanego commitu) - nie porównano; bramkę egzekwują przebiegi pull_request i push."
  exit 0
fi

compared=false
case "$base" in
  "" | "$zero") ;;
  *)
    if ! git fetch --no-tags --depth=1 origin "$base"; then
      if [ -n "$from_last_ok" ] && [ -n "$EVENT_BASE" ] && [ "$EVENT_BASE" != "$zero" ]; then
        echo "::warning title=Niezmienność migracji::Zapamiętanej bazy $base nie ma na origin (przepisana historia main?) - porównanie z github.event.before ($EVENT_BASE). Stary wpis: gh cache delete migration-immutability-ok-$base (runbook §6.4)."
        base="$EVENT_BASE"
        git fetch --no-tags --depth=1 origin "$base" || echo "::warning::Nie udało się pobrać commitu bazy $base."
      else
        echo "::warning::Nie udało się pobrać commitu bazy $base."
      fi
    fi
    compared="$remember"
    ;;
esac

MIGRATION_IMMUTABILITY_BASE="$base" bun run check:migration-immutability
echo "compared=$compared" >> "$GITHUB_OUTPUT"
