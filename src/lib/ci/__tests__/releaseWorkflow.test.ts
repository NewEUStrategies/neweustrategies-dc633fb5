// @vitest-environment node
//
// WYDANIE W .github/workflows/ci.yml - niezmienniki, które audyt wydania
// 2026-10 znalazł złamane:
//   1. Produkcja działała na commicie, którego jedyny przebieg CI był czerwony,
//      a opublikowane commity pośrednie nie miały ŻADNEGO przebiegu: wspólna
//      grupa concurrency anulowała przebiegi main pod serią pushy Lovable.
//      Każdy commit main ma dostać własny, dokończony przebieg.
//   2. `post-deploy` był zielony, choć niczego nie sprawdził (brak poświadczeń
//      = ostrzeżenie + success) i jechał także po czerwonym
//      `Required release checks`.
//   3. Budżet bundla jechał tylko na main, więc PR #535 przeszedł zielony,
//      a czerwony był dopiero commit scalenia.
//   4. (2026-12-03) Lekka ścieżka dla commitów z samą dokumentacją nie może
//      dać zielonej bramki bez zielonego rodzica ani pominąć weryfikacji przy
//      awarii klasyfikatora (src/lib/ci/docsOnlyGate.ts).
//   5. (2026-12-25) Pełne CI jedzie na PR-ze raz, po etykiecie `pelne-ci`. Job
//      pominięty GitHub liczy jako spełniony wymagany status, więc żaden
//      pominięty job nie może nosić wymaganej nazwy.
//
// YAML czytamy wcięciami, bez zależności (jak billingWorkflowSecrets.test.ts):
// test ma się zapalić przy zmianie semantyki, nie formatowania.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CI_ALWAYS_JOBS, CI_HEAVY_JOBS } from "../docsOnlyGate";
import { EVIDENCE_WORKFLOW } from "../treeReuse";

const CI_SOURCE = readFileSync(EVIDENCE_WORKFLOW, "utf8");
const CI = CI_SOURCE.split(/\r?\n/);
const QUICK = readFileSync(".github/workflows/szybka-kontrola.yml", "utf8");

const indentOf = (line: string): number => line.length - line.trimStart().length;
const isContent = (line: string): boolean => line.trim() !== "" && !line.trim().startsWith("#");

/** Linie bloku `key:` na danym wcięciu (bez komentarzy), do następnego klucza tego poziomu. */
function block(lines: readonly string[], key: string, indent: number): string[] {
  const start = lines.findIndex((l) => indentOf(l) === indent && l.trim() === `${key}:`);
  if (start < 0) throw new Error(`test: brak bloku ${key}:`);
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (isContent(line) && indentOf(line) <= indent) break;
    if (isContent(line)) out.push(line);
  }
  return out;
}

const jobs = block(CI, "jobs", 0);
const jobIds = jobs
  .filter((l) => indentOf(l) === 2)
  .map((l) => /^\s*([A-Za-z0-9_-]+):\s*$/.exec(l)?.[1])
  .filter((id): id is string => id !== undefined);
const job = (id: string): string[] => block(jobs, id, 2);
/** Wartość klucza na danym wcięciu; blok (`>-`, lista) złożony w jedną linię. */
function keyIn(lines: readonly string[], key: string, indent: number): string | undefined {
  const at = lines.findIndex((l) => indentOf(l) === indent && l.trimStart().startsWith(`${key}:`));
  if (at < 0) return undefined;
  const parts = [
    lines[at]!.trimStart()
      .slice(key.length + 1)
      .trim(),
  ];
  for (const line of lines.slice(at + 1)) {
    if (!isContent(line)) continue;
    if (indentOf(line) <= indent) break;
    parts.push(line.trim());
  }
  return parts.filter((part) => part !== "" && part !== ">-").join(" ");
}
/** Wartość klucza joba (`if`, `needs`, `name`, `runs-on`). */
const jobKey = (id: string, key: string): string | undefined => keyIn(job(id), key, 4);
/** `needs` jako lista - w nawiasie, w punktach albo jedna nazwa. */
const needsOf = (id: string): string[] =>
  (jobKey(id, "needs") ?? "")
    .replace(/^\[|\]$/g, "")
    .split(/,\s*|\s*- /)
    .filter(Boolean);
