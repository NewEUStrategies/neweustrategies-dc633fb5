// LEKKA ŚCIEŻKA CI DLA COMMITÓW Z SAMĄ DOKUMENTACJĄ (decyzja właściciela z 2026-12-03).
//
// PO CO. Repozytorium jest prywatne, więc każda minuta GitHub Actions jest
// liczona. Bot Lovable dopisuje na `main` notatki do `roadmap.md` i `docs/`
// osobnymi commitami; każdy z nich uruchamiał pełne CI (~120 min jobów) i E2E
// (~20 min), choć kod aplikacji był bajt w bajt ten sam co w commicie-rodzicu.
//
// NIEZMIENNIK, KTÓREGO TA ŚCIEŻKA NIE ŁAMIE (AGENTS.md): żaden zielony status
// nie twierdzi, że wydanie zostało sprawdzone, jeśli nie zostało. Commit z samą
// dokumentacją dostaje zielone `Required release checks` WYŁĄCZNIE wtedy, gdy
// zielone są one na rodzicu (ten sam kod); czerwony albo niedokończony rodzic
// daje czerwień, a każda niepewność klasyfikacji - pełne CI. Od 2026-12-25
// bramka obejmuje także `e2e` i `e2e-seeded`, więc jej zieleń na rodzicu mówi
// również o E2E.
//
// Bramka zna też trzeci tryb: przejęcie wyniku PR o tym samym drzewie plików
// (treeReuse.ts).
//
// Moduł jest czysty (bez sieci i bez `process`) - skrypt
// `scripts/ci/docs-only-gate.ts` dostarcza mu dane z API GitHuba, a testy
// (`__tests__/docsOnlyGate.test.ts`) pilnują każdej gałęzi decyzji. Składnia
// wyłącznie wymazywalna, bo Node uruchamia ten plik bez kompilacji.

/** Ścieżki, których zmiana nie dotyka kodu, testów, migracji ani konfiguracji wydania. */
export const DOCS_ONLY_PATH = /^(?:roadmap\.md|docs\/.+)$/;

/** GitHub ucina listę plików porównania na 300 - przy tylu plikach nie wiemy, co jest dalej. */
export const COMPARE_FILES_LIMIT = 300;

/** Joby `ci.yml`, które pomija i lekka ścieżka, i przejęcie wyniku PR (treeReuse.ts). */
export const CI_HEAVY_JOBS = [
  "format-lint",
  "verify",
  "test-shards",
  "build",
  "pgtap",
  "pg-harness",
  "e2e",
  "e2e-seeded",
] as const;

/**
 * Joby, które przejęcie wyniku PR uruchamia MIMO identycznego drzewa. Niezmienność
 * migracji porównuje commit z ostatnim zielonym `main`, a nie samo drzewo: bez tego
 * czerwień po cudzej edycji migracji na `main` zniknęłaby pod następnym scaleniem.
 */
export const CI_ALWAYS_JOBS = ["migration-immutability"] as const;

/** `full` - pełne CI; `docs` - werdykt rodzica; `reuse` - werdykt PR o tym samym drzewie. */
export type CiMode = "full" | "docs" | "reuse";

/** Nieznana albo pusta wartość (awaria klasyfikatora) to zawsze pełne CI. */
export function parseMode(value: string | undefined): CiMode {
  return value === "docs" || value === "reuse" ? value : "full";
}

/** Status rodzica, który lekka ścieżka CI powtarza. */
export const CI_MIRRORED_CHECK = "Required release checks";

export interface CompareSummary {
  /** `ahead`, `behind`, `diverged` albo `identical` (GitHub compare API). */
  readonly status: string;
  readonly files: readonly string[];
}

export interface PushContext {
  readonly eventName: string;
  readonly ref: string;
  /** `github.event.before`: SHA `main` przed tym pushem. */
  readonly before: string;
  /** `null`, gdy porównania nie dało się pobrać. */
  readonly compare: CompareSummary | null;
}

export interface Classification {
  readonly docsOnly: boolean;
  readonly reason: string;
}

/** Niepusta lista plików, z których każdy jest dokumentacją. */
export function isDocsOnlyChange(files: readonly string[]): boolean {
  return files.length > 0 && files.every((file) => DOCS_ONLY_PATH.test(file));
}

/**
 * Czy ten push może jechać lekką ścieżką. Wyłącznie push na `main` liniowo
 * dokładający commity (`ahead`) względem poprzedniego stanu gałęzi, w którym
 * KAŻDY zmieniony plik (w całym zakresie pushu, nie tylko w ostatnim commicie)
 * to `roadmap.md` albo `docs/`. Wszystko inne - PR, inna gałąź, nowa gałąź,
 * force-push, brak porównania, ucięta lista plików - to pełne CI.
 */
export function classifyPush(context: PushContext): Classification {
  if (context.eventName !== "push") {
    return { docsOnly: false, reason: `zdarzenie ${context.eventName}, nie push` };
  }
  if (context.ref !== "refs/heads/main") {
    return { docsOnly: false, reason: `gałąź ${context.ref}, nie main` };
  }
  if (!/^[0-9a-f]{40}$/.test(context.before) || /^0+$/.test(context.before)) {
    return { docsOnly: false, reason: "brak poprzedniego stanu main (nowa gałąź)" };
  }
  if (context.compare === null) {
    return { docsOnly: false, reason: "porównanie z poprzednim stanem main niedostępne" };
  }
  if (context.compare.status !== "ahead") {
    return {
      docsOnly: false,
      reason: `push nie dokłada commitów liniowo (status ${context.compare.status})`,
    };
  }
  if (context.compare.files.length >= COMPARE_FILES_LIMIT) {
    return { docsOnly: false, reason: "lista zmienionych plików ucięta przez GitHub" };
  }
  const code = context.compare.files.filter((file) => !DOCS_ONLY_PATH.test(file));
  if (context.compare.files.length === 0 || code.length > 0) {
    return {
      docsOnly: false,
      reason:
        code.length > 0
          ? `zmiany poza dokumentacją: ${code.slice(0, 5).join(", ")}${code.length > 5 ? ", ..." : ""}`
          : "brak zmienionych plików",
    };
  }
  return {
    docsOnly: true,
    reason: `wyłącznie dokumentacja (${context.compare.files.length} plik(ów))`,
  };
}

