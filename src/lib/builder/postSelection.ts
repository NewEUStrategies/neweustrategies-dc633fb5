// Dobór wpisów, którego nie da się zapisać jednym `ORDER BY`: kolejność
// ułożona ręcznie przez redakcję i losowanie. Wspólne dla list wpisów
// i listy z ocenami, żeby obie rozumiały te ustawienia tak samo.

/**
 * Ile identyfikatorów naraz bierze udział w losowaniu. To także domyślny
 * sufit wierszy PostgREST, więc większa strona i tak przyszłaby przycięta.
 */
export const RANDOM_POOL_SIZE = 1000;

type IdPage = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** `count` różnych elementów w losowej kolejności (Fisher-Yates). */
export function pickRandom<T>(items: readonly T[], count: number): T[] {
  const pool = [...items];
  const size = Math.min(Math.max(0, count), pool.length);
  for (let i = 0; i < size; i += 1) {
    const j = i + Math.floor(Math.random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, size);
}

async function readIds(page: IdPage): Promise<string[]> {
  const { data, error } = await page;
  if (error) throw error;
  return ((data ?? []) as Array<{ id: string }>).map((row) => row.id);
}

/**
 * Losowe identyfikatory z CAŁEJ puli pasujących wpisów, najwyżej dwoma
 * zapytaniami o stałym koszcie. Tasowanie samej pierwszej strony wyników
 * pokazywało w kółko te same, najnowsze wpisy.
 *
 * `readPage` oddaje identyfikatory rosnąco po `id`, od podanego progu.
 * Identyfikatory są losowymi UUID, więc w serwisie większym niż jedna strona
 * losowy próg wskazuje losowy wycinek całego archiwum, a nie okres.
 */
export async function randomPostIds(
  readPage: (fromId: string | null) => IdPage,
  count: number,
): Promise<string[]> {
  const first = await readIds(readPage(null));
  if (first.length < RANDOM_POOL_SIZE) return pickRandom(first, count);
  const slice = await readIds(readPage(crypto.randomUUID()));
  const pool = slice.length >= count ? slice : Array.from(new Set([...slice, ...first]));
  return pickRandom(pool, count);
}

/**
 * Wiersze w kolejności listy identyfikatorów (ranking popularności, wybór
 * redakcji, wynik losowania), przycięte do okna widgetu. Baza oddaje `.in(...)`
 * w dowolnej kolejności. Wiersze spoza listy idą na koniec.
 */
export function inIdOrder<T extends { id: string }>(
  rows: readonly T[],
  ids: readonly string[],
  offset = 0,
  limit = Number.MAX_SAFE_INTEGER,
): T[] {
  const order = new Map(ids.map((id, i) => [id, i] as const));
  const position = (row: T) => order.get(row.id) ?? Number.MAX_SAFE_INTEGER;
  const start = Math.max(0, offset);
  return [...rows]
    .sort((a, b) => position(a) - position(b))
    .slice(start, start + Math.max(0, limit));
}
