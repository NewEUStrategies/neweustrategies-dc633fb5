// Wspólny widok panelu mega - jeden komponent obsługuje FRONT (SiteMenu)
// i PODGLĄD W ADMINIE (MenuManager). To jest cała stawka tego pliku: jeśli oba
// miejsca rozjadą się w treści, redaktor układa panel „na ślepo" - widzi
// w podglądzie co innego, niż zobaczy czytelnik.
//
// Do 18.08.2026 komponent miał 0 z 7 funkcji w pomiarze.
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { MegaPanelView } from "@/components/menu/MegaPanelView";
import type { MegaFeaturedPost } from "@/lib/menus/megaFeatured";
import type { MegaColumn } from "@/lib/menus/types";
import { megaFeaturedCard } from "@/lib/menus/siteMenu";

afterEach(cleanup);

function column(over: Partial<MegaColumn> = {}): MegaColumn {
  return {
    title_pl: "Analizy",
    title_en: "Analyses",
    href: "",
    links: [{ label_pl: "Raporty", label_en: "Reports", href: "/raporty", icon: "" }],
    ...over,
  };
}

function featuredPost(over: Partial<MegaFeaturedPost> = {}): MegaFeaturedPost {
  return {
    id: "post-1",
    slug: "analiza-ue",
    title_pl: "Analiza UE",
    title_en: "EU analysis",
    excerpt_pl: "Skrót po polsku",
    excerpt_en: "English summary",
    cover_image_url: null,
    published_at: "2026-08-01T10:00:00Z",
    post_format: null,
    author_id: null,
    author_display_name: null,
    author_slug: null,
    author_avatar_url: null,
    ...over,
  };
}

