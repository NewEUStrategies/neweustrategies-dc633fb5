// Nawigator (drzewo warstw dokumentu). Jego zadanie: pokazać HIERARCHIĘ
// i pozwolić skoczyć do węzła oraz schować go na danym urządzeniu. Test
// przypina cztery rzeczy:
//  1. KAŻDY POZIOM jest w drzewie: sekcja, sekcja wewnętrzna, kolumna, widget.
//     Zgubiony poziom sprawia, że do węzła w środku kontenera nie da się
//     dostać inaczej niż klikaniem po kanwie.
//  2. WYBÓR oddaje RODZAJ i identyfikator - panel właściwości otwiera się na
//     podstawie obu.
//  3. UKRYWANIE jest per urządzenie i per rodzaj węzła.
//  4. DOKUMENT USZKODZONY (null w dzieciach, brak tablic) nie może wywalić
//     nawigatora - to jedyne miejsce, z którego da się jeszcze naprawić
//     zepsutą stronę.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import type { BuilderDocument, ColumnNode, SectionNode, WidgetNode } from "@/lib/builder/types";
import { Navigator } from "../Navigator";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

const w = (id: string, type: WidgetNode["type"] = "text"): WidgetNode => ({
  id,
  kind: "widget",
  type,
  content: {},
});
const col = (id: string, children: WidgetNode[] = []): ColumnNode => ({
  id,
  kind: "column",
  span: { desktop: 12 },
  children,
});
const sec = (id: string, children: SectionNode["children"]): SectionNode => ({
  id,
  kind: "section",
  children,
});

function renderNavigator(
  doc: BuilderDocument,
  selection: {
    kind: "section" | "column" | "widget" | "inner-section" | null;
    id: string | null;
  } = {
    kind: null,
    id: null,
  },
  device: "desktop" | "tablet" | "mobile" = "desktop",
) {
  const onSelect = vi.fn();
  const onToggleHidden = vi.fn();
  const view = render(
    <Navigator
      doc={doc}
      selection={selection}
      device={device}
      lang="pl"
      onSelect={onSelect}
      onToggleHidden={onToggleHidden}
    />,
  );
  return { ...view, onSelect, onToggleHidden };
}

const FULL: BuilderDocument = {
  version: 1,
  sections: [
    sec("s1", [
      col("c1", [w("w1", "heading"), w("w2", "button")]),
      {
        id: "i1",
        kind: "inner-section",
        columns: [col("ic1", [w("w3", "text")]), col("ic2", [])],
      },
    ]),
    sec("s2", [col("c2", [])]),
  ],
};

const item = (name: string | RegExp) => screen.getByRole("treeitem", { name });
const names = () => screen.getAllByRole("treeitem").map((row) => row.getAttribute("aria-label"));

