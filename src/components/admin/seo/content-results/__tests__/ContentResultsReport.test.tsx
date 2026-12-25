// Przegląd ocen i ruchu na PRAWDZIWYM silniku: lista, kolejki pracy, ocenianie
// zaległych treści i stany, w których brakuje jednego ze źródeł.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import i18n from "@/lib/i18n";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { PageMetrics, SitePageMetrics } from "@/lib/analytics/gscPerformance.functions";
import type { SearchTotals } from "@/lib/analytics/gscPerformance";
import { scoreKey, type StoredScore } from "@/lib/seo/contentScores";

const h = vi.hoisted(() => ({
  isAdmin: true,
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  scores: new Map() as Map<string, StoredScore> | null,
  scan: vi.fn<() => Promise<{ scanned: number; due: number }>>(),
  metrics: null as SitePageMetrics | null,
}));

vi.mock("@/integrations/supabase/client", () => {
  const read = (table: string) => {
    const result = { data: h.tables[table] ?? [], error: null, count: h.tables[table]?.length };
    const chain: Record<string, unknown> = {
      then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
    };
    for (const name of ["select", "eq", "is", "order", "limit", "range"]) chain[name] = () => chain;
    return chain;
  };
  return {
    supabase: {
      from: read,
      rpc: (name: string, args: Record<string, unknown>) => {
        if (name !== "page_full_paths") throw new Error(`nieznane RPC ${name}`);
        const data = (args._page_ids as string[]).map((id) => ({
          page_id: id,
          full_path: id === "blog" ? "analizy" : `sciezka/${id}`,
        }));
        return Promise.resolve({ data, error: null });
      },
    },
  };
});
vi.mock("@/lib/seo/contentMeasurements", () => ({
  contentScoresKey: (tenantId: string) => ["content-scores", tenantId],
  linkReportKey: (tenantId: string) => ["seo-links", tenantId],
  fetchScoreOverview: () => Promise.resolve(h.scores),
}));
vi.mock("@/lib/seo/contentLinks.functions", () => ({ scanContentNow: h.scan }));
vi.mock("@/lib/seo/useStaticHomepage", () => ({
  useStaticHomepage: () => ({
    reading: {},
    homepageMode: "static_page",
    staticHomepage: { data: { id: "home" }, isPending: false },
  }),
}));
vi.mock("@/lib/useSiteSetting", () => ({
  useSiteSetting: <T extends object>(_key: string, defaults: T): T => defaults,
}));
vi.mock("@/lib/seo/useTenantPublicOrigin", () => ({
  useTenantPublicOrigin: () => "https://example.com",
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ isAdmin: h.isAdmin }) }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/analytics/gsc.functions", () => ({
  listGscSites: () =>
    Promise.resolve({ configured: true, sites: [{ siteUrl: "sc-domain:example.com" }] }),
}));
vi.mock("@/lib/analytics/gscPerformance.functions", () => ({
  getPageMetrics: () => (h.metrics ? Promise.resolve(h.metrics) : Promise.reject(new Error("503"))),
}));

const { ContentResultsReport } = await import("../ContentResultsReport");

const row = (over: Record<string, unknown>) => ({
  editor: "richtext",
  title_pl: "Tytuł",
  title_en: "",
  excerpt_pl: null,
  excerpt_en: null,
  takeaways_pl: null,
  takeaways_en: null,
  seo_title_pl: null,
  seo_title_en: null,
  seo_description_pl: null,
  seo_description_en: null,
  seo_noindex: false,
  published_at: "2025-01-10T00:00:00Z",
  updated_at: "2025-02-01T00:00:00Z",
  author_id: "a-1",
  parent_page_id: "blog",
  ...over,
});
const stored = (score: number, over: Partial<StoredScore> = {}): StoredScore => ({
  score,
  previous: null,
  groups: { seo: score, aeo: score, geo: score, readability: score, trust: score },
  openChecks: 3,
  scoredAt: "2026-01-02T00:00:00Z",
  stale: false,
  ...over,
});
const totals = (clicks: number, impressions: number): SearchTotals => ({
  clicks,
  impressions,
  ctr: impressions ? clicks / impressions : 0,
  position: impressions ? 5 : null,
});
const none = { current: totals(0, 0), previous: totals(0, 0) };
const page = (path: string, current: SearchTotals, previous = current): PageMetrics => ({
  page: `https://example.com${path}`,
  search: { current, previous },
  ai: none,
  discover: none,
});
const metrics = (pages: PageMetrics[]): SitePageMetrics => ({
  configured: true,
  periods: {
    current: { startDate: "2026-01-04", endDate: "2026-01-31" },
    previous: { startDate: "2025-12-07", endDate: "2026-01-03" },
  },
  pages,
});
const pl = (kind: "post" | "page", id: string) => scoreKey({ kind, id }, "pl");

const show = () => renderWithQueryClient(<ContentResultsReport tenantId="t-1" />);

beforeEach(async () => {
  await i18n.changeLanguage("pl");
  h.isAdmin = true;
  h.tables = {
    posts: [
      row({ id: "weak", slug: "slaby", title_pl: "Słaby, ale widoczny" }),
      row({ id: "good", slug: "dobry", title_pl: "Dobry i niewidoczny" }),
    ],
    pages: [row({ id: "home", slug: "main", title_pl: "Strona główna", title_en: "Homepage" })],
    content_seo_targets: [],
  };
  h.scores = new Map([
    [pl("post", "weak"), stored(42, { previous: 35 })],
    [pl("post", "good"), stored(91)],
    [pl("page", "home"), stored(70)],
    [scoreKey({ kind: "page", id: "home" }, "en"), stored(70)],
  ]);
  h.scan.mockReset();
  h.metrics = metrics([
    page("/analizy/slaby", totals(40, 4000)),
    page("/analizy/dobry", totals(1, 30)),
    page("/", totals(300, 2000)),
  ]);
});

