// Tytuł karty: `head()` trasy > nagłówek ekranu > pozycja menu.
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Match = { routeId: string; meta?: { title?: string; name?: string }[] };
const h = vi.hoisted(() => ({ matches: [] as Match[], pathname: "/admin/coupons" }));

vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ matches: h.matches, location: { pathname: h.pathname } }),
}));

import type { AdminNavGroup } from "@/lib/admin/adminNav";
import { AdminDocumentTitle } from "../AdminDocumentTitle";
import { AdminNavPlaceContext } from "../adminNavContext";
import { AdminPageHeader } from "../AdminPageHeader";

const Icon = () => null;
const item = { to: "/admin/coupons", icon: Icon, label: "Kupony" };
const group: AdminNavGroup = { id: "money", label: "Monetyzacja", items: [item] };
const SHELL: Match = { routeId: "/admin", meta: [{ title: "Admin" }] };

function screen(header?: string) {
  return (
    <AdminNavPlaceContext value={{ group, item }}>
      <AdminDocumentTitle>{header ? <AdminPageHeader title={header} /> : null}</AdminDocumentTitle>
    </AdminNavPlaceContext>
  );
}

beforeEach(() => {
  h.matches = [SHELL, { routeId: "/admin/coupons" }];
  document.title = "Admin";
});
afterEach(cleanup);

describe("AdminDocumentTitle", () => {
  it("ekran bez head() dostaje nazwę z menu, a nagłówek ekranu ją doprecyzowuje", () => {
    const view = render(screen());
    expect(document.title).toBe("Kupony | New European Strategies");
    view.rerender(screen("Realizacje kuponów"));
    expect(document.title).toBe("Realizacje kuponów | New European Strategies");
    view.rerender(screen());
    expect(document.title).toBe("Kupony | New European Strategies");
  });

  it("nie nadpisuje tytułu z head() trasy", () => {
    h.matches = [SHELL, { routeId: "/admin/coupons", meta: [{ title: "Własny tytuł" }] }];
    document.title = "Własny tytuł";
    render(screen("Realizacje kuponów"));
    expect(document.title).toBe("Własny tytuł");
  });
});
