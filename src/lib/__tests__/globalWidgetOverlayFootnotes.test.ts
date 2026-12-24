// Regresja: overlay globalnych widgetów NIE może pozostawić surowego shortcode
// `[fn]…[/fn]` w treści renderowanej po hydratacji live payloadu z bazy.
// Pipeline: useGlobalWidgetNode → mergeGlobalIntoInstance → overlayWidgetFootnotes.
//
// Kontrakt markera tej ścieżki: `src/test/footnoteMarker.ts`.
//
// Pola przetwarzane są wyłącznie te z `WIDGET_TEXT_FIELDS` (tylko pola
// renderowane przez `dangerouslySetInnerHTML`), więc akordeon używa `a_*`,
// nie `content_*`.

import { describe, it, expect } from "vitest";
import { createCounter, overlayWidgetFootnotes, processWidgetFootnotes } from "@/lib/footnotes";
import { globalMarker, hasMarker } from "@/test/footnoteMarker";
import type { WidgetNode } from "@/lib/builder/types";

function makeTextWidget(html: string): WidgetNode {
  return {
    kind: "widget",
    id: "w-1",
    type: "text",
    content: { html_pl: html },
  } as unknown as WidgetNode;
}

describe("global widget overlay footnotes", () => {
  it("expands [fn]…[/fn] in overlaid text widget to a focusable marker of that widget", () => {
    const raw = makeTextWidget("Zdanie z przypisem[fn]Źródło: NBP 2026[/fn].");
    const { widget, notes } = processWidgetFootnotes(raw, "pl");

    const html = String((widget.content as Record<string, unknown>).html_pl);
    expect(html).not.toContain("[fn]");
    expect(html).not.toContain("[/fn]");
    expect(html).toBe(`Zdanie z przypisem${globalMarker(1, "w-1")}.`);
    expect(notes).toEqual([{ id: 1, html: "Źródło: NBP 2026" }]);
  });

  it("expands footnotes in accordion answers after overlay hydration", () => {
    const acc: WidgetNode = {
      kind: "widget",
      id: "w-2",
      type: "accordion",
      content: {
        items: [
          { q_pl: "Pytanie", a_pl: "Treść[fn]a[/fn] i[fn]b[/fn]" },
          { q_pl: "Bez", a_pl: "Też[fn]c[/fn]" },
        ],
      },
    } as unknown as WidgetNode;

    const { widget, notes } = processWidgetFootnotes(acc, "pl");
    const items = (widget.content as { items: Array<Record<string, string>> }).items;
    const joined = items.map((i) => `${i.q_pl}|${i.a_pl}`).join("\n");

    expect(joined).not.toContain("[fn]");
    expect(notes.map((n) => n.html)).toEqual(["a", "b", "c"]);
    expect(hasMarker(joined, 1)).toBe(true);
    expect(hasMarker(joined, 3)).toBe(true);
  });

  it("leaves text-rendered fields untouched (fail-safe: shortcode zostaje)", () => {
    // `q_*` akordeonu renderuje się jako węzeł tekstowy w <summary>, więc
    // rozwinięcie markera pokazałoby czytelnikowi dosłowny <sup>.
    const acc: WidgetNode = {
      kind: "widget",
      id: "w-3",
      type: "accordion",
      content: { items: [{ q_pl: "Tytuł[fn]t[/fn]", a_pl: "Treść" }] },
    } as unknown as WidgetNode;

    const { widget, notes } = processWidgetFootnotes(acc, "pl");
    const items = (widget.content as { items: Array<Record<string, string>> }).items;
    expect(items[0]?.q_pl).toBe("Tytuł[fn]t[/fn]");
    expect(notes).toEqual([]);
  });

  it("drops empty [fn][/fn] without consuming a number", () => {
    const raw = makeTextWidget("A[fn]  [/fn] B[fn]realna[/fn]");
    const { widget, notes } = processWidgetFootnotes(raw, "pl");
    const html = String((widget.content as Record<string, unknown>).html_pl);

    expect(notes).toEqual([{ id: 1, html: "realna" }]);
    expect(hasMarker(html, 1)).toBe(true);
    expect(hasMarker(html, 2)).toBe(false);
  });

  it("is idempotent - already-expanded markup is not re-wrapped", () => {
    const raw = makeTextWidget("X[fn]raz[/fn]");
    const first = processWidgetFootnotes(raw, "pl");
    const second = processWidgetFootnotes(first.widget, "pl");
    expect(String((second.widget.content as Record<string, unknown>).html_pl)).toBe(
      String((first.widget.content as Record<string, unknown>).html_pl),
    );
  });
});

describe("żywy rekord w miejscu migawki przygotowanej z dokumentem", () => {
  const html = (w: WidgetNode) => String((w.content as Record<string, unknown>).html_pl);
  // Migawka na stronie, na której przed widgetem stoją dwa przypisy treści.
  const snapshot = (source: string) =>
    processWidgetFootnotes(makeTextWidget(source), "pl", createCounter(3), {}).widget;

  it("zachowuje numery migawki i odsyłacze do listy pod wpisem", () => {
    const live = makeTextWidget("Ramka[fn]poprawiona[/fn] i[fn]druga[/fn]");
    const { widget, notes } = overlayWidgetFootnotes(
      live,
      snapshot("Ramka[fn]pierwsza[/fn] i[fn]druga[/fn]"),
      "pl",
    );

    expect(notes).toEqual([
      { id: 3, html: "poprawiona" },
      { id: 4, html: "druga" },
    ]);
    expect(html(widget)).toContain('href="#fn-3" id="fnref-3" data-fn="3" data-fn-local="w-1"');
    expect(html(widget)).toContain('href="#fn-4"');
  });

  it("liczy tylko język, który widać: drugi ma własne, dawno zapisane przypisy", () => {
    const source = makeTextWidget("Ramka[fn]pierwsza[/fn]");
    source.content = {
      ...source.content,
      html_en: 'Box<sup><a href="#fn-1" id="fnref-1">[1]</a></sup>',
    };
    const before = processWidgetFootnotes(source, "pl", createCounter(3), {}).widget;
    const { notes } = overlayWidgetFootnotes(source, before, "pl");
    expect(notes).toEqual([{ id: 3, html: "pierwsza" }]);
  });

  it("liczy od 1 u siebie, gdy migawka ma inną liczbę przypisów, więc i inną listę", () => {
    const live = makeTextWidget("Ramka[fn]pierwsza[/fn] i[fn]dopisana[/fn]");
    for (const before of ["A[fn]1[/fn]", "Ramka", "A[fn]1[/fn] B[fn]2[/fn] C[fn]3[/fn]"]) {
      const { widget, notes } = overlayWidgetFootnotes(live, snapshot(before), "pl");
      expect(notes.map((n) => n.id)).toEqual([1, 2]);
      expect(html(widget)).toBe(`Ramka${globalMarker(1, "w-1")} i${globalMarker(2, "w-1")}`);
    }
  });
});