export interface ParentCheck {
  readonly name: string;
  /** `queued`, `in_progress`, `completed`, ... */
  readonly status: string;
  readonly conclusion: string | null;
}

export type MirrorVerdict =
  | { readonly state: "success" }
  | { readonly state: "pending"; readonly reason: string }
  | { readonly state: "failure"; readonly reason: string };

/**
 * Werdykt rodzica dla wymaganych nazw statusów (ostatnie przebiegi, po jednym na
 * nazwę). Zielony wyłącznie, gdy KAŻDY wymagany status jest zakończony
 * sukcesem; brak statusu albo przebieg w toku to `pending`; każde inne
 * zakończenie (także `cancelled`, `skipped`, `neutral`) - `failure`.
 */
export function mirrorVerdict(
  required: readonly string[],
  checks: readonly ParentCheck[],
): MirrorVerdict {
  const waiting: string[] = [];
  for (const name of required) {
    const check = checks.find((candidate) => candidate.name === name);
    if (!check) {
      waiting.push(`${name}: brak statusu`);
      continue;
    }
    if (check.status !== "completed") {
      waiting.push(`${name}: ${check.status}`);
      continue;
    }
    if (check.conclusion !== "success") {
      return {
        state: "failure",
        reason: `${name} na rodzicu zakończony: ${check.conclusion ?? "brak wyniku"}`,
      };
    }
  }
  return waiting.length > 0
    ? { state: "pending", reason: waiting.join("; ") }
    : { state: "success" };
}

/**
 * Czy dla commitu z samą dokumentacją szukać dowodu z PR-a (to samo drzewo). Tylko przy
 * czerwonym rodzicu: zielony wystarcza, a trwający rozstrzygnie bramka.
 */
export function needsTreeCheck(parent: MirrorVerdict): boolean {
  return parent.state === "failure";
}

export interface NeedResult {
  readonly result: string;
}

export type GateDecision =
  | { readonly ok: true; readonly mirrorParent: boolean; readonly reason: string }
  | { readonly ok: false; readonly reason: string };

/**
 * Bramka `Required release checks`.
 *
 * Pełne CI: każdy job weryfikujący musi zakończyć się `success` - `skipped`
 * i `cancelled` też czerwienią (testy pominięte po czerwonym `format-lint` to
 * brak sprawdzenia, nie zgoda). Wynik samego klasyfikatora nie ma wtedy
 * znaczenia: jego awaria tylko wymusza pełne CI.
 *
 * Lekka ścieżka: klasyfikator zakończony sukcesem, każdy job weryfikujący
 * POMINIĘTY (job, który jednak ruszył, oznacza rozjazd konfiguracji - czerwień),
 * a ostateczny werdykt należy do rodzica (`mirrorParent`).
 *
 * Przejęcie wyniku PR: jak lekka ścieżka, ale joby `always` muszą ruszyć i być
 * zielone, a werdykt PR-a rozstrzygnął już klasyfikator (`reuseVerdict`).
 */
export function gateDecision(
  needs: Readonly<Record<string, NeedResult>>,
  options: {
    readonly mode: CiMode;
    readonly classifier: string;
    readonly heavy: readonly string[];
    readonly always: readonly string[];
  },
): GateDecision {
  const { mode, classifier, heavy, always } = options;
  const all = [...heavy, ...always];
  const listed = (jobs: readonly string[]): string =>
    jobs.map((job) => `${job}=${needs[job].result}`).join(", ");

  const missing = all.filter((job) => !(job in needs));
  if (all.length === 0 || missing.length > 0) {
    return {
      ok: false,
      reason: `bramka nie zna wyniku jobów: ${missing.join(", ") || "brak listy"}`,
    };
  }
  const mustPass = mode === "full" ? all : mode === "reuse" ? always : [];
  const mustSkip = mode === "full" ? [] : mode === "reuse" ? heavy : all;
  if (mode !== "full" && needs[classifier]?.result !== "success") {
    return {
      ok: false,
      reason: `klasyfikator ${classifier}=${needs[classifier]?.result ?? "brak"}`,
    };
  }
  const red = mustPass.filter((job) => needs[job].result !== "success");
  if (red.length > 0) return { ok: false, reason: `joby bez sukcesu: ${listed(red)}` };
  const ran = mustSkip.filter((job) => needs[job].result !== "skipped");
  if (ran.length > 0) {
    return { ok: false, reason: `tryb ${mode}, a joby nie zostały pominięte: ${listed(ran)}` };
  }
  if (mode === "docs") {
    return { ok: true, mirrorParent: true, reason: "wyłącznie dokumentacja - werdykt rodzica" };
  }
  return {
    ok: true,
    mirrorParent: false,
    reason: mode === "reuse" ? "to samo drzewo przeszło pełne CI na PR-ze" : "pełne CI zielone",
  };
}
