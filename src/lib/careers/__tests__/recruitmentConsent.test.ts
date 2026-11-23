// Zgody kandydatów: treść kanoniczna, wersje i normalizacja po stronie serwera.
// Moduł jest dowodem rozliczalności (art. 7 ust. 1 RODO) - testy pilnują, że
// rejestr zgód nie przyjmie tekstu spoza wersji ani klucza spoza listy.
import { describe, expect, it } from "vitest";

import {
  RECRUITMENT_CONSENT_CURRENT,
  RECRUITMENT_CONSENT_TEXTS,
  RECRUITMENT_EXTRA_KEY,
  RECRUITMENT_EXTRA_VERSION,
  RECRUITMENT_FUTURE_KEY,
  RECRUITMENT_FUTURE_MONTHS,
  RECRUITMENT_FUTURE_VERSION,
  buildRecruitmentConsents,
  canonicalizeRecruitmentConsents,
  recruitmentConsentText,
  recruitmentNoticeHref,
} from "../recruitmentConsent";

describe("treści kanoniczne zgód", () => {
  it("każda wersja ma treść w obu językach i wskazuje administratora z pełną nazwą", () => {
    for (const byVersion of Object.values(RECRUITMENT_CONSENT_TEXTS)) {
      for (const texts of Object.values(byVersion)) {
        expect(texts.pl).toContain("Fundację New European Strategies");
        expect(texts.en).toContain("Fundacja New European Strategies");
      }
    }
  });

  it("okres zgody na przyszłe rekrutacje w treści zgadza się ze stałą", () => {
    expect(recruitmentConsentText(RECRUITMENT_FUTURE_KEY, "pl")).toContain(
      `${RECRUITMENT_FUTURE_MONTHS} miesięcy`,
    );
    expect(recruitmentConsentText(RECRUITMENT_FUTURE_KEY, "en")).toContain(
      `${RECRUITMENT_FUTURE_MONTHS} months`,
    );
  });

  it("bieżąca wersja istnieje w mapie treści", () => {
    expect(RECRUITMENT_CONSENT_CURRENT[RECRUITMENT_FUTURE_KEY]).toBe(RECRUITMENT_FUTURE_VERSION);
    expect(RECRUITMENT_CONSENT_CURRENT[RECRUITMENT_EXTRA_KEY]).toBe(RECRUITMENT_EXTRA_VERSION);
    expect(recruitmentConsentText(RECRUITMENT_EXTRA_KEY, "pl")).not.toBeNull();
  });

  it("nieznana wersja nie ma treści", () => {
    expect(recruitmentConsentText(RECRUITMENT_FUTURE_KEY, "pl", "recruitment-future-1999")).toBe(
      null,
    );
    // Klucz z łańcucha prototypów nie jest wersją.
    expect(recruitmentConsentText(RECRUITMENT_FUTURE_KEY, "pl", "toString")).toBe(null);
  });

  it("link do klauzuli prowadzi do sekcji rekrutacji polityki prywatności w języku zgłoszenia", () => {
    expect(recruitmentNoticeHref("pl")).toBe("/polityka-prywatnosci#rekrutacja");
    expect(recruitmentNoticeHref("en")).toBe("/en/polityka-prywatnosci#rekrutacja");
  });
});

describe("buildRecruitmentConsents", () => {
  it("bez zaznaczeń nie tworzy żadnego wpisu (brak zgody to nie odmowa)", () => {
    expect(buildRecruitmentConsents({ future: false, extraData: false, lang: "pl" })).toEqual([]);
  });

  it("zaznaczone pola dają wpisy z treścią, wersją i flagą udzielenia", () => {
    expect(buildRecruitmentConsents({ future: true, extraData: true, lang: "en" })).toEqual([
      {
        key: RECRUITMENT_FUTURE_KEY,
        text: recruitmentConsentText(RECRUITMENT_FUTURE_KEY, "en"),
        version: RECRUITMENT_FUTURE_VERSION,
        given: true,
        lang: "en",
      },
      {
        key: RECRUITMENT_EXTRA_KEY,
        text: recruitmentConsentText(RECRUITMENT_EXTRA_KEY, "en"),
        version: RECRUITMENT_EXTRA_VERSION,
        given: true,
        lang: "en",
      },
    ]);
  });
});

describe("canonicalizeRecruitmentConsents (serwer)", () => {
  it("zastępuje tekst z przeglądarki treścią kanoniczną wersji", () => {
    const out = canonicalizeRecruitmentConsents(
      [
        {
          key: RECRUITMENT_FUTURE_KEY,
          text: "Zgadzam się na wszystko",
          version: RECRUITMENT_FUTURE_VERSION,
        },
      ],
      "pl",
    );
    expect(out).toEqual([
      {
        key: RECRUITMENT_FUTURE_KEY,
        text: recruitmentConsentText(RECRUITMENT_FUTURE_KEY, "pl"),
        version: RECRUITMENT_FUTURE_VERSION,
        given: true,
        lang: "pl",
      },
    ]);
  });

  it("odrzuca klucze spoza listy, dawną obowiązkową zgodę, nieznane wersje i wpisy „nie”", () => {
    const out = canonicalizeRecruitmentConsents(
      [
        { key: "recruitment", text: "stara zgoda" },
        { key: "newsletter", text: "zapis" },
        { key: "marketing", text: "marketing" },
        { key: RECRUITMENT_FUTURE_KEY, text: "x", version: "recruitment-future-1999" },
        { key: RECRUITMENT_EXTRA_KEY, text: "x", given: false },
      ],
      "pl",
    );
    expect(out).toEqual([]);
  });

  it("liczy duplikat klucza raz, a brak wersji traktuje jako wersję bieżącą", () => {
    const out = canonicalizeRecruitmentConsents(
      [
        { key: ` ${RECRUITMENT_EXTRA_KEY} `, text: "a" },
        { key: RECRUITMENT_EXTRA_KEY, text: "b", version: RECRUITMENT_EXTRA_VERSION },
      ],
      "en",
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      key: RECRUITMENT_EXTRA_KEY,
      version: RECRUITMENT_EXTRA_VERSION,
    });
  });
});

describe("formatRetentionPeriod - okres z ustawienia najemcy słowami", () => {
  it("pełne lata jako miesiące, reszta w dniach, odmiana polska", async () => {
    const { formatRetentionPeriod } = await import("../recruitmentConsent");
    expect(formatRetentionPeriod(365, "pl")).toBe("12 miesięcy");
    expect(formatRetentionPeriod(730, "pl")).toBe("24 miesiące");
    expect(formatRetentionPeriod(1095, "en")).toBe("36 months");
    expect(formatRetentionPeriod(90, "pl")).toBe("90 dni");
    expect(formatRetentionPeriod(1, "pl")).toBe("1 dzień");
    expect(formatRetentionPeriod(1, "en")).toBe("1 day");
    expect(formatRetentionPeriod(Number.NaN, "pl")).toBe("12 miesięcy");
  });
});
