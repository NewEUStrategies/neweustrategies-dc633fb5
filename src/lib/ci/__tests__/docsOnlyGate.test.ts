// @vitest-environment node
//
// Lekka ścieżka CI dla commitów z samą dokumentacją (src/lib/ci/docsOnlyGate.ts):
// każda niepewność = pełne CI, a zielony status commita z dokumentacją może
// wyłącznie powtórzyć zielony status rodzica.
import { describe, expect, it } from "vitest";
import {
  CI_HEAVY_JOBS,
  classifyPush,
  gateDecision,
  isDocsOnlyChange,
  mirrorVerdict,
  type PushContext,
} from "../docsOnlyGate";

const BEFORE = "a".repeat(40);
const push = (files: string[], overrides: Partial<PushContext> = {}): PushContext => ({
  eventName: "push",
  ref: "refs/heads/main",
  before: BEFORE,
  compare: { status: "ahead", files },
  ...overrides,
});

describe("isDocsOnlyChange", () => {
  it("roadmap.md i pliki w docs/ to dokumentacja; nic więcej", () => {
    expect(isDocsOnlyChange(["roadmap.md", "docs/RUNBOOK_MIGRACJE_LOVABLE.md"])).toBe(true);
    expect(isDocsOnlyChange(["docs/performance/a/b.md"])).toBe(true);
    expect(isDocsOnlyChange(["README.md"])).toBe(false);
    expect(isDocsOnlyChange(["docs"])).toBe(false);
    expect(isDocsOnlyChange(["src/docs/a.md"])).toBe(false);
    expect(isDocsOnlyChange(["roadmap.md.bak"])).toBe(false);
    expect(isDocsOnlyChange(["supabase/migrations/x.sql", "roadmap.md"])).toBe(false);
    expect(isDocsOnlyChange([])).toBe(false);
  });
});

describe("classifyPush - pełne CI przy każdej niepewności", () => {
  it("push na main z samą dokumentacją: lekka ścieżka", () => {
    expect(classifyPush(push(["roadmap.md"])).docsOnly).toBe(true);
  });

  it("PR, inna gałąź, workflow_dispatch: pełne CI", () => {
    expect(classifyPush(push(["roadmap.md"], { eventName: "pull_request" })).docsOnly).toBe(false);
    expect(classifyPush(push(["roadmap.md"], { eventName: "workflow_dispatch" })).docsOnly).toBe(
      false,
    );
    expect(classifyPush(push(["roadmap.md"], { ref: "refs/heads/feature" })).docsOnly).toBe(false);
  });

  it("nowa gałąź (before = zera), zły SHA albo brak porównania: pełne CI", () => {
    expect(classifyPush(push(["roadmap.md"], { before: "0".repeat(40) })).docsOnly).toBe(false);
    expect(classifyPush(push(["roadmap.md"], { before: "" })).docsOnly).toBe(false);
    expect(classifyPush(push(["roadmap.md"], { compare: null })).docsOnly).toBe(false);
  });

  it("force-push albo rozjazd (status inny niż ahead): pełne CI", () => {
    for (const status of ["diverged", "behind", "identical"])
      expect(
        classifyPush(push(["roadmap.md"], { compare: { status, files: ["roadmap.md"] } })).docsOnly,
        status,
      ).toBe(false);
  });

  it("jakikolwiek plik spoza dokumentacji w zakresie pushu: pełne CI", () => {
    const result = classifyPush(push(["roadmap.md", "drizzle/migrations/meta/_journal.json"]));
    expect(result.docsOnly).toBe(false);
    expect(result.reason).toContain("drizzle/migrations/meta/_journal.json");
  });

  it("ucięta lista plików (300) albo pusta: pełne CI", () => {
    const many = Array.from({ length: 300 }, (_, i) => `docs/${i}.md`);
    expect(classifyPush(push(many)).docsOnly).toBe(false);
    expect(classifyPush(push([])).docsOnly).toBe(false);
  });
});

