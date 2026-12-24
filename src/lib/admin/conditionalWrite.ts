// Zapis „na świeżym wierszu": odczyt, naniesienie zmian, UPDATE z warunkiem na
// `updated_at` (trigger zmienia go przy każdym zapisie). Jeśli ktoś zapisał w
// międzyczasie, UPDATE nie trafia w żaden wiersz i ponawiamy na nowszym stanie,
// więc dwa zapisy naraz się nie gubią. Zastępuje `upsert`, który zawsze wygrywał
// ostatni - także z wartościami sprzed cudzej zmiany.
import i18n from "@/lib/i18n";
import "@/lib/i18n-admin-settings-guard";

const MAX_ATTEMPTS = 5;
const UNIQUE_VIOLATION = "23505";
const INSUFFICIENT_PRIVILEGE = "42501";

type DbError = Error & { code?: string };
type Reply<T> = PromiseLike<{ data: T | null; error: DbError | null }>;

export interface FreshRowIo<Row extends { updated_at: string }, Next> {
  readonly read: () => Reply<Row>;
  /** Musi być czyste: przy ponowieniu dostaje nowszy wiersz. */
  readonly change: (row: Row | null) => Next;
  /** UPDATE z filtrem na `updated_at` i `.select(...)`, żeby było widać trafienie. */
  readonly update: (next: Next, updatedAt: string) => Reply<unknown[]>;
  readonly insert: (next: Next) => Reply<unknown[]>;
}

/**
 * Baza nie wpuściła zapisu (RLS) - zdanie dla człowieka zamiast tekstu
 * Postgresa. Kod zostaje, bo część ekranów dobiera po nim własny komunikat.
 */
export function settingsSaveDenied(): Error {
  return Object.assign(new Error(i18n.t("adminSettingsGuard.saveDenied")), {
    code: INSUFFICIENT_PRIVILEGE,
  });
}

export async function writeOnFreshRow<Row extends { updated_at: string }, Next>(
  io: FreshRowIo<Row, Next>,
): Promise<Next> {
  let rejectedStamp: string | null | undefined;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const { data: row, error: readError } = await io.read();
    if (readError) throw readError;

    const stamp = row?.updated_at ?? null;
    // Wiersz bez zmian po odrzuconej próbie: nikt nas nie wyprzedził, to RLS
    // odfiltrował UPDATE (PostgREST zwraca wtedy zero wierszy BEZ błędu).
    if (attempt > 0 && stamp === rejectedStamp) throw settingsSaveDenied();
    rejectedStamp = stamp;

    const next = io.change(row);
    const { data: written, error } = row
      ? await io.update(next, row.updated_at)
      : await io.insert(next);
    if (error) {
      // Wiersz powstał między odczytem a INSERT-em - następna próba go scali.
      if (!row && error.code === UNIQUE_VIOLATION) continue;
      throw error.code === INSUFFICIENT_PRIVILEGE ? settingsSaveDenied() : error;
    }
    if (written && written.length > 0) return next;
  }
  throw new Error(i18n.t("adminSettingsGuard.saveConflict"));
}
