// Podpowiedź z adresu dla formularza nowego wątku klubowego.
//
// Adres jest wejściem użytkownika: ktoś go skopiuje, utnie albo zmieni ręcznie.
// Dowodzimy, że błędna wartość ZNIKA, a nie psuje formularza, i że kotwica jest
// parą - połowa kotwicy skończyłaby się odmową bazy dopiero po napisaniu tekstu.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CLUB_ANCHOR_TYPES,
  THREAD_PREFILL_TITLE_MAX,
  parseThreadPrefill,
  threadPrefillTitle,
} from "../anchorTypes";
import { CLUB_THREAD_TITLE_MAX } from "../newThreadForm";
import { CLUB_ANCHOR_TYPES as FROM_TYPES } from "../types";

const ID = "3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

describe("parseThreadPrefill", () => {
  it.each(CLUB_ANCHOR_TYPES)("przepuszcza kotwicę rodzaju %s", (anchorType) => {
    expect(parseThreadPrefill({ anchorType, anchorId: ID })).toEqual({ anchorType, anchorId: ID });
  });

  it("przepuszcza identyfikator pisany wielkimi literami", () => {
    expect(parseThreadPrefill({ anchorType: "post", anchorId: ID.toUpperCase() }).anchorId).toBe(
      ID.toUpperCase(),
    );
  });

  it.each([
    ["nieznany rodzaj", { anchorType: "page", anchorId: ID }],
    ["rodzaj złego typu", { anchorType: ["post"], anchorId: ID }],
    ["sam rodzaj", { anchorType: "post" }],
    ["sam identyfikator", { anchorId: ID }],
    ["identyfikator, który nie jest UUID", { anchorType: "post", anchorId: "rynek-mocy" }],
    ["UUID z dopiskiem", { anchorType: "post", anchorId: `${ID}-x` }],
    ["UUID ze spacją", { anchorType: "post", anchorId: ` ${ID}` }],
    ["identyfikator liczbowy", { anchorType: "post", anchorId: 7 }],
    ["pusty adres", {}],
  ])("%s nie daje ŻADNEJ połowy kotwicy", (_label, search) => {
    expect(parseThreadPrefill(search)).toEqual({});
  });

  it("zła kotwica nie zabiera poprawnego tytułu", () => {
    expect(
      parseThreadPrefill({ anchorType: "post", anchorId: "x", title: " Rynek mocy " }),
    ).toEqual({ title: "Rynek mocy" });
  });

  // Router skleja wynik z surowym adresem: `{ ...surowe, ...wynik }`. Pominięty
  // klucz oddałby komponentowi wartość, którą tu odrzuciliśmy.
  it("odrzucona wartość przykrywa surową po sklejeniu z adresem", () => {
    const raw = { anchorType: "page", anchorId: "rynek-mocy", title: 2030 };
    expect({ ...raw, ...parseThreadPrefill(raw) }).toEqual({});
  });

  it("nie przepuszcza niczego poza trzema polami", () => {
    expect(
      parseThreadPrefill({ anchorType: "post", anchorId: ID, title: "T", utm_source: "x" }),
    ).toEqual({ anchorType: "post", anchorId: ID, title: "T" });
  });
});

describe("threadPrefillTitle", () => {
  it.each([
    ["liczba", 2030],
    ["null", null],
    ["pusty napis", ""],
    ["same spacje", "   "],
  ])("%s to brak podpowiedzi", (_label, value) => {
    expect(threadPrefillTitle(value)).toBeUndefined();
  });

  it("skraca do limitu pola tytułu", () => {
    expect(threadPrefillTitle("a".repeat(250))).toHaveLength(THREAD_PREFILL_TITLE_MAX);
    expect(threadPrefillTitle("a".repeat(200))).toHaveLength(200);
  });

  it("nie zostawia połówki znaku na granicy limitu", () => {
    const cut = threadPrefillTitle(`${"a".repeat(199)}\u{1F30D}`);
    expect(cut).toBe("a".repeat(199));
    expect(() => encodeURIComponent(cut ?? "")).not.toThrow();
  });
});

describe("spójność z resztą modułu klubów", () => {
  it("limit podpowiedzi jest limitem pola tytułu", () => {
    expect(THREAD_PREFILL_TITLE_MAX).toBe(CLUB_THREAD_TITLE_MAX);
  });

  it("`types.ts` oddaje TĘ SAMĄ listę kotwic", () => {
    expect(FROM_TYPES).toBe(CLUB_ANCHOR_TYPES);
  });

  it("moduł nie ma importów - czyta go shell trasy w chunku wejściowym", () => {
    const source = readFileSync("src/lib/clubs/anchorTypes.ts", "utf8");
    expect(source).not.toMatch(/^\s*(import|export .* from)\b/m);
  });
});
