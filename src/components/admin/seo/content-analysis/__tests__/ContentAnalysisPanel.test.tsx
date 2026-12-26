// Panel analizy na PRAWDZIWYM silniku i słowniku: co redaktor widzi dla słabej
// i dobrej treści, w obu językach, bez frazy i bez dostępu do Google.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import i18n from "@/lib/i18n";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type {
  ContentPerformance,
  KeyphraseHistory,
} from "@/lib/analytics/gscPerformance.functions";
import { positionWeeks } from "@/lib/analytics/positionHistory";
import type { SearchTotals } from "@/lib/analytics/gscPerformance";
import type { ActiveContent } from "@/lib/content/contentEngine";
import { EMPTY_TARGETS, type ContentTargets } from "@/lib/seo/contentAnalysis/targets";
import { DEFAULT_SEO_SETTINGS } from "@/lib/seo/settings";
import type { ContentAnalysisPanelProps } from "../ContentAnalysisPanel";

const h = vi.hoisted(() => ({
  isAdmin: true,
  targets: null as unknown as ContentTargets,
  usedBy: [] as string[] | undefined,
  change: vi.fn<(patch: Partial<ContentTargets>) => void>(),
  sites: { configured: true, sites: [{ siteUrl: "sc-domain:example.com" }] },
  performance: null as ContentPerformance | null,
  previousScore: null as { score: number; date: string } | null,
  saved: [] as Array<Record<string, unknown>>,
  changes: null as Array<{ changed_on: string; field: string }> | null,
  outcomes: null as Awaited<
    ReturnType<typeof import("@/lib/seo/contentMeasurements").fetchOutcomes>
  >,
  asked: [] as Array<Record<string, unknown>>,
  history: null as KeyphraseHistory | null,
  historyAsked: [] as Array<Record<string, unknown>>,
}));

vi.mock("../useContentTargets", () => ({
  useContentTargets: () => ({
    targets: h.targets,
    state: "idle",
    change: h.change,
    retry: () => {},
  }),
  useKeyphraseUsage: () => h.usedBy,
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
  getKeyphraseHistory: ({ data }: { data: Record<string, unknown> }) => {
    h.historyAsked.push(data);
    return Promise.resolve(h.history);
  },
}));

vi.mock("@/hooks/useDebouncedValue", () => ({ useDebouncedValue: <T,>(value: T): T => value }));

vi.mock("@/lib/seo/contentMeasurements", () => ({
  contentScoresKey: (tenantId: string) => ["content-scores", tenantId],
  fetchPreviousScore: () => Promise.resolve(h.previousScore),
  saveScores: (rows: Array<Record<string, unknown>>) => {
    h.saved.push(...rows);
    return Promise.resolve();
  },
  fetchChanges: () => Promise.resolve(h.changes),
  fetchOutcomes: () => Promise.resolve(h.outcomes),
}));

const { ContentAnalysisPanel } = await import("../ContentAnalysisPanel");
const { scoreContent } = await import("@/lib/seo/scoreContent");
const { loadAnalysisCopy } = await import("@/lib/seo/contentAnalysis/loadCopy");
await Promise.all([loadAnalysisCopy("pl"), loadAnalysisCopy("en")]);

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
  saved: true,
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
  discover: null,
  daily: null,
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
  h.usedBy = [];
  h.change.mockReset();
  h.performance = performance();
  h.asked = [];
  h.history = null;
  h.historyAsked = [];
  h.previousScore = null;
  h.saved = [];
  h.changes = null;
  h.outcomes = null;
});

/** Rozwija wszystko, co zwinięte - tekst zwiniętej karty nie istnieje w DOM. */
const expandAll = (): number => {
  const closed = screen.getAllByRole("button", { expanded: false });
  for (const button of closed) fireEvent.click(button);
  return closed.length;
};

