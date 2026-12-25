// Tabela subskrybentów: odczyt stron z bazy i eksport CSV.
//
// Filtry i wyszukiwanie liczy BAZA. Panel ściągał kiedyś „do 5000" wierszy
// i filtrował je sam, ale API oddaje najwyżej 1000 - starsi subskrybenci
// znikali z listy, wyszukiwarki i pliku, a ostrzeżenie o ucięciu (próg 5000)
// nie mogło się pokazać.
//
// EKSPORT wynosi DANE OSOBOWE z systemu do pliku. Błąd w cytowaniu psuje plik
// po stronie odbiorcy: adres z przecinkiem albo nazwa z cudzysłowem rozjeżdża
// kolumny i przypisuje komuś cudzą zgodę. Cytowanie mieszka we WSPÓLNYM module
// `lib/csv/formatCsv` - tę samą regułę stosuje lista wykluczeń.

import { supabase } from "@/integrations/supabase/client";
import { csvCell, csvFileNameFor, toCsv } from "@/lib/csv/formatCsv";
import { readAllByKey } from "@/lib/crm/keysetPages";
import { searchOrFilters } from "@/lib/crm/textSearch";

// Re-eksport: testy reguł tabeli i panel czytają cytowanie stąd, a implementacja
// mieszka w jednym miejscu dla całego repo.
export { csvCell };

/** Wiersz tabeli - dokładnie te kolumny, które panel czyta z bazy. */
export interface SubscriberRow {
  id: string;
  email: string;
  display_name: string | null;
  language: string;
  status: string;
  source: string | null;
  created_at: string;
  confirmed_at: string | null;
}

export type StatusFilter = "all" | "subscribed" | "pending" | "unsubscribed";
export type LanguageFilter = "all" | "pl" | "en";

export interface SubscriberFilters {
  q: string;
  status: StatusFilter;
  lang: LanguageFilter;
}

const SUBSCRIBER_COLUMNS =
  "id, email, display_name, language, status, source, created_at, confirmed_at";

/** Operator wpisuje adres albo imię - szukamy w obu. */
const SEARCH_COLUMNS = ["email", "display_name", "first_name", "last_name"] as const;

/** PostgREST: strona zaczyna się za końcem zbioru (np. po usunięciu ostatnich). */
const RANGE_PAST_END = "PGRST103";

/** Zapytanie zawężone wszystkimi trzema filtrami naraz. */
function filteredQuery(filters: SubscriberFilters) {
  let query = supabase
    .from("newsletter_subscribers")
    .select(SUBSCRIBER_COLUMNS, { count: "exact" });
  if (filters.status !== "all") query = query.eq("status", filters.status);
  if (filters.lang !== "all") query = query.eq("language", filters.lang);
  for (const words of searchOrFilters(filters.q, SEARCH_COLUMNS)) query = query.or(words);
  return query;
}

export interface SubscriberPage {
  readonly rows: SubscriberRow[];
  /** Ilu subskrybentów spełnia filtry w całej bazie, nie na stronie. */
  readonly total: number;
  readonly page: number;
}

export async function fetchSubscriberPage(
  filters: SubscriberFilters,
  page: number,
  pageSize: number,
): Promise<SubscriberPage> {
  const from = (page - 1) * pageSize;
  const { data, error, count } = await filteredQuery(filters)
    .order("created_at", { ascending: false })
    // Import daje setkom osób jeden `created_at`; bez unikalnego klucza wiersze
    // przeskakiwałyby między stronami.
    .order("id", { ascending: true })
    .range(from, from + pageSize - 1);
  if (error) {
    if (error.code === RANGE_PAST_END && page > 1) return fetchSubscriberPage(filters, 1, pageSize);
    throw error;
  }
  return { rows: data ?? [], total: count ?? 0, page };
}

/** WSZYSCY subskrybenci spełniający filtry, od najnowszych - do pliku CSV. */
export async function fetchAllSubscribers(filters: SubscriberFilters): Promise<SubscriberRow[]> {
  const rows = await readAllByKey<SubscriberRow>(
    (row) => row.id,
    (after, limit) => {
      const query = filteredQuery(filters);
      return (after === null ? query : query.gt("id", after))
        .order("id", { ascending: true })
        .limit(limit);
    },
  );
  return rows.sort((a, b) =>
    a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0,
  );
}

/**
 * Kolumny eksportu, w kolejności zapisu do pliku.
 *
 * `satisfies` zamiast rzutowania: literały MUSZĄ być kluczami `SubscriberRow`,
 * więc zmiana nazwy kolumny w typie wiersza zapala tu błąd kompilacji, zamiast
 * dawać po cichu kolumnę z samymi pustymi komórkami.
 */
export const CSV_COLUMNS = [
  "email",
  "display_name",
  "language",
  "status",
  "source",
  "created_at",
  "confirmed_at",
] as const satisfies readonly (keyof SubscriberRow)[];

/** Cała tabela jako tekst CSV z wierszem nagłówka. */
export function subscribersToCsv(rows: readonly SubscriberRow[]): string {
  return toCsv(
    CSV_COLUMNS,
    rows.map((row) => CSV_COLUMNS.map((key) => row[key])),
  );
}

/** Nazwa pliku eksportu dla podanego dnia (ISO). */
export function csvFileName(nowIso: string): string {
  return csvFileNameFor("newsletter", nowIso);
}
