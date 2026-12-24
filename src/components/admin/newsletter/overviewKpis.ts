// Reguły wskaźników podsumowania newslettera.
//
// PO CO OSOBNO. Te cztery liczby są jedynym miejscem, w którym operator widzi,
// czy lista rośnie. Pomyłka nie wywala się - podaje po prostu inną liczbę,
// a nikt nie ma jej z czym porównać:
//
//   * LICZY BAZA. Do 24.12.2026 panel ściągał wiersze i liczył je sam, a API
//     oddaje najwyżej 1000 - przy 1300 subskrybentach pokazywał 1000.
//   * OKNA CZASOWE. „30 dni" i „poprzednie 30 dni" muszą się nie zachodzić -
//     inaczej wzrost liczy się częściowo sam ze siebie.
//   * WSKAŹNIK POTWIERDZEŃ (opt-in). Dzielenie przez zero przy pustej liście
//     musi dać 100%, nie NaN - „NaN%" w panelu to widoczna awaria, ale 0%
//     sugerowałoby, że NIKT nie potwierdza adresu.
//   * ZMIANA PROCENTOWA ze zera. Wzrost z 0 na cokolwiek to 100%, nie
//     nieskończoność; z 0 na 0 to 0%, nie 100%.
//   * TYLKO POTWIERDZENI liczą się jako subskrybenci - wliczenie „pending"
//     zawyżałoby listę o adresy, które nigdy nie potwierdziły zgody.

export const DAY_MS = 86_400_000;

/** Granice okien: `recentFrom` do teraz oraz `previousFrom` do `recentFrom`. */
export interface KpiWindows {
  readonly recentFrom: string;
  readonly previousFrom: string;
}

export function kpiWindows(now: number): KpiWindows {
  return {
    recentFrom: new Date(now - 30 * DAY_MS).toISOString(),
    previousFrom: new Date(now - 60 * DAY_MS).toISOString(),
  };
}

/** Liczniki z bazy (`count: "exact"`), z których powstają wskaźniki. */
export interface NewsletterKpiCounts {
  readonly subscribed: number;
  readonly pending: number;
  readonly newRecent: number;
  readonly newPrevious: number;
  readonly unsubscribedRecent: number;
  readonly unsubscribedPrevious: number;
}

export interface NewsletterKpis {
  total: number;
  pending: number;
  new30: number;
  growthPct: number;
  unsub30: number;
  unsubDeltaPct: number;
  optInRate: number;
}

/**
 * Zmiana procentowa. Ze zera na cokolwiek to 100% (nie nieskończoność), ze zera
 * na zero to 0% (nie 100%).
 */
export function pctDelta(recent: number, previous: number): number {
  if (previous === 0) return recent > 0 ? 100 : 0;
  return Math.round(((recent - previous) / previous) * 100);
}

/** Wskaźniki podsumowania z liczników bazy. */
export function kpisFromCounts(counts: NewsletterKpiCounts): NewsletterKpis {
  const attempted = counts.subscribed + counts.pending;
  return {
    total: counts.subscribed,
    pending: counts.pending,
    new30: counts.newRecent,
    growthPct: pctDelta(counts.newRecent, counts.newPrevious),
    unsub30: counts.unsubscribedRecent,
    unsubDeltaPct: pctDelta(counts.unsubscribedRecent, counts.unsubscribedPrevious),
    // Pusta lista to 100%, nie NaN i nie 0%: nie ma nikogo, kto by nie potwierdził.
    optInRate: attempted > 0 ? Math.round((counts.subscribed / attempted) * 100) : 100,
  };
}
