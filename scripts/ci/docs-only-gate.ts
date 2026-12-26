// Ścieżki CI - adapter GitHub Actions. Decyzje podejmują czyste moduły:
// src/lib/ci/docsOnlyGate.ts (commit z samą dokumentacją, bramka) i
// src/lib/ci/treeReuse.ts (commit main o drzewie sprawdzonym już na PR-ze) - tam
// uzasadnienie i niezmienniki; ten plik tylko pobiera dane i zapisuje wyniki.
//
//   node scripts/ci/docs-only-gate.ts classify
//     Job `changes` w ci.yml. Zapisuje do $GITHUB_OUTPUT `mode` (`full`, `docs`
//     albo `reuse`) i `wait` (`true`, gdy bramka lekkiej ścieżki będzie czekać na
//     trwające CI rodzica - runner 1-rdzeniowy przerywa job po 15 minutach).
//     NIGDY nie kończy się błędem: każda awaria = `mode=full`, czyli pełne CI.
//
//   node scripts/ci/docs-only-gate.ts evidence
//     Pełny przebieg na PR-ze: zapisuje `name` artefaktu z drzewem, które ten
//     przebieg naprawdę pobrał (commit scalenia próbnego), i plik `path`.
//
//   node scripts/ci/docs-only-gate.ts gate --classifier changes --heavy a,b --always c
//     Krok bramki `Required release checks`. Czyta $CHECK_RESULTS (toJSON(needs))
//     i $CI_MODE. Lekka ścieżka czeka na `Required release checks` rodzica
//     i powtarza jego werdykt (limit $POLL_TIMEOUT_MINUTES, domyślnie 50; brak
//     werdyktu w limicie = czerwień).
//
// Środowisko: GITHUB_EVENT_NAME, GITHUB_REF, GITHUB_REPOSITORY, GITHUB_SHA,
// GITHUB_API_URL, GITHUB_OUTPUT, RUNNER_TEMP (ustawia runner), BEFORE_SHA
// (`github.event.before`), GH_TOKEN (`github.token`; odczyt treści, checków
// i przebiegów Actions).
import { execFileSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  CI_MIRRORED_CHECK,
  classifyPush,
  gateDecision,
  mirrorVerdict,
  needsTreeCheck,
  parseMode,
  type CiMode,
  type CompareSummary,
  type NeedResult,
  type ParentCheck,
} from "../../src/lib/ci/docsOnlyGate.ts";
import {
  EVIDENCE_JOBS,
  evidenceName,
  reuseVerdict,
  type EvidenceRun,
} from "../../src/lib/ci/treeReuse.ts";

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

/** Przebiegi, które zostawiły artefakt z podanym drzewem (najwyżej kilka na drzewo). */
async function evidenceRuns(tree: string): Promise<EvidenceRun[]> {
  const root = `/repos/${repository}/actions`;
  const listed = (await github(`${root}/artifacts?name=${evidenceName(tree)}&per_page=10`)) as {
    artifacts?: Array<{ name: string; expired: boolean; workflow_run?: { id?: number } | null }>;
  };
  const out: EvidenceRun[] = [];
  for (const artifact of listed.artifacts ?? []) {
    const id = artifact.workflow_run?.id;
    if (!id) continue;
    const run = (await github(`${root}/runs/${id}`)) as {
      event: string;
      path: string;
      status: string;
      conclusion: string | null;
      head_repository?: { full_name?: string } | null;
    };
    const jobs = (await github(`${root}/runs/${id}/jobs?filter=latest&per_page=100`)) as {
      jobs?: Array<{ name: string; conclusion: string | null }>;
    };
    out.push({
      artifact: artifact.name,
      expired: artifact.expired,
      event: run.event,
      path: run.path,
      status: run.status,
      conclusion: run.conclusion,
      headRepository: run.head_repository?.full_name ?? null,
      jobs: (jobs.jobs ?? []).map(({ name, conclusion }) => ({ name, conclusion })),
    });
  }
  return out;
}

interface Classification {
  readonly mode: CiMode;
  readonly wait: boolean;
}

async function classifyMode(): Promise<Classification> {
  const full: Classification = { mode: "full", wait: false };
  const eventName = env.GITHUB_EVENT_NAME ?? "";
  const ref = env.GITHUB_REF ?? "";
  // Dane pobieramy tylko dla pushu na main - reszta to zawsze pełne CI.
  if (eventName !== "push" || ref !== "refs/heads/main") {
    console.log(`Pełne CI - zdarzenie ${eventName}, gałąź ${ref}`);
    return full;
  }
  const docs = classifyPush({
    eventName,
    ref,
    before,
    compare: /^[0-9a-f]{40}$/.test(before) ? await compare().catch(() => null) : null,
  });
  const parent = docs.docsOnly
    ? mirrorVerdict([CI_MIRRORED_CHECK], await parentChecks([CI_MIRRORED_CHECK]))
    : null;
  console.log(
    parent
      ? `Dokumentacja - ${docs.reason}; rodzic ${before}: ${parent.state}`
      : `Nie dokumentacja: ${docs.reason}`,
  );
  if (parent && !needsTreeCheck(parent)) return { mode: "docs", wait: parent.state === "pending" };

  // Czerwony rodzic: dokumentacja może sama go naprawiać (plik poza formatem), a wtedy to samo
  // drzewo przeszło pełne CI na PR-ze. Bez takiego dowodu commit dalej odbija czerwień rodzica.
  const commit = (await github(`/repos/${repository}/git/commits/${head}`)) as {
    tree?: { sha?: string };
  };
  const tree = commit.tree?.sha ?? "";
  const reuse = reuseVerdict(tree, repository, await evidenceRuns(tree));
  if (!reuse.reuse) {
    console.log(`Drzewo ${tree}: ${parent ? "wynik rodzica" : "pełne CI"} - ${reuse.reason}`);
    return parent ? { mode: "docs", wait: false } : full;
  }
  console.log(`Drzewo ${tree}: ${EVIDENCE_JOBS.join(", ")} zielone na PR-ze - wynik przejęty.`);
  return { mode: "reuse", wait: false };
}

async function classify(): Promise<void> {
  let result: Classification = { mode: "full", wait: false };
  try {
    result = await classifyMode();
  } catch (error) {
    console.log(`Klasyfikacja nieudana (${String(error)}) - pełne CI.`);
  }
  output("mode", result.mode);
  output("wait", String(result.wait));
}

function evidence(): void {
  const tree = execFileSync("git", ["rev-parse", "HEAD^{tree}"], { encoding: "utf8" }).trim();
  const path = join(env.RUNNER_TEMP ?? ".", "sprawdzone-drzewo.txt");
  writeFileSync(path, `${tree}\n`);
  output("name", evidenceName(tree));
  output("path", path);
}

async function gate(): Promise<void> {
  const needs = JSON.parse(env.CHECK_RESULTS ?? "{}") as Record<string, NeedResult>;
  const decision = gateDecision(needs, {
    mode: parseMode(env.CI_MODE),
    classifier: argument("classifier") ?? "changes",
    heavy: list(argument("heavy")),
    always: list(argument("always")),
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
else if (command === "evidence") evidence();
else {
  console.error("użycie: docs-only-gate.ts classify | evidence | gate (opis w nagłówku)");
  process.exit(2);
}
