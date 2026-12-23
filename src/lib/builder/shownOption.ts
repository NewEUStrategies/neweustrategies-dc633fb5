// Opcja, którą lista wyboru pokazuje dla zapisanej wartości.
//
// Opcje schematu są napisami, a treść trzyma tę samą odpowiedź także jako
// `true`, `3` albo wcale - lista świeciła wtedy pustką nad działającym
// ustawieniem.
import type { SchemaField } from "./schemas";

const YES = ["1", "on", "true"];
const NO = ["0", "off", "false"];

export function shownOption(
  field: Pick<SchemaField, "options" | "default">,
  stored: unknown,
): string {
  const isOption = (value: string) => field.options?.some((o) => o.value === value) ?? false;
  /** Ten sam wybór zapisany inaczej niż w opcjach (`true` zamiast „1"). */
  const match = (value: unknown): string | undefined => {
    if (!["string", "number", "boolean"].includes(typeof value)) return undefined;
    const text = String(value);
    if (isOption(text)) return text;
    return [YES, NO].find((spellings) => spellings.includes(text))?.find(isOption);
  };
  return match(stored) ?? match(field.default) ?? "";
}
