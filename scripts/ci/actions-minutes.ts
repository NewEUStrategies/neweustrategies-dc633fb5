// Minuty GitHub Actions w miesiącu, według workflow, zdarzenia i joba.
//
//   GH_TOKEN="$(gh auth token)" bun run report:actions-minutes -- 2026-11
//   ... -- 2026-11 --json raport.json   # surowe joby do własnej analizy
//
// Repozytorium: GITHUB_REPOSITORY albo `origin`. Tylko odczyt. Wynik to
// oszacowanie z czasów jobów (zaokrąglenie w górę na job) - fakturę pokazuje
// wyłącznie Settings -> Billing.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import {
  FREE_PLAN_USD,
  billedMinutes,
  daysOfMonth,
  jobFamily,
  sumBy,
  type BilledJob,
  type MinutesRow,
} from "../../src/lib/ci/actionsMinutes.ts";

/** API oddaje najwyżej 1000 przebiegów na zapytanie - dlatego pytamy dzień po dniu. */
const LISTING_LIMIT = 1000;
const PARALLEL = 8;

const args = process.argv.slice(2);
const month = args.find((arg) => !arg.startsWith("--")) ?? "";
const jsonAt = args.indexOf("--json");
const jsonPath = jsonAt === -1 ? undefined : args[jsonAt + 1];

const repository =
  process.env.GITHUB_REPOSITORY ??
  execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8" })
    .trim()
    .replace(/\.git$/, "")
    .split(/[/:]/)
    .slice(-2)
    .join("/");

async function github<T>(path: string): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(`https://api.github.com/repos/${repository}${path}`, {
      headers: {
        Authorization: `Bearer ${process.env.GH_TOKEN ?? ""}`,
        Accept: "application/vnd.github+json",
      },
    });
    if (response.ok) return (await response.json()) as T;
    if (attempt === 4 || response.status < 500)
      throw new Error(`GET ${path}: HTTP ${response.status}`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }
}

async function paged<T>(path: string, key: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const body = await github<Record<string, unknown> & { total_count: number }>(
      `${path}&per_page=100&page=${page}`,
    );
    if (body.total_count > LISTING_LIMIT)
      throw new Error(`${path}: ${body.total_count} wyników, API oddaje ${LISTING_LIMIT}`);
    const batch = body[key] as T[];
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}

async function inParallel<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  const queue = [...items.entries()];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let next = queue.shift(); next; next = queue.shift())
        results[next[0]] = await work(next[1]);
    }),
  );
  return results;
}

interface ApiRun {
  id: number;
  name: string;
  event: string;
}
interface ApiJob {
  name: string;
  labels?: string[];
  started_at: string | null;
  completed_at: string | null;
  steps?: unknown[];
}

function table(title: string, rows: readonly MinutesRow[]): string {
  const total = rows.reduce((sum, row) => sum + row.minutes, 0);
  const lines = rows.map(
    (row) =>
      `| ${row.key} | ${row.jobs} | ${row.minutes} | ${((row.minutes / (total || 1)) * 100).toFixed(1)}% | ${row.usd.toFixed(2)} |`,
  );
  return [
    `## ${title}`,
    "",
    "| | joby | minuty | udział | USD |",
    "| --- | --: | --: | --: | --: |",
    ...lines,
  ].join("\n");
}

const days = daysOfMonth(month, new Date().toISOString().slice(0, 10));
const runs = (
  await inParallel(days, (day) => paged<ApiRun>(`/actions/runs?created=${day}`, "workflow_runs"))
).flat();
const jobs: BilledJob[] = (
  await inParallel(runs, async (run) =>
    // `filter=all`: ponowione próby też były płatne.
    (await paged<ApiJob>(`/actions/runs/${run.id}/jobs?filter=all`, "jobs")).map((job) => ({
      workflow: run.name,
      event: run.event,
      name: job.name,
      labels: job.labels ?? [],
      startedAt: job.started_at,
      completedAt: job.completed_at,
      steps: job.steps?.length ?? 0,
    })),
  )
).flat();

const minutes = jobs.reduce((sum, job) => sum + billedMinutes(job), 0);
const usd = sumBy(jobs, () => "razem").reduce((sum, row) => sum + row.usd, 0);
console.log(`# GitHub Actions ${repository}, ${month}\n`);
console.log(
  `${runs.length} przebiegów, ${minutes} min, ${usd.toFixed(2)} USD ` +
    `(plan Free: ${FREE_PLAN_USD} USD, wykorzystane ${((usd / FREE_PLAN_USD) * 100).toFixed(0)}%)\n`,
);
console.log(
  table(
    "Workflow i zdarzenie",
    sumBy(jobs, (job) => `${job.workflow} · ${job.event}`),
  ),
);
console.log(
  `\n${table(
    "Workflow i job",
    sumBy(jobs, (job) => `${job.workflow} · ${jobFamily(job.name)}`),
  )}`,
);
if (jsonPath) writeFileSync(jsonPath, `${JSON.stringify(jobs, null, 2)}\n`);
