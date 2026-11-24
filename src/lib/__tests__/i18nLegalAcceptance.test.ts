// Słownik akceptacji regulaminu: parytet kluczy PL/EN, komplet etykiet źródeł
// akceptacji (CHECK `legal_acceptances.source`) i brak formuły „klikając
// akceptujesz” - regulamin przyjmuje się zaznaczeniem pola, nie kliknięciem.
import { describe, expect, it } from "vitest";
import { legalAcceptanceEn, legalAcceptancePl } from "@/lib/i18n-legal-acceptance";
import { LEGAL_ACCEPTANCE_SOURCES } from "@/lib/legal/acceptance";

function keys(node: unknown, prefix = ""): string[] {
  if (!node || typeof node !== "object") return [prefix];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
    keys(v, prefix ? `${prefix}.${k}` : k),
  );
}

describe("i18n-legal-acceptance", () => {
  it("PL i EN mają te same klucze", () => {
    expect(keys(legalAcceptanceEn).sort()).toEqual(keys(legalAcceptancePl).sort());
  });

  it("każde źródło akceptacji ma etykietę w historii", () => {
    for (const source of LEGAL_ACCEPTANCE_SOURCES) {
      expect(legalAcceptancePl.legalAcceptance.history.sources[source], source).toBeTruthy();
      expect(legalAcceptanceEn.legalAcceptance.history.sources[source], source).toBeTruthy();
    }
  });

  it("nie zawiera formuły akceptacji przez samo kliknięcie", () => {
    const text = JSON.stringify([legalAcceptancePl, legalAcceptanceEn]);
    expect(text).not.toMatch(/Klikając przycisk|By clicking the button/);
  });
});
