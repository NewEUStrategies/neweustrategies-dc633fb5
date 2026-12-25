/**
 * Uwaga pod polem opcji, liczona z treści elementu - wspólna dla schematów
 * widgetów i pól bloków. Niczego nie blokuje: mówi, że dane są przykładem albo
 * że ustawienie przy tych danych nie działa tak, jak wygląda.
 */
export interface FieldNote {
  /** Pełny klucz słownika. */
  key: string;
  values?: Record<string, string | number>;
  /** `info` = objaśnienie; bez tego uwaga jest ostrzeżeniem. */
  tone?: "info";
}
