/**
 * Trasa `/admin/community/chat`: rozmowy najemcy W LICZBACH.
 *
 * Rozmowy są prywatne, więc przedmiotem dowodu jest przede wszystkim to, czego
 * tu NIE MA: treści, tytułów, uczestników, podglądu i kasowania pojedynczych
 * wiadomości. Zostają liczby z `admin_list_conversations`, wyjaśnienie zasady
 * i droga do kolejki zgłoszeń.
 *
 * Zamockowana jest wyłącznie granica danych (`fetchAdminConversations`); i18n,
 * router, react-query i Radix są prawdziwe. Rolę sprawdza układ `/admin`
 * (`adminRouteAuthority.gate.test.ts`) i sama funkcja bazy.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { AdminConversation, AdminConversationPage } from "@/lib/admin/community";

const h = vi.hoisted(() => ({
  page: { rows: [], total: 0 } as AdminConversationPage,
  hangs: false,
  fails: false,
  calls: [] as { page: number; pageSize: number }[],
}));

vi.mock("@/lib/admin/community", () => ({
  fetchAdminConversations: async (params: { page: number; pageSize: number }) => {
    h.calls.push(params);
    if (h.hangs) await new Promise<void>(() => {});
    if (h.fails) throw new Error("test: odczyt odrzucony");
    return h.page;
  },
}));

import { renderRoute, routeMeta } from "@/test/routeHarness";
import { realT } from "@/test/i18nReal";
import { axeViolations, summarize } from "@/test/axe";
import { Route } from "@/routes/admin.community.chat";

const t = realT("pl");
const chat = (key: string, options?: Record<string, unknown>) =>
  t(`adminCommunity.chat.${key}`, options);

const ROUTE_PATH = "/admin/community/chat";
const ROUTE_FILE = "src/routes/admin.community.chat.tsx";

function conversation(over: Partial<AdminConversation> = {}): AdminConversation {
  return {
    id: "conv-1",
    kind: "direct",
    created_at: "2026-08-01T08:00:00.000Z",
    last_message_at: "2026-08-30T07:15:00.000Z",
    message_ttl_seconds: null,
    participant_count: 2,
    message_count: 7,
    open_reports: 0,
    ...over,
  };
}

const mountChat = () =>
  renderRoute({
    route: Route,
    path: ROUTE_PATH,
    initialEntry: ROUTE_PATH,
    queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  });

/** Komórki pierwszego wiersza danych, w kolejności kolumn. */
async function firstRow(): Promise<string[]> {
  const rows = await screen.findAllByRole("row");
  const row = rows[1];
  if (!row) throw new Error("test: tabela nie ma wiersza danych");
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}

beforeEach(() => {
  h.page = { rows: [], total: 0 };
  h.hangs = false;
  h.fails = false;
  h.calls = [];
});

afterEach(() => cleanup());

describe("rozmowy w liczbach - trasa", () => {
  it("ma własny tytuł karty i zakaz indeksowania", async () => {
    const meta = await routeMeta(Route);
    expect(meta.some((entry) => String(entry.title ?? "").includes("Rozmowy w czacie"))).toBe(true);
    expect(meta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
  });

  it("wisi pod `/admin` i nie dokłada własnej bramki roli", () => {
    const source = readFileSync(ROUTE_FILE, "utf8");
    expect(source).toMatch(/createFileRoute\("\/admin\/community\/chat"\)/);
    expect(source).not.toMatch(/isAdmin|isSuperAdmin|isStaff|useAuth/);
  });
});

describe("rozmowy w liczbach - prywatność", () => {
  it("mówi wprost, czego redakcja nie widzi, i prowadzi do kolejki zgłoszeń", async () => {
    await mountChat();
    expect(await screen.findByText(new RegExp(chat("privacyNote")))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: chat("reportsLink") })).toHaveAttribute(
      "href",
      "/admin/community#user-reports",
    );
  });

  it("nie ma wyszukiwarki treści, podglądu ani kasowania", async () => {
    h.page = { rows: [conversation()], total: 1 };
    await mountChat();
    await screen.findByRole("table");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    // Warstwa danych tego ekranu nie sięga do tabel czatu.
    const layer = readFileSync("src/lib/admin/community.ts", "utf8");
    expect(layer).not.toMatch(/\.from\("(conversations|messages|conversation_participants)"\)/);
  });
});

describe("rozmowy w liczbach - lista", () => {
  it("ładowanie, pustka i awaria to trzy różne komunikaty", async () => {
    h.hangs = true;
    await mountChat();
    expect(await screen.findByText(chat("loading"))).toBeInTheDocument();
    expect(screen.queryByText(chat("empty"))).toBeNull();
    cleanup();

    h.hangs = false;
    await mountChat();
    expect(await screen.findByText(chat("empty"))).toBeInTheDocument();
    cleanup();

    h.fails = true;
    await mountChat();
    expect(await screen.findByRole("alert")).toHaveTextContent(chat("loadFailed"));
    expect(screen.queryByText(chat("empty"))).toBeNull();

    h.fails = false;
    h.page = { rows: [conversation()], total: 1 };
    fireEvent.click(screen.getByRole("button", { name: chat("retry") }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  it("wiersz: rodzaj, osoby, wiadomości, aktywność, znikanie, zgłoszenia", async () => {
    h.page = {
      rows: [
        conversation({
          kind: "group",
          participant_count: 5,
          message_count: 120,
          message_ttl_seconds: 604_800,
          open_reports: 2,
        }),
      ],
      total: 1,
    };
    await mountChat();
    const cells = await firstRow();
    expect(cells[0]).toBe(chat("kindCircle"));
    expect(cells[1]).toBe("5");
    expect(cells[2]).toBe("120");
    expect(document.querySelector("time")).toHaveAttribute("datetime", "2026-08-30T07:15:00.000Z");
    expect(cells[4]).toBe(chat("disappearAfter", { count: 7 }));
    expect(
      screen.getByRole("link", { name: chat("openReportsLink", { count: 2 }) }),
    ).toHaveAttribute("href", "/admin/community#user-reports");
  });

  it("rozmowa bez wiadomości i bez znikania mówi to słowem, nie pustą komórką", async () => {
    h.page = { rows: [conversation({ last_message_at: null, message_count: 0 })], total: 1 };
    await mountChat();
    expect(await firstRow()).toEqual([
      chat("kindDirect"),
      "2",
      "0",
      chat("noActivity"),
      chat("disappearOff"),
      "0",
    ]);
  });

  it("kolejna strona i inny rozmiar strony pytają bazę od nowa", async () => {
    h.page = { rows: [conversation()], total: 120 };
    await mountChat();
    await screen.findByRole("table");
    expect(h.calls).toEqual([{ page: 1, pageSize: 50 }]);

    fireEvent.click(screen.getByRole("button", { name: t("admin.pagination.next") }));
    await waitFor(() => expect(h.calls.at(-1)).toEqual({ page: 2, pageSize: 50 }));

    const perPage = screen.getByRole("combobox", { name: t("admin.pagination.perPage") });
    fireEvent.keyDown(perPage, { key: "ArrowDown" });
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "100" }));
    // Zmiana rozmiaru wraca na pierwszą stronę: druga po 100 to inne wiersze.
    await waitFor(() => expect(h.calls.at(-1)).toEqual({ page: 1, pageSize: 100 }));
  });

  it("nie ma naruszeń axe", async () => {
    h.page = { rows: [conversation({ open_reports: 1 })], total: 1 };
    const { container } = await mountChat();
    await screen.findByRole("table");
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });
});
