// PRZEJĘCIE WYNIKU PR PRZEZ COMMIT NA `main` O IDENTYCZNYM DRZEWIE PLIKÓW
// (decyzja właściciela z 2026-12-25).
//
// PO CO. Pełne CI (z E2E) jedzie raz na PR-ze, tuż przed scaleniem. Commit scalenia
// ma zwykle bajt w bajt to samo drzewo plików, więc drugi pełny przebieg
// sprawdza dokładnie to samo i kosztuje drugie tyle minut.
//
// NIEZMIENNIK. Zielony status na `main` bez uruchomienia testów wolno dać
// WYŁĄCZNIE wtedy, gdy TO SAMO drzewo przeszło już pełny przebieg TEGO SAMEGO
// workflow na PR-ze. Każda różnica i każda wątpliwość to pełne CI.
//
// SKĄD WIADOMO, CO SPRAWDZIŁ PR. Statusy PR-a wiszą na jego ostatnim commicie,
// ale `actions/checkout` pobiera commit scalenia próbnego (`refs/pull/N/merge`),
// czyli PR + main z chwili uruchomienia. Porównanie drzewa `main` z drzewem
// gałęzi PR-a mówiłoby więc o innym kodzie niż sprawdzony. Dlatego pełny
// przebieg na PR-ze zapisuje drzewo, które naprawdę pobrał: w NAZWIE artefaktu
// (`evidenceName`). O zieleni artefakt nie świadczy - rozstrzyga wynik przebiegu
// i jego wymaganych jobów, czytany z API GitHuba.
//
// Drzewo obejmuje też `.github/workflows`, więc identyczne drzewo to również
// identyczna definicja CI.
//
// Moduł czysty (bez sieci i `process`), składnia wyłącznie wymazywalna - jak
// docsOnlyGate.ts; dane dostarcza scripts/ci/docs-only-gate.ts.

/** Workflow i statusy, których zieleń przejmuje `main`. */
export const EVIDENCE_WORKFLOW = ".github/workflows/ci.yml";
export const EVIDENCE_JOBS = ["Required release checks", "e2e", "e2e-seeded"] as const;

const SHA = /^[0-9a-f]{40}$/;

/** Nazwa artefaktu z drzewem, które sprawdził pełny przebieg na PR-ze. */
export function evidenceName(tree: string): string {
  if (!SHA.test(tree)) throw new Error(`niepoprawny identyfikator drzewa: ${tree}`);
  return `sprawdzone-drzewo-${tree}`;
}

/** Przebieg, który zostawił artefakt z drzewem (GitHub: artifacts, runs, jobs). */
export interface EvidenceRun {
  readonly artifact: string;
  readonly expired: boolean;
  readonly event: string;
  readonly path: string;
  readonly status: string;
  readonly conclusion: string | null;
  /** Repozytorium gałęzi PR-a; fork ma inne niż `repository`. */
  readonly headRepository: string | null;
  readonly jobs: ReadonlyArray<{ readonly name: string; readonly conclusion: string | null }>;
}

export type ReuseVerdict =
  | { readonly reuse: true; readonly index: number }
  | { readonly reuse: false; readonly reason: string };

function runIssue(run: EvidenceRun, tree: string, repository: string): string | null {
  if (run.artifact !== evidenceName(tree)) return `artefakt innego drzewa (${run.artifact})`;
  if (run.expired) return "dowód wygasł";
  if (run.event !== "pull_request") return `zdarzenie ${run.event}, nie pull_request`;
  if (run.path !== EVIDENCE_WORKFLOW) return `inny workflow (${run.path})`;
  if (run.headRepository !== repository) return "PR z innego repozytorium";
  if (run.status !== "completed" || run.conclusion !== "success") {
    return `przebieg ${run.status}/${run.conclusion ?? "bez wyniku"}`;
  }
  for (const name of EVIDENCE_JOBS) {
    const found = run.jobs.filter((job) => job.name === name);
    if (found.length !== 1 || found[0].conclusion !== "success") {
      return `job „${name}" nie jest zielony`;
    }
  }
  return null;
}

/** Pierwszy przebieg, który spełnia KAŻDY warunek; bez niego - pełne CI. */
export function reuseVerdict(
  tree: string,
  repository: string,
  runs: readonly EvidenceRun[],
): ReuseVerdict {
  if (!SHA.test(tree)) return { reuse: false, reason: "nieznane drzewo commita" };
  if (runs.length === 0) return { reuse: false, reason: "żaden PR nie sprawdził tego drzewa" };
  const issues: string[] = [];
  for (const [index, run] of runs.entries()) {
    const issue = runIssue(run, tree, repository);
    if (issue === null) return { reuse: true, index };
    issues.push(issue);
  }
  return { reuse: false, reason: issues.join("; ") };
}
