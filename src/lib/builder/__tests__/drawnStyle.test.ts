// Pomiar widgetu na kanwie rozstrzyga dwie rzeczy w panelu: co stoi w pustym
// polu i czy pole w ogóle widać. Pomyłka w pierwszej podaje zły rozmiar,
// w drugiej - chowa działające ustawienie, dlatego selektory muszą być te same
// co w regułach strony.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ANY_TEXTS,
  DESCRIPTION_TEXTS,
  GAP_TARGETS,
  TITLE_TEXTS,
  measureDrawnStyle,
  styleTargets,
  type StyleTargets,
} from "@/lib/builder/drawnStyle";
import { parseCssRules, splitSelectors } from "@/test/cssRules";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

/** Widget na kanwie: ramka z tekstem 15 px, interlinia 1.5, wyrównanie do lewej. */
function draw(html: string): Element {
  document.body.innerHTML =
    `<div data-visual-canvas><div data-widget-id="w-1">` +
    `<div data-w-id="w-1" style="font-size:15px;line-height:1.5;text-align:left">${html}</div>` +
    `</div></div>`;
  return document.querySelector("[data-w-id]")!;
}
const targets = (html: string): StyleTargets => {
  const found = styleTargets(draw(html));
  if (!found) throw new Error("test: kanwa niczego nie narysowała");
  return found;
};

