// Raporty treści i serwisu z Search Console: kto może pytać, o czyje adresy,
// co jedzie do Google i co zostaje z raportu, gdy zawiedzie część dodatkowa.
// ZERO SIECI I SEKRETÓW: `fetch` jest atrapą, klucze i domeny są testowe.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { callServerFn, validateServerFnInput, type ServerFnContext } from "@/test/serverFnHarness";
import { clearReportCache } from "@/lib/analytics/gscCache.server";
import { EFFECT_DAYS } from "@/lib/analytics/contentEffect";
import { invalidateTenantDirectoryCache } from "@/lib/server/tenant.server";

vi.mock("@tanstack/react-start", async () => {
  const { serverFnStubModule } = await import("@/test/serverFnHarness");
  return serverFnStubModule();
});
vi.mock("@/integrations/supabase/require-staff", () => ({
  requireStepUp: { name: "requireStepUp" },
}));

const TENANT = "11111111-1111-4111-8111-111111111111";
const OTHER_TENANT = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";
const EDITOR = "55555555-5555-4555-8555-555555555555";

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        limit: () =>
          Promise.resolve({
            data: [
              { id: TENANT, slug: "a", domain: "example.com", is_default: true },
              { id: OTHER_TENANT, slug: "b", domain: "b.example.org", is_default: false },
            ],
            error: null,
          }),
      }),
    }),
  },
}));

const {
  getContentPerformance,
  getKeyphraseHistory,
  getPageMetrics,
  getSitePerformance,
  pageFilterExpression,
} = await import("../gscPerformance.functions");
type History = Awaited<ReturnType<typeof getKeyphraseHistory>>;
type Pages = Awaited<ReturnType<typeof getPageMetrics>>;
type Content = Awaited<ReturnType<typeof getContentPerformance>>;
type Site = Awaited<ReturnType<typeof getSitePerformance>>;

interface Body {
  startDate: string;
  endDate: string;
  dimensions: string[];
  rowLimit: number;
  scope?: string;
  type?: string;
  dimensionFilterGroups?: Array<{
    filters?: Array<{ dimension: string; operator: string; expression: string }>;
    filterLists?: Array<{ dimension: string; expressions: string[] }>;
  }>;
}

const fetchMock = vi.fn<(input: string, init: RequestInit) => Promise<Response>>();
const bodies = (): Body[] =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)) as Body);

/** Odpowiedź zależna od treści żądania - raport składa się z kilku kwerend naraz. */
function google(answer: (body: Body) => { status?: number; rows?: unknown[] }): void {
  fetchMock.mockImplementation((_url, init) => {
    const { status = 200, rows } = answer(JSON.parse(String(init.body)) as Body);
    return Promise.resolve(new Response(JSON.stringify({ rows }), { status }));
  });
}

function caller(userId = ADMIN): { context: ServerFnContext } {
  const profile = {
    select: () => profile,
    eq: () => profile,
    maybeSingle: () => Promise.resolve({ data: { tenant_id: TENANT }, error: null }),
  };
  return {
    context: {
      userId,
      supabase: {
        from: () => profile,
        rpc: () => Promise.resolve({ data: userId === ADMIN, error: null }),
      },
    },
  };
}

const SITE = "sc-domain:example.com";
const PAGE = "https://www.example.com/analizy/strategia/";
const content = (data: object = {}, who = caller()) =>
  callServerFn<Content>(getContentPerformance, {
    data: { siteUrl: SITE, pageUrl: PAGE, ...data },
    ...who,
  });
const site = (data: object = {}, who = caller()) =>
  callServerFn<Site>(getSitePerformance, { data: { siteUrl: SITE, ...data }, ...who });

const pages = (data: object = {}, who = caller()) =>
  callServerFn<Pages>(getPageMetrics, { data: { siteUrl: SITE, ...data }, ...who });

const history = (data: object = {}, who = caller()) =>
  callServerFn<History>(getKeyphraseHistory, {
    data: { siteUrl: SITE, pageUrl: PAGE, lang: "pl", keyphrase: "strategia unii", ...data },
    ...who,
  });

/** Zapytanie o zwykłe wyniki wyszukiwania - bez AI i bez Discover. */
const isSearch = (body: Body) => !body.scope && !body.type;

