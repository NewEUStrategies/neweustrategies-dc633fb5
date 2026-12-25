// Skróty klawiszowe kanwy buildera. Hak nie ma własnego stanu - jego CAŁA
// treść to mapowanie klawiszy na akcje, więc test jest tabelą po klawiszach.
//
// Cztery reguły, które trzeba pilnować, bo ich naruszenie kosztuje redakcję
// utraconą pracę:
//  1. COFANIE I ZAPIS DZIAŁAJĄ WSZĘDZIE, także w polu tekstowym panelu.
//     Pozostałe skróty NIE MOGĄ przechwytywać pisania - Ctrl+C w polu tekstowym
//     ma kopiować tekst, nie widget.
//  2. ZAZNACZENIE WIELOKROTNE MA PIERWSZEŃSTWO. Gdy pasek pokazuje „5
//     zaznaczonych”, Delete musi usunąć pięć widgetów, nie jeden „aktywny”.
//  3. KLAWISZ UMIE TYLE, CO PRZYCISK: działa na tym samym opisie działań, z
//     którego powstaje menu i nagłówek opcji - brak działania to brak reakcji.
//  4. OKNO NAD EDYTOREM ZATRZYMUJE SKRÓTY. Ctrl+Z w oknie z treścią nie może
//     cofać zmian na stronie pod spodem.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { useBuilderShortcuts } from "../useBuilderShortcuts";

type Params = Parameters<typeof useBuilderShortcuts>[0];

function handlers() {
  return {
    undo: vi.fn(),
    redo: vi.fn(),
    copySelection: vi.fn(),
    cutSelection: vi.fn(),
    pasteFromClipboard: vi.fn(),
    onClearSelection: vi.fn(),
    onSave: vi.fn(),
    onToggleNavigator: vi.fn(),
    onBulkDelete: vi.fn(),
    onBulkDuplicate: vi.fn(),
    onClearMulti: vi.fn(),
  };
}

function elementActions() {
  return {
    duplicate: vi.fn(),
    remove: vi.fn(),
    moveUp: vi.fn(),
    moveDown: vi.fn(),
    canMoveUp: true,
    canMoveDown: true,
  };
}

/** `actions: {}` w `extra` = nic nie jest zaznaczone. */
function setup(extra: Partial<Params> = {}) {
  const h = handlers();
  const actions = elementActions();
  const root = document.body.appendChild(document.createElement("div"));
  renderHook(() => useBuilderShortcuts({ rootRef: { current: root }, ...h, actions, ...extra }));
  return { ...h, ...actions, root };
}

/** Pole tekstowe w DOM - cel zdarzenia dla testów „nie przechwytuj pisania”. */
function textInput(parent: Element = document.body): HTMLInputElement {
  return parent.appendChild(document.createElement("input"));
}

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("useBuilderShortcuts - cofanie, ponawianie, zapis", () => {
  it.each([
    ["Ctrl", { ctrlKey: true }],
    ["Cmd", { metaKey: true }],
  ])("%s+Z cofa", (_label, mod) => {
    const h = setup();
    fireEvent.keyDown(window, { key: "z", ...mod });
    expect(h.undo).toHaveBeenCalledTimes(1);
    expect(h.redo).not.toHaveBeenCalled();
  });

  it.each([
    ["Ctrl+Y", { key: "y", ctrlKey: true }],
    ["Ctrl+Shift+Z", { key: "z", ctrlKey: true, shiftKey: true }],
  ])("%s ponawia", (_label, event) => {
    const h = setup();
    fireEvent.keyDown(window, event);
    expect(h.redo).toHaveBeenCalledTimes(1);
    expect(h.undo).not.toHaveBeenCalled();
  });

  it("Ctrl+S zapisuje, a bez obsługi zapisu zostawia klawisz przeglądarce", () => {
    const h = setup();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(h.onSave).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+S bez obsługi zapisu nie blokuje przeglądarki", () => {
    setup({ onSave: undefined });
    expect(fireEvent.keyDown(window, { key: "s", ctrlKey: true })).toBe(true);
  });

  it.each([
    ["cofanie", { key: "z", ctrlKey: true }, "undo"],
    ["ponawianie", { key: "y", ctrlKey: true }, "redo"],
    ["zapis", { key: "s", ctrlKey: true }, "onSave"],
  ] as const)("%s działa TAKŻE w polu tekstowym", (_label, event, key) => {
    const h = setup();
    fireEvent.keyDown(textInput(), event);
    expect(h[key]).toHaveBeenCalledTimes(1);
  });

  it("wielka litera klawisza też działa", () => {
    const h = setup();
    fireEvent.keyDown(window, { key: "Z", ctrlKey: true });
    expect(h.undo).toHaveBeenCalledTimes(1);
  });

  it("zdarzenie bez klawisza jest ignorowane", () => {
    const h = setup();
    fireEvent.keyDown(window, { key: "", ctrlKey: true });
    expect(h.undo).not.toHaveBeenCalled();
  });
});