/** Kroki joba jako bloki tekstu (od `- ` do następnego `- `). */
function steps(id: string): string[] {
  const lines = job(id);
  const out: string[] = [];
  for (const line of lines) {
    if (indentOf(line) === 6 && line.trimStart().startsWith("- ")) out.push(line.trim());
    else if (indentOf(line) > 6 && out.length > 0) out[out.length - 1] += `\n${line.trim()}`;
  }
  return out;
}
const step = (id: string, name: string): string => {
  const found = steps(id).find((s) => s.includes(`name: ${name}`));
  if (!found) throw new Error(`test: brak kroku „${name}” w jobie ${id}`);
  return found;
};

/** Joby startujące razem z klasyfikatorem; reszta ciężkich czeka na `format-lint`. */
const EARLY = ["format-lint", "verify"];
const FULL_ONLY =
  "${{ !cancelled() && needs.changes.result != 'skipped' && (needs.changes.outputs.mode || 'full') == 'full' }}";
const AFTER_LINT = "${{ !cancelled() && needs.format-lint.result == 'success' }}";

describe("kiedy jedzie pełne CI", () => {
  const on = block(CI, "on", 0).map((l) => l.trim());

  it("main: każdy push; PR: bez `opened`, a `synchronize` tylko anuluje nieaktualny przebieg", () => {
    expect(on).toEqual([
      "push:",
      "branches: [main]",
      "pull_request:",
      "types: [labeled, ready_for_review, synchronize, converted_to_draft, closed]",
      "workflow_dispatch:",
    ]);
  });

  it("PR: wyłącznie gotowy PR z etykietą `pelne-ci`; każde inne zdarzenie pomija klasyfikator", () => {
    expect(jobKey("changes", "if")).toBe(
      "${{ github.event_name != 'pull_request' || (!github.event.pull_request.draft " +
        "&& ((github.event.action == 'labeled' && github.event.label.name == 'pelne-ci') " +
        "|| (github.event.action == 'ready_for_review' " +
        "&& contains(github.event.pull_request.labels.*.name, 'pelne-ci')))) }}",
    );
    expect(jobKey("changes", "needs")).toBeUndefined();
  });

  it("pominięty klasyfikator pomija KAŻDY job - także bramkę, która nie nosi wtedy wymaganej nazwy", () => {
    for (const id of [...EARLY, ...CI_ALWAYS_JOBS, "release-gate"])
      expect(jobKey(id, "if"), id).toContain("needs.changes.result != 'skipped'");
    expect(jobKey("release-gate", "name")).toBe(
      "${{ needs.changes.result != 'skipped' && 'Required release checks' || 'Pełne CI nie ruszyło' }}",
    );
  });

  it("concurrency - main: grupa = SHA bez anulowania; PR: grupa = numer; obca etykieta osobno", () => {
    const concurrency = block(CI, "concurrency", 0);
    expect(keyIn(concurrency, "group", 2)).toBe(
      "ci-${{ github.event_name == 'pull_request' " +
        "&& (github.event.action == 'labeled' && github.event.label.name != 'pelne-ci' && github.run_id " +
        "|| format('pr-{0}', github.event.pull_request.number)) " +
        "|| github.ref == 'refs/heads/main' && github.sha || github.ref }}",
    );
    expect(keyIn(concurrency, "cancel-in-progress", 2)).toBe(
      "${{ github.event_name == 'pull_request' || github.ref != 'refs/heads/main' }}",
    );
  });

  it("żaden job nie nadpisuje concurrency workflowu", () => {
    for (const id of jobIds) expect(jobKey(id, "concurrency"), id).toBeUndefined();
  });
});

