// Panel analizy na PRAWDZIWYM silniku i słowniku: co redaktor widzi dla słabej
// i dobrej treści, w obu językach, bez frazy i bez dostępu do Google.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import i18n from "@/lib/i18n";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { ContentPerformance } from "@/lib/analytics/gscPerformance.functions";
import type { SearchTotals } from "@/lib/analytics/gscPerformance";
import type { ActiveContent } from "@/lib/content/contentEngine";
import { EMPTY_TARGETS, type ContentTargets } from "@/lib/seo/contentAnalysis/targets";
import type { ContentAnalysisPanelProps } from "../ContentAnalysisPanel";

const h = vi.hoisted(() => ({
  isAdmin: true,
  targets: null as unknown as ContentTargets,
  change: vi.fn<(patch: Partial<ContentTargets>) => void>(),
  sites: { configured: true, sites: [{ siteUrl: "sc-domain:example.com" }] },
  performance: null as ContentPerformance | null,
  asked: [] as Array<Record<string, unknown>>,
}));

vi.mock("../useContentTargets", () => ({
  useContentTargets: () => ({
    targets: h.targets,
    state: "idle",
    change: h.change,
    retry: () => {},
  }),
  useKeyphraseUsage: () => undefined,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: () => Promise.resolve({ data: "analizy" }) },
}));
vi.mock("@/lib/useSiteSetting", () => ({
  useSiteSetting: <T extends object>(_key: string, defaults: T): T => defaults,
}));
vi.mock("@/lib/seo/useTenantPublicOrigin", () => ({
  useTenantPublicOrigin: () => "https://example.com",
}));
vi.mock("@/lib/tenant", () => ({ useCurrentTenantId: () => "t-1" }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ isAdmin: h.isAdmin }) }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/analytics/gsc.functions", () => ({
  listGscSites: () => Promise.resolve(h.sites),
}));
vi.mock("@/lib/analytics/gscPerformance.functions", () => ({
  getContentPerformance: ({ data }: { data: Record<string, unknown> }) => {
    h.asked.push(data);
    return h.performance ? Promise.resolve(h.performance) : Promise.reject(new Error("503"));
  },
}));

const { ContentAnalysisPanel } = await import("../ContentAnalysisPanel");

const html = (text: string | null): ActiveContent => ({ html: text, blocks: null, builder: null });
const BODY = `
  <p>W dzisiejszych czasach strategia bezpieczeństwa jest ważna i każdy o niej mówi.</p>
  <h1>Drugi tytuł</h1>
  <p>${"Państwa członkowskie prowadzą długie negocjacje w sprawie budżetu. ".repeat(20)}</p>
  <img src="/a.jpg">`;

const props = (over: Partial<ContentAnalysisPanelProps> = {}): ContentAnalysisPanelProps => ({
  entity: { kind: "post", id: "p-1" },
  slug: "strategia",
  pathSourcePageId: "blog",
  noindex: false,
  title: { pl: "Strategia bezpieczeństwa UE", en: "EU security strategy" },
  excerpt: { pl: "Opis", en: null },
  seoTitle: { pl: null, en: null },
  seoDescription: { pl: null, en: null },
  content: { pl: html(BODY), en: html(null) },
  takeaways: { pl: [], en: [] },
  authorCount: 1,
  published: true,
  publishedAt: "2020-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  ...over,
});

const totals = (over: Partial<SearchTotals> = {}): SearchTotals => ({
  clicks: 0,
  impressions: 0,
  ctr: 0,
  position: null,
  ...over,
});
const performance = (over: Partial<ContentPerformance> = {}): ContentPerformance => ({
  configured: true,
  periods: {
    current: { startDate: "2026-01-04", endDate: "2026-01-31" },
    previous: { startDate: "2025-12-07", endDate: "2026-01-03" },
  },
  totals: {
    current: totals({ clicks: 40, impressions: 1000, ctr: 0.04, position: 6 }),
    previous: totals({ clicks: 200, impressions: 3000, ctr: 0.066, position: 3 }),
  },
  ai: null,
  queries: [
    {
      query: "strategia ue 2026",
      totals: {
        current: totals({ clicks: 9, impressions: 300, position: 4 }),
        previous: totals(),
      },
    },
  ],
  shared: [],
  ...over,
});

const openView = (name: string) => {
  const tab = screen.getByRole("tab", { name });
  fireEvent.mouseDown(tab, { button: 0 });
};

