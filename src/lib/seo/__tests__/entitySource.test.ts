// Encja w panelu SEO: teksty, które poda jej strona, i treść do analizy.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExpertHubData } from "@/lib/experts/types";

const h = vi.hoisted(() => ({
  rows: {} as Record<string, Record<string, unknown> | null>,
  errors: {} as Record<string, { code: string }>,
  filters: [] as Array<[string, string, unknown]>,
  hub: null as ExpertHubData | null,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          h.filters.push([table, column, value]);
          return query;
        },
        maybeSingle: () =>
          Promise.resolve({ data: h.rows[table] ?? null, error: h.errors[table] ?? null }),
      };
      return query;
    },
  },
}));
vi.mock("@/lib/experts/queries", () => ({ fetchExpertHubCached: () => Promise.resolve(h.hub) }));

const { loadEntitySource } = await import("../entitySource");

const D = "2026-08-01T10:00:00Z";
const hub = (over: Record<string, unknown> = {}) =>
  ({
    expert: { is_expert: false },
    areas: [],
    programs: [],
    materials: [],
    mediaMentions: [],
    ...over,
  }) as unknown as ExpertHubData;

beforeEach(() => {
  Object.assign(h, { rows: {}, errors: {}, filters: [], hub: null });
});

describe("loadEntitySource", () => {
  it("wydarzenie: tytuł i opis przeglądu, opis jako zwykły tekst", async () => {
    h.rows.events = {
      id: "e-1",
      slug: "szczyt",
      title_pl: "Szczyt",
      title_en: "Summit",
      description_pl: "Pierwszy wiersz.\n\nUdział < 5% & koszt.",
      description_en: null,
      status: "draft",
      published_at: null,
      updated_at: D,
    };
    const source = await loadEntitySource("event", "e-1", "t-1");
    expect(source).toMatchObject({ path: "events/szczyt", published: false });
    expect(source?.defaults.pl.title).toMatch(/Szczyt.* - New European Strategies$/);
    expect(source?.defaults.en.title).toContain("Summit");
    expect(source?.defaults.pl.description).toContain("Szczyt");
    expect(source?.html).toEqual({
      pl: "<p>Pierwszy wiersz.</p><p>Udział &lt; 5% &amp; koszt.</p>",
      en: "",
    });
    expect(h.filters).toEqual([
      ["events", "tenant_id", "t-1"],
      ["events", "id", "e-1"],
    ]);
  });

  it("kategoria bez opisu: strona złoży opis z nazwy i liczby wpisów", async () => {
    h.rows.categories = { id: "k-1", slug: "energia", name_pl: "Energia", name_en: "Energy" };
    const source = await loadEntitySource("category", "k-1", "t-1");
    expect(source?.defaults.pl).toMatchObject({
      title: "Energia - kategoria",
      description: "Wpisy w kategorii Energia (…).",
    });
    expect(source?.path).toBe("category/energia");
  });

  it("program: hasło, teza i pytania z nagłówkami jak na jego stronie", async () => {
    h.rows.programs = {
      id: "p-1",
      slug: "energia",
      name_pl: "Energia",
      name_en: "Energy",
      tagline_pl: "Hasło",
      tagline_en: null,
      scope_pl: "Teza.",
      scope_en: null,
      research_questions: [{ pl: "Kto płaci?", en: "" }],
      status: "published",
      created_at: D,
      updated_at: D,
    };
    const source = await loadEntitySource("program", "p-1", "t-1");
    expect(source?.html).toEqual({
      pl:
        "<p>Hasło</p><h2>Teza i zakres badań</h2><p>Teza.</p>" +
        "<h2>Główne pytania badawcze</h2><ul><li>Kto płaci?</li></ul>",
      en: "",
    });
    expect(source?.defaults.en).toMatchObject({
      title: "Energy - New European Strategies",
      description: "Hasło",
    });
  });

  describe("autor", () => {
    beforeEach(() => {
      h.rows.author_profiles = {
        id: "a-1",
        full_bio_pl: "<p>Pełny biogram.</p>",
        bio_pl: "Krótki.",
        full_bio_en: null,
        bio_en: "Short bio.",
        job_title: "Analityczka",
        company: "NES",
        created_at: D,
        updated_at: D,
      };
      h.rows.profiles = { slug: "anna-nowak", display_name: "Anna Nowak" };
    });

    it("kluczem jest profil autorski, a tekstem pełny biogram albo krótki", async () => {
      h.hub = hub({ expert: { is_expert: true } });
      const source = await loadEntitySource("author", "u-1", "t-1");
      expect(source).toMatchObject({
        id: "a-1",
        path: "author/anna-nowak",
        published: true,
        hiddenByRoute: false,
        html: { pl: "<p>Pełny biogram.</p>", en: "<p>Short bio.</p>" },
        defaults: { pl: { title: "Anna Nowak - Analityczka · NES" } },
      });
    });

    it("profil bez dorobku jest osiągalny, ale trasa go nie indeksuje", async () => {
      h.hub = hub();
      expect(await loadEntitySource("author", "u-1", "t-1")).toMatchObject({
        published: true,
        hiddenByRoute: true,
      });
      h.hub = null;
      expect(await loadEntitySource("author", "u-1", "t-1")).toMatchObject({
        published: false,
        hiddenByRoute: false,
      });
    });

    it("konto bez profilu autorskiego nie ma jeszcze czego opisywać", async () => {
      h.rows.author_profiles = null;
      expect(await loadEntitySource("author", "u-1", "t-1")).toBeNull();
    });
  });

  it("odmowa odczytu to błąd, a nie brak encji", async () => {
    h.errors.events = { code: "42501" };
    await expect(loadEntitySource("event", "e-1", "t-1")).rejects.toEqual({ code: "42501" });
  });
});