describe("Navigator - drzewo", () => {
  it("pusty dokument pokazuje komunikat, nie puste drzewo", () => {
    renderNavigator({ version: 1, sections: [] });
    expect(screen.getByText("builder.navigator.empty")).toBeInTheDocument();
  });

  it("pokazuje wszystkie poziomy hierarchii, w kolejności dokumentu", () => {
    renderNavigator(FULL);
    expect(names()).toEqual([
      "builder.navigator.section(n=1)",
      "builder.navigator.column(n=1,span=12)",
      "Nagłówek",
      "Przycisk",
      "builder.navigator.innerSection(n=1)",
      "builder.navigator.column(n=1,span=12)",
      "Tekst",
      "builder.navigator.column(n=2,span=12)",
      "builder.navigator.section(n=2)",
      "builder.navigator.column(n=1,span=12)",
    ]);
    expect(
      screen.getAllByRole("treeitem").map((row) => Number(row.getAttribute("aria-level"))),
    ).toEqual([1, 2, 3, 3, 2, 3, 4, 3, 1, 2]);
  });

  it("widget pokazuje nazwę z rejestru i fragment treści w języku edycji", () => {
    renderNavigator({
      version: 1,
      sections: [
        sec("s1", [
          col("c1", [
            { ...w("w1", "heading"), content: { text_pl: "Nasz zespół", text_en: "Our team" } },
          ]),
        ]),
      ],
    });
    // Etykieta z rejestru, nie surowy typ; trzy nagłówki rozróżnia treść.
    expect(item("Nagłówek: Nasz zespół")).toHaveTextContent("Nasz zespół");
  });

  it("widget nieznanego typu jest odsiewany przez sanityzację dokumentu", () => {
    const { container } = renderNavigator({
      version: 1,
      sections: [sec("s1", [col("c1", [w("w1", "nie-ma-takiego" as WidgetNode["type"])])])],
    });
    // Nawigator czyta dokument przez `safeParseBuilderDoc`, a ten USUWA węzły
    // o typie spoza rejestru - drzewo pokazuje więc sekcję i kolumnę, ale nie
    // widget, którego renderer i tak by nie narysował. Dzięki temu drzewo nie
    // obiecuje warstwy, której na stronie nie ma.
    expect(container.textContent).toContain("builder.navigator.section(n=1)");
    expect(container.textContent).not.toContain("nie-ma-takiego");
  });

  it("zwinięcie sekcji ukrywa jej zawartość, a rozwinięcie przywraca", () => {
    renderNavigator(FULL);
    const all = names().length;
    const first = item("builder.navigator.section(n=1)");
    const toggle = () => within(first).getByRole("button", { name: /collapseNode|expandNode/ });
    fireEvent.click(toggle());
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(names()).toHaveLength(all - 7);
    fireEvent.click(toggle());
    expect(names()).toHaveLength(all);
  });

  it("zaznaczenie na stronie rozwija zwiniętych przodków", () => {
    const view = renderNavigator(FULL);
    fireEvent.click(
      within(item("builder.navigator.section(n=1)")).getByRole("button", { name: /collapseNode/ }),
    );
    expect(screen.queryByRole("treeitem", { name: "Nagłówek" })).toBeNull();
    view.rerender(
      <Navigator
        doc={FULL}
        selection={{ kind: "widget", id: "w1" }}
        device="desktop"
        lang="pl"
        onSelect={vi.fn()}
        onToggleHidden={vi.fn()}
      />,
    );
    // Element wybrany na kanwie nie może być niewidoczny w strukturze.
    expect(item("Nagłówek")).toHaveAttribute("aria-selected", "true");
  });

  it("w kolejności Tab jest jeden wiersz: zaznaczony, a bez zaznaczenia pierwszy", () => {
    const tabStops = () =>
      screen
        .getAllByRole("treeitem")
        .filter((row) => row.tabIndex === 0)
        .map((row) => row.getAttribute("data-structure-row"));
    const view = renderNavigator(FULL);
    expect(tabStops()).toEqual(["s1"]);
    view.unmount();
    renderNavigator(FULL, { kind: "widget", id: "w3" });
    expect(tabStops()).toEqual(["w3"]);
  });
});

describe("Navigator - wybór węzła", () => {
  it.each([
    ["sekcja", "builder.navigator.section(n=1)", { kind: "section", id: "s1" }],
    [
      "sekcja wewnętrzna",
      "builder.navigator.innerSection(n=1)",
      { kind: "inner-section", id: "i1" },
    ],
    ["widget", "Nagłówek", { kind: "widget", id: "w1" }],
  ] as const)("klik w %s zgłasza rodzaj i identyfikator", (_label, text, expected) => {
    const { onSelect } = renderNavigator(FULL);
    fireEvent.click(screen.getByText(text));
    expect(onSelect).toHaveBeenCalledWith(expected);
  });

  it("klik w kolumnę zgłasza jej identyfikator", () => {
    const { onSelect } = renderNavigator(FULL);
    fireEvent.click(screen.getAllByText(/builder.navigator.column/)[0]);
    expect(onSelect).toHaveBeenCalledWith({ kind: "column", id: "c1" });
  });

  it("zaznaczony węzeł jest wyróżniony", () => {
    renderNavigator(FULL, { kind: "widget", id: "w1" });
    expect(item("Nagłówek")).toHaveAttribute("aria-selected", "true");
    expect(item("Przycisk")).toHaveAttribute("aria-selected", "false");
  });

  it("zaznaczenie innego rodzaju o tym samym identyfikatorze nie wyróżnia węzła", () => {
    renderNavigator(FULL, { kind: "column", id: "s1" });
    // Rodzaj jest częścią tożsamości - sekcja „s1” i kolumna „s1” to dwa różne
    // węzły (identyfikatory bywają współdzielone po importach).
    expect(item("builder.navigator.section(n=1)")).toHaveAttribute("aria-selected", "false");
  });
});