const row = (keys: string[], clicks: number, impressions: number, position = 5) => ({
  keys,
  clicks,
  impressions,
  ctr: clicks / impressions,
  position,
});

beforeEach(() => {
  vi.stubEnv("LOVABLE_API_KEY", "klucz-bramki-tylko-do-testu");
  vi.stubEnv("GOOGLE_SEARCH_CONSOLE_API_KEY", "klucz-konektora-tylko-do-testu");
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  fetchMock.mockReset();
  google(() => ({}));
  invalidateTenantDirectoryCache();
  clearReportCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("granice dostępu", () => {
  it.each([
    ["wynik treści", content],
    ["wynik serwisu", site],
    ["ruch stron", pages],
    ["pozycja na frazę", history],
  ])("%s: redaktor bez roli admina nie dociera do Google", async (_name, read) => {
    await expect(read({}, caller(EDITOR))).rejects.toThrow("Forbidden: admin role required");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("cudza właściwość i cudzy adres są odrzucane przed wywołaniem bramki", async () => {
    await expect(site({ siteUrl: "sc-domain:b.example.org" })).rejects.toThrow();
    await expect(pages({ siteUrl: "sc-domain:b.example.org" })).rejects.toThrow();
    await expect(content({ siteUrl: "sc-domain:b.example.org" })).rejects.toThrow();
    await expect(history({ siteUrl: "sc-domain:b.example.org" })).rejects.toThrow();
    await expect(history({ pageUrl: "https://b.example.org/plan" })).rejects.toThrow();
    await expect(content({ pageUrl: "https://b.example.org/plan" })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("walidacja: tylko znane okresy i pełny adres strony", async () => {
    const check = (data: object) =>
      validateServerFnInput(getContentPerformance, { siteUrl: SITE, pageUrl: PAGE, ...data });
    expect(() => check({ days: 3 })).toThrow();
    expect(() => check({ compare: "decade" })).toThrow();
    expect(() => check({ market: "mars" })).toThrow();
    expect(() => check({ pageUrl: "analizy/strategia" })).toThrow();
    expect(() => check({ days: 84, compare: "year" })).not.toThrow();
  });
});

describe("pozycja na frazę", () => {
  it("rok danych jednej strony, a w nich tylko zapytania o tę frazę, także odmienioną", async () => {
    google((body) => {
      const day = body.endDate;
      return {
        rows: [
          row(["strategia unii", day], 4, 60, 3),
          row(["strategie unii", day], 1, 20, 7),
          row(["pogoda warszawa", day], 9, 900, 1),
        ],
      };
    });
    const result = await history({ market: "pl" });
    const [body] = bodies();
    expect(bodies()).toHaveLength(1);
    expect(body.dimensions).toEqual(["query", "date"]);
    expect(Date.parse(body.endDate) - Date.parse(body.startDate)).toBe(363 * 86_400_000);
    expect(JSON.stringify(body.dimensionFilterGroups)).toContain("strategia");
    expect(JSON.stringify(body.dimensionFilterGroups)).toContain("POL");
    expect(result?.queries).toEqual(["strategia unii", "strategie unii"]);
    expect(result?.weeks.at(-1)).toMatchObject({ impressions: 80, position: 4 });
  });

  it("brak połączenia z Search Console to `null`, a nie pusta historia", async () => {
    vi.stubEnv("GOOGLE_SEARCH_CONSOLE_API_KEY", "");
    expect(await history()).toBeNull();
  });
});

describe("wynik treści", () => {
  it("filtr obejmuje warianty www i ukośnika, a nie inne strony", () => {
    const re = new RegExp(pageFilterExpression("https://example.com/analizy/a.b/"));
    expect(re.test("https://www.example.com/analizy/a.b")).toBe(true);
    expect(re.test("http://example.com/analizy/a.b/")).toBe(true);
    expect(re.test("https://example.com/analizy/aXb")).toBe(false);
    expect(re.test("https://example.com/analizy/a.b/komentarze")).toBe(false);
  });

  it("sumy pochodzą z kwerendy bez wymiarów, a porównanie z okresu tej samej długości", async () => {
    google((body) =>
      body.dimensions.length === 0 && isSearch(body) ? { rows: [row([], 40, 1000)] } : {},
    );
    const result = await content();
    expect(result.configured).toBe(true);
    expect(result.totals.current).toEqual({
      clicks: 40,
      impressions: 1000,
      ctr: 0.04,
      position: 5,
    });
    const span = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
    const { current, previous } = result.periods;
    expect(span(current.startDate, current.endDate)).toBe(27);
    expect(span(previous.startDate, previous.endDate)).toBe(27);
    // Bez filtra strony idzie tylko tło: cały serwis dzień po dniu.
    const unfiltered = bodies().filter((b) => !b.dimensionFilterGroups);
    expect(unfiltered.map((b) => b.dimensions)).toEqual([["date"]]);
  });

  it("raport AI pyta o zakres generatywny, a jego awaria nie gasi reszty", async () => {
    google((body) =>
      body.scope === "generativeAi" ? { status: 400 } : { rows: [row([], 5, 90)] },
    );
    const result = await content();
    expect(bodies().filter((b) => b.scope === "generativeAi")).toHaveLength(2);
    expect(result.ai).toBeNull();
    expect(result.totals.current.clicks).toBe(5);
  });

  it("awaria sum jest błędem - pusty raport udawałby brak ruchu", async () => {
    google((body) => (body.dimensions.length === 0 && isSearch(body) ? { status: 403 } : {}));
    await expect(content()).rejects.toThrow();
  });

  it("rywalizację stron bada na najważniejszych zapytaniach tej treści", async () => {
    google(({ dimensions }) => {
      if (dimensions.length === 1) return { rows: [row(["strategia (ue)"], 4, 200)] };
      if (dimensions.length === 2) {
        return {
          rows: [
            row(["strategia (ue)", PAGE], 4, 120),
            row(["strategia (ue)", "https://example.com/raporty/strategia"], 2, 80),
          ],
        };
      }
      return { rows: [row([], 4, 200)] };
    });
    const result = await content();
    const rivals = bodies().find((b) => b.dimensions.length === 2);
    expect(rivals?.dimensionFilterGroups?.[0].filters).toEqual([
      { dimension: "query", operator: "includingRegex", expression: "^(strategia \\(ue\\))$" },
    ]);
    expect(result.shared).toHaveLength(1);
    expect(result.shared[0].pages).toHaveLength(2);
    expect(result.queries[0].query).toBe("strategia (ue)");
  });

  it("bez zapytań nie pyta o rywali", async () => {
    await content();
    expect(bodies().some((b) => b.dimensions.length === 2)).toBe(false);
  });

  it("chwilowa awaria Google jest ponawiana raz", async () => {
    let failed = false;
    google((body) => {
      if (body.dimensions.length === 0 && isSearch(body) && !failed) {
        failed = true;
        return { status: 503 };
      }
      return { rows: [row([], 7, 70)] };
    });
    expect((await content()).totals.current.clicks).toBe(7);
  });
});

describe("Discover, dni i rynek", () => {
  it("dokłada Discover i dni tej strony na tle serwisu", async () => {
    google((body) => {
      if (body.type === "discover") return { rows: [row([], 9, 300)] };
      if (body.dimensions[0] !== "date") return {};
      return { rows: [row(["2026-12-01"], body.dimensionFilterGroups ? 3 : 50, 400)] };
    });
    const result = await content();
    expect(result.discover?.current.clicks).toBe(9);
    expect(result.daily?.page).toEqual([{ date: "2026-12-01", clicks: 3, impressions: 400 }]);
    expect(result.daily?.site[0].clicks).toBe(50);
    const daily = bodies().filter((b) => b.dimensions[0] === "date");
    expect(daily.every((b) => b.rowLimit === EFFECT_DAYS)).toBe(true);
  });

  it("UE bez Polski to lista krajów, a reszta świata - wykluczenia", async () => {
    await site({ market: "eu" });
    for (const body of bodies()) {
      const [list] = body.dimensionFilterGroups?.[0].filterLists ?? [];
      expect(list.dimension).toBe("country");
      expect(list.expressions).toHaveLength(26);
      expect(list.expressions).not.toContain("POL");
    }
    fetchMock.mockClear();
    await site({ market: "outside" });
    const filters = bodies()[0].dimensionFilterGroups?.[0].filters ?? [];
    expect(filters).toHaveLength(27);
    expect(filters.every((f) => f.operator === "notEquals")).toBe(true);
  });
});

describe("pamięć podręczna", () => {
  it("drugi odczyt tego samego raportu nie pyta Google, inny zakres - pyta", async () => {
    await site();
    const first = fetchMock.mock.calls.length;
    await site();
    expect(fetchMock).toHaveBeenCalledTimes(first);
    await site({ days: 7 });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(first);
  });

  it("nie omija bramki roli, gdy raport jest już w pamięci", async () => {
    await site();
    await expect(site({}, caller(EDITOR))).rejects.toThrow("Forbidden: admin role required");
  });

  it("raportu niepełnego nie zapamiętuje", async () => {
    google((body) => (body.scope ? { status: 400 } : {}));
    expect((await site()).ai).toBeNull();
    google((body) => (body.scope ? { rows: [row([], 2, 40)] } : {}));
    expect((await site()).ai?.current.clicks).toBe(2);
  });
});

describe("ruch stron", () => {
  it("łączy wyniki, odpowiedzi AI i Discover pod jednym adresem", async () => {
    const page = "https://example.com/a";
    const onlyAi = "https://example.com/b";
    google((body) => {
      if (body.scope) return { rows: [row([page], 2, 60), row([onlyAi], 1, 30)] };
      if (body.type === "discover") return { rows: [row([page], 5, 500)] };
      return { rows: [row([page], 40, 900)] };
    });
    const result = await pages();
    expect(result.pages).toHaveLength(2);
    expect(result.pages[0].search.current.clicks).toBe(40);
    expect(result.pages[0].ai.current.impressions).toBe(60);
    expect(result.pages[0].discover.current.clicks).toBe(5);
    expect(result.pages[1]).toMatchObject({ page: onlyAi, search: { current: { clicks: 0 } } });
  });
});

describe("wynik serwisu", () => {
  it("pobiera komplet par - niski limit gubiłby zapytania bez kliknięć", async () => {
    await site();
    expect(bodies().find((b) => b.dimensions.length === 2)?.rowLimit).toBe(25_000);
  });

  it("pokazuje strony widoczne w AI i sumę Discover", async () => {
    google((body) => {
      if (body.dimensions[0] !== "page") return {};
      if (body.scope) return { rows: [row(["https://example.com/ai"], 3, 90)] };
      if (body.type) return { rows: [row(["https://example.com/d1"], 4, 100), row(["x"], 6, 50)] };
      return {};
    });
    const result = await site();
    expect(result.aiPages[0]).toMatchObject({ page: "https://example.com/ai" });
    expect(result.discover?.current).toMatchObject({
      clicks: 10,
      impressions: 150,
      position: null,
    });
  });

  it("dzieli kliknięcia na zapytania z marką i bez", async () => {
    google(({ dimensions }) =>
      dimensions[0] === "brandedClassification"
        ? { rows: [row(["BRANDED"], 30, 100, 1), row(["NON_BRANDED"], 12, 900)] }
        : {},
    );
    const { branded } = await site();
    expect(branded?.brand.current.clicks).toBe(30);
    expect(branded?.other.current.clicks).toBe(12);
  });

  it("brak podziału na markę to `null`, nie zera", async () => {
    google(({ dimensions }) => (dimensions[0] === "brandedClassification" ? { status: 400 } : {}));
    expect((await site()).branded).toBeNull();
    google(() => ({}));
    expect((await site()).branded).toBeNull();
  });

  it("zwraca okazje i strony, których wynik zmienił się ponad szum", async () => {
    const page = "https://example.com/a";
    google(({ dimensions, startDate }) => {
      if (dimensions.length === 2) return { rows: [row(["sankcje", page], 5, 2000, 9)] };
      if (dimensions[0] === "page") {
        const latest = Math.max(...bodies().map((b) => Date.parse(b.startDate)));
        return { rows: [row([page], Date.parse(startDate) === latest ? 200 : 40, 5000)] };
      }
      return {};
    });
    const result = await site();
    expect(result.opportunities[0]).toMatchObject({ kind: "content", query: "sankcje", page });
    expect(result.movements[0]).toMatchObject({ page, trend: "growing" });
  });
});

describe("brak konektora", () => {
  it.each([
    ["treść", () => content()],
    ["serwis", () => site()],
  ])("%s: uporządkowany stan zamiast wyjątku", async (_name, read) => {
    vi.stubEnv("GOOGLE_SEARCH_CONSOLE_API_KEY", "");
    const result = await read();
    expect(result.configured).toBe(false);
    expect(result.totals.current.impressions).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
