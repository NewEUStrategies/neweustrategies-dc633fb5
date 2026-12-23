// Adres wpisany przez redaktora -> adres, który działa na stronie.
//
// „example.org" bez schematu przeglądarka czyta jako podstronę serwisu, więc
// link prowadził donikąd, a pola z filtrem schematu gubiły go bez komunikatu.
// Ścieżki (`/kontakt`), kotwice (`#mapa`) i pełne adresy zostają bez zmian.

import { displayText } from "@/lib/content-model/displayText";
import { safeUrl } from "@/lib/sanitizePure";

const EMAIL = /^[^\s@/:?#]+@[^\s@/]+\.[^\s@/]+$/;
const DOMAIN = /^(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#]|$)/u;

export function linkAddress(typed: string): string {
  const value = typed.trim();
  if (EMAIL.test(value)) return `mailto:${value}`;
  if (value.startsWith("//")) return `https:${value}`;
  if (DOMAIN.test(value)) return `https://${value}`;
  return value;
}

/** Adres z zapisanej treści gotowy do `href`; pusty, gdy brak albo schemat jest niedozwolony. */
export function linkHref(value: unknown): string {
  return safeUrl(linkAddress(displayText(value)), "");
}

/**
 * Adres, pod który naprawdę da się przejść. Samo „#" to domyślna wartość
 * nowych widgetów: link z nim skacze na górę strony, więc liczy się jak brak.
 */
export function realHref(value: unknown): string {
  const href = linkHref(value);
  return href === "#" ? "" : href;
}
