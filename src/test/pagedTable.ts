// Atrapa tabeli z SUFITEM WIERSZY PostgREST: wykonuje zapisany łańcuch na
// wierszach z testu i oddaje najwyżej `maxRows`, bez względu na `.limit()`.
//
// PO CO. Atrapa, która oddaje całą tablicę, nie odróżnia kodu czytającego
// wszystko od kodu, który w produkcji dostaje pierwsze 1000 wierszy. Filtr
// `or(...)` czyta port gramatyki PostgREST, więc zgubiona ucieczka `_` daje
// fałszywe trafienie jak w bazie. Ogniwo spoza listy RZUCA.
import { decodeOrParam, filterMatches } from "@/test/supabase/postgrestGrammar";
import type { RecordedChain, SupabaseResult } from "@/test/supabaseChain";

type Row = Readonly<Record<string, unknown>>;

/** Porównanie jak w bazie dla tekstów, uuid i dat ISO; NULL nie pasuje. */
const compare: Record<string, (a: string, b: string) => boolean> = {
  eq: (a, b) => a === b,
  gt: (a, b) => a > b,
  gte: (a, b) => a >= b,
  lt: (a, b) => a < b,
  lte: (a, b) => a <= b,
};

export function pagedTableResult(
  chain: RecordedChain,
  table: readonly Row[],
  maxRows = 1000,
): SupabaseResult {
  let rows = [...table];
  const orders: Array<{ column: string; sign: number }> = [];
  let window: readonly [number, number] = [0, maxRows - 1];
  let head = false;
  let counted = false;
  for (const { method, args } of chain.calls) {
    const matches = compare[method];
    if (matches) {
      const [column, value] = args as [string, unknown];
      rows = rows.filter((r) => r[column] != null && matches(String(r[column]), String(value)));
    } else if (method === "or") {
      const leaves = decodeOrParam(`(${String(args[0])})`);
      rows = rows.filter((r) => leaves.some((leaf) => filterMatches(leaf, r)));
    } else if (method === "order") {
      const [column, options] = args as [string, { ascending: boolean }];
      orders.push({ column, sign: options.ascending ? 1 : -1 });
    } else if (method === "range") {
      window = args as [number, number];
    } else if (method === "limit") {
      window = [0, Number(args[0]) - 1];
    } else if (method === "select") {
      const options = args[1] as { count?: string; head?: boolean } | undefined;
      head = options?.head === true;
      counted = options?.count === "exact";
    } else {
      throw new Error(`atrapa stronicowanej tabeli: nieobsługiwane ogniwo ${method}`);
    }
  }
  rows.sort((a, b) => {
    for (const { column, sign } of orders) {
      const [x, y] = [String(a[column]), String(b[column])];
      if (x !== y) return x < y ? -sign : sign;
    }
    return 0;
  });
  const [from, to] = window;
  return {
    data: head ? null : rows.slice(from, Math.min(to + 1, from + maxRows)),
    error: null,
    count: counted ? rows.length : null,
  };
}
