/** Szkic różni się od wiersza z bazy - wtedy „Zapisz" jest głównym przyciskiem karty. */
export function draftChanged<T extends object>(draft: T, saved: T): boolean {
  return (Object.keys(saved) as (keyof T)[]).some((key) => draft[key] !== saved[key]);
}
