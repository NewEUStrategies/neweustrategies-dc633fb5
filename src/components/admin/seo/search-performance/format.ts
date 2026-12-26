// Domyślny okres i zapis danych z Search Console - wspólne dla edytora i ekranu serwisu.
import type { TFunction } from "i18next";
import type { MetricTone } from "@/components/admin/molecules/AdminMetricTile";
import {
  changePercent,
  movement,
  type CompareMode,
  type Market,
  type PeriodDays,
} from "@/lib/analytics/gscPerformance";

export interface PeriodChoice {
  days: PeriodDays;
  compare: CompareMode;
  market: Market;
}

export const DEFAULT_PERIOD: PeriodChoice = { days: 28, compare: "previous", market: "all" };

/**
 * Podpis pod liczbą: ile było i czy zmiana przekracza przypadek. Strzałka przy
 * szumie uczyłaby reagować na nic, więc szum nazywamy wprost.
 */
export function changeNote(
  t: TFunction,
  current: number,
  previous: number,
  shownPrevious: string,
): { hint: string; tone: MetricTone } {
  const before = t("adminSearchPerformance.before", { value: shownPrevious });
  const move = movement(current, previous);
  if (move === "flat") {
    return { hint: `${before} · ${t("adminSearchPerformance.noise")}`, tone: "neutral" };
  }
  const change = changePercent(current, previous);
  return {
    hint: change === null ? before : `${change > 0 ? "+" : ""}${change}% · ${before}`,
    tone: move === "up" ? "ok" : "warn",
  };
}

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
