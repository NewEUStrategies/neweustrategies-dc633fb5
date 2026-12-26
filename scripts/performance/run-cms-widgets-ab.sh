#!/usr/bin/env bash
# Pomiar A/B widgetów CMS na dwóch gotowych artefaktach (workflow cms-widget-performance).
#
#   bash scripts/performance/run-cms-widgets-ab.sh <harness> <baseline> <candidate>
#
# Dla każdej pary silnik/wariant: próbki bazy, próbki kandydata, porównanie. Każda
# porażka (także samej bazy) daje kod wyjścia 1, ale nie przerywa kolejnych par.
set -uo pipefail

cd "$1" || exit 2
baseline="$2"
candidate="$3"
failed=()

# Przenosi wyniki pary <$1> z katalogu <$2> do <$3>.
keep() {
  mkdir -p "$2" "$3"
  find "$2" -mindepth 1 -maxdepth 1 -name "$1-*" -exec mv -t "$3" {} +
}

for engine in builder blocks; do
  for variant in text form; do
    pair="$engine-$variant"
    echo "::group::$pair: baza"
    NES_PERFORMANCE_ARTIFACT_ROOT="$baseline" NES_PERFORMANCE_BASELINE=1 \
      bun run test:e2e:cms-performance "$engine" "$variant" || failed+=("$pair: pomiar bazy")
    # Pliki bazy i kandydata nazywają się tak samo - bazę trzeba odłożyć na bok.
    keep "$pair" reports/cms-widgets reports/cms-widgets-baseline
    keep "$pair" reports/cms-playwright reports/cms-playwright-baseline
    keep "$pair" test-results-cms-performance test-results-cms-performance-baseline
    echo "::endgroup::"

    echo "::group::$pair: kandydat"
    if NES_PERFORMANCE_ARTIFACT_ROOT="$candidate" NES_PERFORMANCE_BASELINE=0 \
      bun run test:e2e:cms-performance "$engine" "$variant"; then
      node scripts/performance/compare-cms-widgets.mjs "$engine" "$variant" || failed+=("$pair: porównanie")
    else
      failed+=("$pair: pomiar kandydata")
    fi
    echo "::endgroup::"
  done
done

if [ "${#failed[@]}" -gt 0 ]; then
  for item in "${failed[@]}"; do echo "::error title=Widgety CMS::$item"; done
  exit 1
fi
