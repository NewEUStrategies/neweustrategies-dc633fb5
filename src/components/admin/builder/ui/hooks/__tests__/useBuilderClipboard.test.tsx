// Schowek buildera: kopiowanie i wklejanie sekcji, sekcji wewnętrznej, kolumny
// i widgetu. Schowek żyje w `sessionStorage`, więc działa MIĘDZY KARTAMI - to
// jest jego sens i jednocześnie źródło ryzyka: wklejamy dane, których nie
// wyprodukowała ta sesja.
//
// Test przypina:
//  1. KLONOWANIE Z NOWYMI IDENTYFIKATORAMI. Wklejenie musi dać NOWE `id`,
//     inaczej dwa węzły w dokumencie mają ten sam identyfikator i każda
//     operacja (zaznaczenie, usunięcie, przesunięcie) trafia w losowy z nich.
//  2. MIEJSCE WKLEJENIA zależne od zaznaczenia: zaraz za elementem tego samego
//     rodzaju, w którym stoi zaznaczenie, a bez zaznaczenia - na końcu
//     dokumentu. Wklejenie nigdy nie kończy się ciszą.
//  3. ODRZUCANIE śmiecia ze schowka. Oczyszczanie dokumentu razem z wklejoną
//     treścią należy do `update` (useBuilderOperations.test.tsx).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type {
  BuilderDocument,
  ColumnNode,
  InnerSectionNode,
  SectionChild,
  SectionNode,
  WidgetNode,
} from "@/lib/builder/types";
import { copyToClipboard, readClipboard } from "@/lib/builder/clipboard";
import type { Selection } from "../../organisms/builder";
import { useBuilderClipboard } from "../useBuilderClipboard";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

