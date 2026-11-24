// Pamięć karty okna akceptacji regulaminu i belki o zmianie: wersje odłożone
// przyciskiem „Przypomnij później”, belki zamknięte w tej karcie i belki już
// pokazane (żeby nie znikały w trakcie wizyty, gdy serwer zapisze
// wyświetlenie). Celowo BEZ zapisu na urządzeniu - okno wraca po
// przeładowaniu strony albo w nowej karcie, a rejestr cookies się nie zmienia.
export const snoozedVersions = new Set<string>();
export const dismissedNotices = new Set<string>();
export const shownNotices = new Set<string>();

/** Test-only: wyczyszczenie pamięci karty między przypadkami. */
export function __resetLegalTermsGateMemory(): void {
  snoozedVersions.clear();
  dismissedNotices.clear();
  shownNotices.clear();
}
