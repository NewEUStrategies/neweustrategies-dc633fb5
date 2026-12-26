// LISTA TESTÓW BEZ DOM (`scripts/vitest/noDomTests.json`) - z pomiaru, nie z ręki.
//
//   bun run test:no-dom-list            # przelicza listę i zapisuje plik (~10 min)
//
// PO CO. Happy-dom kosztuje kilkaset milisekund na plik, a większość testów
// logiki nigdy go nie dotyka. Pliki z listy jadą w środowisku `noDomEnvironment.ts`,
// każdy inny - w tym nowy, przeniesiony i przemianowany - w happy-dom jak dotąd.
//
// KIEDY PLIK TRAFIA NA LISTĘ. Oba warunki:
//   1. w happy-dom przechodzi, a ani on, ani żaden wczytany moduł nie odczytał
//      globalnego obiektu okna, nawet przez `typeof window` (sonda domProbe.ts),
//   2. przechodzi tak samo bez DOM.
// Pierwszy warunek jest ważniejszy: test, który przechodzi, ale idzie wtedy inną
// gałęzią kodu niż w przeglądarce, na listę nie trafia.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

const LIST = "scripts/vitest/noDomTests.json";
const work = mkdtempSync(join(tmpdir(), "no-dom-"));

interface JsonReport {
  testResults: Array<{ name: string; status: string }>;
}

function passing(mode: "probe" | "no-dom", files: readonly string[]): Set<string> {
  const report = join(work, `${mode}.json`);
  spawnSync(
    "node_modules/.bin/vitest",
    ["run", "--reporter=json", `--outputFile=${report}`, ...files],
    { stdio: "inherit", env: { ...process.env, NES_TEST_DOM: mode, NES_DOM_PROBE_DIR: work } },
  );
  const { testResults } = JSON.parse(readFileSync(report, "utf8")) as JsonReport;
  return new Set(
    testResults
      .filter((file) => file.status === "passed")
      .map((file) => relative(process.cwd(), file.name)),
  );
}

try {
  // Komentarz `@vitest-environment` wybiera środowisko sam i ma pierwszeństwo.
  const candidates = execFileSync("git", ["ls-files", "src/*.test.ts"], { encoding: "utf8" })
    .split("\n")
    .filter((file) => file && !readFileSync(file, "utf8").includes("@vitest-environment"));
  const passed = passing("probe", candidates);
  const untouched = readdirSync(work)
    .filter((name) => name.endsWith(".txt"))
    .flatMap((name) => readFileSync(join(work, name), "utf8").trim().split("\n"))
    .map((line) => line.split("\t"))
    .filter(([file, touched]) => file && !touched)
    .map(([file]) => relative(process.cwd(), file ?? ""))
    .filter((file) => passed.has(file));
  const same = passing("no-dom", untouched);
  const list = untouched.filter((file) => same.has(file)).sort();
  writeFileSync(LIST, `${JSON.stringify(list, null, 2)}\n`);
  console.log(`${LIST}: ${list.length} z ${candidates.length} plików .test.ts`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