const w = (id: string): WidgetNode => ({ id, kind: "widget", type: "text", content: {} });
const col = (id: string, children: WidgetNode[] = []): ColumnNode => ({
  id,
  kind: "column",
  span: { desktop: 12 },
  children,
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

function baseDoc(): BuilderDocument {
  return {
    version: 1,
    sections: [
      sec("s1", [col("c1", [w("w1")]), inner("i1", [col("ic1", [w("iw1")])])]),
      sec("s2", [col("c2", [])]),
    ],
  };
}

const NOTHING: Selection = { kind: null, id: null };

/** Gospodarz haka: trzyma dokument i stosuje mutacje jak kanwa. */
function setup(
  selection: Selection,
  initial = baseDoc(),
  multiSelection: ReadonlySet<string> = new Set(),
) {
  const state = { doc: initial };
  const setSelection = vi.fn();
  const update = vi.fn((mut: (d: BuilderDocument) => void) => {
    const next: BuilderDocument = JSON.parse(JSON.stringify(state.doc));
    mut(next);
    state.doc = next;
  });
  const { result } = renderHook(() =>
    useBuilderClipboard({ doc: state.doc, selection, setSelection, multiSelection, update }),
  );
  return {
    result,
    state,
    update,
    setSelection,
    copy: () => act(() => void result.current.copySelection()),
    paste: () => act(() => result.current.pasteFromClipboard()),
  };
}

/** Identyfikator węzła w schowku (koperta wielu widgetów ma ich listę). */
const copiedId = () => {
  const clip = readClipboard();
  return clip && clip.kind !== "widgets" ? clip.node.id : null;
};
const childrenOf = (d: BuilderDocument, si: number) => d.sections[si].children;
const widgetIds = (node: SectionChild | undefined) =>
  ((node as ColumnNode | undefined)?.children ?? []).map((x) => x.id);

const allIds = (d: BuilderDocument): string[] => {
  const out: string[] = [];
  const walk = (node: { id?: string; children?: unknown[]; columns?: unknown[] }) => {
    if (node.id) out.push(node.id);
    for (const child of [...(node.children ?? []), ...(node.columns ?? [])]) {
      walk(child as { id?: string });
    }
  };
  for (const s of d.sections) walk(s);
  return out;
};

beforeEach(() => {
  sessionStorage.clear();
});

describe("useBuilderClipboard - kopiowanie", () => {
  it.each([
    ["sekcja", { kind: "section", id: "s1" }, "s1"],
    ["sekcja wewnętrzna", { kind: "inner-section", id: "i1" }, "i1"],
    ["kolumna", { kind: "column", id: "c1" }, "c1"],
    ["widget", { kind: "widget", id: "w1" }, "w1"],
  ] as const)("kopiuje %s wraz z rodzajem", (_label, selection, id) => {
    setup(selection).copy();
    expect(readClipboard()?.kind).toBe(selection.kind);
    expect(copiedId()).toBe(id);
  });

  it("nieudany zapis do schowka mówi o tym redaktorowi zamiast milczeć", () => {
    toastError.mockClear();
    const setItem = vi.spyOn(window.sessionStorage, "setItem").mockImplementation(() => {
      throw new DOMException("QuotaExceededError");
    });
    try {
      setup({ kind: "widget", id: "w1" }).copy();
    } finally {
      setItem.mockRestore();
    }
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(readClipboard()).toBeNull();
  });

  it("udane kopiowanie nie pokazuje błędu", () => {
    toastError.mockClear();
    setup({ kind: "widget", id: "w1" }).copy();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("bez zaznaczenia nie zapisuje niczego", () => {
    const { result, copy } = setup(NOTHING);
    copy();
    expect(readClipboard()).toBeNull();
    // Wynik mówi wycinaniu, że nie wolno niczego usunąć.
    expect(result.current.copySelection()).toBe(false);
  });

  it("zaznaczenie wskazujące nieistniejący węzeł nie zapisuje niczego", () => {
    setup({ kind: "widget", id: "nie-ma" }).copy();
    // Cichy zapis `null` do schowka dałby potem wklejenie „niczego” bez
    // żadnego komunikatu.
    expect(readClipboard()).toBeNull();
  });

  it("kilka zaznaczonych widgetów kopiuje się razem, w kolejności dokumentu", () => {
    // Zbiór pamięta kolejność KLIKANIA; na stronie liczy się kolejność treści.
    setup(NOTHING, baseDoc(), new Set(["iw1", "w1"])).copy();
    const clip = readClipboard();
    expect(clip?.kind === "widgets" && clip.nodes.map((x) => x.id)).toEqual(["w1", "iw1"]);
  });

  it("po skopiowaniu „Wklej” przestaje być niedostępne", () => {
    const { result, copy } = setup({ kind: "widget", id: "w1" });
    expect(result.current.hasClipboard).toBe(false);
    copy();
    expect(result.current.hasClipboard).toBe(true);
  });
});

describe("useBuilderClipboard - wklejanie sekcji", () => {
  const clip = () => copyToClipboard({ kind: "section", node: sec("src", [col("src-c", [])]) });

  it.each([
    ["zaznaczoną sekcją", { kind: "section", id: "s1" }],
    ["sekcją, w której stoi zaznaczony widget", { kind: "widget", id: "w1" }],
  ] as const)("wkleja sekcję za %s", (_label, selection) => {
    clip();
    const { state, paste, setSelection } = setup(selection);
    paste();
    expect(state.doc.sections).toHaveLength(3);
    expect(state.doc.sections[0].id).toBe("s1");
    expect(state.doc.sections[2].id).toBe("s2");
    // Wklejony element jest zaznaczony - widać, gdzie wylądował.
    expect(setSelection).toHaveBeenCalledWith({ kind: "section", id: state.doc.sections[1].id });
  });

  it.each([
    ["bez zaznaczenia", NOTHING],
    ["po zniknięciu zaznaczonej sekcji", { kind: "section", id: "nie-ma" }],
  ] as const)("%s dokłada na koniec", (_label, selection) => {
    clip();
    const { state, paste } = setup(selection);
    paste();
    expect(state.doc.sections.map((x) => x.id).slice(0, 2)).toEqual(["s1", "s2"]);
    expect(state.doc.sections).toHaveLength(3);
  });

  it("wklejona sekcja ma NOWE identyfikatory w całym poddrzewie", () => {
    const source = sec("src-s", [col("src-c", [w("src-w")])]);
    copyToClipboard({ kind: "section", node: source });
    const { state, paste } = setup({ kind: "section", id: "s1" });
    paste();
    const ids = allIds(state.doc);
    // Powtórzony identyfikator sprawia, że zaznaczenie i usuwanie trafiają
    // w losowy z dwóch węzłów - stąd klonowanie z nowymi `id`.
    expect(ids).not.toContain("src-s");
    expect(ids).not.toContain("src-c");
    expect(ids).not.toContain("src-w");
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("useBuilderClipboard - wklejanie widgetu", () => {
  it("wkleja widget zaraz ZA zaznaczonym", () => {
    copyToClipboard({ kind: "widget", node: w("src-w") });
    const doc = { version: 1 as const, sections: [sec("s1", [col("c1", [w("w1"), w("w2")])])] };
    const { state, paste } = setup({ kind: "widget", id: "w1" }, doc);
    paste();
    const ids = widgetIds(childrenOf(state.doc, 0)[0]);
    expect(ids).toHaveLength(3);
    expect([ids[0], ids[2]]).toEqual(["w1", "w2"]);
    expect(ids[1]).not.toBe("src-w");
  });

  it("wkleja kilka widgetów naraz i zaznacza ostatni", () => {
    copyToClipboard({ kind: "widgets", nodes: [w("a"), w("b")] });
    const { state, paste, setSelection } = setup({ kind: "column", id: "c2" });
    paste();
    const ids = widgetIds(childrenOf(state.doc, 1)[0]);
    expect(ids).toHaveLength(2);
    expect(setSelection).toHaveBeenCalledWith({ kind: "widget", id: ids[1] });
  });

  it("na pustej stronie zakłada sekcję, zamiast nic nie zrobić", () => {
    copyToClipboard({ kind: "widget", node: w("src-w") });
    const { state, paste } = setup(NOTHING, { version: 1, sections: [] });
    paste();
    expect(widgetIds(childrenOf(state.doc, 0)[0])).toHaveLength(1);
  });

  it("sekcja wewnętrzna przyjmuje widget także bez żadnej kolumny", () => {
    copyToClipboard({ kind: "widget", node: w("src-w") });
    const empty: BuilderDocument = { version: 1, sections: [sec("s1", [inner("i1", [])])] };
    const { state, paste } = setup({ kind: "inner-section", id: "i1" }, empty);
    paste();
    const [only] = (childrenOf(state.doc, 0)[0] as InnerSectionNode).columns;
    expect(only.children).toHaveLength(1);
  });

  it("wkleja widget do kolumny z uszkodzoną listą dzieci", () => {
    copyToClipboard({ kind: "widget", node: w("src-w") });
    const broken: BuilderDocument = {
      version: 1,
      sections: [sec("s1", [{ id: "c1", kind: "column", span: { desktop: 12 } } as ColumnNode])],
    };
    const { state, paste } = setup({ kind: "column", id: "c1" }, broken);
    paste();
    expect(widgetIds(childrenOf(state.doc, 0)[0])).toHaveLength(1);
  });
});

describe("useBuilderClipboard - wklejanie kolumny i sekcji wewnętrznej", () => {
  const COLUMN = { kind: "column", node: col("src-c", [w("src-w")]) } as const;
  const INNER = { kind: "inner-section", node: inner("src-i", [col("src-ic", [])]) } as const;

  it.each([
    ["kolumnę", COLUMN],
    ["sekcję wewnętrzną", INNER],
  ] as const)("wkleja %s na koniec zaznaczonej sekcji", (_label, clip) => {
    copyToClipboard(clip);
    const { state, paste } = setup({ kind: "section", id: "s2" });
    paste();
    const children = childrenOf(state.doc, 1);
    expect(children).toHaveLength(2);
    expect(children[1].kind).toBe(clip.kind);
  });

  it.each([
    ["kolumna", COLUMN],
    ["sekcja wewnętrzna", INNER],
  ] as const)("%s wchodzi za kolumnę, w której stoi zaznaczenie", (_label, clip) => {
    copyToClipboard(clip);
    const { state, paste } = setup({ kind: "widget", id: "w1" });
    paste();
    const children = childrenOf(state.doc, 0);
    expect(children).toHaveLength(3);
    expect([children[0].id, children[2].id]).toEqual(["c1", "i1"]);
  });

  it("kolumna wklejona w sekcji wewnętrznej zostaje w tej sekcji", () => {
    copyToClipboard(COLUMN);
    const { state, paste } = setup({ kind: "widget", id: "iw1" });
    paste();
    expect((childrenOf(state.doc, 0)[1] as InnerSectionNode).columns).toHaveLength(2);
    expect(childrenOf(state.doc, 0)).toHaveLength(2);
  });

  it.each([
    ["kolumna", COLUMN],
    ["sekcja wewnętrzna", INNER],
  ] as const)("%s bez zaznaczenia dostaje nową sekcję na końcu", (_label, clip) => {
    copyToClipboard(clip);
    const { state, paste } = setup(NOTHING);
    paste();
    expect(state.doc.sections).toHaveLength(3);
    expect(childrenOf(state.doc, 2).map((x) => x.kind)).toEqual([clip.kind]);
  });
});

describe("useBuilderClipboard - pusty i uszkodzony schowek", () => {
  it("pusty schowek nie wywołuje zapisu dokumentu", () => {
    const { update, paste } = setup({ kind: "section", id: "s1" });
    paste();
    expect(update).not.toHaveBeenCalled();
  });

  it("schowek ze śmieciem jest ignorowany", () => {
    sessionStorage.setItem("builder.clipboard.v1", "{to nie jest json");
    const { update, paste } = setup({ kind: "section", id: "s1" });
    paste();
    expect(update).not.toHaveBeenCalled();
  });

  it("koperta bez rodzaju jest ignorowana", () => {
    sessionStorage.setItem("builder.clipboard.v1", JSON.stringify({ node: w("x") }));
    const { update, paste } = setup({ kind: "section", id: "s1" });
    paste();
    expect(update).not.toHaveBeenCalled();
  });
});
