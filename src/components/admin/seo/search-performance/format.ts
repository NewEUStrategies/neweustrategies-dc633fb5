// Domyślny okres i zapis danych z Search Console - wspólne dla edytora i ekranu serwisu.
import type { CompareMode, PeriodDays } from "@/lib/analytics/gscPerformance";

export interface PeriodChoice {
  days: PeriodDays;
  compare: CompareMode;
}

export const DEFAULT_PERIOD: PeriodChoice = { days: 28, compare: "previous" };

/** Sama ścieżka - domena jest w tych widokach zawsze ta sama. */
export function pagePath(url: string): string {
  try {
    return decodeURI(new URL(url).pathname);
  } catch {
    return url;
  }
}

export interface SearchFormat {
  count: (n: number) => string;
  percent: (ratio: number) => string;
  position: (p: number | null) => string;
  date: (iso: string) => string;
}

export function searchFormat(uiLang: string): SearchFormat {
  const locale = uiLang.startsWith("en") ? "en-GB" : "pl-PL";
  const count = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const position = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  // Dni raportu są datami bez strefy - formatowanie w UTC nie przesunie ich o dobę.
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  return {
    count: (n) => count.format(n),
    percent: (ratio) => percent.format(ratio),
    position: (p) => (p === null ? "-" : position.format(p)),
    date: (iso) => date.format(new Date(`${iso}T00:00:00Z`)),
  };
}