beforeEach(async () => {
  await i18n.changeLanguage("pl");
  h.isAdmin = true;
  h.targets = { ...EMPTY_TARGETS, keyphrase: { pl: "strategia bezpieczeństwa", en: "" } };
  h.change.mockReset();
  h.performance = performance();
  h.asked = [];
});

describe("ocena treści", () => {
  it("słaba treść: wynik, kolejka poprawek z instrukcją i fragmentem tekstu", () => {
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    expect(screen.getByText(/^\d+ na 100$/)).toBeInTheDocument();
    expect(screen.getByText("Zacznij od tego")).toBeInTheDocument();
    openView("Wszystkie reguły");
    const lead = screen.getByText("Odpowiedź w pierwszym akapicie").closest("details");
    expect(within(lead as HTMLElement).getByText(/rozbiegówką/)).toBeInTheDocument();
    expect(within(lead as HTMLElement).getByText("Co zrobić")).toBeInTheDocument();
    expect(
      within(lead as HTMLElement)
        .getByRole("link")
        .getAttribute("href"),
    ).toMatch(/^https:/);
  });

  it("wersja bez treści mówi to wprost zamiast pokazać zero", () => {
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "EN" }), { button: 0 });
    expect(screen.getByText("Brak treści do oceny")).toBeInTheDocument();
    expect(screen.queryByText(/na 100$/)).toBeNull();
  });

  it("żaden komunikat nie zostawia pustych parametrów ani gołych kluczy", () => {
    const { container } = renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    openView("Wszystkie reguły");
    expect(container.textContent).not.toMatch(/\{\{|adminContentAnalysis|undefined|NaN/);
    openView("Strategia i normy");
    expect(container.textContent).not.toMatch(/\{\{|adminContentAnalysis|undefined|NaN/);
  });

  it("noindex ogranicza wynik i jest pierwszy na liście", () => {
    renderWithQueryClient(<ContentAnalysisPanel {...props({ noindex: true })} />);
    expect(screen.getByText(/Wynik ograniczony do 49/)).toBeInTheDocument();
    const first = screen.getByText("Zacznij od tego").closest("section");
    expect(within(first as HTMLElement).getAllByRole("listitem")[0]).toHaveTextContent(
      "Dostępność dla wyszukiwarki",
    );
  });
});

describe("cel treści", () => {
  it("fraza i synonimy zapisują się dla bieżącego języka", () => {
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    fireEvent.change(screen.getByLabelText("Fraza główna"), { target: { value: "obronność" } });
    expect(h.change).toHaveBeenLastCalledWith({ keyphrase: { pl: "obronność", en: "" } });
    fireEvent.change(screen.getByLabelText("Synonimy"), {
      target: { value: "polityka obronna, , Polityka obronna; armia" },
    });
    expect(h.change).toHaveBeenLastCalledWith({
      synonyms: { pl: ["polityka obronna", "armia"], en: [] },
    });
  });
});

describe("wyniki w Google", () => {
  it("diagnozuje spadek i podaje plan, a zapytanie można ustawić jako frazę", async () => {
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    openView("Wyniki w Google");
    expect(await screen.findByText("Strona straciła pozycje")).toBeInTheDocument();
    expect(h.asked[0]).toEqual({
      siteUrl: "sc-domain:example.com",
      pageUrl: "https://example.com/analizy/strategia",
      days: 28,
      compare: "previous",
    });
    expect(screen.getByText(/nie ma wśród zapytań tej strony/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ustaw jako frazę" }));
    expect(h.change).toHaveBeenLastCalledWith({
      keyphrase: { pl: "strategia ue 2026", en: "" },
    });
  });

  it("nie pyta Google, dopóki redaktor nie otworzy zakładki", async () => {
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    await Promise.resolve();
    expect(h.asked).toHaveLength(0);
  });

  it.each([
    ["redaktor bez uprawnień", { isAdmin: false }, {}, "Wyniki z Google widzi administrator."],
    ["szkic", {}, { published: false }, /Treść nie jest opublikowana/],
  ])("%s dostaje wyjaśnienie, a nie błąd", (_name, state, over, message) => {
    Object.assign(h, state);
    renderWithQueryClient(<ContentAnalysisPanel {...props(over)} />);
    openView("Wyniki w Google");
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(h.asked).toHaveLength(0);
  });

  it("awaria Google daje ponowienie", async () => {
    h.performance = null;
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    openView("Wyniki w Google");
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się pobrać danych");
    h.performance = performance();
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button"));
    await waitFor(() => expect(screen.getByText("Strona straciła pozycje")).toBeInTheDocument());
  });
});