describe("kolumny i linki", () => {
  it("pokazuje tytuł kolumny i jej linki w bieżącym języku", () => {
    render(<MegaPanelView cols={[column()]} lang="en" />);
    expect(screen.getByText("Analyses")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /Reports/ })).toHaveAttribute("href", "/raporty");
  });

  it("bez tłumaczenia schodzi na drugi język zamiast pokazać pustkę", () => {
    render(<MegaPanelView cols={[column({ title_en: "", links: [] })]} lang="en" />);
    expect(screen.getByText("Analizy")).toBeTruthy();
  });

  it("nagłówek kolumny z adresem jest LINKIEM, bez adresu zwykłym tekstem", () => {
    // Edytor od dawna pozwalał wskazać stronę dla nagłówka kolumny; dopóki
    // renderer nie czytał `href`, było to ustawienie martwe.
    const withHref = render(<MegaPanelView cols={[column({ href: "/analizy" })]} lang="pl" />);
    expect(withHref.container.querySelectorAll('a[href="/analizy"]').length).toBeGreaterThan(0);
    withHref.unmount();

    const withoutHref = render(<MegaPanelView cols={[column({ href: "" })]} lang="pl" />);
    expect(withoutHref.container.querySelector('a[href="/analizy"]')).toBeNull();
    expect(screen.getByText("Analizy")).toBeTruthy();
  });

  it("kolumna z adresem dostaje stopkę „przejdź do sekcji”", () => {
    render(<MegaPanelView cols={[column({ href: "/analizy" })]} lang="pl" />);
    expect(screen.getByText(/Przejdź do sekcji/)).toBeTruthy();
  });

  it("link bez etykiety w obu językach nie zostawia pustego wiersza", () => {
    render(
      <MegaPanelView
        cols={[column({ links: [{ label_pl: "", label_en: "", href: "/x", icon: "" }] })]}
        lang="pl"
      />,
    );
    expect(screen.queryAllByRole("menuitem")).toHaveLength(0);
  });

  it("adres wykonujący skrypt nie trafia do href", () => {
    render(
      <MegaPanelView
        cols={[
          column({
            links: [{ label_pl: "Zły", label_en: "", href: "javascript:alert(1)", icon: "" }],
          }),
        ]}
        lang="pl"
      />,
    );
    expect(screen.getByRole("menuitem", { name: /Zły/ })).toHaveAttribute("href", "#");
  });

  it("panel bez kolumn nie renderuje niczego", () => {
    const { container } = render(<MegaPanelView cols={[]} lang="pl" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("nagłówek rodzica prowadzi na stronę sekcji", () => {
    render(<MegaPanelView cols={[column()]} lang="pl" parentLabel="Wiedza" parentHref="/wiedza" />);
    expect(screen.getByText(/Przejdź do strony/)).toBeTruthy();
    expect(screen.getAllByRole("link").some((a) => a.getAttribute("href") === "/wiedza")).toBe(
      true,
    );
  });
});

describe("kolumna wyróżniona", () => {
  it("wchodzi przy wąskim panelu (do dwóch kolumn) i pokazuje tytuł, zajawkę i CTA", () => {
    render(<MegaPanelView cols={[column()]} lang="pl" featured={featuredPost()} />);
    expect(screen.getByRole("heading", { name: "Analiza UE" })).toBeTruthy();
    expect(screen.getByText("Skrót po polsku")).toBeTruthy();
    expect(screen.getByText("Czytaj więcej")).toBeTruthy();
    // Plakietka nad kartą + opis przy CTA - dwa miejsca, ta sama etykieta.
    expect(screen.getAllByText("Wyróżniony wpis")).toHaveLength(2);
  });

  /** Adresy karty wyróżnionej: okładka z tytułem i CTA „Czytaj więcej". */
  function featuredHrefs(): Array<string | null> {
    const title = screen.getByRole("heading", { name: "Analiza UE" }).closest("a");
    const cta = screen.getByText("Czytaj więcej").closest("a");
    return [title, cta].map((a) => a?.getAttribute("href") ?? null);
  }

  it("rodzic najwyższego poziomu: oba linki karty prowadzą na adres kanoniczny", () => {
    // Płaskie `/<slug>` trafia w 404 trasy `/$` i dopiero stamtąd w 301,
    // a `AppLink` płaci to już przy najechaniu kursorem.
    render(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost({ parent_page: { slug: "blog", parent_id: null } })}
      />,
    );
    expect(featuredHrefs()).toEqual(["/blog/analiza-ue", "/blog/analiza-ue"]);
  });

  it.each<[string, Partial<MegaFeaturedPost>]>([
    ["wiersz bez rodzica (odczyt zapasowy, starszy wpis cache)", {}],
    ["rodzic niewidoczny dla gościa", { parent_page: null }],
    ["rodzic zagnieżdżony", { parent_page: { slug: "energetyka", parent_id: "pg-analizy" } }],
  ])("%s: karta linkuje jak dotąd, płaskim /<slug>", (_label, over) => {
    render(<MegaPanelView cols={[column()]} lang="pl" featured={featuredPost(over)} />);
    expect(featuredHrefs()).toEqual(["/analiza-ue", "/analiza-ue"]);
  });

  it("NIE wchodzi przy szerokim panelu - trzy kolumny wypełniają całą szerokość", () => {
    render(
      <MegaPanelView
        cols={[column(), column({ title_pl: "B" }), column({ title_pl: "C" })]}
        lang="pl"
        featured={featuredPost()}
      />,
    );
    expect(screen.queryByRole("heading", { name: "Analiza UE" })).toBeNull();
  });

  it("format wpisu opisuje CTA, a plakietka zostaje ogólna", () => {
    render(
      <MegaPanelView
        cols={[column()]}
        lang="en"
        featured={featuredPost({ post_format: "video" })}
      />,
    );
    expect(screen.getByText("Video")).toBeTruthy();
    // Plakietka nad kartą nadal mówi „to jest wyróżnienie", nie „to jest wideo".
    expect(screen.getAllByText("Featured")).toHaveLength(1);
  });

  it("nieznany format schodzi na ogólną etykietę, a nie na pustkę", () => {
    render(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost({ post_format: "nieznany" })}
      />,
    );
    expect(screen.getAllByText("Wyróżniony wpis")).toHaveLength(2);
  });

  it("autor z profilem publicznym jest linkiem, autor bez profilu - tekstem", () => {
    const { unmount } = render(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost({
          author_id: "u1",
          author_display_name: "Anna Nowak",
          author_slug: "anna-nowak",
        })}
      />,
    );
    expect(screen.getByRole("menuitem", { name: /Anna Nowak/ })).toHaveAttribute(
      "href",
      "/author/anna-nowak",
    );
    unmount();

    render(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost({ author_id: "u1", author_display_name: "Anna Nowak" })}
      />,
    );
    expect(screen.queryByRole("menuitem", { name: /Anna Nowak/ })).toBeNull();
    expect(screen.getByText("Anna Nowak")).toBeTruthy();
  });

  it("bez awatara pokazuje inicjały imienia i nazwiska", () => {
    render(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost({ author_id: "u1", author_display_name: "Anna Nowak" })}
      />,
    );
    expect(screen.getByText("AN")).toBeTruthy();
  });

  it("autor bez nazwy nie zostawia pustego wiersza - wchodzi opis zastępczy", () => {
    render(
      <MegaPanelView cols={[column()]} lang="en" featured={featuredPost({ author_id: "u1" })} />,
    );
    expect(screen.getByText("Unknown author")).toBeTruthy();
  });

  it("okładka wpisu jest dekoracją (puste alt), a nie treścią do odczytania", () => {
    const { container } = render(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost({ cover_image_url: "https://example.com/cover.jpg" })}
      />,
    );
    const img = container.querySelector('img[src="https://example.com/cover.jpg"]');
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("loading", "lazy");
  });
});

