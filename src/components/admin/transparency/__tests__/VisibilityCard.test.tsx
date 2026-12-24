// Karta „Widoczność sekcji" panelu /admin/transparency.
//
// CO DOWODZI TEN PLIK (decyzja właściciela 2026-11-26):
//   * stan domyślny (brak wiersza ustawień) to WSZYSTKIE sekcje prywatne,
//   * administrator upublicznia jedną sekcję zapisem do
//     `site_settings.transparency_visibility`, nie ruszając pozostałych,
//   * redaktor widzi stan, ale przełączniki są zablokowane (baza i tak
//     odrzuciłaby zapis - polityki „site_settings admin insert/update").
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { ok, type SupabaseFromStub } from "@/test/supabaseChain";

const stubs = vi.hoisted(() => ({ from: null as unknown, isAdmin: true }));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const from = supabaseFromStub();
  stubs.from = from;
  return { supabase: { from: from.from } };
});

vi.mock("react-i18next", async () =>
  (await import("@/test/post-editor/fixtures")).reactI18nextStub(),
);

vi.mock("sonner", async () => {
  const { toastStub } = await import("@/test/post-editor/fixtures");
  return { toast: toastStub(), Toaster: () => null };
});

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ isAdmin: stubs.isAdmin }) }));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

import { VisibilityCard } from "../VisibilityCard";

const db = stubs.from as SupabaseFromStub;
const TABLE = "site_settings";

function planSettings(value: unknown): void {
  db.setResponse(TABLE, (chain) =>
    chain.has("insert") ? ok([{ key: "transparency_visibility" }]) : ok(value && { value }),
  );
}

const switchFor = (section: string) =>
  screen.getByRole("switch", { name: `adminTransparency.visibility.sections.${section}` });

beforeEach(() => {
  db.reset();
  stubs.isAdmin = true;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("VisibilityCard", () => {
  it("bez wiersza ustawień wszystkie sekcje są prywatne", async () => {
    planSettings(null);
    renderWithQueryClient(<VisibilityCard />);
    await waitFor(() => expect(switchFor("funding")).not.toBeDisabled());
    for (const section of [
      "funding",
      "annual_reports",
      "corrections_policy",
      "publishing_principles",
    ]) {
      expect(switchFor(section)).toHaveAttribute("aria-checked", "false");
    }
  });

  it("administrator upublicznia JEDNĄ sekcję, pozostałe zostają prywatne", async () => {
    planSettings(null);
    renderWithQueryClient(<VisibilityCard />);
    await waitFor(() => expect(switchFor("funding")).not.toBeDisabled());
    fireEvent.click(switchFor("funding"));

    // Bez wiersza w bazie pierwszy zapis go zakłada (`siteSettingWrite.ts`).
    await waitFor(() => expect(db.chainsFor(TABLE).some((c) => c.has("insert"))).toBe(true));
    const insert = db.chainsFor(TABLE).find((c) => c.has("insert"));
    expect(insert?.argsOf("insert")?.[0]).toEqual({
      key: "transparency_visibility",
      value: {
        funding: true,
        annual_reports: false,
        corrections_policy: false,
        publishing_principles: false,
      },
    });
  });

  it("redaktor widzi stan, ale nie może go zmienić", async () => {
    stubs.isAdmin = false;
    planSettings({ funding: true });
    renderWithQueryClient(<VisibilityCard />);
    await waitFor(() => expect(switchFor("funding")).toHaveAttribute("aria-checked", "true"));
    expect(switchFor("funding")).toBeDisabled();
    expect(screen.getByText("adminTransparency.visibility.adminOnly")).toBeInTheDocument();
  });
});