describe("szybkie przerwanie: ciężkie joby dopiero po zielonym format-lint", () => {
  it("format-lint i verify (typy) startują razem; awaria klasyfikatora = pełne CI", () => {
    for (const id of EARLY) {
      expect(needsOf(id), id).toEqual(["changes"]);
      expect(jobKey(id, "if"), id).toBe(FULL_ONLY);
    }
    expect(job("verify").join("\n")).toContain("bun run typecheck");
    expect(job("format-lint").join("\n")).toContain("uses: ./.github/actions/format-lint");
  });

  it("testy, build, baza i E2E czekają na format-lint", () => {
    for (const id of CI_HEAVY_JOBS.filter((name) => !EARLY.includes(name))) {
      expect(needsOf(id), id).toEqual(["changes", "format-lint"]);
      expect(jobKey(id, "if"), id).toBe(AFTER_LINT);
    }
  });

  it("e2e i e2e-seeded noszą wymaganą nazwę tylko wtedy, gdy ruszyły", () => {
    for (const id of ["e2e", "e2e-seeded"])
      expect(jobKey(id, "name"), id).toMatch(
        new RegExp(
          `^\\$\\{\\{ needs\\.format-lint\\.result == 'success' && '${id}' \\|\\| '[^']+' \\}\\}$`,
        ),
      );
  });

  it("format-lint sprawdza całe repozytorium: prettier i eslint z pamięcią opartą na treści", () => {
    const action = readFileSync(".github/actions/format-lint/action.yml", "utf8");
    expect(action).toContain("run: bun run format:check:cached");
    expect(action).toContain("run: bun run lint:cached");
    expect(action).not.toContain("continue-on-error");
    const { scripts } = JSON.parse(readFileSync("package.json", "utf8")) as {
      scripts: Record<string, string>;
    };
    for (const [cached, base] of [
      ["format:check:cached", "prettier --check ."],
      ["lint:cached", "eslint ."],
    ] as const) {
      expect(scripts[cached]!.startsWith(`${base} `)).toBe(true);
      expect(scripts[cached]).toContain("--cache-strategy content");
    }
    // Jedyna reguła wyłączona w lincie CI to ta, którą sprawdza krok prettiera.
    expect(scripts["lint:cached"]!.match(/--rule '[^']+'/g)).toEqual([
      "--rule 'prettier/prettier: off'",
    ]);
  });
});