describe("useBuilderShortcuts - schowek", () => {
  const CLIPBOARD = [
    ["Ctrl+C", "c", "copySelection"],
    ["Ctrl+X", "x", "cutSelection"],
    ["Ctrl+V", "v", "pasteFromClipboard"],
  ] as const;

  it.each(CLIPBOARD)("%s wywołuje swoją akcję", (_label, key, fn) => {
    const h = setup();
    fireEvent.keyDown(window, { key, ctrlKey: true });
    expect(h[fn]).toHaveBeenCalledTimes(1);
  });

  it.each(CLIPBOARD)("%s w polu tekstowym NIE rusza widgetów", (_label, key, fn) => {
    const h = setup();
    fireEvent.keyDown(textInput(), { key, ctrlKey: true });
    // Redaktor kopiujący fragment tekstu w panelu nie kopiuje widgetu.
    expect(h[fn]).not.toHaveBeenCalled();
  });

  it("skróty pomijają też pola contentEditable", () => {
    const h = setup();
    const div = document.createElement("div");
    div.contentEditable = "true";
    Object.defineProperty(div, "isContentEditable", { value: true });
    document.body.appendChild(div);
    fireEvent.keyDown(div, { key: "c", ctrlKey: true });
    expect(h.copySelection).not.toHaveBeenCalled();
  });
});

describe("useBuilderShortcuts - działania na zaznaczonym elemencie", () => {
  const KEYS = [
    ["Ctrl+D duplikuje", { key: "d", ctrlKey: true }, "duplicate"],
    ["Delete pyta o usunięcie", { key: "Delete" }, "remove"],
    ["Backspace pyta o usunięcie", { key: "Backspace" }, "remove"],
    ["Alt+↑ przesuwa wcześniej", { key: "ArrowUp", altKey: true }, "moveUp"],
    ["Alt+↓ przesuwa dalej", { key: "ArrowDown", altKey: true }, "moveDown"],
  ] as const;

  it.each(KEYS)("%s", (_label, event, fn) => {
    const h = setup();
    expect(fireEvent.keyDown(window, event)).toBe(false);
    expect(h[fn]).toHaveBeenCalledTimes(1);
  });

  it.each(KEYS)("bez zaznaczenia nic się nie dzieje: %s", (_label, event) => {
    setup({ actions: {} });
    // Klawisz zostaje przeglądarce - Alt+↑ czy Backspace mogą coś znaczyć.
    expect(fireEvent.keyDown(window, event)).toBe(true);
  });

  it("na skraju listy Alt+strzałka nie przesuwa", () => {
    const actions = { ...elementActions(), canMoveUp: false };
    setup({ actions });
    fireEvent.keyDown(window, { key: "ArrowUp", altKey: true });
    expect(actions.moveUp).not.toHaveBeenCalled();
  });

  it("strzałka bez Alt nie przesuwa", () => {
    const h = setup();
    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(h.moveUp).not.toHaveBeenCalled();
  });

  it("Ctrl+Shift+D zostaje przeglądarce (zakładki)", () => {
    const h = setup();
    fireEvent.keyDown(window, { key: "d", ctrlKey: true, shiftKey: true });
    expect(h.duplicate).not.toHaveBeenCalled();
  });

  it("Ctrl+Shift+N przełącza strukturę, a Ctrl+N nie", () => {
    const h = setup();
    fireEvent.keyDown(window, { key: "n", ctrlKey: true });
    expect(h.onToggleNavigator).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "n", ctrlKey: true, shiftKey: true });
    expect(h.onToggleNavigator).toHaveBeenCalledTimes(1);
  });

  it("Escape czyści zaznaczenie", () => {
    const h = setup();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(h.onClearSelection).toHaveBeenCalledTimes(1);
  });

  it("nieobsługiwany klawisz nie robi nic", () => {
    const { root: _root, ...h } = setup();
    fireEvent.keyDown(window, { key: "q" });
    for (const fn of Object.values(h)) {
      if (typeof fn === "function") expect(fn).not.toHaveBeenCalled();
    }
  });
});

