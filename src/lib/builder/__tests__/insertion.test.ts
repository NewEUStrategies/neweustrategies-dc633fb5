// Gdzie ląduje element dodany bez wskazania miejsca myszą (klik w bibliotece,
// wklejenie). Reguła ma być przewidywalna: zaraz za zaznaczeniem albo na końcu
// dokumentu - nigdy „w pierwszej kolumnie strony", gdzie redaktor go nie widzi.
import { describe, expect, it } from "vitest";
import type { ClipEnvelope } from "../clipboard";
import { insertSections, insertWidgets, pasteClip, type NodeAddress } from "../insertion";
import type {
  BuilderDocument,
  ColumnNode,
  InnerSectionNode,
  SectionChild,
  SectionNode,
  WidgetNode,
} from "../types";

const w = (id: string): WidgetNode => ({ id, kind: "widget", type: "text", content: {} });
const col = (id: string, children: WidgetNode[] = [], tabId?: string): ColumnNode => ({
  id,
  kind: "column",
  span: { desktop: 12 },
  children,
  ...(tabId ? { tabId } : {}),
});
const inner = (id: string, columns: ColumnNode[]): InnerSectionNode => ({
  id,
  kind: "inner-section",
  columns,
});
const sec = (id: string, children: SectionChild[]): SectionNode => ({
  id,
  kind: "section",
  children,
});
const tabbed = (id: string, children: SectionChild[]): SectionNode => ({
  ...sec(id, children),
  tabs: {
    enabled: true,
    defaultTabId: "t2",
    items: [
      { id: "t1", label_pl: "Pierwsza" },
      { id: "t2", label_pl: "Druga" },
    ],
  },
});
const doc = (...sections: SectionNode[]): BuilderDocument => ({ version: 1, sections });

const NOTHING: NodeAddress = { kind: null, id: null };
const columnsOf = (section: SectionNode): ColumnNode[] =>
  section.children.flatMap((child) => (child.kind === "inner-section" ? child.columns : [child]));
const widgets = (d: BuilderDocument) =>
  d.sections.map((section) => columnsOf(section).map((column) => column.children.map((x) => x.id)));

describe("insertWidgets", () => {
  it("staje zaraz za zaznaczonym widgetem", () => {
    const d = doc(sec("s1", [col("c1", [w("a"), w("b")])]));
    insertWidgets(d, [w("n1"), w("n2")], { kind: "widget", id: "a" });
    expect(widgets(d)).toEqual([[["a", "n1", "n2", "b"]]]);
  });

  it("zaznaczona kolumna przyjmuje widget na końcu", () => {
    const d = doc(sec("s1", [col("c1", [w("a")]), col("c2")]));
    insertWidgets(d, [w("n")], { kind: "column", id: "c1" });
    expect(widgets(d)).toEqual([[["a", "n"], []]]);
  });

  it("zaznaczona sekcja wypełnia najpierw PUSTE kolumny, potem ostatnią", () => {
    const d = doc(sec("s1", [col("c1", [w("a")]), col("c2"), col("c3")]));
    const at: NodeAddress = { kind: "section", id: "s1" };
    insertWidgets(d, [w("n1")], at);
    insertWidgets(d, [w("n2")], at);
    insertWidgets(d, [w("n3")], at);
    expect(widgets(d)).toEqual([[["a"], ["n1"], ["n2", "n3"]]]);
  });

  it("sekcja wewnętrzna bierze pierwszą kolumnę, a bez kolumn zakłada własną", () => {
    const d = doc(sec("s1", [inner("i1", [col("ic1", [w("a")]), col("ic2")]), inner("i2", [])]));
    insertWidgets(d, [w("n1")], { kind: "inner-section", id: "i1" });
    insertWidgets(d, [w("n2")], { kind: "inner-section", id: "i2" });
    expect(widgets(d)).toEqual([[["a", "n1"], [], ["n2"]]]);
  });

  it.each([
    ["bez zaznaczenia", NOTHING],
    ["gdy zaznaczonego elementu już nie ma", { kind: "widget", id: "usunięty" } as NodeAddress],
  ])("%s zakłada nową sekcję na KOŃCU dokumentu", (_label, at) => {
    const d = doc(sec("s1", [col("c1", [w("a")])]));
    insertWidgets(d, [w("n")], at);
    expect(widgets(d)).toEqual([[["a"]], [["n"]]]);
  });

  it("w pustym kontenerze z zakładkami trafia do zakładki, którą widać", () => {
    const d = doc(tabbed("s1", []));
    insertWidgets(d, [w("n")], { kind: "section", id: "s1" });
    expect(columnsOf(d.sections[0])[0]).toMatchObject({ tabId: "t2", children: [{ id: "n" }] });
  });

  it("omija kolumnę z regułą dostępu - kanwa może jej nie rysować", () => {
    const hidden = { ...col("c1"), advanced: { access: { auth: "guest" as const } } };
    const d = doc(sec("s1", [hidden, col("c2")]));
    insertWidgets(d, [w("n")], { kind: "section", id: "s1" });
    expect(widgets(d)).toEqual([[[], ["n"]]]);
  });
});