describe("Required release checks obejmuje każdy job weryfikujący", () => {
  const VERIFYING = jobIds.filter(
    (id) => !["changes", "release-gate", "inherited-e2e", "post-deploy"].includes(id),
  );

  it("bramka zależy od klasyfikatora i wszystkich jobów weryfikujących, także E2E", () => {
    expect(new Set(needsOf("release-gate"))).toEqual(new Set(["changes", ...VERIFYING]));
    expect(new Set(VERIFYING)).toEqual(new Set([...CI_HEAVY_JOBS, ...CI_ALWAYS_JOBS]));
  });

  it("bramka jedzie zawsze, gdy ruszył klasyfikator, i dostaje pełną listę jobów", () => {
    // `always()`: anulowany przebieg ma mieć czerwoną, a nie pominiętą bramkę.
    // Semantykę (co jest zielone) pilnuje `gateDecision` w docsOnlyGate.test.ts.
    expect(jobKey("release-gate", "if")).toBe(
      "${{ always() && needs.changes.result != 'skipped' }}",
    );
    const body = step("release-gate", "Require successful checks").replace(/\s+/g, " ");
    expect(body).toContain("node scripts/ci/docs-only-gate.ts gate --classifier changes");
    const listOf = (flag: string) => new RegExp(`--${flag} (\\S+)`).exec(body)?.[1]?.split(",");
    expect(new Set(listOf("heavy"))).toEqual(new Set(CI_HEAVY_JOBS));
    expect(new Set(listOf("always"))).toEqual(new Set(CI_ALWAYS_JOBS));
    expect(body).toContain("CHECK_RESULTS: ${{ toJSON(needs) }}");
    expect(body).toContain("CI_MODE: ${{ needs.changes.outputs.mode }}");
  });

  it("czekanie na rodzica (do 50 min) nie trafia na runner z limitem 15 min", () => {
    expect(jobKey("release-gate", "runs-on")).toBe(
      "${{ needs.changes.outputs.wait == 'true' && 'ubuntu-latest' || 'ubuntu-slim' }}",
    );
  });

  it("niezmienność migracji jedzie także przy przejętym wyniku PR, bez wyjątku dla braku bazy", () => {
    expect(needsOf("migration-immutability")).toEqual(["changes"]);
    expect(jobKey("migration-immutability", "if")).toBe(
      "${{ !cancelled() && needs.changes.result != 'skipped' && needs.changes.outputs.mode != 'docs' }}",
    );
    expect(job("migration-immutability").join("\n")).toContain(
      "MIGRATION_IMMUTABILITY_REQUIRE_BASE: ${{ github.event_name != 'workflow_dispatch' && '1' || '' }}",
    );
  });

  it("żaden krok weryfikujący nie ma continue-on-error poza raportem HTML", () => {
    const soft = VERIFYING.flatMap((id) =>
      steps(id)
        .filter((s) => s.includes("continue-on-error"))
        .map((s) => s.split("\n")[0]),
    );
    expect(soft).toEqual(["- name: HTML conformance report (vnu, non-blocking)"]);
  });

  it("budżety bundla i czystość ścieżki startowej jadą w każdym pełnym przebiegu", () => {
    for (const name of [
      "Chunk graph acyclicity",
      "Bundle size budget",
      "Client boot path free of payment SDKs",
      "Server request graph free of eager server-only SDKs",
    ]) {
      const body = step("build", name);
      expect(body, name).not.toContain("event_name");
      expect(body, name).toContain("steps.build.outcome == 'success'");
    }
  });

  it("komplet kontroli jest w jobach, a nie tylko w nazwach", () => {
    const commands: Record<string, readonly string[]> = {
      verify: [
        "bun run verify:static --keep-going --skip format:check,check:migration-immutability",
        "bun run typecheck",
      ],
      "migration-immutability": ["bash scripts/ci/migration-immutability.sh"],
      "test-shards": ["bunx vitest run --shard="],
      build: [
        "bun run build",
        "bun run check:chunks",
        "bun run check:bundle",
        "bun run check:entry-purity",
        "bun run check:server-entry-purity",
        "bun run build:smoke",
        "bun run test:e2e:artifact",
      ],
      pgtap: ["bun run generate:ts-sql-contract", "supabase test db"],
      "pg-harness": [
        "bun run check:pg-harness",
        "bun run check:careers-harness",
        "bun run check:events-harness",
        "bun run check:tenant-isolation",
      ],
      e2e: ["bun run test:e2e"],
      "e2e-seeded": [
        "bun run check:db-contract",
        "e2e/user-paths.spec.ts",
        "e2e/mobile-menu-scroll.spec.ts",
        "e2e/popup-registration.spec.ts",
      ],
    };
    for (const [id, list] of Object.entries(commands))
      for (const command of list) expect(job(id).join("\n"), id).toContain(command);
    expect(readFileSync("scripts/ci/migration-immutability.sh", "utf8")).toContain(
      "bun run check:migration-immutability",
    );
  });

  it("macierz shardów pokrywa całą suitę i nie przerywa pozostałych shardów", () => {
    const body = job("test-shards").join("\n");
    const shards = /shard: \[([\d, ]+)\]/.exec(body)![1]!.split(", ").map(Number);
    const total = Number(/--shard=\$\{\{ matrix\.shard \}\}\/(\d+)/.exec(body)![1]);
    expect(shards).toEqual(Array.from({ length: total }, (_, index) => index + 1));
    expect(body).toContain("fail-fast: false");
    // `--changed` pominęłoby testy-bramki, które czytają pliki z dysku.
    expect(body).not.toMatch(/--(?:changed|related|passWithNoTests)/);
  });
});

