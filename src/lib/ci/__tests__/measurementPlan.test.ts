// Cotygodniowe pomiary wydajności: decyzja `mierzyć / pominąć` i jej podpięcie
// w workflowach (widgety CMS, First visit, Lighthouse).
import { readFileSync } from "node:fs";
import { load } from "js-yaml";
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

interface Workflow {
  on: Record<string, unknown> & { schedule?: Array<{ cron: string }> };
  permissions?: Record<string, string>;
  jobs: Record<
    string,
    {
      "runs-on"?: string;
      needs?: string | string[];
      if?: string;
      steps?: Array<{ name?: string; run?: string }>;
    }
  >;
}

describe.each([
  ["cms-widget-performance.yml", "cms-widgets"],
  ["first-visit.yml", "first-visit"],
  ["lighthouse.yml", "lighthouse"],
])("%s", (file, job) => {
  const workflow = load(readFileSync(`.github/workflows/${file}`, "utf8")) as Workflow;

  it("jedzie raz w tygodniu i ręcznie, nigdy na push ani pull_request", () => {
    expect(Object.keys(workflow.on).sort()).toEqual(["schedule", "workflow_dispatch"]);
    expect(workflow.on.schedule).toHaveLength(1);
    // Ostatnie pole crona to JEDEN dzień tygodnia.
    expect(workflow.on.schedule?.[0]?.cron).toMatch(/^\d+ \d+ \* \* [0-6]$/);
  });

  it("job pomiarowy czeka na tani plan i pyta o własną historię", () => {
    expect(workflow.jobs.plan?.["runs-on"]).toBe("ubuntu-slim");
    // Bez `actions: read` plan nie zobaczy historii przebiegów w prywatnym repo.
    expect(workflow.permissions).toEqual({ contents: "read", actions: "read" });
    expect(
      workflow.jobs.plan?.steps?.some((s) => s.run?.includes(`--workflow ${file} --job ${job}`)),
    ).toBe(true);
    expect(workflow.jobs[job]?.needs).toBe("plan");
    expect(workflow.jobs[job]?.if).toContain("needs.plan.outputs.run == 'true'");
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
