// @vitest-environment node
//
// Przejęcie wyniku PR przez commit na main (src/lib/ci/treeReuse.ts): zieleń bez
// uruchomienia testów wolno dać wyłącznie wtedy, gdy TO SAMO drzewo przeszło pełne
// CI na PR-ze. Każdy warunek ma swój przypadek, w którym pada tylko on.
import { describe, expect, it } from "vitest";
import {
  EVIDENCE_JOBS,
  EVIDENCE_WORKFLOW,
  evidenceName,
  reuseVerdict,
  type EvidenceRun,
} from "../treeReuse";

const TREE = "a".repeat(40);
const OTHER = "b".repeat(40);
const REPO = "owner/repo";
const run = (overrides: Partial<EvidenceRun> = {}): EvidenceRun => ({
  artifact: evidenceName(TREE),
  expired: false,
  event: "pull_request",
  path: EVIDENCE_WORKFLOW,
  status: "completed",
  conclusion: "success",
  headRepository: REPO,
  jobs: [
    { name: "test-shards (1)", conclusion: "success" },
    ...EVIDENCE_JOBS.map((name) => ({ name, conclusion: "success" })),
  ],
  ...overrides,
});
const reuses = (...runs: EvidenceRun[]): boolean => reuseVerdict(TREE, REPO, runs).reuse;

describe("reuseVerdict", () => {
  it("identyczne drzewo z zielonym pełnym CI na PR-ze: wynik przejęty", () => {
    expect(reuseVerdict(TREE, REPO, [run()])).toEqual({ reuse: true, index: 0 });
  });

  it("wymaga wszystkich trzech wymaganych statusów", () => {
    expect([...EVIDENCE_JOBS]).toEqual(["Required release checks", "e2e", "e2e-seeded"]);
  });

  it("brak dowodu albo nieznane drzewo: pełne CI", () => {
    expect(reuses()).toBe(false);
    for (const tree of ["", "abc", `${TREE}0`, TREE.toUpperCase()])
      expect(reuseVerdict(tree, REPO, [run()]).reuse, tree).toBe(false);
  });

  it.each<[string, Partial<EvidenceRun>]>([
    ["inne drzewo", { artifact: evidenceName(OTHER) }],
    ["wygasły dowód", { expired: true }],
    ["przebieg spoza PR-a", { event: "workflow_dispatch" }],
    ["inny workflow", { path: ".github/workflows/szybka-kontrola.yml" }],
    ["fork", { headRepository: "ktos/repo" }],
    ["usunięte repozytorium gałęzi", { headRepository: null }],
    ["przebieg w toku", { status: "in_progress", conclusion: null }],
    ["przebieg czerwony", { conclusion: "failure" }],
    ["przebieg anulowany", { conclusion: "cancelled" }],
    ["przebieg pominięty", { conclusion: "skipped" }],
  ])("%s: pełne CI", (_name, overrides) => {
    expect(reuses(run(overrides))).toBe(false);
  });

  it("każdy wymagany status musi być obecny dokładnie raz i zielony", () => {
    for (const name of EVIDENCE_JOBS) {
      const jobs = run().jobs;
      const swap = (conclusion: string | null) =>
        jobs.map((job) => (job.name === name ? { name, conclusion } : job));
      expect(reuses(run({ jobs: jobs.filter((job) => job.name !== name) })), name).toBe(false);
      expect(reuses(run({ jobs: [...jobs, { name, conclusion: "success" }] })), name).toBe(false);
      for (const bad of ["failure", "skipped", "cancelled", null])
        expect(reuses(run({ jobs: swap(bad) })), `${name}=${bad}`).toBe(false);
    }
  });

  it("czerwony starszy przebieg nie przeszkadza zielonemu na tym samym drzewie", () => {
    expect(reuseVerdict(TREE, REPO, [run({ conclusion: "failure" }), run()])).toEqual({
      reuse: true,
      index: 1,
    });
  });

  it("nazwa dowodu z niepoprawnym drzewem to błąd, nie dowód", () => {
    expect(() => evidenceName("")).toThrow();
  });
});