describe("przejęte statusy E2E", () => {
  it("tylko po zielonej bramce i tylko w trybach docs i reuse", () => {
    expect(needsOf("inherited-e2e")).toEqual(["changes", "release-gate"]);
    expect(jobKey("inherited-e2e", "if")).toBe(
      "${{ !cancelled() && needs.release-gate.result == 'success' " +
        "&& (needs.changes.outputs.mode == 'docs' || needs.changes.outputs.mode == 'reuse') }}",
    );
    expect(jobKey("inherited-e2e", "name")).toMatch(
      /^\$\{\{ needs\.release-gate\.result == 'success' && needs\.changes\.outputs\.mode != 'full' && matrix\.check \|\| '[^']+' \}\}$/,
    );
  });
});

describe("Szybka kontrola nie udaje pełnego CI", () => {
  it("nie używa wymaganych nazw, nie jedzie na wersji roboczej i ma limit 10 minut", () => {
    expect(QUICK).not.toMatch(/name: .*(?:Required release checks|e2e)/);
    expect(QUICK).toContain("if: ${{ !github.event.pull_request.draft }}");
    expect(QUICK).toContain("timeout-minutes: 10");
    expect(QUICK).toContain("uses: ./.github/actions/format-lint");
    expect(QUICK).toContain("bun run verify:static --keep-going --skip format:check\n");
  });

  it("nowy push zdejmuje etykietę pelne-ci, a job z prawem zapisu nie pobiera kodu PR-a", () => {
    const drop = QUICK.slice(QUICK.indexOf("  drop-label:"));
    expect(drop).toContain("github.event.action == 'synchronize'");
    expect(drop).toContain("labels/pelne-ci");
    expect(drop).toContain("pull-requests: write");
    expect(drop).not.toMatch(/uses:/);
    expect(QUICK.slice(0, QUICK.indexOf("  drop-label:"))).not.toContain(": write");
  });
});

describe("post-deploy: zielony tylko wtedy, gdy naprawdę sprawdził produkcyjną bazę", () => {
  it("jedzie wyłącznie po zielonej bramce, której wynik czyta wprost", () => {
    expect(needsOf("post-deploy")).toEqual(["release-gate"]);
    const condition = jobKey("post-deploy", "if") ?? "";
    // Domyślne success() pomijałoby job w trybach docs i reuse (pominięty job PRZED
    // bramką), a always()/failure() puszczałoby go po czerwonej. Zostaje jawny wynik.
    expect(condition).toMatch(
      /^\$\{\{ !cancelled\(\) && needs\.release-gate\.result == 'success' && github\.ref == 'refs\/heads\/main' && \(/,
    );
    expect(condition).not.toMatch(/\b(?:always|failure)\(\)/);
    // Po głównych warunkach żadne `||` nie może ominąć bramki.
    expect(condition.split("&& (")[0]).not.toContain("||");
  });

  it("brak poświadczeń = czerwony job z błędem, nie ostrzeżenie i pominięte kroki", () => {
    const creds = step("post-deploy", "Require Supabase credentials");
    expect(creds).toContain("::error");
    expect(creds).toContain("exit 1");
    expect(creds).not.toContain("::warning");
    expect(job("post-deploy").join("\n")).not.toMatch(/steps\.creds\.outputs|ready=/);
  });

  it("obie kontrole bazy są krokami joba i czytają ZMIENNE repozytorium", () => {
    expect(step("post-deploy", "Database contract (tables / views / RPC / columns)")).toContain(
      "bun run check:db-contract",
    );
    expect(step("post-deploy", "Migration ledger (branch migrations actually applied)")).toContain(
      "bun run check:migration-ledger",
    );
    const env = block(job("post-deploy"), "env", 4).join("\n");
    expect(env).toContain("vars.SUPABASE_URL");
    expect(env).toContain("vars.SUPABASE_PUBLISHABLE_KEY");
  });
});
