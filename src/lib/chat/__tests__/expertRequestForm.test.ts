// Granice pól „Zapytania do eksperta" - te same, które sprawdza baza.
import { describe, expect, it } from "vitest";
import {
  EXPERT_REQUEST_LIMITS as LIMITS,
  expertRequestContent,
  linkHost,
  textLength,
  validateExpertRequest,
  type ExpertRequestDraft,
} from "../expertRequestForm";

const draft = (overrides: Partial<ExpertRequestDraft> = {}): ExpertRequestDraft => ({
  subject: "Pakiet energetyczny",
  reason: "Prośba o ocenę wpływu projektu na przemysł.",
  questions: [""],
  expectedAnswers: "",
  links: [],
  ...overrides,
});

describe("validateExpertRequest", () => {
  it("poprawny formularz nie ma błędów; puste pytania i linki to nie błąd", () => {
    expect(validateExpertRequest(draft({ questions: ["", "  "], links: [""] }))).toEqual({});
  });

  it.each([
    ["subject", LIMITS.subject],
    ["reason", LIMITS.reason],
  ] as const)("%s: granice włącznie", (field, { min, max }) => {
    const errorFor = (length: number) =>
      validateExpertRequest(draft({ [field]: "x".repeat(length) }))[field];
    expect([min - 1, min, max, max + 1].map(errorFor)).toEqual([
      field,
      undefined,
      undefined,
      field,
    ]);
  });

  it("odstępy z brzegów się nie liczą, a emoji to jeden znak - jak w bazie", () => {
    expect(textLength("  ab  ")).toBe(2);
    expect(textLength("👩‍⚖️")).toBe([..."👩‍⚖️"].length);
    expect(textLength("😀".repeat(140))).toBe(140);
    expect(validateExpertRequest(draft({ subject: "😀".repeat(140) }))).toEqual({});
  });

  it("błąd wskazuje konkretne pytanie i konkretny link", () => {
    expect(
      validateExpertRequest(
        draft({
          questions: ["Od kiedy?", "Co", "x".repeat(LIMITS.question.max + 1)],
          expectedAnswers: "x".repeat(LIMITS.expectedAnswers + 1),
          links: [
            "https://example.org",
            "example.org",
            `https://example.org/${"x".repeat(LIMITS.link)}`,
          ],
        }),
      ),
    ).toEqual({
      "questions.1": "question",
      "questions.2": "question",
      expectedAnswers: "expectedAnswers",
      "links.1": "link",
      "links.2": "linkLength",
    });
  });
});

describe("expertRequestContent", () => {
  it("przycina napisy i pomija puste wiersze, a pusta oczekiwana odpowiedź to brak pola", () => {
    expect(
      expertRequestContent(
        draft({
          subject: "  Temat rozmowy ",
          reason: " Powód ",
          questions: [" Od kiedy? ", " "],
          expectedAnswers: "  ",
          links: [" https://example.org ", ""],
        }),
      ),
    ).toEqual({
      subject: "Temat rozmowy",
      reason: "Powód",
      questions: ["Od kiedy?"],
      expectedAnswers: undefined,
      externalLinks: ["https://example.org"],
    });
  });
});

describe("linkHost", () => {
  it.each([
    ["https://www.example.org/a?b=1", "www.example.org"],
    [" http://example.org ", "example.org"],
    ["ftp://example.org", null],
    ["javascript:alert(1)", null],
    ["example.org", null],
    ["https://", null],
  ])("%s -> %s", (link, host) => {
    expect(linkHost(link)).toBe(host);
  });
});