describe("lista treści", () => {
  it("łączy ocenę z ruchem po adresie, także strony głównej, i linkuje do edytora", async () => {
    show();
    // Ruch dochodzi po liście - bez niego nie ma ani kolumn, ani kolejek.
    await screen.findByText("4000");
    const weak = (await screen.findByRole("link", { name: "Słaby, ale widoczny" })).closest("tr");
    const cells = within(weak as HTMLElement);
    expect(cells.getByText("42")).toBeInTheDocument();
    expect(cells.getByText("+7 od poprzedniej oceny")).toBeInTheDocument();
    expect(cells.getByText("4000")).toBeInTheDocument();
    expect(cells.getByText("Popraw najpierw")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Słaby, ale widoczny" })).toHaveAttribute(
      "href",
      "/admin/posts/slaby",
    );
    const home = screen.getByRole("link", { name: "Strona główna" }).closest("tr");
    expect(within(home as HTMLElement).getByText("300")).toBeInTheDocument();
  });

  it("kolejka zawęża listę i podaje działanie", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: /^Podlinkuj/ }));
    expect(screen.getByRole("link", { name: "Dobry i niewidoczny" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Słaby, ale widoczny" })).toBeNull();
    expect(screen.getByText(/Dodaj linki z popularnych treści/)).toBeInTheDocument();
  });

  it("nagłówek kolumny sortuje i mówi o tym czytnikowi ekranu", async () => {
    show();
    await screen.findByText("4000");
    const header = await screen.findByRole("columnheader", { name: "Ocena" });
    fireEvent.click(within(header).getByRole("button", { name: "Ocena" }));
    expect(header).toHaveAttribute("aria-sort", "ascending");
    const titles = screen
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getByRole("link").textContent);
    expect(titles).toEqual(["Słaby, ale widoczny", "Strona główna", "Dobry i niewidoczny"]);
  });

  it("wersja angielska pokazuje tylko treści z angielskim tytułem", async () => {
    show();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "EN" }), { button: 0 });
    expect(await screen.findByRole("link", { name: "Homepage" })).toBeInTheDocument();
    expect(screen.queryByText("Słaby, ale widoczny")).toBeNull();
  });

  it("mała próba: karta trafności mówi, ilu treści brakuje, zamiast liczyć", async () => {
    show();
    expect(await screen.findByText(/Potrzeba co najmniej 20/)).toBeInTheDocument();
  });
});

describe("ocenianie zaległych", () => {
  it("opróżnia kolejkę porcjami, a potem pokazuje nowe oceny", async () => {
    h.scores = new Map([[pl("post", "good"), stored(91)]]);
    h.scan.mockResolvedValueOnce({ scanned: 1, due: 2 }).mockImplementationOnce(async () => {
      h.scores = new Map([
        [pl("post", "good"), stored(91)],
        [pl("post", "weak"), stored(42)],
        [pl("page", "home"), stored(70)],
        [scoreKey({ kind: "page", id: "home" }, "en"), stored(70)],
      ]);
      return { scanned: 1, due: 1 };
    });
    show();
    expect(await screen.findByText("Treści bez aktualnej oceny: 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Oceń teraz" }));
    expect(await screen.findByText("42")).toBeInTheDocument();
    expect(h.scan).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Oceń teraz" })).toBeNull();
  });

  it("porcja bez postępu kończy pracę zamiast pytać serwer bez końca", async () => {
    h.scores = new Map();
    h.scan.mockResolvedValue({ scanned: 0, due: 3 });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Oceń teraz" }));
    expect(await screen.findByRole("button", { name: "Oceń teraz" })).toBeInTheDocument();
    expect(h.scan).toHaveBeenCalledTimes(1);
  });

  it("awaria: komunikat i ponowienie", async () => {
    h.scores = new Map();
    h.scan.mockRejectedValueOnce(new Error("503")).mockResolvedValue({ scanned: 0, due: 0 });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Oceń teraz" }));
    expect(await screen.findByText(/Ocenianie się nie powiodło/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /ponów|spróbuj/i }));
    await waitFor(() => expect(h.scan).toHaveBeenCalledTimes(2));
  });
});

describe("brak jednego ze źródeł", () => {
  it("baza bez migracji: ruch zostaje, a ekran mówi, czego brakuje", async () => {
    h.scores = null;
    show();
    expect(await screen.findByText(/po wdrożeniu migracji/)).toBeInTheDocument();
    expect(await screen.findByText("4000")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Oceń teraz" })).toBeNull();
  });

  it("redaktor bez roli admina: same oceny i zdanie, dlaczego", async () => {
    h.isAdmin = false;
    show();
    expect(await screen.findByText(/widzi tylko administracja/)).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Kliknięcia" })).toBeNull();
  });

  it("awaria Google nie zasłania ocen i daje się ponowić", async () => {
    h.metrics = null;
    show();
    expect(await screen.findByText("Nie udało się pobrać danych z Google.")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    h.metrics = metrics([page("/analizy/slaby", totals(40, 4000))]);
    fireEvent.click(screen.getByRole("button", { name: /ponów|spróbuj/i }));
    expect(await screen.findByText("4000")).toBeInTheDocument();
  });
});