describe("mirrorVerdict - zielony tylko przy zielonym rodzicu", () => {
  const done = (name: string, conclusion: string | null) => ({
    name,
    status: "completed",
    conclusion,
  });

  it("wszystkie wymagane statusy zakończone sukcesem", () => {
    expect(
      mirrorVerdict(["e2e", "e2e-seeded"], [done("e2e", "success"), done("e2e-seeded", "success")]),
    ).toEqual({ state: "success" });
  });

  it("brak statusu albo przebieg w toku: pending", () => {
    expect(mirrorVerdict(["Required release checks"], []).state).toBe("pending");
    expect(
      mirrorVerdict(
        ["Required release checks"],
        [{ name: "Required release checks", status: "in_progress", conclusion: null }],
      ).state,
    ).toBe("pending");
  });

  it("failure, cancelled, skipped, neutral, timed_out: failure", () => {
    for (const conclusion of ["failure", "cancelled", "skipped", "neutral", "timed_out", null])
      expect(mirrorVerdict(["e2e"], [done("e2e", conclusion)]).state, String(conclusion)).toBe(
        "failure",
      );
  });

  it("jeden czerwony status rozstrzyga, nawet gdy inny jeszcze trwa", () => {
    expect(
      mirrorVerdict(
        ["e2e", "e2e-seeded"],
        [done("e2e", "failure"), { name: "e2e-seeded", status: "queued", conclusion: null }],
      ).state,
    ).toBe("failure");
  });
});

describe("gateDecision - Required release checks", () => {
  const heavy = [...CI_HEAVY_JOBS];
  const results = (result: string, extra: Record<string, string> = {}) =>
    Object.fromEntries(
      [...heavy.map((job) => [job, result]), ...Object.entries(extra)].map(([job, r]) => [
        job,
        { result: r },
      ]),
    );

  it("pełne CI: zielone wyłącznie przy samych success", () => {
    expect(
      gateDecision(results("success", { changes: "success" }), {
        docsOnly: false,
        classifier: "changes",
        heavy,
      }),
    ).toMatchObject({ ok: true, mirrorParent: false });
  });

  it("pełne CI: skipped, cancelled i failure czerwienią", () => {
    for (const bad of ["skipped", "cancelled", "failure"]) {
      const needs = results("success", { changes: "success" });
      needs.build = { result: bad };
      expect(gateDecision(needs, { docsOnly: false, classifier: "changes", heavy }).ok, bad).toBe(
        false,
      );
    }
  });

  it("pełne CI: awaria klasyfikatora nie czerwieni, jeśli wszystkie joby przeszły", () => {
    expect(
      gateDecision(results("success", { changes: "failure" }), {
        docsOnly: false,
        classifier: "changes",
        heavy,
      }).ok,
    ).toBe(true);
  });

  it("lekka ścieżka: wszystkie joby pominięte, klasyfikator zielony = werdykt rodzica", () => {
    expect(
      gateDecision(results("skipped", { changes: "success" }), {
        docsOnly: true,
        classifier: "changes",
        heavy,
      }),
    ).toMatchObject({ ok: true, mirrorParent: true });
  });

  it("lekka ścieżka: job, który ruszył, albo czerwony klasyfikator = czerwień", () => {
    const ran = results("skipped", { changes: "success" });
    ran.pgtap = { result: "success" };
    expect(gateDecision(ran, { docsOnly: true, classifier: "changes", heavy }).ok).toBe(false);
    expect(
      gateDecision(results("skipped", { changes: "failure" }), {
        docsOnly: true,
        classifier: "changes",
        heavy,
      }).ok,
    ).toBe(false);
  });

  it("brak wyniku któregoś joba w needs = czerwień", () => {
    const needs = results("success");
    delete needs.verify;
    expect(gateDecision(needs, { docsOnly: false, classifier: "changes", heavy }).ok).toBe(false);
  });
});
