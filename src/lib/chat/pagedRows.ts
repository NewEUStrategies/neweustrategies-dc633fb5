/** Baza oddaje najwyżej tyle wierszy na jedno zapytanie. */
export const ROW_PAGE = 1000;

/**
 * Czyta kolejne strony, aż któraś wróci niepełna albo skończy się `maxPages`.
 * Zapytanie musi mieć stały porządek, inaczej strony się pokryją.
 */
export async function pagedRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  maxPages = Number.POSITIVE_INFINITY,
): Promise<T[]> {
  const rows: T[] = [];
  for (let index = 0; index < maxPages; index += 1) {
    const { data, error } = await page(index * ROW_PAGE, (index + 1) * ROW_PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < ROW_PAGE) break;
  }
  return rows;
}
