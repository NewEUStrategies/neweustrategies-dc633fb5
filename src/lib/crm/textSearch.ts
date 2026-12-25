// Fraza z pola wyszukiwania -> filtry PostgREST, jedna reguła dla list CRM.
//
// Fraza jest dzielona na słowa i KAŻDE słowo musi pasować do którejkolwiek
// kolumny: „Anna Kowalska" to imię w jednej i nazwisko w drugiej, więc szukanie
// całej frazy w każdej kolumnie z osobna nie dawało nic. Znaki `%`, `_` i `\`
// są poprzedzane ucieczką, a nie usuwane - podkreślnik w adresie jest częścią
// adresu, nie wieloznacznikiem.
import { postgrestQuoted } from "@/lib/supabase/postgrestFilterValue";

/**
 * Wzorce `ILIKE` („zawiera") dla kolejnych słów frazy, bez powtórek. Gwiazdka
 * dostaje `_`: PostgREST zamienia `*` na `%` bez wyjątków, więc dosłownie nie da
 * się jej wyrazić, a „jeden dowolny znak" jest najbliżej tego, co wpisano.
 */
export function searchWordPatterns(phrase: string): string[] {
  const words = phrase.toLowerCase().split(/\s+/).filter(Boolean);
  return [...new Set(words)].map(
    (word) => `%${word.replace(/[\\%_]/g, (ch) => `\\${ch}`).replace(/\*/g, "_")}%`,
  );
}

/**
 * Filtry `.or(...)` dla frazy: jeden na słowo (kolejne `.or()` łączą się przez
 * „i"), w środku kolumny połączone przez „lub". Wzorce są cytowane, więc
 * przecinek czy nawias z frazy nie dopisze własnego warunku.
 */
export function searchOrFilters(phrase: string, columns: readonly string[]): string[] {
  return searchWordPatterns(phrase).map((pattern) =>
    columns.map((column) => `${column}.ilike.${postgrestQuoted(pattern)}`).join(","),
  );
}
