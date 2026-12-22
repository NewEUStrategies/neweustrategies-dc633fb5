// Nazwy członków kręgu w cytatach czatu (`plainMentionText`). Wyróżnienie w samym
// dymku sprawdza `ChatMessageText.test.tsx`.
import { describe, expect, it } from "vitest";
import {
  plainMentionText,
  snippetMentionText,
  splitKnownMentions,
} from "@/lib/chat/messageMentions";

const names = new Map([["anna-testowa", "Anna Testowa"]]);

describe("plainMentionText", () => {
  it("podmienia tylko znane osoby", () => {
    expect(plainMentionText("@anna-testowa i @nieznana, a@example.org", names)).toBe(
      "@Anna Testowa i @nieznana, a@example.org",
    );
  });

  it("nie rusza adresu, w którym jest slug", () => {
    expect(plainMentionText("https://example.org/@anna-testowa i @anna-testowa", names)).toBe(
      "https://example.org/@anna-testowa i @Anna Testowa",
    );
  });

  it.each([undefined, new Map<string, string>()])("bez nazw oddaje tekst bez zmian", (empty) => {
    expect(plainMentionText("@anna-testowa", empty)).toBe("@anna-testowa");
  });
});

describe("snippetMentionText", () => {
  it.each([
    ["slug bez zakreślenia", "@anna-testowa [[[termin]]]", "@Anna Testowa [[[termin]]]"],
    ["zakreślona część sluga", "do @[[[anna]]]-testowa,", "do [[[@Anna Testowa]]],"],
    ["dwie zakreślone części", "@[[[anna]]]-[[[testowa]]]", "[[[@Anna Testowa]]]"],
    ["osoba spoza kręgu", "@[[[nieznana]]]-osoba", "@[[[nieznana]]]-osoba"],
    ["adres e-mail", "a@[[[anna-testowa]]]", "a@[[[anna-testowa]]]"],
  ])("%s", (_name, snippet, expected) => {
    expect(snippetMentionText(snippet, names)).toBe(expected);
  });
});

describe("splitKnownMentions", () => {
  it("nieznana wzmianka skleja się z tekstem po obu stronach", () => {
    expect(splitKnownMentions("a @nieznana b", names)).toEqual([
      { kind: "text", text: "a @nieznana b" },
    ]);
  });
});
