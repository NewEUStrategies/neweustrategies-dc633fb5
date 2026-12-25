import { describe, expect, it } from "vitest";
import { resolveSerpText, type SerpTextInput } from "../serpText";
import { DEFAULT_SEO_SETTINGS } from "../settings";

const input = (over: Partial<SerpTextInput> = {}): SerpTextInput => ({
  seoTitle: { pl: null, en: null },
  seoDescription: { pl: null, en: null },
  title: { pl: "Tytuł", en: "" },
  excerpt: { pl: "Zajawka wpisu", en: null },
  slug: "tytul",
  homepage: false,
  settings: { ...DEFAULT_SEO_SETTINGS, title_suffix_enabled: true, title_suffix: "NES" },
  ...over,
});

describe("resolveSerpText", () => {
  it("bez nadpisania bierze tytuł z sufiksem i zajawkę, a brak EN uzupełnia z PL", () => {
    expect(resolveSerpText(input(), "pl")).toMatchObject({
      title: "Tytuł - NES",
      fallbackTitle: "Tytuł",
      description: "Zajawka wpisu",
    });
    expect(resolveSerpText(input(), "en").fallbackTitle).toBe("Tytuł");
  });

  it("nadpisanie działa tylko w swoim języku, a sam odstęp nim nie jest", () => {
    const own = input({
      seoTitle: { pl: " Własny ", en: "  " },
      seoDescription: { pl: "Opis", en: null },
    });
    expect(resolveSerpText(own, "pl").title).toContain("Własny");
    expect(resolveSerpText(own, "pl").description).toBe("Opis");
    expect(resolveSerpText(own, "en").title).toBe("Tytuł - NES");
  });

  it("strona główna: tytuł serwisu bez sufiksu", () => {
    const { title, fallbackTitle } = resolveSerpText(input({ homepage: true }), "pl");
    expect(title).toBe(fallbackTitle);
    expect(title).not.toContain("- NES");
    expect(title).not.toBe("Tytuł");
  });
});
