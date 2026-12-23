// Menu „/” w akapicie: wybór bloku bez odrywania rąk od klawiatury.
//
// Przejazd idzie przez prawdziwy akapit, bo menu dostaje klawisze i zapytanie
// z edytora tekstu, a fokus nigdy z niego nie wychodzi. Fabryki `vi.mock` niesie
// moduł wspólny tabeli edytorów, dlatego jego import jest pierwszy.
import { renderEditor } from "./blockEditMatrix.shared";

import { useState } from "react";
import type { Editor } from "@tiptap/core";
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import { realT } from "@/test/i18nReal";
import { ParagraphBlock } from "../Paragraph";
import type { BlockEditorProps } from "../textEditing";

const t = realT("pl");

function mount(html = "") {
  const onTransform = vi.fn<BlockEditorProps["onTransform"]>();
  const onInsertAfter = vi.fn<BlockEditorProps["onInsertAfter"]>();
  function Paragraph(props: BlockEditorProps) {
    const [active, setActive] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setActive(false)}>
          inny blok
        </button>
        <ParagraphBlock {...props} {...{ onTransform, onInsertAfter }} isActive={active} />
      </>
    );
  }
  const { container } = renderEditor(Paragraph, { id: "p1", type: "paragraph", data: { html } });
  const text = container.querySelector<HTMLElement & { editor: Editor }>(
    '[contenteditable="true"]',
  );
  if (!text) throw new Error("brak pola akapitu");
  return {
    text,
    onTransform,
    onInsertAfter,
    /** Znak po znaku, jak z klawiatury. */
    type: (typed: string) =>
      act(() => {
        const { view } = text.editor;
        for (const char of typed) view.dispatch(view.state.tr.insertText(char));
      }),
    press: (key: string) => fireEvent.keyDown(text, { key }),
  };
}

const options = () => screen.queryAllByRole("option");
const selected = () =>
  options().filter((option) => option.getAttribute("aria-selected") === "true");
const optionOf = (type: "heading" | "image" | "quote") =>
  screen.getByRole("option", { name: new RegExp(`^${t(`blocks.types.${type}`)}`) });