describe("warianty osadzenia", () => {
  it("wariant „live” siada na tle warstwy wypływającej (popover)", () => {
    // Panel nagłówka unosi się NAD stroną, więc musi mieć własne, nieprzezroczyste
    // tło - inaczej prześwituje przez niego treść artykułu.
    const { container } = render(<MegaPanelView cols={[column()]} lang="pl" variant="live" />);
    const root = container.querySelector('[role="menu"]');
    expect(root?.className).toContain("bg-popover");
  });

  it("wariant podglądu w adminie wchodzi w tło karty panelu", () => {
    const { container } = render(<MegaPanelView cols={[column()]} lang="pl" variant="preview" />);
    const root = container.querySelector('[role="menu"]');
    expect(root?.className).toContain("bg-background");
    expect(root?.className).not.toContain("bg-popover");
  });

  it("panel jest menu dla czytnika ekranu, a linki jego pozycjami", () => {
    render(<MegaPanelView cols={[column()]} lang="pl" />);
    const menu = screen.getByRole("menu");
    expect(within(menu).getAllByRole("menuitem").length).toBeGreaterThan(0);
  });
});

/** `n` kolumn o rozróżnialnych tytułach. */
function columns(n: number): MegaColumn[] {
  return Array.from({ length: n }, (_, i) => column({ title_pl: `Kolumna ${i + 1}` }));
}

/** Szablon siatki KOLUMN NAWIGACJI (wewnętrzna siatka z odstępami między kolumnami). */
function navGrid(container: HTMLElement): string {
  const grid = container.querySelector<HTMLElement>(".grid.gap-x-4");
  if (!grid) throw new Error("brak siatki kolumn nawigacji");
  return grid.style.gridTemplateColumns;
}

/** Szablon siatki ZEWNĘTRZNEJ (nawigacja + ewentualna karta wyróżnionego wpisu). */
function outerGrid(container: HTMLElement): string {
  const grid = container.querySelector<HTMLElement>('[role="menu"] > .grid');
  if (!grid) throw new Error("brak siatki panelu");
  return grid.style.gridTemplateColumns;
}

const repeat = (n: number) => `repeat(${n}, minmax(0, 1fr))`;

describe("kolumny w rzędzie z konfiguracji redaktora", () => {
  // Do 03.10.2026 edytor zapisywał `columns_per_row`, a widok miał zaszyte
  // `Math.min(cols.length, 4)` - ustawienie było martwe i w podglądzie,
  // i na stronie.
  it("pięć kolumn przy limicie trzech układa się po trzy w rzędzie", () => {
    const { container } = render(<MegaPanelView cols={columns(5)} lang="pl" columnsPerRow={3} />);
    expect(navGrid(container)).toBe(repeat(3));
  });

  it("limit sześciu pozwala na sześć kolumn - ponad dawne zaszyte maksimum 4", () => {
    const { container } = render(<MegaPanelView cols={columns(6)} lang="pl" columnsPerRow={6} />);
    expect(navGrid(container)).toBe(repeat(6));
  });

  it("jedna kolumna w rzędzie daje układ pionowy", () => {
    const { container } = render(<MegaPanelView cols={columns(3)} lang="pl" columnsPerRow={1} />);
    expect(navGrid(container)).toBe(repeat(1));
  });

  it("mniej kolumn niż limit nie zostawia pustych pól siatki", () => {
    const { container } = render(<MegaPanelView cols={columns(2)} lang="pl" columnsPerRow={5} />);
    expect(navGrid(container)).toBe(repeat(2));
  });

  it("bez ustawienia zostaje dotychczasowe maksimum czterech kolumn", () => {
    const { container } = render(<MegaPanelView cols={columns(5)} lang="pl" />);
    expect(navGrid(container)).toBe(repeat(4));
  });

  it("wartość spoza schematu schodzi na domyślne 4 zamiast rozsypać siatkę", () => {
    for (const bad of [0, 9, 2.5]) {
      const { container, unmount } = render(
        <MegaPanelView cols={columns(5)} lang="pl" columnsPerRow={bad} />,
      );
      expect(navGrid(container), String(bad)).toBe(repeat(4));
      unmount();
    }
  });

  it("z kartą wyróżnionego wpisu zostaje siatka 12, a nawigacja i tak respektuje limit", () => {
    const { container } = render(
      <MegaPanelView cols={columns(2)} lang="pl" columnsPerRow={1} featured={featuredPost()} />,
    );
    expect(screen.getByRole("heading", { name: "Analiza UE" })).toBeTruthy();
    expect(outerGrid(container)).toBe(repeat(12));
    expect(navGrid(container)).toBe(repeat(1));
  });
});

