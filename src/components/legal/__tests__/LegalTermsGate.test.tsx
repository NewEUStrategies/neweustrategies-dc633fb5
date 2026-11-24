// Okno akceptacji regulaminu i belka o zmianie: rodzaje okna z
// `legal_terms_status`, zapis wyświetlenia (termin 30 dni), źródło akceptacji,
// trasy zwolnione z okna i pamięć „przypomnij później” w karcie.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import i18n from "@/lib/i18n";
import "@/lib/i18n-legal-acceptance";

const h = vi.hoisted(() => ({
  path: "/",
  user: { id: "user-1" } as null | { id: string },
  status: null as unknown,
  accept: vi.fn(),
  record: vi.fn(),
  signOut: vi.fn(),
  release: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: h.path } }),
  Link: ({
    to,
    children,
    onClick,
  }: {
    to: string;
    children: React.ReactNode;
    onClick?: () => void;
  }) => (
    <a href={to} onClick={onClick}>
      {children}
    </a>
  ),
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: h.user, loading: false, signOut: h.signOut }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/overlayCoordinator", () => ({
  requestOverlaySlot: () => Promise.resolve(h.release),
  cancelOverlayRequest: vi.fn(),
}));
vi.mock("@/lib/legal/useLegalTerms", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/legal/useLegalTerms")>()),
  useLegalTermsStatus: () => ({ data: h.status }),
  useAcceptLegalTerms: () => ({ mutateAsync: h.accept, isPending: false }),
  recordNoticeDisplayedSafely: (id: string) => h.record(id),
}));

import { LegalTermsGate } from "../LegalTermsGate";
import { __resetLegalTermsGateMemory } from "@/lib/legal/legalTermsGateMemory";

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts);

const CURRENT = {
  id: "ver-current",
  doc_key: "terms",
  label: "Regulamin",
  status: "published",
  effective_from: "2026-12-10T00:00:00Z",
  published_at: "2026-11-24T00:00:00Z",
  material_change: true,
  change_summary: { pl: "Nowa sekcja o reklamacjach.", en: "New complaints section." },
  content_sha256: "abc",
};
const UPCOMING = { ...CURRENT, id: "ver-upcoming", status: "scheduled" };

function status(over: Record<string, unknown>) {
  return {
    gate: "none",
    reason: "accepted",
    suggested_source: null,
    current: CURRENT,
    upcoming: null,
    accepted_current: false,
    upcoming_accepted: false,
    upcoming_notice_displayed: false,
    last_acceptance: null,
    ...over,
  };
}

beforeAll(async () => {
  await i18n.changeLanguage("pl");
});

beforeEach(() => {
  __resetLegalTermsGateMemory();
  h.path = "/";
  h.user = { id: "user-1" };
  h.accept
    .mockReset()
    .mockResolvedValue({ version_id: CURRENT.id, accepted_at: "x", already: false });
  h.record.mockReset();
  h.signOut.mockReset().mockResolvedValue(undefined);
  h.release.mockReset();
});

afterEach(() => cleanup());

describe("LegalTermsGate - okno twarde", () => {
  beforeEach(() => {
    h.status = status({
      gate: "hard",
      reason: "new_account_without_acceptance",
      suggested_source: "signup_google_gate",
    });
  });

  it("pokazuje okno bez „Przypomnij później” i zapisuje wyświetlenie wersji", async () => {
    render(<LegalTermsGate />);
    const dialog = await screen.findByTestId("legal-terms-dialog");
    expect(dialog).toHaveAttribute("data-gate", "hard");
    expect(screen.getByText(t("legalAcceptance.gate.hardTitle"))).toBeTruthy();
    expect(screen.queryByText(t("legalAcceptance.gate.later"))).toBeNull();
    await waitFor(() => expect(h.record).toHaveBeenCalledWith(CURRENT.id));
  });

  it("Escape nie zamyka okna twardego", async () => {
    render(<LegalTermsGate />);
    const dialog = await screen.findByTestId("legal-terms-dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByTestId("legal-terms-dialog")).toBeTruthy();
  });

  it("„Wyloguj się” wylogowuje, „Akceptuję” zapisuje ze źródłem z serwera", async () => {
    render(<LegalTermsGate />);
    await screen.findByTestId("legal-terms-dialog");
    fireEvent.click(screen.getByRole("button", { name: t("legalAcceptance.gate.signOut") }));
    expect(h.signOut).toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: t("legalAcceptance.gate.accept") }));
    });
    expect(h.accept).toHaveBeenCalledWith({
      versionId: CURRENT.id,
      source: "signup_google_gate",
      lang: "pl",
    });
  });

  it("nie zasłania dokumentów prawnych ani logowania", () => {
    for (const path of ["/regulamin", "/en/regulamin", "/polityka-prywatnosci", "/login"]) {
      h.path = path;
      const { unmount } = render(<LegalTermsGate />);
      expect(screen.queryByTestId("legal-terms-dialog")).toBeNull();
      unmount();
    }
  });
});