/** Układu nie ma w happy-dom, więc liczy się samo wywołanie przewinięcia. */
const scrolled = vi.fn();
const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
beforeEach(() => {
  scrolled.mockClear();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: scrolled,
  });
});
afterEach(() => {
  if (original) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", original);
  else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

describe("miejsce na ekranie", () => {
  const list = () => screen.getByRole("listbox");
  /** Akapit na podanej wysokości okna; okno testowe ma 768 px. */
  const openAt = (top: number) => {
    const { text, type } = mount();
    text.getBoundingClientRect = () => new DOMRect(0, top, 600, 28);
    type("/");
  };

  it("wysoko w oknie lista otwiera się pod akapitem", () => {
    openAt(100);
    expect(list().className).toContain("top-full");
    expect(list().style.maxHeight).toBe("288px");
  });

  it("przy dolnej krawędzi otwiera się nad akapitem", () => {
    openAt(700);
    expect(list().className).toContain("bottom-full");
    expect(list().className).not.toContain("top-full");
    expect(list().style.maxHeight).toBe("288px");
  });

  it("nad klawiaturą telefonu liczy się widoczna część okna, a lista się w niej mieści", () => {
    vi.stubGlobal("visualViewport", { offsetTop: 40, height: 340 });
    openAt(260);
    vi.unstubAllGlobals();
    expect(list().className).toContain("bottom-full");
    expect(list().style.maxHeight).toBe("212px");
  });
});

describe("otwieranie i zamykanie", () => {
  it("„/” w pustym akapicie otwiera listę, a znak zostaje w tekście", () => {
    const { text, type } = mount();
    expect(options()).toEqual([]);
    type("/");
    expect(options().length).toBeGreaterThan(1);
    expect(text.textContent).toBe("/");
  });

  it("czytnik ekranu zna z pola tekstowego listę i wskazaną pozycję", () => {
    const { text, type, press } = mount();
    type("/");
    const list = screen.getByRole("listbox", { name: t("blocks.inserter.resultsLabel") });
    expect(text).toHaveAttribute("aria-controls", list.id);
    expect(text).toHaveAttribute("aria-activedescendant", options()[0].id);
    press("ArrowDown");
    expect(text).toHaveAttribute("aria-activedescendant", options()[1].id);
    expect(scrolled.mock.contexts.at(-1)).toBe(options()[1]);
    press("Escape");
    expect(text).not.toHaveAttribute("aria-controls");
    expect(text).not.toHaveAttribute("aria-activedescendant");
  });

  it("„/” w akapicie z treścią to zwykły znak", () => {
    const { type } = mount("<p>5 km</p>");
    type("/h");
    expect(options()).toEqual([]);
  });

  it("Escape zamyka listę, tekst zostaje, a dalsze pisanie jej nie otwiera", () => {
    const { text, type, press, onTransform } = mount();
    type("/na");
    press("Escape");
    expect(options()).toEqual([]);
    type("g");
    expect(options()).toEqual([]);
    expect(text.textContent).toBe("/nag");
    press("Enter");
    expect(onTransform).not.toHaveBeenCalled();
  });

  it("spacja znaczy, że to zdanie: Enter zaczyna wtedy nowy akapit", () => {
    const { type, press, onTransform, onInsertAfter } = mount();
    type("/nag beta");
    expect(options()).toEqual([]);
    press("Enter");
    expect(onTransform).not.toHaveBeenCalled();
    expect(onInsertAfter).toHaveBeenCalledOnce();
  });

  it("przejście do innego bloku zamyka listę", () => {
    const { type } = mount();
    type("/");
    fireEvent.click(screen.getByRole("button", { name: "inny blok" }));
    expect(options()).toEqual([]);
  });
});

describe("wybór bloku", () => {
  it("Enter wstawia w miejsce akapitu świeży blok wskazanego typu", () => {
    const { type, press, onTransform } = mount();
    type("/nag");
    expect(selected()).toEqual([optionOf("heading")]);
    press("Enter");
    expect(onTransform).toHaveBeenCalledExactlyOnceWith([
      { ...BLOCK_SPECS.heading.create(), id: expect.any(String) },
    ]);
    expect(options()).toEqual([]);
  });

  it("strzałki przesuwają wybór i zatrzymują się na krańcach listy", () => {
    const { type, press } = mount();
    type("/");
    const all = options();
    press("ArrowUp");
    expect(selected()).toEqual([all[0]]);
    for (const _ of all) press("ArrowDown");
    expect(selected()).toEqual([all[all.length - 1]]);
  });

  it("nowa litera zaczyna wybór od pierwszego wyniku", () => {
    const { type, press } = mount();
    type("/");
    press("ArrowDown");
    press("ArrowDown");
    type("o");
    expect(selected()).toEqual([options()[0]]);
  });

  it("bez wyników mówi o tym, a Enter niczego nie zamienia", () => {
    const { type, press, onTransform, onInsertAfter } = mount();
    type("/qxz");
    expect(screen.getByRole("status")).toHaveTextContent(t("blocks.noResults"));
    press("Enter");
    expect(onTransform).not.toHaveBeenCalled();
    expect(onInsertAfter).not.toHaveBeenCalled();
  });

  it("mysz wskazuje i wybiera, nie zabierając fokusu z tekstu", () => {
    const { type, onTransform } = mount();
    type("/");
    const image = optionOf("image");
    fireEvent.mouseEnter(image);
    expect(selected()).toEqual([image]);
    // `fireEvent` oddaje `false`, gdy przeglądarka nie dostanie zdarzenia.
    expect(fireEvent.mouseDown(image)).toBe(false);
    fireEvent.click(image);
    expect(onTransform.mock.calls[0][0]).toMatchObject([{ type: "image" }]);
  });
});
