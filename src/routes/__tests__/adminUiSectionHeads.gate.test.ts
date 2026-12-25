// Karta przeglądarki ma mówić, KTÓRY ekran panelu jest otwarty. Ekrany niżej
// miały tytuły „Admin", „SEO" albo „Events · Admin" - przy kilku otwartych
// kartach nieodróżnialne. Tekst jest literałem (nie `t()`), bo `head()`
// czytające słownik wciąga go do chunku wejściowego każdej strony.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SCREENS = [
  "ads",
  "gifting",
  "experiments",
  "audience",
  "permissions",
  "workflows",
  "integrations",
  "careers",
  "hiring",
  "contact",
  "pricing",
  "paywall",
  "seo.index",
  "seo.homepage",
  "seo.social",
  "seo.content",
  "seo.results",
  "seo.search-console",
  "analytics.index",
  "analytics.bi",
  "events.list",
  "events.types",
  "events.account-bindings",
] as const;

const sectionOf = (screen: string): string | undefined => {
  const source = readFileSync(`src/routes/admin.${screen}.tsx`, "utf8");
  return source.match(/head: \(\) =>\s*adminPageHead\(\s*"([^"]+)",/)?.[1];
};

describe("tytuł karty przeglądarki ekranów panelu", () => {
  it.each(SCREENS)("/admin/%s ma własny tytuł sekcji z `adminPageHead`", (screen) => {
    const section = sectionOf(screen);
    expect(section, "brak literału sekcji").toBeTruthy();
    expect(section).not.toMatch(/\badmin\b/i);
  });

  it("żadne dwa ekrany nie dzielą tytułu", () => {
    const sections = SCREENS.map(sectionOf);
    expect(new Set(sections).size).toBe(SCREENS.length);
  });
});