describe("LegalTermsGate - okno miękkie", () => {
  it("istotna zmiana: tytuł z datą, podsumowanie, „Przypomnij później” odkłada w tej karcie", async () => {
    h.status = status({
      gate: "soft",
      reason: "material_change",
      suggested_source: "reaccept_dialog",
    });
    const { unmount } = render(<LegalTermsGate />);
    await screen.findByTestId("legal-terms-dialog");
    expect(screen.getByText(CURRENT.change_summary.pl)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: t("legalAcceptance.gate.closeAccount") }),
    ).toHaveAttribute("href", "/profile/privacy");
    fireEvent.click(screen.getByRole("button", { name: t("legalAcceptance.gate.later") }));
    await waitFor(() => expect(screen.queryByTestId("legal-terms-dialog")).toBeNull());
    unmount();
    render(<LegalTermsGate />);
    await act(async () => {});
    expect(screen.queryByTestId("legal-terms-dialog")).toBeNull();
  });

  it("konto sprzed wdrożenia: prośba o potwierdzenie, źródło legacy_confirm", async () => {
    h.status = status({ gate: "soft", reason: "legacy_account", suggested_source: null });
    render(<LegalTermsGate />);
    await screen.findByTestId("legal-terms-dialog");
    expect(screen.getByText(t("legalAcceptance.gate.softLegacyTitle"))).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: t("legalAcceptance.gate.accept") }));
    });
    expect(h.accept).toHaveBeenCalledWith(
      expect.objectContaining({ source: "legacy_confirm", versionId: CURRENT.id }),
    );
  });
});

describe("LegalTermsGate - belka o nadchodzącej zmianie", () => {
  it("pokazuje belkę, zapisuje wyświetlenie i akceptuje ze źródłem notice_bar", async () => {
    h.status = status({ gate: "none", upcoming: UPCOMING });
    render(<LegalTermsGate />);
    expect(await screen.findByTestId("legal-terms-notice")).toBeTruthy();
    await waitFor(() => expect(h.record).toHaveBeenCalledWith(UPCOMING.id));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: t("legalAcceptance.notice.acceptNow") }));
    });
    expect(h.accept).toHaveBeenCalledWith({
      versionId: UPCOMING.id,
      source: "notice_bar",
      lang: "pl",
    });
  });

  it("nie wraca, gdy serwer ma już zapis wyświetlenia z wcześniejszej wizyty", () => {
    h.status = status({ gate: "none", upcoming: UPCOMING, upcoming_notice_displayed: true });
    render(<LegalTermsGate />);
    expect(screen.queryByTestId("legal-terms-notice")).toBeNull();
  });

  it("zmiana nieistotna nie pokazuje belki", () => {
    h.status = status({ gate: "none", upcoming: { ...UPCOMING, material_change: false } });
    render(<LegalTermsGate />);
    expect(screen.queryByTestId("legal-terms-notice")).toBeNull();
  });
});

describe("LegalTermsGate - gość", () => {
  it("bez zalogowanego użytkownika nic nie renderuje", () => {
    h.user = null;
    h.status = status({ gate: "hard" });
    const { container } = render(<LegalTermsGate />);
    expect(container.innerHTML).toBe("");
  });
});
