import { formatDateOnly, formatDateShort } from "@/lib/i18n/format";

/**
 * Dzień wpisany w pozycji listy jako `RRRR-MM-DD`, albo "" gdy to nie data.
 *
 * Pole było kiedyś zwykłym tekstem, więc stare strony niosą też polski zapis
 * `DD.MM.RRRR`. `new Date("01.02.2026")` czyta go po amerykańsku (2 stycznia),
 * a `new Date("15.01.2026")` nie czyta wcale.
 */
export function itemDay(value: string): string {
  const text = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(text);
  const polish = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s*r\.?)?$/.exec(text);
  const [year, month, day] = iso
    ? [iso[1], iso[2], iso[3]]
    : polish
      ? [polish[3], polish[2].padStart(2, "0"), polish[1].padStart(2, "0")]
      : ["", "", ""];
  if (!year) return "";
  const key = `${year}-${month}-${day}`;
  const parsed = new Date(`${key}T00:00:00Z`);
  // `Date` przesuwa nieistniejące dni (31.02 -> 3.03), stąd porównanie zwrotne.
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(key) ? key : "";
}

/**
 * Data pozycji listy dla czytelnika; "" gdy nie da się jej odczytać. Chwila
 * (data publikacji wpisu) liczy się w strefie serwisu, sam dzień - bez strefy,
 * więc serwer i przeglądarka piszą to samo.
 */
export function formatItemDate(value: string | undefined, lang: string): string {
  if (!value) return "";
  const day = itemDay(value);
  if (!day) return "";
  return /T\d{2}:/.test(value)
    ? formatDateShort(value, lang)
    : formatDateOnly(day, lang, { year: "numeric", month: "numeric", day: "numeric" });
}
