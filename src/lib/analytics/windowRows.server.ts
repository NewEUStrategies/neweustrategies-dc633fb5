// Odczyt okna analityki na bazie bez funkcji agregujących.
//
// Panele liczą w SQL (RPC). Migracje wchodzą osobno od aplikacji, więc zanim
// funkcja pojawi się w bazie, panel czyta surowe wiersze. API oddaje najwyżej
// 1000 na żądanie, dlatego `.limit(20_000)` po cichu zostawiał tysiąc - tu
// wiersze schodzą stronami, a `capped` mówi, czy zmieściło się całe okno.

/** Limit wierszy jednej odpowiedzi API. */
const API_PAGE_SIZE = 1000;

/** 42883 - baza nie ma funkcji, PGRST202 - nie zna jej jeszcze PostgREST. */
const MISSING_FUNCTION = new Set(["42883", "PGRST202"]);

/** Czy błąd RPC znaczy „migracja jeszcze nie weszła". Każdy inny jest awarią. */
export function isMissingFunction(error: { code?: string }): boolean {
  return error.code !== undefined && MISSING_FUNCTION.has(error.code);
}

interface RowsPage<T> {
  data: T[] | null;
  error: { message: string } | null;
}

/**
 * Najnowsze wiersze okna, najwyżej `cap`. Zapytanie MUSI mieć kolejność
 * zakończoną kluczem unikalnym - inaczej strony mogą zgubić albo powtórzyć
 * wiersze o tym samym znaczniku czasu. `total` to `COUNT` tego samego okna;
 * jego brak znaczy: czytaj do niepełnej strony.
 */
export async function readNewestRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<RowsPage<T>>,
  { total, cap }: { total: number | null | undefined; cap: number },
): Promise<{ rows: T[]; capped: boolean }> {
  const goal = Math.min(total ?? cap, cap);
  const rows: T[] = [];
  while (rows.length < goal) {
    const from = rows.length;
    const to = Math.min(from + API_PAGE_SIZE, goal) - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length === 0 || (total == null && page.length <= to - from)) break;
  }
  return { rows, capped: total == null ? rows.length >= cap : rows.length < total };
}
