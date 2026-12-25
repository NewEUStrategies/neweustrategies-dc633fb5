// Marker przypisu dokumentu i marker globalnego widgetu - i granica między nimi.
//
// Oba są odsyłaczami, więc działają z klawiatury i na dotyk. Treść dokumentu ma
// sekcję końcową, więc jej marker wskazuje listę. Globalny widget jest reużywalny
// między stronami i numeruje się sam: na stronie z własnym przypisem nr 1 marker
// bez zakresu dałby drugi `id="fnref-1"`, `href="#fn-1"` skakałby do CUDZEGO
// przypisu, a dymek strony pokazałby treść cudzej noty.
import { describe, it, expect } from "vitest";
import {
  expandFootnotes,
  processWidgetFootnotes,
  createCounter,
  processDocFootnotes,
} from "@/lib/footnotes";
import { globalMarker } from "@/test/footnoteMarker";
import type { BuilderDocument, WidgetNode } from "@/lib/builder/types";

const textWidget = (html: string): WidgetNode =>
  ({ id: "w1", kind: "widget", type: "text", content: { html_pl: html } }) as unknown as WidgetNode;

const html_pl = (w: WidgetNode): string =>
  String((w.content as unknown as { html_pl: string }).html_pl);

describe("marker treści dokumentu", () => {
  it("niesie href/id/data-fn oraz role=doc-noteref", () => {
    const out = expandFootnotes("A[fn] nota [/fn]", createCounter(1));
    expect(out).toContain('href="#fn-1"');
    expect(out).toContain('id="fnref-1"');
    expect(out).toContain('data-fn="1"');
    expect(out).toContain('role="doc-noteref"');
    // Treść pokazuje wyłącznie wspólny tooltip aplikacji - bez drugiego,
    // natywnego dymka generowanego przez atrybut `title`.
    expect(out).not.toContain("title=");
  });

  it("widgety w dokumencie buildera wskazują sekcję końcową (domyślnie)", () => {
    const doc = {
      sections: [
        {
          id: "s1",
          kind: "section",
          children: [{ id: "c1", kind: "column", children: [textWidget("A[fn] nota [/fn]")] }],
        },
      ],
    } as unknown as BuilderDocument;

    const { doc: prepared, notes } = processDocFootnotes(doc, "pl");
    const w = (prepared.sections[0] as unknown as { children: [{ children: WidgetNode[] }] })
      .children[0].children[0];

    expect(html_pl(w)).toContain('data-fn="1"');
    expect(notes).toEqual([{ id: 1, html: "nota" }]);
  });
});

describe("marker globalnego widgetu", () => {
  it("jest odsyłaczem do samego siebie, związanym z dymkiem swojego widgetu", () => {
    const { widget, notes } = processWidgetFootnotes(textWidget("G[fn] nota globalna [/fn]"), "pl");
    expect(html_pl(widget)).toBe(`G${globalMarker(1, "w1")}`);
    expect(notes).toEqual([{ id: 1, html: "nota globalna" }]);
  });

  it("nie tworzy id, które mogłoby zderzyć się z markerem dokumentu", () => {
    // Ta sama numeracja (oba startują od 1) w jednym drzewie DOM.
    const docMarker = expandFootnotes("A[fn] nota dokumentu [/fn]", createCounter(1));
    const globalHtml = html_pl(
      processWidgetFootnotes(textWidget("G[fn] nota globalna [/fn]"), "pl").widget,
    );

    const ids = (s: string) => [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids(docMarker)).toEqual(["fnref-1"]);
    expect(ids(globalHtml)).toEqual(["w-w1-fnref-1"]);
  });

  it("można wymusić odsyłacz do listy, gdy wywołujący ma sekcję końcową", () => {
    const { widget } = processWidgetFootnotes(
      textWidget("A[fn] nota [/fn]"),
      "pl",
      createCounter(1),
      {
        anchored: true,
      },
    );
    expect(html_pl(widget)).toContain('href="#fn-1" id="fnref-1" data-fn="1"');
  });
});

describe("wspólne reguły obu markerów", () => {
  it("puste [fn][/fn] jest pomijane bez zużycia numeru", () => {
    const col = createCounter(1);
    const out = expandFootnotes("A[fn][/fn]B[fn]  [/fn]C[fn] realny [/fn]", col);
    expect(out).toContain("[1]");
    expect(out).not.toContain("[2]");
    expect(col.notes).toEqual([{ id: 1, html: "realny" }]);

    const ofWidget = html_pl(
      processWidgetFootnotes(textWidget("A[fn][/fn]B[fn] realny [/fn]"), "pl").widget,
    );
    expect(ofWidget).toContain("[1]");
    expect(ofWidget).not.toContain("[2]");
  });

  it("treść noty nie trafia do atrybutów: pokazuje ją dymek, nie `title`", () => {
    const source = 'A[fn]<b>x</b> & "y"[/fn]';
    for (const out of [
      expandFootnotes(source, createCounter(1)),
      html_pl(processWidgetFootnotes(textWidget(source), "pl").widget),
    ]) {
      expect(out).not.toContain("title=");
      expect(out).not.toContain("<b>");
    }
  });
});
