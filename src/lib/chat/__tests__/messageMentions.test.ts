// Nazwy członków kręgu w cytatach czatu (`plainMentionText`). Wyróżnienie w samym
// dymku sprawdza `ChatMessageText.test.tsx`.
import { describe, expect, it } from "vitest";
import { plainMentionText, splitKnownMentions } from "@/lib/chat/messageMentions";

const names = new Map([["anna-testowa", "Anna Testowa"]]);

describe("plainMentionText", () => {
  it("podmienia tylko znane osoby", () => {
    expect(plainMentionText("@anna-testowa i @nieznana, a@example.org", names)).toBe(
      "@Anna Testowa i @nieznana, a@example.org",
    );
  });

  it.each([undefined, new Map<string, string>()])("bez nazw oddaje tekst bez zmian", (empty) => {
    expect(plainMentionText("@anna-testowa", empty)).toBe("@anna-testowa");
  });
});

describe("splitKnownMentions", () => {
  it("nieznana wzmianka skleja się z tekstem po obu stronach", () => {
    expect(splitKnownMentions("a @nieznana b", names)).toEqual([
      { kind: "text", text: "a @nieznana b" },
    ]);
  });
});
