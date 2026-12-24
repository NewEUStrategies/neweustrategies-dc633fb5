// Scalanie edycji formularza ze ŚWIEŻYM stanem z bazy (trójstronne: baza,
// migawka, z której wystartował formularz, i to, co w nim teraz stoi).
//
// Ekrany ustawień współdzielą wiersze jsonb: `seo` zapisuje pięć ekranów,
// `theme_options` trzy. Zapis całego szkicu przywracał więc wartości sprzed
// zmian zrobionych w międzyczasie na innym ekranie albo w drugiej karcie.

/** Obiekt jsonb o nieznanym jeszcze kształcie. */
export type SettingsObject = Record<string, unknown>;

export const isPlainObject = (value: unknown): value is SettingsObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const UNSAFE_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/** Równość wartości JSON; kolejność kluczy i jawne `undefined` nie mają znaczenia. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => sameJson(item, b[index]));
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((key) => sameJson(a[key], b[key]));
}

export interface MergeEditsOptions {
  /**
   * Klucz usunięty w formularzu znika też z wyniku. Tylko dla ekranów, których
   * szkic niesie CAŁY wiersz: ekran z wąskim szkicem kasowałby w ten sposób
   * gałęzie, których w ogóle nie pokazuje.
   */
  readonly dropMissing?: boolean;
}

/**
 * `fresh` z naniesionymi zmianami `base` -> `next`. Pole nietknięte w
 * formularzu zostaje takie, jakie jest w `fresh`; obiekty scalają się
 * rekurencyjnie, tablice i wartości proste wchodzą w całości.
 */
export function mergeEdits(
  fresh: unknown,
  base: unknown,
  next: unknown,
  options: MergeEditsOptions = {},
): unknown {
  if (!isPlainObject(next) || !isPlainObject(fresh)) return sameJson(base, next) ? fresh : next;

  const before = isPlainObject(base) ? base : {};
  const out: SettingsObject = { ...fresh };
  for (const [key, value] of Object.entries(next)) {
    if (UNSAFE_KEYS.has(key) || value === undefined) continue;
    if (key in fresh) out[key] = mergeEdits(fresh[key], before[key], value, options);
    // Klucza nie ma w bazie: wpisujemy to, co pokazuje formularz. Wyjątek to
    // szkic całego wiersza - tam brak znaczy, że ktoś inny ten klucz usunął.
    else if (!options.dropMissing || !sameJson(before[key], value)) out[key] = value;
  }
  if (options.dropMissing) {
    for (const key of Object.keys(before)) {
      if (before[key] !== undefined && next[key] === undefined) delete out[key];
    }
  }
  return out;
}
