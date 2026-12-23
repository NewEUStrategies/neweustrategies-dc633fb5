// Wartość pola schematu: odczyt starych kluczy i przełączniki.
//
// Przełącznikiem jest pole `bool` oraz lista dwóch odpowiedzi „tak"/„nie". Panel
// rysuje oba tak samo (jak CMS Gutenberg): jedno kliknięcie zamiast dwóch i stan
// widoczny bez czytania. Zapis się nie zmienia - do treści trafiają te same
// wartości opcji („on", „1", „true"), więc stare strony nie wymagają migracji.
import { asBool, asNum } from "@/lib/content-model/contentValue";
import type { Json } from "@/lib/content-model/json";
import type { SchemaField } from "./schemas";
import { shownOption } from "./shownOption";

const isEmpty = (value: unknown): boolean => value === undefined || value === null || value === "";

/**
 * Wartość ustawienia; gdy klucz jest pusty - z klucza HISTORYCZNEGO.
 *
 * Bez tego zmiana nazwy klucza kosztowałaby cudzą treść: renderer rozumie stary
 * klucz, a panel pokazywałby puste pole nad działającym ustawieniem. Zapisujemy
 * tylko klucz kanoniczny, więc treść migruje przy pierwszej zmianie pola.
 *
 * `lang` podaje się dla pól `_pl` / `_en`.
 */
export function storedValue(
  field: Pick<SchemaField, "key" | "legacyKeys">,
  content: Record<string, unknown>,
  lang?: "pl" | "en",
): unknown {
  const suffix = lang ? `_${lang}` : "";
  const own = content[`${field.key}${suffix}`];
  if (!isEmpty(own)) return own;
  const legacy = (field.legacyKeys ?? []).map((key) => content[`${key}${suffix}`]);
  return legacy.find((value) => !isEmpty(value)) ?? own;
}

/** Stare klucze, z których wyczyszczone pole `key` dalej brałoby wartość. */
export function oldValueKeys(
  field: Pick<SchemaField, "key" | "legacyKeys">,
  content: Record<string, unknown>,
  key: string,
): string[] {
  const suffix = key.slice(field.key.length);
  return (field.legacyKeys ?? [])
    .map((legacy) => `${legacy}${suffix}`)
    .filter((legacy) => !isEmpty(content[legacy]));
}

/** Pole z domyślną wartością i kolorem policzonymi z reszty ustawień. */
export const withInherited = (field: SchemaField, content: Record<string, unknown>): SchemaField =>
  field.inherited ? { ...field, ...field.inherited(content) } : field;

/** Zapisana liczba w jednostce pola; `null` = brak albo zapis nie do odczytania. */
export function fieldNumber(field: SchemaField, stored: unknown): number | null {
  if (field.readNumber) return field.readNumber(stored);
  if (field.unit === "px") {
    const [, size, unit] = /^(\d*\.?\d+)\s*(px|rem)?$/i.exec(String(stored ?? "").trim()) ?? [];
    if (!size) return null;
    return Number(size) * (unit?.toLowerCase() === "rem" ? 16 : 1);
  }
  const value = asNum(stored, Number.NaN);
  if (Number.isNaN(value)) return null;
  // Ułamek ujemny to dawny zapis „nie ustawiono”.
  if (field.unit === "%") return value < 0 ? null : Math.round(Math.min(1, value) * 100);
  return value;
}

/** Liczba z pola w postaci, w jakiej trzyma ją widget. */
export function storedNumber(field: SchemaField, value: number | undefined): Json {
  if (field.unit === "px") return value === undefined ? "" : `${value}px`;
  if (value === undefined) return null;
  return field.unit === "%" ? value / 100 : value;
}

const YES: ReadonlySet<string> = new Set([
  "tak",
  "pokaż",
  "włączone",
  "włączona",
  "włączony",
  "widoczne",
]);
const NO: ReadonlySet<string> = new Set([
  "nie",
  "ukryj",
  "wyłączone",
  "wyłączona",
  "wyłączony",
  "ukryte",
]);

function yesNoOption(options: SchemaField["options"]): { yes: string; no: string } | null {
  if (options?.length !== 2) return null;
  const valueOf = (words: ReadonlySet<string>) =>
    options.find((option) => words.has((option.label ?? "").toLowerCase()))?.value;
  const yes = valueOf(YES);
  const no = valueOf(NO);
  return yes === undefined || no === undefined ? null : { yes, no };
}

export interface FieldSwitch {
  isOn: (stored: unknown) => boolean;
  /** Wartość do zapisu, w tej postaci, w jakiej trzyma ją ten widget. */
  valueOf: (on: boolean) => string | boolean;
}

/** Pole jako przełącznik; `null`, gdy pyta o coś innego niż „tak czy nie". */
export function fieldSwitch(field: SchemaField): FieldSwitch | null {
  if (field.type === "bool") {
    return { isOn: (stored) => asBool(stored, field.default === true), valueOf: (on) => on };
  }
  const answers = field.type === "select" ? yesNoOption(field.options) : null;
  return (
    answers && {
      isOn: (stored) => shownOption(field, stored) === answers.yes,
      valueOf: (on) => (on ? answers.yes : answers.no),
    }
  );
}
