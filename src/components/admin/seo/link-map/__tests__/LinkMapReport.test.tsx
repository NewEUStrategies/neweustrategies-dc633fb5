// Ekran „Linki": od czego zaczyna, dokąd prowadzą działania i co widać, gdy
// czegoś brakuje.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import i18n from "@/lib/i18n";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { LinkedItem, LinkReport } from "@/lib/server/linkReport.server";

const h = vi.hoisted(() => ({
  report: null as LinkReport | null,
  failed: false,
  saved: [] as Array<Record<string, unknown>>,
  saveError: null as { code: string } | null,
  toastError: vi.fn<(message: string) => void>(),
  suggest: vi.fn<(args: { data: Record<string, unknown> }) => Promise<unknown[]>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Link: ({
    to,
    params,
    search,
    children,
  }: {
    to: string;
    params?: { slug: string };
    search?: { from?: string };
    children: ReactNode;
  }) => (
    <a
      href={to.replace("$slug", params?.slug ?? "") + (search?.from ? `?from=${search.from}` : "")}
    >
      {children}
    </a>
  ),
}));
vi.mock("@/lib/seo/contentLinks.functions", () => ({
  getLinkReport: () => (h.failed ? Promise.reject(new Error("503")) : Promise.resolve(h.report)),
}));
vi.mock("@/lib/seo/linkSuggestions.functions", () => ({ suggestInternalLinks: h.suggest }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      upsert: (row: Record<string, unknown>) => {
        h.saved.push({ table, ...row });
        return Promise.resolve({ error: h.saveError });
      },
    }),
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: h.toastError } }));

const { LinkMapReport } = await import("../LinkMapReport");

const item = (id: string, over: Partial<LinkedItem> = {}): LinkedItem => ({
  kind: "post",
  id,
  slug: id,
  path: `analizy/${id}`,
  title: { pl: `Tytuł ${id}`, en: "" },
  updatedAt: new Date().toISOString(),
  publishedAt: "2026-01-01T00:00:00Z",
  noindex: false,
  inbound: 5,
  inMenu: false,
  pillar: false,
  ...over,
});
const mount = () => renderWithQueryClient(<LinkMapReport tenantId="t-1" />);

beforeEach(async () => {
  await i18n.changeLanguage("pl");
  Object.assign(h, { failed: false, saved: [], saveError: null });
  h.toastError.mockReset();
  h.suggest.mockReset();
  h.report = { items: [item("a")], issues: [], waiting: 0 };
});

describe("LinkMapReport", () => {
  it("otwiera się na zepsutych linkach i prowadzi do tekstu oraz do przekierowania", async () => {
    h.report = {
      items: [item("a"), item("b", { inbound: 0 })],
      issues: [
        {
          source: "post/a",
          lang: "pl",
          path: "/stary-adres",
          anchor: "raport",
          status: "broken",
          moved: null,
        },
      ],
      waiting: 3,
    };
    mount();
    expect(await screen.findByText("/stary-adres")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Tytuł a/ })).toHaveAttribute("href", "/admin/posts/a");
    expect(screen.getByRole("link", { name: "Dodaj przekierowanie" })).toHaveAttribute(
      "href",
      "/admin/redirects?from=/stary-adres",
    );
    expect(screen.getByText(/jeszcze nieprzeczytane: 3/)).toBeInTheDocument();
  });

  it("bez błędów zaczyna od treści bez linków i podpowiada, skąd podlinkować", async () => {
    h.report = { items: [item("a"), item("b", { inbound: 0 })], issues: [], waiting: 0 };
    h.suggest.mockResolvedValue([
      { id: "z", slug: "zrodlo", path: "/analizy/zrodlo", title_pl: "Źródło", title_en: null },
    ]);
    mount();
    const row = await screen.findByRole("rowheader", { name: /Tytuł b/ });
    expect(screen.queryByRole("rowheader", { name: /Tytuł a/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Skąd podlinkować" }));
    expect(await within(row).findByRole("link", { name: "Źródło" })).toHaveAttribute(
      "href",
      "/admin/posts/zrodlo",
    );
    expect(h.suggest.mock.calls[0][0].data).toMatchObject({ postId: "b" });
  });

  it("gwiazdka zapisuje oznaczenie i od razu przenosi treść do filarowych", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Oznacz jako filarową: Tytuł a" }));
    expect(
      await screen.findByRole("button", { name: "Usuń oznaczenie filarowej: Tytuł a" }),
    ).toBeInTheDocument();
    expect(h.saved).toEqual([
      { table: "content_seo_targets", entity_type: "post", entity_id: "a", pillar: true },
    ]);
  });

  it("odmowa zapisu zostawia gwiazdkę bez zmian i mówi o tym", async () => {
    h.saveError = { code: "42501" };
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Oznacz jako filarową: Tytuł a" }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
    expect(
      screen.getByRole("button", { name: "Oznacz jako filarową: Tytuł a" }),
    ).toBeInTheDocument();
  });

  it("baza bez migracji i awaria odczytu to dwa różne komunikaty", async () => {
    h.report = null;
    const first = mount();
    expect(await screen.findByText(/po wdrożeniu migracji/)).toBeInTheDocument();
    first.unmount();
    h.failed = true;
    mount();
    expect(await screen.findByText("Nie udało się wczytać mapy linków.")).toBeInTheDocument();
  });
});
