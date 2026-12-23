// Adres wpisany przez redaktora -> adres, który działa na stronie.
//
// Pełne adresy, ścieżki (`/kontakt`), kotwice (`#mapa`) i parametry (`?rok=2026`)
// zostają bez zmian. Adresy profili i stron spoza serwisu domyka samo
// `completeAddress`: tam „nazwa" to niepełny wpis, a nie podstrona.

import { displayText } from "@/lib/content-model/displayText";
import { completeAddress, safeUrl } from "@/lib/sanitizePure";

/** „kontakt", „o-nas/zespol", „../raport.pdf": ścieżka bez ukośnika na początku. */
const SITE_PATH = /^(?:\.{1,2}\/)*([\p{L}\p{N}_-][^\s:@"'<>/?#]*(?:[/?#]\S*)?)$/u;

/**
 * Przeglądarka liczy „kontakt" od bieżącej strony, więc ten sam link działał na
 * stronie głównej, a z artykułu prowadził do `/wpisy/kontakt`.
 */
export function linkAddress(typed: string): string {
  return completeAddress(typed).replace(SITE_PATH, "/$1");
}

/** Adres profilu albo strony spoza serwisu; pusty, gdy brak albo schemat jest niedozwolony. */
export function externalHref(value: unknown): string {
  return safeUrl(displayText(value), "");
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
