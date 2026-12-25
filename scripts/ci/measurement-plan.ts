// Job `plan` cotygodniowych pomiarów wydajności: czy mierzyć i z jaką bazą A/B.
// Decyzję podejmuje czysty moduł src/lib/ci/measurementPlan.ts (tam uzasadnienie);
// ten plik pobiera dane z API GitHuba i zapisuje `run` i `baseline` do
// $GITHUB_OUTPUT. Awaria API = czerwony job `plan`, nigdy ciche pominięcie.
//
//   node scripts/ci/measurement-plan.ts --workflow first-visit.yml --job first-visit
//
// Środowisko: GH_TOKEN, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_REF, GITHUB_EVENT_NAME,
// GITHUB_RUN_ID, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY.
import { appendFileSync } from "node:fs";
import { measurementPlan, wasMeasured, type PlanInput } from "../../src/lib/ci/measurementPlan.ts";

const env = process.env;
const repo = `/repos/${env.GITHUB_REPOSITORY ?? ""}`;
const head = env.GITHUB_SHA ?? "";

function argument(name: string): string {
  const value = process.argv[process.argv.indexOf(`--${name}`) + 1];
  if (!process.argv.includes(`--${name}`) || !value) throw new Error(`brak --${name}`);
  return value;
}

async function github<T>(path: string): Promise<T> {
  const response = await fetch(`${env.GITHUB_API_URL ?? "https://api.github.com"}${path}`, {
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN ?? ""}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error(`GET ${path}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

/** Ostatni commit main, na którym job pomiarowy naprawdę ruszył. */
async function lastMeasured(workflow: string, job: string): Promise<string | null> {
  const { workflow_runs: runs } = await github<{
    workflow_runs: Array<{ id: number; head_sha: string }>;
  }>(`${repo}/actions/workflows/${workflow}/runs?branch=main&status=completed&per_page=30`);
  for (const run of runs) {
    if (String(run.id) === env.GITHUB_RUN_ID) continue;
    const { jobs } = await github<{
      jobs: Array<{ name: string; conclusion: string | null; steps?: unknown[] }>;
    }>(`${repo}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`);
    const measured = jobs.map(({ name, conclusion, steps }) => ({
      name,
      conclusion,
      steps: steps?.length ?? 0,
    }));
    if (wasMeasured(measured, job)) return run.head_sha;
  }
  return null;
}

async function collect(): Promise<PlanInput> {
  const scheduled = env.GITHUB_EVENT_NAME === "schedule";
  const onMain = env.GITHUB_REF === "refs/heads/main";
  if (!onMain) return { scheduled, onMain, head, lastMeasured: null, compare: null, weekAgo: "" };

  const last = await lastMeasured(argument("workflow"), argument("job"));
  const compared =
    last === null || last === head
      ? null
      : await github<{ status: string; files?: Array<{ filename: string }> }>(
          `${repo}/compare/${last}...${head}`,
        );
  const until = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [old] = await github<Array<{ sha: string }>>(
    `${repo}/commits?sha=${head}&until=${until}&per_page=1`,
  );
  if (!old) throw new Error("main nie ma commitu starszego niż tydzień");
  return {
    scheduled,
    onMain,
    head,
    lastMeasured: last,
    compare: compared && {
      status: compared.status,
      files: (compared.files ?? []).map((file) => file.filename),
    },
    weekAgo: old.sha,
  };
}

const plan = measurementPlan(await collect());
const baseline = plan.run ? plan.baseline : "";
const line = plan.run
  ? `Pomiar ${head}: ${plan.reason} (${baseline})`
  : `Pominięty: ${plan.reason}`;
console.log(line);
if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${line}\n`);
if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `run=${plan.run}\nbaseline=${baseline}\n`);
