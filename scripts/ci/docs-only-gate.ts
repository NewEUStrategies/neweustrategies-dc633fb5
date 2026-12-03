// Lekka ścieżka CI dla commitów z samą dokumentacją - adapter GitHub Actions.
// Decyzje podejmuje czysty moduł src/lib/ci/docsOnlyGate.ts (tam uzasadnienie
// i niezmienniki); ten plik tylko pobiera dane z API GitHuba i zapisuje wyniki.
//
//   node scripts/ci/docs-only-gate.ts classify [--mirror-checks e2e,e2e-seeded]
//     Job `changes` w ci.yml i e2e.yml. Zapisuje do $GITHUB_OUTPUT `docs_only`
//     (true/false), a z `--mirror-checks` także `mirrored` (true tylko wtedy,
//     gdy wszystkie podane statusy rodzica są JUŻ zielone). NIGDY nie kończy się
//     błędem: każda awaria = `docs_only=false`, czyli pełne CI.
//
//   node scripts/ci/docs-only-gate.ts gate --classifier changes --heavy verify,test-shards,...
//     Krok bramki `Required release checks`. Czyta $CHECK_RESULTS (toJSON(needs))
//     i $DOCS_ONLY. Pełne CI: wszystkie joby `success`. Lekka ścieżka: czeka na
//     `Required release checks` rodzica i powtarza jego werdykt (limit
//     $POLL_TIMEOUT_MINUTES, domyślnie 50; brak werdyktu w limicie = czerwień).
//
// Środowisko: GITHUB_EVENT_NAME, GITHUB_REF, GITHUB_REPOSITORY, GITHUB_SHA,
// GITHUB_API_URL, GITHUB_OUTPUT (ustawia runner), BEFORE_SHA
// (`github.event.before`), GH_TOKEN (`github.token`; odczyt treści i checków).
import { appendFileSync } from "node:fs";
import {
  CI_MIRRORED_CHECK,
  classifyPush,
  gateDecision,
  mirrorVerdict,
  type CompareSummary,
  type NeedResult,
  type ParentCheck,
} from "../../src/lib/ci/docsOnlyGate.ts";

const env = process.env;
const api = env.GITHUB_API_URL ?? "https://api.github.com";
const repository = env.GITHUB_REPOSITORY ?? "";
const before = env.BEFORE_SHA ?? "";
const head = env.GITHUB_SHA ?? "";

function output(key: string, value: string): void {
  console.log(`${key}=${value}`);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${key}=${value}\n`);
}

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

async function github(path: string): Promise<unknown> {
  const token = env.GH_TOKEN ?? env.GITHUB_TOKEN;
  if (!token) throw new Error("brak GH_TOKEN");
  const response = await fetch(`${api}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error(`GET ${path}: HTTP ${response.status}`);
  return response.json();
}

async function compare(): Promise<CompareSummary> {
  const body = (await github(`/repos/${repository}/compare/${before}...${head}`)) as {
    status?: string;
    files?: Array<{ filename?: string }>;
  };
  return {
    status: body.status ?? "unknown",
    files: (body.files ?? []).map((file) => file.filename ?? ""),
  };
}

/** Ostatni przebieg każdego wymaganego statusu na rodzicu (`before`). */
async function parentChecks(names: readonly string[]): Promise<ParentCheck[]> {
  const out: ParentCheck[] = [];
  for (const name of names) {
    const body = (await github(
      `/repos/${repository}/commits/${before}/check-runs?check_name=${encodeURIComponent(name)}&filter=latest&per_page=100`,
    )) as {
      check_runs?: Array<{
        name: string;
        status: string;
        conclusion: string | null;
        started_at?: string | null;
      }>;
    };
    const latest = (body.check_runs ?? [])
      .filter((run) => run.name === name)
      .sort((a, b) => (b.started_at ?? "").localeCompare(a.started_at ?? ""))[0];
    if (latest) out.push({ name, status: latest.status, conclusion: latest.conclusion });
  }
  return out;
}

async function classify(): Promise<void> {
  const mirrorChecks = list(argument("mirror-checks"));
  try {
    const eventName = env.GITHUB_EVENT_NAME ?? "";
    const ref = env.GITHUB_REF ?? "";
    // Porównanie pobieramy tylko wtedy, gdy wcześniejsze warunki go wymagają.
    const needsCompare = eventName === "push" && ref === "refs/heads/main";
    const result = classifyPush({
      eventName,
      ref,
      before,
      compare: needsCompare && /^[0-9a-f]{40}$/.test(before) ? await compare() : null,
    });
    console.log(
      `Klasyfikacja: ${result.docsOnly ? "lekka ścieżka" : "pełne CI"} - ${result.reason}`,
    );
    output("docs_only", String(result.docsOnly));
    if (mirrorChecks.length > 0) {
      let mirrored = false;
      if (result.docsOnly) {
        const verdict = mirrorVerdict(mirrorChecks, await parentChecks(mirrorChecks));
        mirrored = verdict.state === "success";
        console.log(
          mirrored
            ? `Rodzic ${before}: ${mirrorChecks.join(", ")} zielone - joby pominięte.`
            : `Rodzic ${before}: ${verdict.state === "success" ? "" : verdict.reason} - joby jadą w całości.`,
        );
      }
      output("mirrored", String(mirrored));
    }
  } catch (error) {
    console.log(`Klasyfikacja nieudana (${String(error)}) - pełne CI.`);
    output("docs_only", "false");
    if (mirrorChecks.length > 0) output("mirrored", "false");
  }
}

async function gate(): Promise<void> {
  const needs = JSON.parse(env.CHECK_RESULTS ?? "{}") as Record<string, NeedResult>;
  const decision = gateDecision(needs, {
    docsOnly: env.DOCS_ONLY === "true",
    classifier: argument("classifier") ?? "changes",
    heavy: list(argument("heavy")),
  });
  if (!decision.ok) {
    console.error(`::error::Required release checks: ${decision.reason}`);
    process.exit(1);
  }
  console.log(decision.reason);
  if (!decision.mirrorParent) return;

  const timeoutMs = Number(env.POLL_TIMEOUT_MINUTES ?? "50") * 60_000;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const verdict = mirrorVerdict([CI_MIRRORED_CHECK], await parentChecks([CI_MIRRORED_CHECK]));
    if (verdict.state === "success") {
      console.log(`Rodzic ${before}: ${CI_MIRRORED_CHECK} zielone - ten sam kod, bramka zielona.`);
      return;
    }
    if (verdict.state === "failure") {
      console.error(`::error::Rodzic ${before}: ${verdict.reason} - ten sam kod, bramka czerwona.`);
      process.exit(1);
    }
    if (Date.now() >= deadline) {
      console.error(
        `::error::Rodzic ${before} bez werdyktu po ${env.POLL_TIMEOUT_MINUTES ?? "50"} min (${verdict.reason}). ` +
          "Uruchom ponownie ten workflow, gdy CI rodzica się zakończy.",
      );
      process.exit(1);
    }
    console.log(`Czekam na rodzica ${before}: ${verdict.reason}`);
    await new Promise((resolve) => setTimeout(resolve, 60_000));
  }
}

const command = process.argv[2];
if (command === "classify") await classify();
else if (command === "gate") await gate();
else {
  console.error("użycie: docs-only-gate.ts classify [--mirror-checks a,b] | gate --heavy a,b");
  process.exit(2);
}
