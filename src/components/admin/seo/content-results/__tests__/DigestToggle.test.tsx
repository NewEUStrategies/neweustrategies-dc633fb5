import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { ensureI18n } from "@/lib/i18n-admin-content-results";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

const h = vi.hoisted(() => ({
  read: { data: null, error: null } as { data: unknown; error: { code: string } | null },
  write: { error: null } as { error: { code: string } | null },
  writes: [] as unknown[][],
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u-1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({ maybeSingle: () => Promise.resolve(h.read) }),
      insert: (row: unknown) => {
        h.writes.push(["insert", table, row]);
        return Promise.resolve(h.write);
      },
      delete: () => ({
        eq: (column: string, value: string) => {
          h.writes.push(["delete", table, column, value]);
          return Promise.resolve(h.write);
        },
      }),
    }),
  },
}));

const { DigestToggle } = await import("../DigestToggle");
ensureI18n();
const toggle = () =>
  screen.findByRole("switch", { name: "Podsumowanie co poniedziałek na mój e-mail" });

beforeEach(() => {
  h.read = { data: null, error: null };
  h.write = { error: null };
  h.writes = [];
});

describe("zapis na podsumowanie SEO", () => {
  it("włączenie wysyła sam język - osobę ustala baza", async () => {
    renderWithQueryClient(<DigestToggle />);
    const control = await toggle();
    expect(control).not.toBeChecked();
    fireEvent.click(control);
    await waitFor(() => expect(control).toBeChecked());
    expect(h.writes).toEqual([["insert", "seo_digest_subscriptions", { lang: "pl" }]]);
  });

  it("wyłączenie usuwa tylko własny zapis", async () => {
    h.read = { data: { user_id: "u-1" }, error: null };
    renderWithQueryClient(<DigestToggle />);
    const control = await toggle();
    expect(control).toBeChecked();
    fireEvent.click(control);
    await waitFor(() => expect(control).not.toBeChecked());
    expect(h.writes).toEqual([["delete", "seo_digest_subscriptions", "user_id", "u-1"]]);
  });

  it("nieudany zapis wraca do stanu z bazy", async () => {
    h.write = { error: { code: "42501" } };
    renderWithQueryClient(<DigestToggle />);
    const control = await toggle();
    fireEvent.click(control);
    await waitFor(() => expect(control).toBeEnabled());
    expect(control).not.toBeChecked();
  });

  it("baza bez migracji: przełącznika nie ma", async () => {
    h.read = { data: null, error: { code: "PGRST205" } };
    const { container } = renderWithQueryClient(<DigestToggle />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
