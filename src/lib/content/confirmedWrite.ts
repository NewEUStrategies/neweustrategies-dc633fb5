// Zapis z przeglądarki POTWIERDZONY wierszem.
//
// PostgREST zwraca zero wierszy z `error = null`, gdy RLS odfiltruje cel
// (cudzy odcinek, rola bez prawa, wiersz już usunięty). Sam brak błędu nie
// oznacza więc zapisu - bez tej kontroli panel pokazywał „Zapisano" albo
// „Usunięto" przy nietkniętej bazie. Wołający dokłada `.select("id")`.
import i18n from "@/lib/i18n";
import { ensureI18n } from "@/lib/i18n-admin-content-access";

/** Wynik zapisu z `.select(...)`: zmienione wiersze albo błąd bazy. */
export interface ConfirmedWriteResult {
  readonly data: readonly unknown[] | null;
  readonly error: { readonly message: string; readonly code?: string } | null;
}

export function writeRejectedMessage(): string {
  ensureI18n();
  return i18n.t("adminContentAccess.writeRejected");
}

/**
 * Rzuca błąd bazy albo - przy zerze wierszy - zdanie o braku uprawnień.
 * Jawna odmowa RLS (42501) to ta sama sytuacja, więc dostaje to samo zdanie
 * zamiast angielskiego „new row violates row-level security policy".
 */
export function assertWritten(result: ConfirmedWriteResult): void {
  const { data, error } = result;
  if (error && error.code !== "42501") throw error;
  if (error || !data?.length) throw new Error(writeRejectedMessage(), { cause: error });
}