describe("selektory pomiaru = reguły strony", () => {
  const rules = parseCssRules(readFileSync("src/styles.css", "utf8"));
  /** Elementy reguły szablonu `data-wt` bez warunków, które mierzy osobna stała. */
  const reached = (part: string): Set<string> => {
    const prefix = `[data-wt~="${part}"][data-w-id][data-w-id] `;
    const out = new Set<string>();
    for (const selector of rules.flatMap((rule) => rule.selectors)) {
      if (!selector.startsWith(prefix) || selector.includes("::placeholder")) continue;
      const list = /^:is\(([^)]*)\)/.exec(selector.slice(prefix.length).trim());
      const bare = selector.slice(prefix.length).replace(/:(?:not|where)\(.*$/, "");
      for (const one of list ? splitSelectors(list[1]) : [bare]) out.add(one.trim());
    }
    return out;
  };
  const listed = (selectors: string) => new Set(splitSelectors(selectors).map((s) => s.trim()));

  it("rozmiar tekstu, tytułu i opisu", () => {
    expect(reached("fs")).toEqual(listed(ANY_TEXTS));
    // Byline liczy swój rozmiar z tytułu, sam nie jest tytułem.
    const title = reached("tfs");
    title.delete("[data-author-title-relative]");
    expect(title).toEqual(listed(TITLE_TEXTS));
    const description = reached("dfs");
    // `.prose p` mieści się w `p`.
    description.delete(".prose p");
    expect(description).toEqual(listed(DESCRIPTION_TEXTS));
  });

  it("odstęp między tytułem a opisem", () => {
    // `A + B` mieści się w `A ~ B`.
    const gap = [...reached("g")].filter((selector) => !/^[.[].* \+ /.test(selector));
    expect(new Set(gap)).toEqual(listed(GAP_TARGETS));
  });
});

describe("styleTargets - które wspólne ustawienia mają skutek", () => {
  it("tytuł z opisem: dwa rozmiary, odstęp tylko tam, gdzie opis go przyjmuje", () => {
    const both = targets(`<h3 style="font-size:24px">T</h3><p data-typography-gap-target="">o</p>`);
    expect(both).toMatchObject({ text: true, sizes: ["title", "description"], gap: true });
    expect(targets(`<h3 style="font-size:24px">T</h3><p>o</p>`).gap).toBe(false);
    expect(
      targets(`<h3 class="cms-post-title">T</h3><p class="cms-post-excerpt">o</p>`),
    ).toMatchObject({ sizes: ["title", "description"], gap: true });
  });

  it("jeden rodzaj napisu: jeden rozmiar", () => {
    expect(targets(`<h3 style="font-size:24px">T</h3>`).sizes).toEqual(["title"]);
    expect(targets(`<p>o</p>`).sizes).toEqual(["title"]);
    expect(targets(`<button style="font-size:12px">Przycisk</button>`).sizes).toEqual(["title"]);
    expect(targets(`<div>napis z ramki</div>`).sizes).toEqual(["title"]);
    // Zajawka wpisu nie bierze ogólnego rozmiaru tekstu, tylko własne pole.
    expect(targets(`<p class="cms-post-excerpt">z</p>`).sizes).toEqual(["description"]);
  });

  it("napis z własnym rozmiarem w zwykłym `div` nie słucha żadnego pola", () => {
    expect(targets(`<div style="font-size:11px">napis</div>`)).toMatchObject({
      text: true,
      sizes: [],
    });
    const marked = `<div style="font-size:11px" data-typography-role="title">napis</div>`;
    expect(targets(marked).sizes).toEqual(["title"]);
  });

  it("napis zwolniony z typografii bierze kolor, ale nie rozmiar", () => {
    const exempt = `<figure data-typography-exempt=""><span>oś wykresu</span></figure>`;
    expect(targets(exempt)).toMatchObject({
      text: true,
      sizes: [],
      align: false,
      lineHeight: false,
    });
  });

  it("własne wyrównanie i interlinia w środku widgetu wyłączają te dwa pola", () => {
    const own = targets(`<div style="text-align:center;line-height:2">napis</div>`);
    expect(own).toMatchObject({ align: false, lineHeight: false });
    // Ten sam styl na znaczniku, który reguły obejmują, i tak ustąpi polu.
    const reachable = targets(`<p style="text-align:center;line-height:2">napis</p>`);
    expect(reachable).toMatchObject({ align: true, lineHeight: true });
  });

  it("„Wyrównanie zawartości” przesuwa tylko napis, który bierze wyrównanie z ramki", () => {
    expect(targets(`<p>podpis</p>`).frameAlign).toBe(true);
    expect(targets(`<p style="text-align:center">podpis</p>`).frameAlign).toBe(false);
    // Wystarczy jeden taki napis.
    expect(targets(`<p style="text-align:center">a</p><p>b</p>`).frameAlign).toBe(true);
  });

  it("pole formularza liczy się jak napis, ukryte - nie", () => {
    expect(targets(`<input placeholder="e-mail">`).text).toBe(true);
    expect(targets(`<input type="hidden"><img alt="">`).text).toBe(false);
  });

  it("obraz bez podpisu: ani napisu, ani ikon", () => {
    expect(targets(`<img alt="">`)).toEqual({
      text: false,
      align: false,
      frameAlign: false,
      lineHeight: false,
      sizes: [],
      gap: false,
      icons: false,
      activeIcons: false,
    });
  });

  it("tekst dla czytnika ekranu i style w środku widgetu nie są napisem", () => {
    const html = `<style>.a{color:red}</style><span class="sr-only">opis</span><img alt="">`;
    expect(targets(html).text).toBe(false);
  });

  it("ikony: tylko rysowane kolorem tekstu, „aktywne” tylko w odnośniku i przycisku", () => {
    const icon = `<svg stroke="currentColor"><path /></svg>`;
    expect(targets(icon)).toMatchObject({ icons: true, activeIcons: false });
    expect(targets(`<a>${icon}</a>`)).toMatchObject({ icons: true, activeIcons: true });
    expect(targets(`<svg><path fill="currentColor" /></svg>`).icons).toBe(true);
    expect(targets(`<svg><path fill="#0a66c2" /></svg>`).icons).toBe(false);
    expect(targets(`<svg data-keep-color="" stroke="currentColor"></svg>`).icons).toBe(false);
  });

  it("napisy, których kanwa nie rysuje: niewybrana zakładka i zamknięty panel", () => {
    const tab = (selected: boolean) =>
      `<button role="tab" aria-selected="${selected}" aria-controls="p">Zakładka</button>`;
    expect(targets(tab(true) + tab(false)).sizes).toEqual(["title", "description"]);
    expect(targets(tab(true)).sizes).toEqual(["title"]);

    const trigger = (attributes: string) =>
      `<button aria-expanded="false" aria-controls="panel" ${attributes}>Menu</button>`;
    expect(targets(trigger("")).sizes).toEqual(["title", "description"]);
    // Panel jest w dokumencie, więc jego napisy policzono wprost.
    expect(targets(`${trigger("")}<div id="panel" hidden><h3>Dział</h3></div>`).sizes).toEqual([
      "title",
    ]);
    // Panel poza ramką i kontrolka zwolniona z typografii nie słuchają widgetu.
    expect(targets(trigger('aria-haspopup="menu"')).sizes).toEqual(["title"]);
    expect(targets(trigger("data-typography-exempt")).sizes).toEqual([]);
  });

  it("pusty widget i podpowiedź dla redakcji niczego nie rozstrzygają", () => {
    expect(styleTargets(draw(""))).toBeNull();
    expect(styleTargets(draw(`<div class="animate-pulse"></div>`))).toBeNull();
    expect(styleTargets(draw(`<div data-canvas-hint="">Wybierz wpis</div>`))).toBeNull();
  });
});

// Puste pole „Typografii” podaje to, co widget rysuje, więc pomiar musi trafić
// w te same elementy, na które działa rozmiar tytułu i opisu.
describe("measureDrawnStyle - co widget rysuje teraz na kanwie", () => {
  it("czyta tytuł i opis z osobnych elementów", () => {
    draw(
      `<h2 style="font-size:28px;line-height:33.6px;letter-spacing:-0.5px">T</h2><p style="font-size:15px">o</p>`,
    );
    expect(measureDrawnStyle("w-1")).toMatchObject({
      title: 28,
      description: 15,
      lineHeight: 33.6,
      letterSpacing: -0.5,
      targets: { sizes: ["title", "description"] },
    });
  });

  it("widget z samym tekstem podaje jego rozmiar jako tytuł, a sam przycisk - swój", () => {
    draw(`<p style="font-size:15px">o</p>`);
    expect(measureDrawnStyle("w-1")).toMatchObject({ title: 15, description: 15 });
    draw(`<a style="font-size:12px">Przycisk</a>`);
    expect(measureDrawnStyle("w-1")).toMatchObject({ title: 12, description: undefined });
  });

  it("bez elementu na kanwie nie zgaduje", () => {
    document.body.innerHTML = `<div data-widget-id="w-1"><h2 style="font-size:28px">T</h2></div>`;
    expect(measureDrawnStyle("w-1")).toEqual({});
    vi.stubGlobal("document", undefined);
    expect(measureDrawnStyle("w-1")).toEqual({});
    vi.unstubAllGlobals();
  });
});
