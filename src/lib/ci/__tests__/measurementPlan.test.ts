// Cotygodniowe pomiary wydajności: decyzja `mierzyć / pominąć` i jej podpięcie
// w workflowach (widgety CMS, First visit, Lighthouse).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { COMPARE_FILES_LIMIT } from "../docsOnlyGate";
import { measurementPlan, wasMeasured, type PlanInput } from "../measurementPlan";

const HEAD = "a".repeat(40);
const LAST = "b".repeat(40);
const WEEK = "c".repeat(40);

const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  scheduled: true,
  onMain: true,
  head: HEAD,
  lastMeasured: LAST,
  compare: { status: "ahead", files: ["src/start.ts"] },
  weekAgo: WEEK,
  ...over,
});

describe("measurementPlan", () => {
  it("mierzy zmieniony main względem ostatniego pomiaru", () => {
    expect(measurementPlan(input())).toMatchObject({ run: true, baseline: LAST });
  });

  it("pomija harmonogram, gdy main stoi albo zmieniła się tylko dokumentacja", () => {
    expect(measurementPlan(input({ lastMeasured: HEAD, compare: null })).run).toBe(false);
    expect(measurementPlan(input({ compare: { status: "ahead", files: ["docs/x.md"] } })).run).toBe(
      false,
    );
  });

  it("ręczne uruchomienie mierzy zawsze", () => {
    expect(
      measurementPlan(input({ scheduled: false, lastMeasured: HEAD, compare: null })),
    ).toMatchObject({ run: true, baseline: WEEK });
    expect(measurementPlan(input({ scheduled: false, onMain: false }))).toMatchObject({
      run: true,
      baseline: "main",
    });
  });

  it("przy wątpliwości mierzy: brak pomiaru, przepisana historia, ucięta lista plików", () => {
    expect(measurementPlan(input({ lastMeasured: null, compare: null }))).toMatchObject({
      run: true,
      baseline: WEEK,
    });
    expect(
      measurementPlan(input({ compare: { status: "diverged", files: ["docs/x.md"] } })),
    ).toMatchObject({ run: true, baseline: WEEK });
    const cut = Array.from({ length: COMPARE_FILES_LIMIT }, (_, i) => `docs/${i}.md`);
    expect(measurementPlan(input({ compare: { status: "ahead", files: cut } })).run).toBe(true);
  });
});

describe("wasMeasured", () => {
  const job = { name: "cms-widgets", conclusion: "success", steps: 9 };
  it("liczy wynik joba, także czerwony i z dawnej macierzy", () => {
    expect(wasMeasured([job], "cms-widgets")).toBe(true);
    expect(wasMeasured([{ ...job, conclusion: "failure" }], "cms-widgets")).toBe(true);
    expect(wasMeasured([{ ...job, name: "cms-widgets (builder, text)" }], "cms-widgets")).toBe(
      true,
    );
  });
  it("nie liczy joba pominiętego, anulowanego ani zatrzymanego przez budżet", () => {
    for (const bad of [
      { ...job, conclusion: "skipped" },
      { ...job, conclusion: "cancelled" },
      { ...job, conclusion: "failure", steps: 0 },
      { ...job, name: "plan" },
    ])
      expect(wasMeasured([bad], "cms-widgets")).toBe(false);
  });
});

/** Blok pod kluczem o podanym wcięciu, bez komentarzy (jak releaseWorkflow.test.ts). */
function block(source: string, key: string, indent: number): string {
  const lines = source.split(/\r?\n/).filter((line) => line.trim() && !/^\s*#/.test(line));
  const start = lines.indexOf(`${" ".repeat(indent)}${key}:`);
  if (start < 0) return "";
  const length = lines.slice(start + 1).findIndex((line) => line.search(/\S/) <= indent);
  return lines.slice(start + 1, length < 0 ? undefined : start + 1 + length).join("\n");
}

describe.each([
  ["cms-widget-performance.yml", "cms-widgets"],
  ["first-visit.yml", "first-visit"],
  ["lighthouse.yml", "lighthouse"],
])("%s", (file, job) => {
  const workflow = readFileSync(`.github/workflows/${file}`, "utf8");
  const jobs = block(workflow, "jobs", 0);
  const plan = block(jobs, "plan", 2);

  it("jedzie raz w tygodniu i ręcznie, nigdy na push ani pull_request", () => {
    const on = block(workflow, "on", 0);
    const events = [...on.matchAll(/^ {2}(\w+):/gm)].map((match) => match[1]);
    expect(events.sort()).toEqual(["schedule", "workflow_dispatch"]);
    const crons = [...on.matchAll(/cron: "([^"]+)"/g)].map((match) => match[1]);
    expect(crons).toHaveLength(1);
    // Ostatnie pole crona to JEDEN dzień tygodnia.
    expect(crons[0]).toMatch(/^\d+ \d+ \* \* [0-6]$/);
  });

  it("job pomiarowy czeka na tani plan i pyta o własną historię", () => {
    expect(plan).toContain("runs-on: ubuntu-slim");
    // Bez `actions: read` plan nie zobaczy historii przebiegów w prywatnym repo.
    expect(block(workflow, "permissions", 0)).toBe("  contents: read\n  actions: read");
    expect(plan).toContain(`--workflow ${file} --job ${job}`);
    const measure = block(jobs, job, 2);
    expect(measure).toMatch(/^ {4}needs: plan$/m);
    expect(measure).toContain("needs.plan.outputs.run == 'true'");
  });
});

describe("pomiar widgetów w jednym jobie", () => {
  it("mierzy bazę i kandydata dla wszystkich czterech par i oblewa krok przy porażce", () => {
    const script = readFileSync("scripts/performance/run-cms-widgets-ab.sh", "utf8");
    expect(script).toContain("for engine in builder blocks");
    expect(script).toContain("for variant in text form");
    expect(script).toContain("compare-cms-widgets.mjs");
    expect(script).toMatch(/exit 1\nfi\n$/);
  });
});