describe("Navigator - ukrywanie na urządzeniu", () => {
  const eye = (row: HTMLElement) =>
    within(row).getByRole("button", { name: /editorPanel\.structure\.(hide|show)Node/ });

  it.each([
    ["sekcja", "builder.navigator.section(n=1)", ["s1", "section"]],
    ["sekcja wewnętrzna", "builder.navigator.innerSection(n=1)", ["i1", "inner-section"]],
    ["widget", "Nagłówek", ["w1", "widget"]],
  ] as const)("przełącznik zgłasza id i rodzaj: %s", (_label, name, expected) => {
    const { onSelect, onToggleHidden } = renderNavigator(FULL);
    fireEvent.click(eye(item(name)));
    expect(onToggleHidden).toHaveBeenCalledWith(...expected);
    // Zatrzymanie propagacji - inaczej ukrycie sekcji przestawiałoby panel
    // właściwości na tę sekcję.
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("ukrycie jest PER URZĄDZENIE i widać je po stanie przełącznika", () => {
    const doc: BuilderDocument = {
      version: 1,
      sections: [
        { ...sec("s1", [col("c1", [])]), advanced: { hideOn: { mobile: true } } } as SectionNode,
      ],
    };
    const section = "builder.navigator.section(n=1)";
    const mobile = renderNavigator(doc, { kind: null, id: null }, "mobile");
    expect(eye(item(section))).toHaveAttribute("aria-pressed", "true");
    expect(eye(item(section))).toHaveAccessibleName(
      `editorPanel.structure.showNode(name=${section})`,
    );
    mobile.unmount();

    renderNavigator(doc, { kind: null, id: null }, "desktop");
    expect(eye(item(section))).toHaveAttribute("aria-pressed", "false");
  });
});

describe("Navigator - dokument uszkodzony", () => {
  it.each([
    ["null w sekcjach", { version: 1, sections: [null] }],
    [
      "null w dzieciach sekcji",
      { version: 1, sections: [{ id: "s1", kind: "section", children: [null] }] },
    ],
    [
      "dzieci nie będące tablicą",
      { version: 1, sections: [{ id: "s1", kind: "section", children: "x" }] },
    ],
    [
      "kolumny sekcji wewnętrznej nie będące tablicą",
      {
        version: 1,
        sections: [
          {
            id: "s1",
            kind: "section",
            children: [{ id: "i1", kind: "inner-section", columns: "x" }],
          },
        ],
      },
    ],
    [
      "widget bez identyfikatora",
      {
        version: 1,
        sections: [
          {
            id: "s1",
            kind: "section",
            children: [{ id: "c1", kind: "column", span: { desktop: 12 }, children: [null] }],
          },
        ],
      },
    ],
  ])("znosi dokument: %s", (_label, doc) => {
    // Nawigator to jedyne miejsce, z którego da się jeszcze naprawić zepsutą
    // stronę - awaria tutaj zamyka redakcji ostatnie wyjście.
    renderNavigator(doc as unknown as BuilderDocument);
    expect(screen.queryByRole("tree") ?? screen.getByText("builder.navigator.empty")).toBeVisible();
  });
});
