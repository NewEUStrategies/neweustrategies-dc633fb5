// Który widok pokazuje wspólny lewy panel. Błąd w tej regule widać od razu:
// redaktor klika element i nie dostaje jego opcji albo pisze akapit i traci
// otwartą bibliotekę.
import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PANEL_WIDTH, clampPanelWidth, useEditorPanel } from "../useEditorPanel";
import type { UseEditorPanelInput } from "../useEditorPanel";

function setup(initial: Partial<UseEditorPanelInput> = {}) {
  const view = renderHook((props: UseEditorPanelInput) => useEditorPanel(props), {
    initialProps: { selectionId: null, ...initial },
  });
  return {
    panel: () => view.result.current,
    select: (selectionId: string | null, rest: Partial<UseEditorPanelInput> = {}) =>
      view.rerender({ ...initial, ...rest, selectionId }),
    unmount: view.unmount,
  };
}

function narrowScreen(): void {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("widok panelu", () => {
  it("zaznaczenie otwiera opcje, a odznaczenie wraca do biblioteki", () => {
    const { panel, select } = setup();
    expect(panel().view).toBe("library");
    select("a");
    expect(panel().view).toBe("options");
    select(null);
    expect(panel().view).toBe("library");
  });

  it("wraca do „Dokumentu”, jeśli to jego redaktor ostatnio otworzył", () => {
    const { panel, select } = setup({ hasDocument: true });
    act(() => panel().setView("document"));
    select("a");
    select(null);
    expect(panel().view).toBe("document");
  });

  it("biblioteka otwarta przy zaznaczonym elemencie znika po kliknięciu innego", () => {
    const { panel, select } = setup();
    select("a");
    act(() => panel().setView("library"));
    select("b");
    expect(panel().view).toBe("options");
  });

  it("przejście do bloku tekstowego nie zabiera otwartej biblioteki", () => {
    const { panel, select } = setup();
    select("a");
    act(() => panel().setView("library"));
    select("akapit", { keepViewOnSelect: true });
    expect(panel().view).toBe("library");
    // Pierwsze zaznaczenie zawsze pokazuje opcje, także bloku tekstowego.
    select(null, { keepViewOnSelect: true });
    select("akapit", { keepViewOnSelect: true });
    expect(panel().view).toBe("options");
  });

  it("po wstawieniu sekcji zostaje biblioteka, ale tylko ten jeden raz", () => {
    // Edytor woła `afterInsert` razem z zaznaczeniem nowego elementu.
    const { result } = renderHook(() => {
      const [selectionId, select] = useState<string | null>("a");
      return { panel: useEditorPanel({ selectionId }), select };
    });
    act(() => {
      result.current.panel.afterInsert("library");
      result.current.select("nowa-sekcja");
    });
    expect(result.current.panel.view).toBe("library");
    act(() => result.current.select("a"));
    expect(result.current.panel.view).toBe("options");
  });

  it("zapamiętany „Dokument” nie zostawia pustego panelu tam, gdzie tej zakładki nie ma", () => {
    const post = setup({ hasDocument: true });
    act(() => post.panel().setView("document"));
    post.unmount();
    expect(setup({ hasDocument: true }).panel().view).toBe("document");
    expect(setup().panel().view).toBe("library");
  });
});

describe("pamięć panelu", () => {
  it("zwinięcie, struktura i szerokość przeżywają przeładowanie", () => {
    const { panel, unmount } = setup();
    act(() => {
      panel().close();
      panel().setStructureOpen(true);
      panel().setWidth(401.6);
    });
    unmount();
    const again = setup().panel();
    expect(again).toMatchObject({ visible: false, structureOpen: true, width: 402 });
  });

  it.each([
    ["", PANEL_WIDTH.initial],
    ["szeroki", PANEL_WIDTH.initial],
    ["-5", PANEL_WIDTH.initial],
    ["9000", PANEL_WIDTH.max],
    ["10", PANEL_WIDTH.min],
  ])("zapis szerokości „%s” daje %i px", (stored, expected) => {
    localStorage.setItem("editor.panel.width", stored);
    expect(setup().panel().width).toBe(expected);
  });

  it("liczba spoza zakresu nie trafia do układu", () => {
    expect(clampPanelWidth(Number.NaN)).toBe(PANEL_WIDTH.initial);
  });

  it("zablokowana pamięć przeglądarki nie wywraca edytora", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("zablokowane");
      },
      setItem: () => {
        throw new Error("zablokowane");
      },
    });
    const { panel } = setup();
    act(() => panel().close());
    expect(panel().visible).toBe(false);
  });
});

describe("struktura i opcje na żądanie", () => {
  it("skrót struktury przy zwiniętym panelu najpierw go pokazuje", () => {
    const { panel } = setup();
    act(() => panel().setStructureOpen(true));
    act(() => panel().close());
    act(() => panel().toggleStructure());
    expect(panel()).toMatchObject({ visible: true, structureOpen: true });
    act(() => panel().toggleStructure());
    expect(panel().structureOpen).toBe(false);
  });

  it("„Edytuj” z menu kanwy rozwija panel na opcjach", () => {
    const { panel, select } = setup();
    act(() => panel().close());
    select("a");
    act(() => panel().setView("library"));
    act(() => panel().openOptions());
    expect(panel()).toMatchObject({ visible: true, view: "options" });
  });
});

describe("wąski ekran", () => {
  it("arkusz otwiera się tylko na życzenie i zamyka po wstawieniu", () => {
    narrowScreen();
    const { panel, select } = setup();
    expect(panel()).toMatchObject({ compact: true, visible: false });
    select("a");
    expect(panel().visible).toBe(false);
    act(() => panel().open());
    expect(panel().visible).toBe(true);
    act(() => panel().afterInsert("options"));
    expect(panel().visible).toBe(false);
  });

  it("zamknięcie arkusza nie zwija panelu na szerokim ekranie", () => {
    narrowScreen();
    const narrow = setup();
    act(() => narrow.panel().open());
    act(() => narrow.panel().close());
    narrow.unmount();
    vi.unstubAllGlobals();
    expect(setup().panel()).toMatchObject({ compact: false, visible: true });
  });
});
