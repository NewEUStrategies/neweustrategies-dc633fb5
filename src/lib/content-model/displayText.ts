/**
 * Wartość z zapisanej treści jako napis dla czytelnika i pól panelu. Obiekt
 * i lista (treść z importu, zapis per język po migracji) dają PUSTKĘ: `String()`
 * publikował je jako „[object Object]".
 */
export function displayText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  return typeof value === "boolean" ? String(value) : "";
}

/**
 * Czy wpis listy (opinia, plan, etap…) niesie cokolwiek do pokazania. Przełącznik
 * i zero to ustawienie, nie treść - pusta karta nie trafia przez nie na stronę.
 */
export function hasContent(item: object): boolean {
  return Object.values(item).some((value: unknown) => {
    if (typeof value === "string") return value.trim() !== "";
    return typeof value === "number" ? value !== 0 : Array.isArray(value) && value.length > 0;
  });
}
