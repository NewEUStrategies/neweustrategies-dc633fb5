// @vitest-environment happy-dom
//
// /admin/transparency: jeden nagłówek ekranu, tytuł karty i zakres zakładek
// według roli (finansowanie i raporty są prywatne - widzi je administrator).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ isAdmin: true }));

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ isAdmin: h.isAdmin }) }));
vi.mock("@/components/admin/transparency/FundingSourcesPanel", () => ({
  FundingSourcesPanel: () => <div data-testid="funding" />,
}));
vi.mock("@/components/admin/transparency/PeoplePanel", () => ({
  PeoplePanel: () => <div data-testid="people" />,
}));
vi.mock("@/components/admin/transparency/AnnualReportsPanel", () => ({
  AnnualReportsPanel: () => <div data-testid="reports" />,
}));
vi.mock("@/components/admin/transparency/VisibilityCard", () => ({ VisibilityCard: () => null }));

import { renderRoute, routeMeta } from "@/test/routeHarness";
import { Route } from "@/routes/admin.transparency";

const PATH = "/admin/transparency";
const mount = () => renderRoute({ route: Route, path: PATH, initialEntry: PATH });

afterEach(() => {
  cleanup();
  h.isAdmin = true;
});

describe("/admin/transparency", () => {
  it("ma jeden h1 i tytuł karty z nazwą ekranu", async () => {
    await mount();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(await routeMeta(Route)).toContainEqual({
      title: "Przejrzystość instytucjonalna | New European Strategies",
    });
  });

  it("administrator dostaje trzy zakładki, a redakcja tylko skład organów", async () => {
    await mount();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getByTestId("funding")).toBeInTheDocument();
    cleanup();

    h.isAdmin = false;
    await mount();
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(screen.getByTestId("people")).toBeInTheDocument();
  });
});