describe("szerokość panelu z konfiguracji redaktora", () => {
  // Szerokość sprawdzamy w znaczniku SSR: happy-dom nie rozumie `min()`
  // w CSS i po cichu zeruje taką deklarację, więc `style.width` w DOM-ie
  // testowym nie odróżniłby „container" od braku stylu.
  function rootTag(markup: string): string {
    const tag = markup.match(/<div role="menu"[^>]*>/)?.[0];
    if (!tag) throw new Error("brak korzenia panelu w znaczniku");
    return tag;
  }

  it("„container” to DOKŁADNIE dotychczasowa szerokość - stare menu nie zmieniają wyglądu", () => {
    const explicit = rootTag(
      renderToStaticMarkup(<MegaPanelView cols={[column()]} lang="pl" width="container" />),
    );
    const implicit = rootTag(renderToStaticMarkup(<MegaPanelView cols={[column()]} lang="pl" />));
    expect(explicit).toContain('style="width:min(980px, calc(100vw - 32px))"');
    expect(implicit).toContain('style="width:min(980px, calc(100vw - 32px))"');
  });

  it("„full” rozciąga panel na całe okno minus margines z każdej strony", () => {
    const tag = rootTag(
      renderToStaticMarkup(<MegaPanelView cols={[column()]} lang="pl" width="full" />),
    );
    expect(tag).toContain('style="width:calc(100vw - 32px)"');
    expect(tag).toContain('data-mega-width="full"');
  });

  it("podgląd w adminie nie dostaje szerokości OKNA, ale niesie wybrany tryb", () => {
    // Karta edytora jest węższa niż okno - szerokość viewportu rozsadziłaby ją.
    const tag = rootTag(
      renderToStaticMarkup(
        <MegaPanelView cols={[column()]} lang="pl" width="full" variant="preview" />,
      ),
    );
    expect(tag).not.toContain("style=");
    expect(tag).toContain('data-mega-width="full"');
  });
});

describe("ustawienia karty wyróżnionego wpisu z edytora menu", () => {
  it("wyłączona karta nie wchodzi, choć wpis jest - kolumny biorą całą szerokość", () => {
    render(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost()}
        featuredCard={megaFeaturedCard({ featured_hidden: true })}
      />,
    );
    expect(screen.queryByRole("heading", { name: "Analiza UE" })).toBeNull();
    expect(screen.queryByText("Wyróżniony wpis")).toBeNull();
  });

  it("własny napis zastępuje plakietkę i opis przy CTA, własny tytuł - tytuł wpisu", () => {
    render(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost()}
        featuredCard={megaFeaturedCard({
          featured_label_pl: "  Polecamy ",
          featured_title_pl: "Nasz wybór tygodnia",
        })}
      />,
    );
    expect(screen.getAllByText("Polecamy")).toHaveLength(2);
    expect(screen.queryByText("Wyróżniony wpis")).toBeNull();
    expect(screen.getByRole("heading", { name: "Nasz wybór tygodnia" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Analiza UE" })).toBeNull();
  });

  it("nadpisanie tylko po polsku NIE trafia na stronę angielską", () => {
    render(
      <MegaPanelView
        cols={[column()]}
        lang="en"
        featured={featuredPost()}
        featuredCard={megaFeaturedCard({
          featured_label_pl: "Polecamy",
          featured_title_pl: "Nasz wybór tygodnia",
        })}
      />,
    );
    expect(screen.getAllByText("Featured")).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "EU analysis" })).toBeTruthy();
    expect(screen.queryByText("Polecamy")).toBeNull();
  });

  it("własny obraz wygrywa z okładką, a adres biblioteki mediów idzie jako /media/*", () => {
    const { container, rerender } = render(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost({ cover_image_url: "https://example.com/cover.jpg" })}
        featuredCard={megaFeaturedCard({ featured_image_url: "https://cdn.example.com/own.jpg" })}
      />,
    );
    expect(container.querySelector('img[src="https://cdn.example.com/own.jpg"]')).not.toBeNull();
    expect(container.querySelector('img[src="https://example.com/cover.jpg"]')).toBeNull();

    rerender(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost()}
        featuredCard={megaFeaturedCard({
          featured_image_url: "https://neweuropeanstrategies.com/media/okladki/karta.jpg",
        })}
      />,
    );
    expect(container.querySelector('img[src="/media/okladki/karta.jpg"]')).not.toBeNull();
  });

  it("niebezpieczny adres obrazu odpada i wraca okładka wpisu", () => {
    const { container } = render(
      <MegaPanelView
        cols={[column()]}
        lang="pl"
        featured={featuredPost({ cover_image_url: "https://example.com/cover.jpg" })}
        featuredCard={megaFeaturedCard({ featured_image_url: "javascript:alert(1)" })}
      />,
    );
    expect(container.querySelector('img[src="https://example.com/cover.jpg"]')).not.toBeNull();
    expect(container.querySelector('img[src^="javascript"]')).toBeNull();
  });
});
