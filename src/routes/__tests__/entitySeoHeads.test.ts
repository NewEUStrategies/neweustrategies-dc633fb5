// Pola SEO encji w `head()` stron publicznych: kategorii, programu, autora
// i przeglądu wydarzenia (powłokę wydarzenia pilnuje `eventShellLoader.test.ts`).
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { buildEventTabHead } from "@/lib/events/eventTabHead";
import { entitySeoHead, type EntitySeo } from "@/lib/seo/entitySeo";
import { Route as AuthorRoute } from "@/routes/author.$slug";
import { Route as CategoryRoute } from "@/routes/category.$slug";
import { Route as ProgramRoute } from "@/routes/programs.$slug";

const SEO: EntitySeo = {
  seo_title_pl: "Własny tytuł",
  seo_title_en: "  ",
  seo_description_pl: "Własny opis.",
  seo_description_en: null,
  seo_noindex: false,
};
const HIDDEN: EntitySeo = { ...SEO, seo_noindex: true };

interface Head {
  meta: Array<Record<string, string>>;
}

function headOf(route: unknown, loaderData: unknown): Head {
  const { options } = route as { options: { head: (ctx: unknown) => Head } };
  return options.head({ params: { slug: "x" }, loaderData });
}

const read = ({ meta }: Head) => ({
  title: meta.find((m) => m.title)?.title,
  ogTitle: meta.find((m) => m.property === "og:title")?.content,
  description: meta.find((m) => m.name === "description")?.content,
  robots: meta.find((m) => m.name === "robots")?.content,
});

const category = (extra: Record<string, unknown>) =>
  read(
    headOf(CategoryRoute, {
      taxonomy: { name_pl: "Energetyka", name_en: "Energy", description_pl: "Opis kategorii." },
      total: 3,
      page: 1,
      ...extra,
    }),
  );

const author = (extra: Record<string, unknown>, isExpert = true) =>
  read(
    headOf(AuthorRoute, {
      hub: {
        expert: { display_name: "Anna Nowak", slug: "anna-nowak", is_expert: isExpert },
        areas: [],
        materials: [],
        programs: [],
        mediaMentions: [],
      },
      archiveView: { page: 1, paginated: false },
      ...extra,
    }),
  );

const program = (seo: EntitySeo | null) =>
  read(
    headOf(ProgramRoute, {
      landing: {
        program: { slug: "x", name_pl: "Energia", name_en: "Energy", tagline_pl: "Hasło" },
      },
      seo,
    }),
  );

describe("entitySeoHead", () => {
  it("bez wiersza niczego nie nadpisuje", () => {
    expect(entitySeoHead(null, "pl")).toEqual({});
    expect(entitySeoHead(undefined, "en")).toEqual({});
  });

  it("nie pożycza tekstu z drugiego języka, a same odstępy to brak tekstu", () => {
    expect(entitySeoHead(SEO, "en")).toEqual({});
    expect(entitySeoHead(HIDDEN, "en")).toEqual({ robots: "noindex, nofollow" });
  });

  it("własny tytuł idzie do karty przeglądarki dosłownie, bez sufiksu marki", () => {
    expect(entitySeoHead(SEO, "pl")).toEqual({
      title: "Własny tytuł",
      documentTitle: "Własny tytuł",
      description: "Własny opis.",
    });
  });
});

describe("strony publiczne", () => {
  it.each([
    ["kategoria", (seo: EntitySeo | null) => category({ seo })],
    ["program", program],
    ["autor", (seo: EntitySeo | null) => author({ seo })],
  ])("%s: nadpisania wygrywają, a bez nich zostaje tekst z treści", (_name, page) => {
    expect(page(SEO)).toMatchObject({
      title: "Własny tytuł",
      ogTitle: "Własny tytuł",
      description: "Własny opis.",
    });
    expect(page(null).title).toMatch(/Energetyka|Energia|Anna Nowak/);
    expect(page(HIDDEN).robots).toBe("noindex, nofollow");
  });

  it("kolejna strona kategorii zachowuje własny tytuł i swój zakaz indeksowania", () => {
    const second = category({ page: 2, seo: SEO });
    expect(second.title).toContain("strona 2");
    expect(second.robots).toBe("noindex, follow");
  });

  it("pola SEO nie wpuszczają do Google profilu, którego trasa nie indeksuje", () => {
    expect(author({ seo: SEO }, false).robots).toBe("noindex, nofollow");
    expect(author({ seo: SEO, archiveView: { page: 2, paginated: true } })).toMatchObject({
      title: "Anna Nowak (strona 2)",
      robots: "noindex, follow",
    });
  });

  it("wydarzenie: nadpisania dostaje przegląd, a zakładka zostaje przy swoim tytule", () => {
    const event = { titlePl: "Szczyt", titleEn: "Summit", cover: null, seo: SEO };
    const tab = (name: "overview" | "agenda") =>
      read(buildEventTabHead({ tab: name, url: "/events/x", lang: "pl", event }));
    expect(tab("overview")).toMatchObject({ title: "Własny tytuł", description: "Własny opis." });
    expect(tab("agenda").title).toContain("Szczyt");
  });
});
