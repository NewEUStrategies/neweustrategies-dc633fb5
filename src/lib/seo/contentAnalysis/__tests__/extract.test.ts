import { describe, expect, it } from "vitest";
import { extractOutline } from "../extract";
import { headingsOf, proseOf } from "../outline";

const widget = (type: string, content: Record<string, unknown>, advanced?: unknown) => ({
  id: Math.random().toString(36).slice(2),
  kind: "widget",
  type,
  content,
  ...(advanced ? { advanced } : {}),
});
const doc = (...children: unknown[]) => ({
  sections: [{ id: "s", kind: "section", children: [{ id: "c", kind: "column", children }] }],
});

describe("extractOutline - HTML", () => {
  it("rozróżnia nagłówki, prozę, listy, tabele, cytaty, obrazy i linki", () => {
    const o = extractOutline(
      {
        html: `<h2>Czym jest <em>NATO</em>?</h2><p>Sojusz &amp; pakt. <a href="/o-nas">O nas</a></p>
          <ul><li>Jeden<ul><li>Dwa</li></ul></li></ul>
          <table><tr><th>Rok</th><td>2024</td></tr></table>
          <blockquote>Cytat<cite>Jan Nowak</cite></blockquote>
          <figure><img src="a.jpg" alt="Mapa"><figcaption>Podpis</figcaption></figure>`,
      },
      "pl",
    );
    expect(headingsOf(o)).toEqual([{ level: 2, text: "Czym jest NATO?" }]);
    expect(proseOf(o)).toEqual(["Sojusz & pakt. O nas"]);
    expect(
      o.nodes.filter((n) => n.kind === "list").map((n) => (n.kind === "list" ? n.items : [])),
    ).toEqual([["Jeden"], ["Dwa"]]);
    expect(o.nodes).toContainEqual({ kind: "table", cells: ["Rok", "2024"] });
    expect(o.nodes).toContainEqual({ kind: "quote", text: "Cytat", cite: "Jan Nowak" });
    expect(o.nodes).toContainEqual({ kind: "image", alt: "Mapa" });
    expect(o.links).toEqual([{ text: "O nas", href: "/o-nas", cta: false }]);
  });

  it("tekst ukryty stylem i przypisy trafiają poza prozę", () => {
    const o = extractOutline(
      {
        html: `<p>Teza.[fn]Raport, https://example.org/r[/fn]</p><p style="display:none">tanie kredyty online bez bik</p>`,
      },
      "pl",
    );
    expect(proseOf(o)).toEqual(["Teza."]);
    expect(o.hiddenText).toEqual(["tanie kredyty online bez bik"]);
    expect(o.footnotes).toHaveLength(1);
  });

  it("luźny tekst bez akapitów też jest prozą, a pusty HTML nie daje niczego", () => {
    expect(proseOf(extractOutline({ html: "Pierwszy.\n\nDrugi." }, "pl"))).toEqual([
      "Pierwszy.",
      "Drugi.",
    ]);
    expect(extractOutline({ html: "" }, "pl").nodes).toEqual([]);
    expect(extractOutline({ html: null, blocks: "zepsute", builder: 7 }, "pl").nodes).toEqual([]);
  });
});

describe("extractOutline - bloki", () => {
  it("czyta typy szczególne i ogólne", () => {
    const o = extractOutline(
      {
        blocks: {
          version: 1,
          blocks: [
            { id: "1", type: "heading", data: { level: 2, text: "Skutki" } },
            {
              id: "2",
              type: "paragraph",
              data: { html: "<p>Akapit z <strong>treścią</strong>.</p>" },
            },
            {
              id: "3",
              type: "faq",
              data: { items: [{ q: "Ile to kosztuje?", a: "Sto złotych." }] },
            },
            { id: "4", type: "list", data: { ordered: true, items: ["A", { text: "B" }] } },
            { id: "5", type: "button", data: { label: "Zapisz się", href: "/zapisy" } },
            {
              id: "6",
              type: "nieznany",
              data: { title: "Tytuł", description: "Opis nieznanego bloku." },
            },
          ],
        },
      },
      "pl",
    );
    expect(headingsOf(o)).toEqual([{ level: 2, text: "Skutki" }]);
    expect(o.nodes).toContainEqual({
      kind: "faq",
      question: "Ile to kosztuje?",
      answer: "Sto złotych.",
    });
    expect(o.nodes).toContainEqual({ kind: "list", items: ["A", "B"], ordered: true });
    expect(o.links).toContainEqual({ text: "Zapisz się", href: "/zapisy", cta: true });
    expect(JSON.stringify(o.nodes)).toContain("Opis nieznanego bloku.");
  });
});

describe("extractOutline - kreator", () => {
  const page = doc(
    widget("heading", { text_pl: "Usługi doradcze", text_en: "Advisory", tag: "h1" }),
    widget("heading", { text_pl: "Zakres", text_en: "Scope" }),
    widget("text", {
      html_pl: "<p>Polski opis usługi.</p>",
      html_en: "<p>English description.</p>",
    }),
    widget("button", { label_pl: "Umów rozmowę", label_en: "Book a call", href: "/kontakt" }),
    widget("post-list", {}),
  );

  it("czyta tylko oceniany język i domyślny poziom H2", () => {
    const pl = extractOutline({ builder: page }, "pl");
    expect(headingsOf(pl)).toEqual([
      { level: 1, text: "Usługi doradcze" },
      { level: 2, text: "Zakres" },
    ]);
    expect(proseOf(pl)).toEqual(["Polski opis usługi."]);
    expect(pl.links).toEqual([{ text: "Umów rozmowę", href: "/kontakt", cta: true }]);
    expect(pl.dynamicLinks).toBe(1);
    expect(proseOf(extractOutline({ builder: page }, "en"))).toEqual(["English description."]);
  });

  it("brak tłumaczenia to brak treści, nie treść w drugim języku", () => {
    const o = extractOutline(
      { builder: doc(widget("text", { html_pl: "<p>Tylko po polsku.</p>", html_en: "" })) },
      "en",
    );
    expect(proseOf(o)).toEqual([]);
  });

  it("pomija widget ukryty na wszystkich urządzeniach", () => {
    const o = extractOutline(
      {
        builder: doc(
          widget(
            "text",
            { html_pl: "<p>Ukryte.</p>" },
            { hideOn: { desktop: true, tablet: true, mobile: true } },
          ),
          widget("text", { html_pl: "<p>Widoczne.</p>" }, { hideOn: { mobile: true } }),
        ),
      },
      "pl",
    );
    expect(proseOf(o)).toEqual(["Widoczne."]);
  });
});