describe("useBuilderShortcuts - zaznaczenie wielokrotne ma pierwszeństwo", () => {
  const multiSelection = new Set(["w1", "w2", "w3"]);

  it.each([
    ["Delete", { key: "Delete" }, "onBulkDelete", "remove"],
    ["Backspace", { key: "Backspace" }, "onBulkDelete", "remove"],
    ["Ctrl+D", { key: "d", ctrlKey: true }, "onBulkDuplicate", "duplicate"],
    ["Escape", { key: "Escape" }, "onClearMulti", "onClearSelection"],
  ] as const)("%s dotyczy CAŁEGO zaznaczenia", (_label, event, bulk, single) => {
    const h = setup({ multiSelection });
    fireEvent.keyDown(window, event);
    expect(h[bulk]).toHaveBeenCalledTimes(1);
    // To jest cała treść pierwszeństwa: pasek pokazuje 3, więc Delete nie może
    // usunąć jednego.
    expect(h[single]).not.toHaveBeenCalled();
  });

  it.each([
    ["Delete", { key: "Delete" }, "onBulkDelete", "remove"],
    ["Ctrl+D", { key: "d", ctrlKey: true }, "onBulkDuplicate", "duplicate"],
    ["Escape", { key: "Escape" }, "onClearMulti", "onClearSelection"],
  ] as const)("bez obsługi masowej %s spada na jeden element", (_label, event, bulk, single) => {
    const h = setup({ multiSelection, [bulk]: undefined });
    fireEvent.keyDown(window, event);
    expect(h[single]).toHaveBeenCalledTimes(1);
  });

  it("puste zaznaczenie wielokrotne nie przechwytuje skrótów", () => {
    const h = setup({ multiSelection: new Set<string>() });
    fireEvent.keyDown(window, { key: "Delete" });
    expect(h.onBulkDelete).not.toHaveBeenCalled();
    expect(h.remove).toHaveBeenCalledTimes(1);
  });

  it("zaznaczenie wielokrotne nie działa w polu tekstowym", () => {
    const h = setup({ multiSelection });
    fireEvent.keyDown(textInput(), { key: "Delete" });
    expect(h.onBulkDelete).not.toHaveBeenCalled();
  });
});

describe("useBuilderShortcuts - czyj jest klawisz", () => {
  const undo = { key: "z", ctrlKey: true };

  it("okno nad edytorem zatrzymuje skróty, także cofanie", () => {
    const h = setup();
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    const field = textInput(dialog);
    fireEvent.keyDown(field, undo);
    fireEvent.keyDown(dialog, { key: "Delete" });
    // Dotąd Ctrl+Z w oknie z treścią cofał zmianę na stronie pod spodem.
    expect(h.undo).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("dymek otwarty z panelu (kolor, lista) nadal należy do edytora", () => {
    const h = setup();
    const popper = document.body.appendChild(document.createElement("div"));
    popper.setAttribute("data-radix-popper-content-wrapper", "");
    const content = popper.appendChild(document.createElement("div"));
    content.setAttribute("role", "dialog");
    fireEvent.keyDown(textInput(content), undo);
    expect(h.undo).toHaveBeenCalledTimes(1);
  });

  it("klawisz obsłużony wcześniej nie działa drugi raz", () => {
    const h = setup();
    const field = textInput();
    field.addEventListener("keydown", (e) => e.preventDefault());
    fireEvent.keyDown(field, undo);
    expect(h.undo).not.toHaveBeenCalled();
  });

  it("edytor zasłonięty innym oknem milczy, nawet gdy fokus uciekł na stronę", () => {
    const h = setup();
    h.root.setAttribute("aria-hidden", "true");
    fireEvent.keyDown(document.body, undo);
    expect(h.undo).not.toHaveBeenCalled();
  });
});

describe("useBuilderShortcuts - odmontowanie", () => {
  it("po odmontowaniu nasłuch jest zdjęty", () => {
    const h = handlers();
    const { unmount } = renderHook(() =>
      useBuilderShortcuts({ rootRef: { current: null }, actions: {}, ...h }),
    );
    unmount();
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    // Bez zdjęcia nasłuchu skróty buildera działałyby na innych ekranach panelu.
    expect(h.undo).not.toHaveBeenCalled();
  });
});
