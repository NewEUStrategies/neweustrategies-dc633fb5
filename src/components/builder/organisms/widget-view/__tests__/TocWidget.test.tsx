// Przepięcie widgetu spisu treści na kanoniczne kotwice (lib/content):
// `href="#…"` widgetu musi wskazywać dokładnie te `id`, które nadają silniki
// treści - również dla liter atomowych (`ł`), które dawna, piąta kopia
// slugify (NFKD-only) gubiła w środku wyrazu.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import "@/test/i18nReal";
import "@/lib/i18n-builder";
import i18n from "@/lib/i18n";
import { BuilderModeProvider } from "@/lib/content-model/editorCanvas";
import { TocWidget } from "../TocWidget";
import type { WidgetContent } from "@/lib/builder/types";
import type { Lang } from "../frame";

/** Kontener treści strony, który widget skanuje w trybie auto. */
function mountContent(html: string): HTMLElement {
  const host = document.createElement("div");
  host.setAttribute("data-cms-content", "");
  host.innerHTML = html;
  document.body.appendChild(host);
  return host;
}

function renderWidget(content: WidgetContent = {}, lang: Lang = "pl") {
  return render(<TocWidget content={content} lang={lang} />);
}

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("TocWidget - autoscan z kanonicznymi kotwicami", () => {
  it("links atomic-letter headings via slugifyAnchor (the 'ł' regression)", async () => {
    const host = mountContent(`<h2>Wyzwania małych firm</h2><h3>Łódź i region</h3>`);
    renderWidget();

    const link = await screen.findByRole("link", { name: /Wyzwania małych firm/ });
    // Dawna kopia NFKD-only linkowała tu do "#wyzwania-ma-ych-firm".
    expect(link).toHaveAttribute("href", "#wyzwania-malych-firm");
    expect(host.querySelector("h2")?.id).toBe("wyzwania-malych-firm");
    expect(screen.getByRole("link", { name: /Łódź i region/ })).toHaveAttribute(
      "href",
      "#lodz-i-region",
    );

    // Nagłówek poza `id` zostaje nietknięty: może jeszcze czekać na hydratację.
    expect(host.innerHTML).toBe(
      `<h2 id="wyzwania-malych-firm">Wyzwania małych firm</h2><h3 id="lodz-i-region">Łódź i region</h3>`,
    );
  });

  it("deduplicates repeated headings from the base", async () => {
    mountContent(`<h2>Wnioski</h2><h2>Wnioski</h2>`);
    renderWidget();

    await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(2));
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["#wnioski", "#wnioski-2"]);
  });

  it("skips section-label titles (h2.cms-sl) - like their former span", async () => {
    const host = mountContent(
      `<h2 class="cms-sl" data-title-root>Najnowsze</h2><h2>Rozdział właściwy</h2>`,
    );
    renderWidget();

    await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(1));
    expect(screen.getByRole("link", { name: /Rozdział właściwy/ })).toBeInTheDocument();
    // Skaner nie nadaje etykiecie `id` - jej znacznik zostaje jak z serwera.
    expect(host.querySelector("h2.cms-sl")?.hasAttribute("id")).toBe(false);
  });

  it("keeps server-rendered ids untouched", async () => {
    mountContent(`<h2 id="z-serwera">Rozdział</h2>`);
    renderWidget();

    const link = await screen.findByRole("link", { name: /Rozdział/ });
    expect(link).toHaveAttribute("href", "#z-serwera");
  });

  it("skips the heading that mirrors the widget title", async () => {
    mountContent(`<h2>Spis treści</h2><h2>Temat właściwy</h2>`);
    renderWidget();

    await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(1));
    expect(screen.getByRole("link", { name: /Temat właściwy/ })).toBeInTheDocument();
  });

  // Obudowa artykułu ma własne nagłówki („Posłuchaj artykułu", „Cytuj tę analizę"),
  // a widget „Treść" rysuje w treści osobny `<article>`.
  it.each([
    ["wpis i strona", `class="article-body"`],
    ["strona główna", `class="home-body"`],
    ["strona modułu", `data-cms-content=""`],
  ])("lists the page content only, all of it: %s", async (_name, attr) => {
    document.body.innerHTML = `<main><h2>Posłuchaj artykułu</h2><div ${attr}><div id="w"></div>
      <h2>Wprowadzenie</h2><article><h2>Z widgetu Treść</h2></article><h2>Zakończenie</h2></div>
      <h2>Cytuj tę analizę</h2></main>`;
    render(<TocWidget content={{}} lang="pl" />, {
      container: document.getElementById("w") ?? undefined,
    });
    await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(3));
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "#wprowadzenie",
      "#z-widgetu-tresc",
      "#zakonczenie",
    ]);
  });

  it("in a loaded post lists that post, without its title", async () => {
    document.body.innerHTML = `<main><div class="article-body"><h2>Pierwszy wpis</h2></div>
      <article data-next-post-id="p2"><h2>Tytuł drugiego</h2><div><div id="w"></div><h2>Drugi wpis</h2></div></article></main>`;
    render(<TocWidget content={{}} lang="pl" />, {
      container: document.getElementById("w") ?? undefined,
    });
    const link = await screen.findByRole("link");
    expect(link).toHaveAttribute("href", "#drugi-wpis");
  });

  it.each(["list", "sidebar"])("numbers chapters, not every item (%s)", async (variant) => {
    mountContent(`<h2>Pierwszy</h2><h3>Pod</h3><h3>Pod dwa</h3><h2>Drugi</h2>`);
    const { container } = renderWidget({ variant });
    await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(4));
    expect(
      Array.from(container.querySelectorAll("a .cms-toc-index"), (n) =>
        parseInt(n.textContent ?? ""),
      ),
    ).toEqual([1, 2]);
  });

  it("scrolls to the target and rewrites the hash on click", async () => {
    mountContent(`<h2>Wyzwania małych firm</h2>`);
    renderWidget();

    const link = await screen.findByRole("link", { name: /Wyzwania małych firm/ });
    fireEvent.click(link);
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe("#wyzwania-malych-firm");
  });

  it("shows readers nothing when the page has no headings", async () => {
    const { container } = renderWidget();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("explains the missing headings only in the editor canvas", async () => {
    render(
      <BuilderModeProvider mode="light">
        <TocWidget content={{}} lang="pl" />
      </BuilderModeProvider>,
    );
    expect(await screen.findByText(/^Na tej stronie nie ma jeszcze nagłówków\./)).toHaveAttribute(
      "data-canvas-hint",
    );
    await i18n.changeLanguage("en");
    expect(await screen.findByText(/^This page has no headings yet\./)).toBeInTheDocument();
    await i18n.changeLanguage("pl");
  });

  it("keeps the place until the first scan instead of claiming there are no headings", () => {
    const html = renderToString(<TocWidget content={{}} lang="pl" />);
    expect(html).toContain("data-widget-toc");
    expect(html).toContain('aria-hidden="true"');
    expect(html.replace(/<[^>]*>/g, "")).toBe("");
  });

  // Arkusz telefonu układa listy w `<nav>` jak menu strony: w rzędzie, na środku.
  it.each(["list", "grid", "sidebar"])("is a navigation landmark without <nav> (%s)", (variant) => {
    const { container } = renderWidget({ variant, items_pl: ["Pierwszy", "Drugi"] });
    expect(container.querySelector("nav")).toBeNull();
    expect(screen.getAllByRole("navigation").length).toBeGreaterThan(0);
  });

  it("gives every widget its own list id for the mobile toggle", () => {
    render(
      <>
        <TocWidget content={{ items_pl: ["Pierwszy"] }} lang="pl" />
        <TocWidget content={{ items_pl: ["Drugi"] }} lang="pl" />
      </>,
    );
    const ids = [...document.querySelectorAll("[aria-controls]")].map((button) =>
      button.getAttribute("aria-controls"),
    );
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(document.getElementById(id ?? "")).not.toBeNull();
  });
});

