// PLAN COTYGODNIOWEGO POMIARU WYDAJNOŚCI (decyzja właściciela z 2026-12-25).
//
// Widgety CMS, First visit i Lighthouse nie blokują wydania, a kosztują po
// kilkadziesiąt minut runnera. Jadą raz w tygodniu i na żądanie, a przebieg
// z harmonogramu odpada, gdy od ostatniego pomiaru nic się na main nie zmieniło.
//
// „Pomiar" to przebieg, w którym job pomiarowy NAPRAWDĘ ruszył i skończył się
// wynikiem. Przebieg pominięty, anulowany albo zatrzymany przez budżet Actions
// (job bez ani jednego kroku) nim nie jest - inaczej blokada budżetu wyglądałaby
// jak zmierzony commit.
//
// Moduł czysty (bez sieci i `process`), składnia wyłącznie wymazywalna; dane
// dostarcza scripts/ci/measurement-plan.ts.
import { COMPARE_FILES_LIMIT, isDocsOnlyChange, type CompareSummary } from "./docsOnlyGate.ts";

export interface MeasurementJob {
  readonly name: string;
  readonly conclusion: string | null;
  readonly steps: number;
}

/** Czy job o podanym identyfikatorze (także z macierzy: `id (a, b)`) dał wynik. */
export function wasMeasured(jobs: readonly MeasurementJob[], jobId: string): boolean {
  return jobs.some(
    (job) =>
      (job.name === jobId || job.name.startsWith(`${jobId} (`)) &&
      (job.conclusion === "success" || job.conclusion === "failure") &&
      job.steps > 0,
  );
}

export interface PlanInput {
  readonly scheduled: boolean;
  readonly onMain: boolean;
  readonly head: string;
  /** Commit ostatniego pomiaru na main; `null`, gdy żadnego nie znaleziono. */
  readonly lastMeasured: string | null;
  /** Porównanie ostatniego pomiaru z HEAD; `null`, gdy niedostępne. */
  readonly compare: CompareSummary | null;
  /** Commit main sprzed tygodnia - baza A/B, gdy nie ma poprzedniego pomiaru. */
  readonly weekAgo: string;
}

export type MeasurementPlan =
  | { readonly run: false; readonly reason: string }
  | { readonly run: true; readonly baseline: string; readonly reason: string };

export function measurementPlan(input: PlanInput): MeasurementPlan {
  const { scheduled, onMain, head, lastMeasured, compare, weekAgo } = input;
  // Gałąź porównujemy z main - to pytanie, które zadaje ręczne uruchomienie.
  if (!onMain) return { run: true, baseline: "main", reason: "gałąź porównana z main" };
  if (scheduled && lastMeasured === head) {
    return { run: false, reason: "main nie zmienił się od ostatniego pomiaru" };
  }
  if (
    scheduled &&
    compare?.status === "ahead" &&
    // Ucięta lista: nie wiemy, co jest dalej, więc mierzymy.
    compare.files.length < COMPARE_FILES_LIMIT &&
    isDocsOnlyChange(compare.files)
  ) {
    return { run: false, reason: "od ostatniego pomiaru zmieniła się tylko dokumentacja" };
  }
  if (lastMeasured !== null && lastMeasured !== head && compare?.status === "ahead") {
    return { run: true, baseline: lastMeasured, reason: "baza: ostatni zmierzony commit main" };
  }
  return { run: true, baseline: weekAgo, reason: "baza: main sprzed tygodnia" };
}
