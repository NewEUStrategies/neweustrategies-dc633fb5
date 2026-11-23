// Klauzula informacyjna dla kandydatów (art. 13 RODO) - sekcja polityki
// prywatności, do której prowadzi link z formularza /zatrudniamy i z E0.
// Test pilnuje elementów wymaganych przez art. 13 ust. 1-2 RODO i spójności
// okresów z treścią zgody (docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, D.1).
import { describe, expect, it } from "vitest";

import { PRIVACY_CONTENT } from "../content/privacy";
import { DATA_PROCESSING_CONTENT } from "../content/dataProcessing";
import { LEGAL_ENTITY_ADDRESS, LEGAL_ENTITY_KRS } from "../registration";
import {
  RECRUITMENT_FUTURE_MONTHS,
  RECRUITMENT_RETENTION_AFTER_CLOSE_MONTHS,
  recruitmentNoticeHref,
} from "@/lib/careers/recruitmentConsent";

function section(lang: "pl" | "en") {
  const found = PRIVACY_CONTENT[lang].sections.find((s) => s.id === "rekrutacja");
  if (!found) throw new Error(`brak sekcji rekrutacja (${lang})`);
  return [...(found.paragraphs ?? []), ...(found.bullets ?? [])].join("\n");
}

describe("polityka prywatności - informacja dla kandydatów", () => {
  it("kotwica linku z formularza istnieje w obu językach", () => {
    for (const lang of ["pl", "en"] as const) {
      expect(recruitmentNoticeHref(lang).endsWith("#rekrutacja")).toBe(true);
      expect(section(lang).length).toBeGreaterThan(0);
    }
  });

  it("wskazuje administratora z pełną nazwą, adresem i KRS (art. 13 ust. 1 lit. a)", () => {
    for (const lang of ["pl", "en"] as const) {
      const text = section(lang);
      expect(text).toContain("Fundacja New European Strategies");
      expect(text).toContain(LEGAL_ENTITY_ADDRESS);
      expect(text).toContain(LEGAL_ENTITY_KRS);
    }
  });

  it("podaje podstawy prawne bieżącej rekrutacji, przyszłych rekrutacji i roszczeń (art. 13 ust. 1 lit. c)", () => {
    const pl = section("pl");
    expect(pl).toContain("art. 6 ust. 1 lit. b RODO");
    expect(pl).toContain("art. 22¹ § 1 Kodeksu pracy");
    expect(pl).toContain("art. 6 ust. 1 lit. a RODO");
    expect(pl).toContain("art. 6 ust. 1 lit. f RODO");
    const en = section("en");
    expect(en).toContain("Article 6(1)(b) GDPR");
    expect(en).toContain("Article 6(1)(f) GDPR");
  });

  it("okresy przechowywania zgadzają się ze stałymi zgody i retencji (art. 13 ust. 2 lit. a)", () => {
    expect(section("pl")).toContain(`przez ${RECRUITMENT_RETENTION_AFTER_CLOSE_MONTHS} miesięcy`);
    expect(section("pl")).toContain(`obowiązuje ${RECRUITMENT_FUTURE_MONTHS} miesięcy`);
    expect(section("en")).toContain(`${RECRUITMENT_RETENTION_AFTER_CLOSE_MONTHS} months`);
  });

  it("mówi, że brak odpowiedzi na prośbę o przedłużenie oznacza wygaśnięcie zgody", () => {
    expect(section("pl")).toContain("brak odpowiedzi oznacza wygaśnięcie zgody");
    expect(section("en")).toContain("no answer means the consent expires");
  });

  it("jawnie opisuje uznanie zgody kandydatów z dawnego formularza (art. 13 ust. 3 RODO)", () => {
    expect(section("pl")).toContain("przed 23 listopada 2026 r. przez dawny formularz");
    expect(section("pl")).toContain("nie krócej jednak niż 45 dni od wprowadzenia tych zasad");
    expect(section("en")).toContain("before 23 November 2026 through the previous form");
  });

  it("wymienia prawa, wycofanie zgody, skargę do UODO i brak decyzji automatycznych", () => {
    const pl = section("pl");
    for (const needle of [
      "sprostowanie",
      "wycofanie zgody",
      "Urzędu Ochrony Danych Osobowych",
      "art. 22 RODO",
    ]) {
      expect(pl).toContain(needle);
    }
  });

  it("katalog danych i okresy przechowywania polityki wymieniają kandydatów", () => {
    const dane = PRIVACY_CONTENT.pl.sections.find((s) => s.id === "dane");
    const retencja = PRIVACY_CONTENT.pl.sections.find((s) => s.id === "retencja");
    expect(dane?.bullets?.some((b) => b.startsWith("Dane kandydatów"))).toBe(true);
    expect(retencja?.bullets?.some((b) => b.startsWith("Dane kandydatów"))).toBe(true);
  });

  it("polityka przetwarzania danych ma rekrutację w skrócie rejestru i w okresach", () => {
    for (const lang of ["pl", "en"] as const) {
      const rejestr = DATA_PROCESSING_CONTENT[lang].sections.find((s) => s.id === "rejestr");
      const retencja = DATA_PROCESSING_CONTENT[lang].sections.find((s) => s.id === "retencja");
      expect(rejestr?.bullets?.some((b) => /Rekrutacja|Recruitment/.test(b))).toBe(true);
      expect(retencja?.bullets?.some((b) => /kandydatów|Candidates/.test(b))).toBe(true);
    }
  });
});