describe("TocWidget - pozycje ręczne", () => {
  it("renders manual items with canonical anchors, honoring explicit ids", () => {
    renderWidget({
      items_pl: ["Wprowadzenie", "-- Gęślą jaźń", "#custom | Z jawną kotwicą"],
    });

    expect(screen.getByRole("link", { name: /Wprowadzenie/ })).toHaveAttribute(
      "href",
      "#wprowadzenie",
    );
    expect(screen.getByRole("link", { name: /Gęślą jaźń/ })).toHaveAttribute("href", "#gesla-jazn");
    expect(screen.getByRole("link", { name: /Z jawną kotwicą/ })).toHaveAttribute(
      "href",
      "#custom",
    );
  });

  it("falls back to Polish items when the English list is empty", () => {
    renderWidget({ items_pl: ["Sekcja PL"] }, "en");
    expect(screen.getByRole("link", { name: /Sekcja PL/ })).toHaveAttribute("href", "#sekcja-pl");
  });
});

describe("TocWidget - warianty układu", () => {
  const manual: WidgetContent = { items_pl: ["Alfa", "-- Beta", "Gamma"] };

  it("renders the list variant by default and falls back on unknown values", () => {
    const { container } = renderWidget({ ...manual, variant: "nieznany" });
    expect(container.querySelector("[data-widget-toc]")?.getAttribute("data-variant")).toBe("list");
  });

  it("renders grid and sidebar variants with all items", () => {
    for (const variant of ["grid", "sidebar"] as const) {
      const { container, unmount } = renderWidget({ ...manual, variant });
      expect(container.querySelector("[data-widget-toc]")?.getAttribute("data-variant")).toBe(
        variant,
      );
      expect(screen.getAllByRole("link")).toHaveLength(3);
      unmount();
    }
  });

  it.each(["list", "grid", "sidebar"])(
    "does not show the setting name on hover (%s)",
    (variant) => {
      const { container } = renderWidget({ ...manual, variant });
      expect(container.querySelector("[title]")).toBeNull();
    },
  );

  it("shows the reading-progress bar only when enabled", () => {
    renderWidget({ ...manual, showProgress: "1", sticky: "1" });
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    cleanup();
    renderWidget(manual);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("toggles the mobile collapsible via the header button", () => {
    renderWidget(manual);
    const toggle = screen.getByRole("button", { expanded: false });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("uses the language-specific title with a Polish fallback", () => {
    renderWidget({ ...manual, title_pl: "Nawigacja artykułu" }, "en");
    // Brak title_en -> tytuł PL zamiast wbudowanego angielskiego.
    expect(screen.getAllByText("Nawigacja artykułu").length).toBeGreaterThan(0);
  });
});

describe("TocWidget - scrollspy i postęp czytania", () => {
  it("marks the active item with aria-current in every variant", async () => {
    // Scrollspy liczy aktywną pozycję z geometrii nagłówków: aktywny jest
    // najniższy nagłówek nad linią odniesienia (~20% okna). H2 "Alfa" stoi
    // nad linią i niżej niż H3 "Beta pod", więc jedna para pozycji pokrywa
    // obie gałęzie stylowania isActive.
    const at = (el: Element | null, top: number) =>
      Object.defineProperty(el!, "getBoundingClientRect", {
        configurable: true,
        value: () => ({ top, bottom: top + 40, left: 0, right: 0, width: 0, height: 40 }),
      });
    for (const variant of ["list", "grid", "sidebar"] as const) {
      document.body.innerHTML = "";
      const host = mountContent(`<h3>Beta pod</h3><h2>Alfa</h2>`);
      at(host.querySelector("h3"), -300);
      at(host.querySelector("h2"), 20);
      const view = renderWidget({ variant });
      await waitFor(() => {
        const activeLink = document.querySelector<HTMLAnchorElement>('a[aria-current="location"]');
        expect(activeLink?.getAttribute("href")).toBe("#alfa");
      });
      // Nieaktywna pozycja nie dostaje aria-current.
      expect(screen.getByRole("link", { name: /Beta pod/ })).not.toHaveAttribute("aria-current");
      view.unmount();
    }
  });

  it("derives reading progress from real document metrics", () => {
    const de = document.documentElement;
    Object.defineProperty(de, "scrollHeight", { value: 2000, configurable: true });
    Object.defineProperty(de, "clientHeight", { value: 1000, configurable: true });
    Object.defineProperty(de, "scrollTop", { value: 500, configurable: true });
    try {
      renderWidget({ items_pl: ["Alfa"], showProgress: "1" });
      expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    } finally {
      Reflect.deleteProperty(de, "scrollHeight");
      Reflect.deleteProperty(de, "clientHeight");
      Reflect.deleteProperty(de, "scrollTop");
    }
  });

  it("falls back to main article as the scan root when no CMS container exists", async () => {
    const main = document.createElement("main");
    main.innerHTML = `<article><h2>Wyzwania małych firm</h2></article>`;
    document.body.appendChild(main);
    renderWidget();
    const link = await screen.findByRole("link", { name: /Wyzwania małych firm/ });
    expect(link).toHaveAttribute("href", "#wyzwania-malych-firm");
  });
});
