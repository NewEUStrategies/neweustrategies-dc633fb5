// Raporty treści i serwisu z Search Console: kto może pytać, o czyje adresy,
// co jedzie do Google i co zostaje z raportu, gdy zawiedzie część dodatkowa.
// ZERO SIECI I SEKRETÓW: `fetch` jest atrapą, klucze i domeny są testowe.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { callServerFn, validateServerFnInput, type ServerFnContext } from "@/test/serverFnHarness";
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

const { getContentPerformance, getSitePerformance, pageFilterExpression } =
  await import("../gscPerformance.functions");
type Content = Awaited<ReturnType<typeof getContentPerformance>>;
type Site = Awaited<ReturnType<typeof getSitePerformance>>;

interface Body {
  startDate: string;
  endDate: string;
  dimensions: string[];
  rowLimit: number;
  scope?: string;
  dimensionFilterGroups?: Array<{
    filters: Array<{ dimension: string; operator: string; expression: string }>;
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
  ])("%s: redaktor bez roli admina nie dociera do Google", async (_name, read) => {
    await expect(read({}, caller(EDITOR))).rejects.toThrow("Forbidden: admin role required");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("cudza właściwość i cudzy adres są odrzucane przed wywołaniem bramki", async () => {
    await expect(site({ siteUrl: "sc-domain:b.example.org" })).rejects.toThrow();
    await expect(content({ siteUrl: "sc-domain:b.example.org" })).rejects.toThrow();
    await expect(content({ pageUrl: "https://b.example.org/plan" })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("walidacja: tylko znane okresy i pełny adres strony", async () => {
    const check = (data: object) =>
      validateServerFnInput(getContentPerformance, { siteUrl: SITE, pageUrl: PAGE, ...data });
    expect(() => check({ days: 3 })).toThrow();
    expect(() => check({ compare: "decade" })).toThrow();
    expect(() => check({ pageUrl: "analizy/strategia" })).toThrow();
    expect(() => check({ days: 84, compare: "year" })).not.toThrow();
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
      body.dimensions.length === 0 && !body.scope ? { rows: [row([], 40, 1000)] } : {},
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
    // Każda kwerenda o tę treść niesie filtr strony.
    for (const body of bodies()) {
      expect(body.dimensionFilterGroups?.[0].filters[0].operator).toBe("includingRegex");
    }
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
    google((body) => (body.dimensions.length === 0 && !body.scope ? { status: 403 } : {}));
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
      if (body.dimensions.length === 0 && !body.scope && !failed) {
        failed = true;
        return { status: 503 };
      }
      return { rows: [row([], 7, 70)] };
    });
    expect((await content()).totals.current.clicks).toBe(7);
  });
});

describe("wynik serwisu", () => {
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
