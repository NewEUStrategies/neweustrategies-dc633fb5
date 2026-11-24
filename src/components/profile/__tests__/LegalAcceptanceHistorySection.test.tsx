// Historia akceptacji regulaminu w centrum prywatności: wiersze z wersją,
// datą i sposobem akceptacji, stan pusty i błąd odczytu.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import i18n from "@/lib/i18n";
import "@/lib/i18n-legal-acceptance";

const h = vi.hoisted(() => ({
  query: { data: [] as unknown[], isError: false, isPending: false },
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/legal/useLegalTerms", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/legal/useLegalTerms")>()),
  useLegalAcceptanceHistory: () => h.query,
}));

import { LegalAcceptanceHistorySection } from "../privacy/LegalAcceptanceHistorySection";

const t = (key: string) => i18n.t(key);

beforeAll(async () => {
  await i18n.changeLanguage("pl");
});
afterEach(() => cleanup());

describe("LegalAcceptanceHistorySection", () => {
  it("pokazuje wersję, datę i sposób akceptacji", () => {
    h.query = {
      data: [
        {
          id: "a1",
          docKey: "terms",
          versionId: "v1",
          versionLabel: "Regulamin 2026-11-24",
          acceptedAt: "2026-11-25T10:00:00Z",
          source: "signup_google_gate",
        },
      ],
      isError: false,
      isPending: false,
    };
    render(<LegalAcceptanceHistorySection />);
    expect(screen.getByText("Regulamin 2026-11-24")).toBeTruthy();
    expect(screen.getByText(t("legalAcceptance.history.docTerms"))).toBeTruthy();
    expect(screen.getByText(t("legalAcceptance.history.sources.signup_google_gate"))).toBeTruthy();
  });

  it("stan pusty i informacja, że nie zapisujemy adresu IP", () => {
    h.query = { data: [], isError: false, isPending: false };
    render(<LegalAcceptanceHistorySection />);
    expect(screen.getByText(t("legalAcceptance.history.empty"))).toBeTruthy();
    expect(screen.getByText(t("legalAcceptance.history.intro"))).toBeTruthy();
  });

  it("błąd odczytu jest komunikowany", () => {
    h.query = { data: [], isError: true, isPending: false };
    render(<LegalAcceptanceHistorySection />);
    expect(screen.getByRole("alert")).toHaveTextContent(t("legalAcceptance.history.loadError"));
  });
});
