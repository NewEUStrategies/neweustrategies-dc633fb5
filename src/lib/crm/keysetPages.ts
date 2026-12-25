// Pełny odczyt listy przez PostgREST, strona po stronie po kluczu.
//
// PostgREST oddaje najwyżej 1000 wierszy na zapytanie, także przy większym
// `.limit()` - bez błędu i bez śladu w odpowiedzi. Stronicowanie idzie po
// UNIKALNYM kluczu („większe niż ostatni"), a nie po przesunięciu: dopisany
// albo usunięty w trakcie wiersz nie przesuwa wtedy kolejnych stron, więc nic
// nie ginie i nic nie wraca drugi raz.

/** Sufit wierszy jednej odpowiedzi PostgREST (`max-rows` projektu). */
export const POSTGREST_MAX_ROWS = 1000;

export interface KeysetPage<T> {
  readonly data: T[] | null;
  readonly error: { readonly message: string } | null;
}

/**
 * Czyta wszystkie strony. `fetchPage` dostaje klucz ostatniego wiersza
 * (`null` = pierwsza strona) i MUSI sortować rosnąco po tym kluczu. Błąd
 * którejkolwiek strony jest rzucany - częściowa lista nie udaje pełnej.
 */
export async function readAllByKey<T>(
  keyOf: (row: T) => string,
  fetchPage: (after: string | null, limit: number) => PromiseLike<KeysetPage<T>>,
): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  for (;;) {
    const page: KeysetPage<T> = await fetchPage(after, POSTGREST_MAX_ROWS);
    if (page.error) throw new Error(page.error.message);
    const data: T[] = page.data ?? [];
    rows.push(...data);
    if (data.length < POSTGREST_MAX_ROWS) return rows;
    const next = keyOf(data[data.length - 1]!);
    // Strona, która nie posuwa klucza, zapętliłaby odczyt.
    if (next === after) throw new Error("keyset_page_not_advancing");
    after = next;
  }
}
