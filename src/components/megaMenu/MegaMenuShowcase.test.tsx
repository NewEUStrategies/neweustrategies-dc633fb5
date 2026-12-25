import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { MegaMenuShowcase } from "@/components/megaMenu/MegaMenuShowcase";
import { BuilderModeProvider } from "@/lib/content-model/editorCanvas";
import { megaMenuCategoryQueryOptions } from "@/lib/queries/megaMenu";
import { seededPattern } from "@/components/ui/grid-card";
import { resolveMegaMenuIcon, MEGA_MENU_ICON_NAMES } from "@/lib/megaMenu/showcaseIcons";

const columns = [
  {
    title_pl: "Produkty",
    title_en: "Products",
    links: [
      {
        label_pl: "Analizy",
        label_en: "Analyses",
        desc_pl: "Opis PL",
        desc_en: "Description EN",
        href: "/analizy",
        icon: "chart",
      },
      { label_pl: "Wywiady", label_en: "Interviews", href: "/wywiady" },
    ],
  },
];

describe("MegaMenu showcase variant", () => {
  it("renders described links as cards and short links as rows (PL)", () => {
    const html = renderToStaticMarkup(<MegaMenuShowcase columns={columns} lang="pl" />);
    expect(html).toContain("Analizy");
    expect(html).toContain("Opis PL");
    expect(html).toContain("Wywiady");
    expect(html).toContain("/analizy");
  });

  it("uses the EN labels for the english locale", () => {
    const html = renderToStaticMarkup(<MegaMenuShowcase columns={columns} lang="en" />);
    expect(html).toContain("Description EN");
    expect(html).not.toContain("Opis PL");
  });

  it("keeps the decorative pattern deterministic (SSR-safe)", () => {
    expect(seededPattern("Analizy")).toEqual(seededPattern("Analizy"));
    expect(seededPattern("Analizy")).not.toEqual(seededPattern("Wywiady"));
  });

  it("resolves every curated icon name and ignores unknown ones", () => {
    for (const name of MEGA_MENU_ICON_NAMES) expect(resolveMegaMenuIcon(name)).toBeTruthy();
    expect(resolveMegaMenuIcon("nope")).toBeNull();
    expect(resolveMegaMenuIcon(undefined)).toBeNull();
  });

  it("pokazuje kartę wyróżnioną i kolumnę kategorii, tak jak zwykłe mega menu", () => {
    const client = new QueryClient();
    const post = {
      id: "p1",
      slug: "gaz",
      title: "Rynek gazu",
      cover: "",
      href: "/energia/gaz",
    };
    client.setQueryData(megaMenuCategoryQueryOptions("energia", 4, "pl").queryKey, {
      catName: "Energia",
      posts: [post],
    });
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MegaMenuShowcase
          lang="pl"
          columns={[
            {
              ...columns[0],
              featured: { image: "", title_pl: "Raport roczny", href: "/raport" },
            },
            { kind: "category", categorySlug: "energia" },
          ]}
        />
      </QueryClientProvider>,
    );
    expect(html).toContain("Raport roczny");
    expect(html).toContain("Rynek gazu");
    expect(html).toContain("/category/energia");
  });

  it("kolumna z usuniętą kategorią znika czytelnikom, a redaktor dostaje powód", () => {
    const client = new QueryClient();
    client.setQueryData(megaMenuCategoryQueryOptions("usunieta", 4, "pl").queryKey, {
      catName: "",
      posts: [],
    });
    const menu = (
      <MegaMenuShowcase
        lang="pl"
        columns={[{ kind: "category", title_pl: "Stara", categorySlug: "usunieta" }]}
      />
    );
    const page = renderToStaticMarkup(
      <QueryClientProvider client={client}>{menu}</QueryClientProvider>,
    );
    expect(page).not.toContain("Stara");
    expect(page).not.toContain("usunieta");
    const canvas = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <BuilderModeProvider mode="light">{menu}</BuilderModeProvider>
      </QueryClientProvider>,
    );
    expect(canvas).toContain("data-canvas-hint");
  });
});
