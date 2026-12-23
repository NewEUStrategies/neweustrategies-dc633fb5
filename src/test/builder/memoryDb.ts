// Baza w pamięci, która naprawdę FILTRUJE, sortuje i stronicuje.
//
// Atrapa oddająca stałe wiersze nie rozróżni „pierwsze trzy wpisy” od
// „trzech wylosowanych” ani listy z filtrem kosza od listy bez niego - a testy
// widgetów z wpisami pytają właśnie o to, KTÓRE wpisy i w jakiej kolejności
// zobaczy czytelnik. Obsługuje tylko ten podzbiór PostgREST-a, z którego
// korzystają zapytania widgetów (z osadzeniami taksonomii `alias:tabela!inner()`).
type Row = Record<string, unknown>;
type Op = [method: string, ...args: unknown[]];

export interface MemoryCall {
  table: string;
  select: string;
  ops: Op[];
}

export const memoryDb = {
  tables: {} as Record<string, Row[]>,
  rpc: {} as Record<string, unknown>,
  failing: new Set<string>(),
  calls: [] as MemoryCall[],
  reset() {
    this.tables = {};
    this.rpc = {};
    this.failing = new Set();
    this.calls = [];
  },
};

const text = (value: unknown): string => String(value ?? "");
const compare = (a: unknown, b: unknown): number => text(a).localeCompare(text(b), "pl");

function applyOp(rows: Row[], [method, key, value, list]: Op): Row[] {
  const at = (row: Row) => row[text(key)];
  switch (method) {
    case "eq":
      return rows.filter((row) => at(row) === value);
    case "in":
      return rows.filter((row) => (value as unknown[]).includes(at(row)));
    case "is":
      return rows.filter((row) => (at(row) ?? null) === value);
    case "not": {
      if (value === "is") return rows.filter((row) => (at(row) ?? null) !== null);
      const excluded = text(list)
        .replace(/^\(|\)$/g, "")
        .split(",");
      return rows.filter((row) => !excluded.includes(text(at(row))));
    }
    case "gte":
      return rows.filter((row) => text(at(row)) >= text(value));
    case "lte":
      return rows.filter((row) => text(at(row)) <= text(value));
    default:
      return rows;
  }
}

function applyEmbeds(rows: Row[], call: MemoryCall): Row[] {
  let out = rows;
  for (const [, alias, table, inner] of call.select.matchAll(/(\w+):(\w+)(!inner)?\(\)/g)) {
    const filter = call.ops.find(([m, key]) => m === "in" && text(key).startsWith(`${alias}.`));
    const column = text(filter?.[1]).split(".")[1] ?? "";
    const terms = (filter?.[2] ?? []) as unknown[];
    const tagged = new Set(
      (memoryDb.tables[table] ?? [])
        .filter((row) => terms.includes(row[column]))
        .map((row) => row.post_id),
    );
    out = out.filter((row) => tagged.has(row.id) === Boolean(inner));
  }
  return out;
}

function run(call: MemoryCall, head: boolean) {
  if (memoryDb.failing.has(call.table)) {
    return { data: null, error: { message: `odmowa: ${call.table}` }, count: null };
  }
  const own = call.ops.filter(([, key]) => !/^tx_|\./.test(text(key)));
  let rows = own.reduce(applyOp, applyEmbeds(memoryDb.tables[call.table] ?? [], call));
  const orders = own.filter(([method]) => method === "order");
  rows = [...rows].sort((a, b) => {
    for (const [, key, options] of orders) {
      const result = compare(a[text(key)], b[text(key)]);
      if (result)
        return (options as { ascending?: boolean })?.ascending === false ? -result : result;
    }
    return 0;
  });
  const count = rows.length;
  for (const [method, from, to] of own) {
    if (method === "range") rows = rows.slice(Number(from), Number(to) + 1);
    if (method === "limit") rows = rows.slice(0, Number(from));
  }
  return { data: head ? null : rows.map((row) => ({ ...row })), error: null, count };
}

const CHAIN = ["eq", "in", "is", "not", "gte", "lte", "order", "range", "limit", "or", "neq"];

function from(table: string) {
  const call: MemoryCall = { table, select: "", ops: [] };
  memoryDb.calls.push(call);
  let head = false;
  const builder: Record<string, unknown> = {
    select: (columns = "*", options?: { head?: boolean }) => {
      call.select = columns;
      head = options?.head === true;
      return builder;
    },
    maybeSingle: async () => {
      const { data, error } = run(call, false);
      return { data: data?.[0] ?? null, error };
    },
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve()
        .then(() => run(call, head))
        .then(resolve, reject),
  };
  for (const method of CHAIN) {
    builder[method] = (...args: unknown[]) => {
      call.ops.push([method, ...args]);
      return builder;
    };
  }
  return builder;
}

export const memorySupabase = {
  from,
  rpc: async (name: string) => ({ data: memoryDb.rpc[name] ?? [], error: null }),
};

/** Opublikowane wpisy `p1..pN`, od najnowszego. */
export function memoryPosts(count: number, extra: (i: number) => Row = () => ({})): Row[] {
  return Array.from({ length: count }, (_, k) => {
    const i = k + 1;
    return {
      id: `p${i}`,
      slug: `wpis-${i}`,
      title_pl: `Wpis ${i}`,
      title_en: `Post ${i}`,
      excerpt_pl: `Zajawka ${i}`,
      excerpt_en: `Excerpt ${i}`,
      cover_image_url: `https://example.org/${i}.jpg`,
      published_at: new Date(Date.UTC(2026, 5, 28) - i * 86_400_000).toISOString(),
      post_format: "standard",
      author_id: null,
      status: "published",
      deleted_at: null,
      ...extra(i),
    };
  });
}