describe("ocena treści", () => {
  it("słaba treść: wynik, kolejka poprawek z instrukcją i fragmentem tekstu", () => {
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    expect(screen.getByText(/^: \d+ na 100$/)).toBeInTheDocument();
    expect(screen.getByText("Zacznij od tego")).toBeInTheDocument();
    openView("Wszystkie reguły");
    fireEvent.click(screen.getByRole("button", { name: /Odpowiedź w pierwszym akapicie/ }));
    const lead = screen.getByText("Odpowiedź w pierwszym akapicie").closest("li");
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
    expect(expandAll()).toBeGreaterThan(30);
    expect(container.textContent).not.toMatch(/\{\{|adminContentAnalysis|undefined|NaN/);
    openView("Strategia i normy");
    // Trzy pozostałe etapy lejka i cztery obszary widoczności w odpowiedziach AI.
    expect(expandAll()).toBe(7);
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
      market: "all",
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

  it("pozycja na frazę główną: teraz, najlepiej i rok temu, z tabelą tygodni", async () => {
    h.performance = performance();
    h.targets = { ...EMPTY_TARGETS, keyphrase: { pl: "strategia UE", en: "" } };
    const row = (day: string, impressions: number, position: number) => ({
      keys: ["strategia ue", day],
      clicks: 2,
      impressions,
      ctr: 0.02,
      position,
    });
    h.history = {
      weeks: positionWeeks([row("2026-01-30", 80, 4.5), row("2025-08-01", 40, 2)], "2026-01-31"),
      queries: ["strategia ue"],
    };
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    openView("Wyniki w Google");
    const heading = await screen.findByText("Pozycja na frazę „strategia UE”");
    const section = within(heading.closest("section")!);
    expect(h.historyAsked[0]).toMatchObject({
      keyphrase: "strategia UE",
      lang: "pl",
      market: "all",
      pageUrl: expect.stringContaining("strategia"),
    });
    expect((await section.findByText("Teraz")).nextSibling).toHaveTextContent("4,5");
    expect(section.getByText("Najlepiej").nextSibling).toHaveTextContent("2,0");
    // Bez danych sprzed roku pokazujemy kreskę, nie zero.
    expect(section.getByText("Rok temu").nextSibling).toHaveTextContent("-");
    fireEvent.click(section.getByRole("button", { name: "Pokaż liczby w tabeli" }));
    expect(section.getAllByRole("row")).toHaveLength(3);
  });

  it("bez frazy głównej nie pytamy Google o jej pozycję", async () => {
    h.performance = performance();
    h.targets = EMPTY_TARGETS;
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    openView("Wyniki w Google");
    await screen.findByText("Zapytania");
    expect(h.historyAsked).toHaveLength(0);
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

describe("ocena w czasie", () => {
  const record = async (over: Partial<ContentAnalysisPanelProps>) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderWithQueryClient(<ContentAnalysisPanel {...props(over)} />);
      await vi.advanceTimersByTimeAsync(3000);
      return h.saved;
    } finally {
      vi.useRealTimers();
    }
  };

  it("przegląd treści liczy dokładnie tę samą ocenę, co edytor", async () => {
    const [fromEditor] = await record({});
    const { title, excerpt, seoTitle, seoDescription, takeaways, slug } = props();
    const fromReview = scoreContent(
      {
        kind: "post",
        id: "p-1",
        title: { pl: title.pl ?? "", en: title.en ?? "" },
        slug,
        homepage: false,
        noindex: false,
        excerpt,
        seoTitle,
        seoDescription,
        takeaways: { pl: takeaways.pl ?? null, en: takeaways.en ?? null },
        authorCount: 1,
        publishedAt: "2020-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
      { html: BODY, blocks: null, builder: null },
      "pl",
      {
        settings: DEFAULT_SEO_SETTINGS,
        origin: "https://example.com",
        targets: new Map([["post/p-1", h.targets]]),
      },
    );
    expect(fromReview).toEqual(fromEditor);
  });

  it("nie zapisuje oceny, dopóki nie wie, czy fraza się powtarza", async () => {
    h.usedBy = undefined;
    expect(await record({})).toEqual([]);
  });

  it("zapisuje ocenę opublikowanej, zapisanej treści - raz, z wersją treści", async () => {
    const saved = await record({});
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      entity_type: "post",
      entity_id: "p-1",
      lang: "pl",
      content_updated_at: "2026-01-01T00:00:00Z",
    });
    expect(saved[0].score).toBeGreaterThan(0);
  });

  it("nie zapisuje oceny szkicu ani niezapisanych zmian", async () => {
    expect(await record({ published: false })).toHaveLength(0);
    expect(await record({ saved: false })).toHaveLength(0);
  });

  it("pokazuje poprzednią ocenę z datą", async () => {
    h.previousScore = { score: 31, date: "2025-12-01" };
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    expect(await screen.findByText(/poprzednio 31/)).toBeInTheDocument();
  });
});

describe("skutki zmian i czytania", () => {
  const day = (offset: number) => {
    const date = new Date(Date.UTC(2026, 0, 31 - offset));
    return date.toISOString().slice(0, 10);
  };
  const series = (value: (offset: number) => number) =>
    Array.from({ length: 112 }, (_, i) => ({
      date: day(111 - i),
      clicks: value(111 - i),
      impressions: value(111 - i) * 20,
    }));

  it("zmiana dostaje numer, werdykt na tle serwisu i zastrzeżenie, że to nie dowód", async () => {
    // Strona po zmianie zbiera trzy razy więcej, reszta serwisu stoi.
    h.performance = performance({
      daily: { page: series((o) => (o < 30 ? 30 : 10)), site: series(() => 1000) },
    });
    h.changes = [
      { changed_on: day(30), field: "title_pl" },
      // Druga wersja językowa ma inny adres - jej zmiana tu nie należy.
      { changed_on: day(50), field: "title_en" },
    ];
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    openView("Wyniki w Google");
    expect(await screen.findByText(/Lepiej niż reszta serwisu o \d+%/)).toBeInTheDocument();
    expect(screen.getByText(/Wskazówka, nie dowód/)).toBeInTheDocument();
    expect(screen.queryByText(/Za mało danych sprzed zmiany/)).toBeNull();
    // Te same liczby są w tabeli pod wykresem.
    fireEvent.click(screen.getByRole("button", { name: "Pokaż liczby w tabeli" }));
    const table = screen.getByRole("columnheader", { name: "Tydzień" }).closest("table");
    expect(within(table as HTMLElement).getAllByRole("row")).toHaveLength(17);
  });

  it("baza bez migracji: panel mówi, czego brakuje, zamiast pokazać zera", async () => {
    h.performance = performance({
      daily: { page: series(() => 5), site: series(() => 100) },
    });
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    openView("Wyniki w Google");
    expect(await screen.findByText(/Dziennik zmian zacznie działać/)).toBeInTheDocument();
    expect(await screen.findByText(/Te liczby pojawią się po wdrożeniu/)).toBeInTheDocument();
  });

  it("skutki czytania: konwersje, powroty i czas - także bez konektora Google", async () => {
    h.sites = { configured: false, sites: [] };
    const none = {
      visits: 0,
      newsletter: 0,
      forms: 0,
      checkouts: 0,
      readers: 0,
      returning: 0,
      timed: 0,
      median_dwell_ms: null,
    };
    h.outcomes = {
      current: {
        ...none,
        visits: 420,
        newsletter: 17,
        readers: 200,
        returning: 50,
        timed: 150,
        median_dwell_ms: 95_000,
      },
      previous: none,
    };
    try {
      renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
      openView("Wyniki w Google");
      expect(await screen.findByText("Zapisy na newsletter")).toBeInTheDocument();
      expect(screen.getByText("17")).toBeInTheDocument();
      expect(screen.getByText("25%")).toBeInTheDocument();
      expect(screen.getByText("1:35")).toBeInTheDocument();
    } finally {
      h.sites = { configured: true, sites: [{ siteUrl: "sc-domain:example.com" }] };
    }
  });
});

describe("wyjaśnienia pojęć", () => {
  const explained = (term: string) => screen.getAllByRole("button", { name: `Co znaczy: ${term}` });

  it("każde pole celu i każda grupa oceny ma znak z wyjaśnieniem", () => {
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    for (const term of ["Fraza główna", "Synonimy", "Etap lejka", "Zamiar", "Wynik", "SEO", "AEO"])
      expect(explained(term)).toHaveLength(1);
  });

  it("pole czyta wyjaśnienie razem z sobą, a etap wylicza wszystkie wartości", () => {
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    const id = screen.getByLabelText("Etap lejka").getAttribute("aria-describedby") ?? "";
    const text = document.getElementById(id)?.textContent ?? "";
    for (const stage of ["Świadomość", "Rozważanie", "Decyzja", "Utrzymanie"])
      expect(text).toContain(`${stage}: `);
    expect(text).not.toContain("adminContentAnalysis");
  });

  it("stuknięcie pokazuje wyjaśnienie - na telefonie nie ma najechania", async () => {
    renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    fireEvent.click(explained("Fraza główna")[0]);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/które ktoś wpisze w Google/);
  });
});

describe("propozycja nazwy", () => {
  const TARGETS = { ...EMPTY_TARGETS, keyphrase: { pl: "strategia bezpieczeństwa UE", en: "" } };

  it("podaje tytuły z frazą i adres dla szkicu", () => {
    h.targets = TARGETS;
    renderWithQueryClient(
      <ContentAnalysisPanel {...props({ published: false, publishedAt: null, slug: "wpis-1" })} />,
    );
    expect(
      screen.getByRole("button", {
        name: "Kopiuj: Strategia bezpieczeństwa UE: przyczyny, skutki i dane",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Kopiuj: strategia-bezpieczenstwa-ue" }),
    ).toBeInTheDocument();
  });

  it("opublikowanej treści nie namawia do zmiany adresu", () => {
    h.targets = TARGETS;
    renderWithQueryClient(<ContentAnalysisPanel {...props({ slug: "wpis-1" })} />);
    expect(screen.getByText(/zostaw obecny adres/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /strategia-bezpieczenstwa-ue/ })).toBeNull();
  });

  it("bez frazy prosi o nią i pokazuje wzór, a strony głównej nie dotyczy", () => {
    h.targets = EMPTY_TARGETS;
    const { unmount } = renderWithQueryClient(<ContentAnalysisPanel {...props()} />);
    expect(screen.getByText(/Wpisz frazę główną, a wstawimy/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Kopiuj/ })).toBeNull();
    unmount();
    renderWithQueryClient(<ContentAnalysisPanel {...props({ homepage: true })} />);
    expect(screen.queryByText("Propozycja nazwy")).toBeNull();
  });
});
