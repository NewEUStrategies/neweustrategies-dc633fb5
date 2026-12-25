// Ekran startowy autora: własne wpisy, liczniki z bazy i ponowienie po błędzie.
import { cleanup, fireEvent, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseFromStub } from "@/test/supabaseChain";

const h = vi.hoisted(() => ({ from: null as unknown }));

vi.mock("react-i18next", async () =>
  (await import("@/test/i18nStub")).reactI18nextStub(() => "pl"),
);
vi.mock("@/lib/i18n-admin-dashboard", () => ({ ensureI18n: () => undefined }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "autor-1" } }),
  useRequiredTenant: () => "tenant-a",
}));
vi.mock("@/components/admin/shell/adminNavContext", () => ({ useAdminNavIcon: () => null }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...rest
  }: {
    to: string;
    params?: { slug: string };
    children?: ReactNode;
  }) => (
    <a href={params ? to.replace("$slug", params.slug) : to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const from = supabaseFromStub();
  h.from = from;
  return { supabase: { from: from.from } };
});

import { fail } from "@/test/supabaseChain";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { AuthorHome } from "../AuthorHome";

const db = () => h.from as SupabaseFromStub;

const POST = {
  id: "p1",
  slug: "raport-o-ncbj",
  title_pl: "Raport o NCBJ",
  title_en: null,
  status: "draft",
  updated_at: "2026-12-20T10:00:00.000Z",
};

beforeEach(() => db().reset());
afterEach(cleanup);

describe("AuthorHome", () => {
  it("czyta wyłącznie WŁASNE, nieusunięte wpisy w swoim najemcy", async () => {
    db().setResponse("posts", () => ({ data: [POST], count: 3, error: null }));
    renderWithQueryClient(<AuthorHome />);

    expect(await screen.findByRole("link", { name: /Raport o NCBJ/ })).toHaveAttribute(
      "href",
      "/admin/posts/raport-o-ncbj",
    );
    const chains = db().chainsFor("posts");
    expect(chains).toHaveLength(5);
    for (const chain of chains) {
      expect(chain.calls.filter((call) => call.method === "eq").map((call) => call.args)).toEqual(
        expect.arrayContaining([
          ["tenant_id", "tenant-a"],
          ["author_id", "autor-1"],
        ]),
      );
      expect(chain.argsOf("is")).toEqual(["deleted_at", null]);
    }
    // Liczniki idą z `count`, nie z długości listy.
    expect(screen.getAllByText("3")).toHaveLength(4);
  });

  it("błąd odczytu daje się ponowić i nie udaje braku wpisów", async () => {
    db().setResponse("posts", fail("timeout"));
    renderWithQueryClient(<AuthorHome />);
    expect(await screen.findByRole("alert")).toHaveTextContent("adminDashboard.state.error");
    expect(screen.queryByText("adminDashboard.author.empty")).toBeNull();

    db().setResponse("posts", () => ({ data: [], count: 0, error: null }));
    fireEvent.click(screen.getByRole("button", { name: "adminDashboard.state.retry" }));
    expect(await screen.findByText("adminDashboard.author.empty")).toBeInTheDocument();
  });
});
