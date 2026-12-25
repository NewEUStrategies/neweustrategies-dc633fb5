// Klucze i parametry komunikatów reguł - jedno miejsce, w którym wynik pomiaru
// zamienia się w zdanie dla redaktora.
import type { AnalysisCheck } from "@/lib/seo/contentAnalysis/types";

const BASE = "adminContentAnalysis.checks";

type Leaf = "title" | "why" | "fix";
export const checkKey = (check: AnalysisCheck, leaf: Leaf): string => `${BASE}.${check.id}.${leaf}`;

/** Zdanie o stanie: spełniona norma albo konkretny powód. */
export function checkMessageKey(check: AnalysisCheck): string {
  const variant = check.status === "ok" ? "ok" : (check.reason ?? "bad");
  return `${BASE}.${check.id}.${variant}`;
}

export function checkParams(check: AnalysisCheck): Record<string, string> {
  const show = (n: number | undefined) => (n === undefined ? "" : String(n));
  return {
    value: show(check.value),
    total: show(check.total),
    min: show(check.norm?.min),
    max: show(check.norm?.max),
  };
}
