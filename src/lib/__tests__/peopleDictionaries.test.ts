// Słowniki kontaktów, zapytań do ekspertów i przycisku „Napisz" mają te same
// klucze i te same zmienne w obu językach. Brak klucza po jednej stronie to
// polskie zdanie w angielskim oknie (albo sam klucz na ekranie).
import { describe, expect, it } from "vitest";
import { directMessageEn, directMessagePl } from "@/lib/i18n-direct-message";
import { expertRequestEn, expertRequestPl } from "@/lib/i18n-expert-request";
import { networkEn, networkPl } from "@/lib/i18n-network";

/** Klucz bez końcówki liczby mnogiej -> zmienne użyte w tekście. */
function shape(tree: object, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = `${prefix}${key.replace(/_(one|few|many|other)$/, "")}`;
    if (typeof value === "string") {
      const names = [...value.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
      out.set(path, names.join(","));
    } else {
      for (const [inner, names] of shape(value, `${path}.`)) out.set(inner, names);
    }
  }
  return out;
}

const sorted = (tree: object) =>
  Object.fromEntries([...shape(tree)].sort(([a], [b]) => a.localeCompare(b)));

describe("słowniki PL i EN mają ten sam kształt", () => {
  it.each([
    ["expertRequest", expertRequestPl, expertRequestEn],
    ["directMessage", directMessagePl, directMessageEn],
    ["network", networkPl, networkEn],
  ])("%s", (_name, polish, english) => {
    expect(sorted(english)).toEqual(sorted(polish));
  });
});
