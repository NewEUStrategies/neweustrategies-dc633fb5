// Wartość pola schematu: odczyt starych kluczy i przełączniki.
//
// Przełącznikiem jest pole `bool` oraz lista dwóch odpowiedzi „tak"/„nie". Panel
// rysuje oba tak samo (jak CMS Gutenberg): jedno kliknięcie zamiast dwóch i stan
// widoczny bez czytania. Zapis się nie zmienia - do treści trafiają te same
// wartości opcji („on", „1", „true"), więc stare strony nie wymagają migracji.
import { asBool } from "@/lib/content-model/contentValue";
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
