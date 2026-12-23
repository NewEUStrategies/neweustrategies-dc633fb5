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
