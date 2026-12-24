/**
 * Siatka cennika w obu edytorach: tyle kolumn, ile planów, bez pustego miejsca z boku i bez
 * karty zostawionej samej w wierszu. Klasy stoją w całości, bo Tailwind szuka ich w źródle.
 */
export function planGridClass(plans: number): string {
  if (plans < 2) return "grid gap-4";
  if (plans === 2) return "grid gap-4 md:grid-cols-2";
  return plans % 4 ? "grid gap-4 md:grid-cols-3" : "grid gap-4 md:grid-cols-2 lg:grid-cols-4";
}
