// Tabela `site_settings` w pamięci - odpowiedź dla `supabaseFromStub`.
//
// Zapis ustawień jest WARUNKOWY (`src/lib/admin/siteSettingWrite.ts`): UPDATE z
// filtrem na `updated_at`, INSERT gdy wiersza nie ma. Atrapa odpowiada jak
// PostgREST: UPDATE, który nie trafił w znacznik albo został odfiltrowany przez
// RLS, oddaje pustą listę BEZ błędu, a zajęty klucz przy INSERT - 23505.
import { fail, ok, type RecordedChain, type SupabaseResult } from "@/test/supabaseChain";

export interface SettingsWrite {
  readonly key: string;
  readonly value: Record<string, unknown>;
  readonly kind: "insert" | "update";
}

export interface SiteSettingsTable {
  /** Responder dla `setResponse("site_settings", table.respond)`. */
  readonly respond: (chain: RecordedChain) => SupabaseResult;
  /** Wiersze, które baza przyjęła, w kolejności zapisu. */
  readonly writes: SettingsWrite[];
  /** Bieżąca wartość wiersza (`undefined`, gdy go nie ma). */
  value(key: string): unknown;
  /** Zapis „z boku": inny ekran, druga karta, inny administrator. */
  put(key: string, value: unknown): void;
  /** Odczyty kończą się tym błędem; `null` przywraca działanie. */
  readError: string | null;
  /** Zapisy kończą się tym błędem; `null` przywraca działanie. */
  writeError: string | null;
  /** RLS odrzuca zapis: UPDATE trafia w zero wierszy, INSERT daje 42501. */
  denied: boolean;
  /** Wołane tuż przed przyjęciem zapisu - miejsce na wyścig. */
  beforeWrite: (() => void) | null;
}

const filterValue = (chain: RecordedChain, column: string): unknown =>
  chain.calls.find((call) => call.method === "eq" && call.args[0] === column)?.args[1];

export function siteSettingsTable(initial: Record<string, unknown> = {}): SiteSettingsTable {
  const rows = new Map<string, { value: unknown; updated_at: string }>();
  let clock = 0;
  const put = (key: string, value: unknown): void => {
    clock += 1;
    rows.set(key, { value, updated_at: `2026-01-15T10:00:00.${String(clock).padStart(6, "0")}` });
  };
  for (const [key, value] of Object.entries(initial)) put(key, value);

  const table: SiteSettingsTable = {
    writes: [],
    value: (key) => rows.get(key)?.value,
    put,
    readError: null,
    writeError: null,
    denied: false,
    beforeWrite: null,
    respond: (chain) => {
      const update = chain.argsOf("update")?.[0] as { value: unknown } | undefined;
      const insert = chain.argsOf("insert")?.[0] as { key: string; value: unknown } | undefined;

      if (!update && !insert) {
        if (table.readError !== null) return fail(table.readError);
        const key = filterValue(chain, "key");
        if (typeof key === "string") return ok(rows.get(key) ?? null);
        return ok([...rows].map(([rowKey, row]) => ({ key: rowKey, value: row.value })));
      }

      const race = table.beforeWrite;
      table.beforeWrite = null;
      race?.();
      if (table.writeError !== null) return fail(table.writeError);

      const key = insert ? insert.key : String(filterValue(chain, "key"));
      const current = rows.get(key);
      if (insert) {
        if (table.denied) return fail("new row violates row-level security policy", "42501");
        if (current) return fail("duplicate key value violates unique constraint", "23505");
      } else if (table.denied || current?.updated_at !== filterValue(chain, "updated_at")) {
        return ok([]);
      }
      const value = (insert ?? update)?.value;
      put(key, value);
      table.writes.push({
        key,
        value: value as Record<string, unknown>,
        kind: insert ? "insert" : "update",
      });
      return ok([{ key }]);
    },
  };
  return table;
}
