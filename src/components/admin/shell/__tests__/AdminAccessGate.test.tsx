// Bramka treści: odmowa, tryb tylko do odczytu i pełny dostęp z jednej mapy praw.
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ isAdmin: false, roles: ["editor"] as string[] }));

vi.mock("react-i18next", async () =>
  (await import("@/test/i18nStub")).reactI18nextStub(() => "pl"),
);
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => h }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children?: ReactNode }) => <a href={to}>{children}</a>,
}));

import { AdminAccessGate } from "../AdminAccessGate";

function open(path: string, session: { isAdmin: boolean; roles: string[] }) {
  Object.assign(h, session);
  render(
    <AdminAccessGate path={path}>
      <button type="button">Treść ekranu</button>
    </AdminAccessGate>,
  );
}

const EDITOR = { isAdmin: false, roles: ["editor"] };
const ADMIN = { isAdmin: true, roles: ["admin"] };

afterEach(cleanup);

describe("AdminAccessGate", () => {
  it("ekran administratora: redaktor dostaje wyjaśnienie zamiast pustej listy", () => {
    open("/admin/members", EDITOR);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("admin.access.title");
    expect(screen.queryByText("Treść ekranu")).toBeNull();
  });

  it("ekran do odczytu: treść zostaje, a nad nią stoi, kto zapisuje", () => {
    open("/admin/greetings", EDITOR);
    expect(screen.getByRole("note")).toHaveTextContent("admin.access.readOnly.admin");
    expect(screen.getByText("Treść ekranu")).toBeInTheDocument();
  });

  it("administrator nie widzi żadnego z komunikatów", () => {
    open("/admin/greetings", ADMIN);
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByText("Treść ekranu")).toBeInTheDocument();
  });
});