describe("insertSections", () => {
  it("wchodzi za sekcją, w której stoi zaznaczenie - na dowolnej głębokości", () => {
    const d = doc(sec("s1", [inner("i1", [col("ic1", [w("a")])])]), sec("s2", []));
    insertSections(d, [sec("n1", []), sec("n2", [])], { kind: "widget", id: "a" });
    expect(d.sections.map((s) => s.id)).toEqual(["s1", "n1", "n2", "s2"]);
  });

  it("bez zaznaczenia dokłada na koniec", () => {
    const d = doc(sec("s1", []));
    insertSections(d, [sec("n", [])], NOTHING);
    expect(d.sections.map((s) => s.id)).toEqual(["s1", "n"]);
  });
});

describe("pasteClip", () => {
  const column: ClipEnvelope = { kind: "column", node: col("src", [w("x")], "obca") };

  it("nadaje nowe identyfikatory i zwraca wklejony węzeł", () => {
    const d = doc(sec("s1", [col("c1")]));
    const pasted = pasteClip(d, column, { kind: "section", id: "s1" });
    const added = d.sections[0].children[1] as ColumnNode;
    expect(pasted).toEqual({ kind: "column", id: added.id });
    expect(added.id).not.toBe("src");
    expect(added.children[0].id).not.toBe("x");
  });

  it("zakładka z innej sekcji nie jedzie z kolumną", () => {
    // Kolumna z nieznaną zakładką nie pokazuje się w ŻADNEJ - wklejenie
    // wyglądałoby jak brak reakcji.
    const d = doc(tabbed("s1", [col("c1", [], "t1")]));
    pasteClip(d, column, { kind: "section", id: "s1" });
    expect(d.sections[0].children[1].tabId).toBeUndefined();
  });

  it("kolumna wklejona obok innej przejmuje jej zakładkę", () => {
    const d = doc(tabbed("s1", [col("c1", [], "t1"), col("c2", [], "t2")]));
    pasteClip(d, column, { kind: "column", id: "c1" });
    expect(d.sections[0].children.map((child) => child.tabId)).toEqual(["t1", "t1", "t2"]);
  });

  it("kolumna w sekcji wewnętrznej nie ma zakładki - ta należy do sekcji", () => {
    const d = doc(sec("s1", [inner("i1", [col("ic1")])]));
    pasteClip(d, column, { kind: "column", id: "ic1" });
    const [, added] = (d.sections[0].children[0] as InnerSectionNode).columns;
    expect(added.tabId).toBeUndefined();
  });

  it("nie zmienia zawartości schowka", () => {
    const before = JSON.stringify(column);
    pasteClip(doc(tabbed("s1", [])), column, { kind: "section", id: "s1" });
    expect(JSON.stringify(column)).toBe(before);
  });
});
