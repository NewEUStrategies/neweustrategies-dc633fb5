// Przypisy zapisane w treści na stałe (migracja `htmlToBuilder`) i `[fn]` dopisany
// później w panelu: na jednej stronie nie mogą powstać dwa przypisy o tym samym
// numerze ani dwie listy o tych samych identyfikatorach.
import { describe, expect, it } from "vitest";
import { processDocFootnotes, processHtmlFootnotes } from "@/lib/footnotes";
import { processArticleHtml } from "@/lib/builder/migrate/htmlToBuilder";
import type { BuilderDocument, WidgetNode } from "@/lib/builder/types";

/** Treść po migracji: dwa gotowe odsyłacze i gotowa lista. */
const SAVED = processArticleHtml(
  "<p>Teza[fn]Stara, 2019[/fn] i liczba[fn]Raport <em>X</em>[/fn].</p>",
  "pl",
);
const NEW = "<p>Dopisek[fn]Nowa, 2026[/fn].</p>";

const refs = (html: string) => Array.from(html.matchAll(/href="#fn-(\d+)"/g), (m) => Number(m[1]));

describe("zapisane przypisy i dopisany [fn] w jednej treści", () => {
  it.each([
    ["przed listą", SAVED.replace("<section", `${NEW}<section`)],
    ["za listą", SAVED + NEW],
    [
      "po zapisie w panelu",
      Object.assign(document.createElement("div"), { innerHTML: SAVED + NEW }).innerHTML,
    ],
  ])("dopisany %s: jedna numeracja, a zapisana lista przechodzi na wspólną", (_name, source) => {
    const { html, notes } = processHtmlFootnotes(source, 1);
    expect(notes).toEqual([
      { id: 1, html: "Stara, 2019" },
      { id: 2, html: "Raport <em>X</em>" },
      { id: 3, html: "Nowa, 2026" },
    ]);
    expect(refs(html)).toEqual([1, 2, 3]);
    expect(html).not.toContain("<section");
  });

  it("numeruje w kolejności czytania, gdy nowy stoi przed zapisanymi", () => {
    const { notes } = processHtmlFootnotes(NEW + SAVED, 1);
    expect(notes.map((n) => n.html)).toEqual(["Nowa, 2026", "Stara, 2019", "Raport <em>X</em>"]);
  });

  it("listy, której pozycja nie ma już odsyłacza, nie usuwa - nowy dostaje kolejny numer", () => {
    const edited = SAVED.replace(/<sup[^>]*><a href="#fn-2"[\s\S]*?<\/sup>/, "");
    const { html, notes } = processHtmlFootnotes(edited + NEW, 1);
    expect(notes).toEqual([{ id: 3, html: "Nowa, 2026" }]);
    expect(html).toContain('<li id="fn-2"');
    expect(refs(html)).toEqual([1, 3]);
  });

  it("odsyłacz wklejony bez atrybutów też zajmuje swój numer", () => {
    const { notes } = processHtmlFootnotes(`<sup><a href="#fn-6">[6]</a></sup>${NEW}`, 1);
    expect(notes[0].id).toBe(7);
  });

  it("zwykły odnośnik autora do przypisu nie zajmuje numeru, więc prowadzi do swojej noty", () => {
    const { notes } = processHtmlFootnotes(
      'A[fn]a[/fn], B[fn]b[/fn], <a href="#fn-2">przypis 2</a>, <a href="https://a.pl/x#fn-9">x</a>.',
      1,
    );
    expect(notes.map((n) => n.id)).toEqual([1, 2]);
  });

  it("treść z samymi zapisanymi przypisami zostaje bez zmian", () => {
    expect(processHtmlFootnotes(SAVED, 1)).toEqual({ html: SAVED, notes: [] });
  });
});

describe("zapisane przypisy w innym widgecie dokumentu", () => {
  const doc = (...contents: Record<string, string>[]) =>
    ({
      version: 1,
      sections: [
        {
          id: "s",
          kind: "section",
          children: [
            {
              id: "c",
              kind: "column",
              children: contents.map((content, i): WidgetNode => ({
                id: `w${i}`,
                kind: "widget",
                type: "text",
                content,
              })),
            },
          ],
        },
      ],
    }) as unknown as BuilderDocument;

  it.each([
    ["za", [{ html_pl: SAVED }, { html_pl: NEW }]],
    ["przed", [{ html_pl: NEW }, { html_pl: SAVED }]],
  ])("nowy %s nimi nie powtarza ich numeru", (_name, widgets) => {
    expect(processDocFootnotes(doc(...widgets), "pl").notes).toEqual([
      { id: 3, html: "Nowa, 2026" },
    ]);
  });

  it("numery drugiego języka się nie liczą: czytelnik ich nie widzi", () => {
    expect(processDocFootnotes(doc({ html_pl: NEW, html_en: SAVED }), "pl").notes[0].id).toBe(1);
  });
});
