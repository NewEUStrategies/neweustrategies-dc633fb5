// Dymek przy słowie (słowniczek i przypisy): gdzie staje i kiedy się zamyka.
// happy-dom nie liczy układu, więc prostokąt słowa i rozmiar dymka są podane
// wprost; okno ma 1024 x 768 px.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WordTooltip } from "@/components/WordTooltip";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

function mount() {
  render(
    <>
      <p>
        <a href="#a" data-word="Pierwsza" aria-describedby="lista">
          A
        </a>
        <a href="#b" data-other="Druga">
          B
        </a>
        reszta zdania
      </p>
      <WordTooltip selector="[data-word]">{(word) => word.dataset.word}</WordTooltip>
      <WordTooltip selector="[data-other]">{(word) => word.dataset.other}</WordTooltip>
    </>,
  );
  return screen.getByRole("link", { name: "A" });
}

const placeWord = (word: HTMLElement, x: number, y: number) =>
  vi.spyOn(word, "getBoundingClientRect").mockReturnValue(new DOMRect(x, y, 40, 20));

/** Dymek 300 px szeroki, o wysokości treści `height`. */
function sizeTooltip(height: number) {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(height);
}

const scroll = () => act(() => void window.dispatchEvent(new Event("scroll")));
const tooltip = () => document.querySelector<HTMLElement>('[role="tooltip"]');
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("WordTooltip - położenie", () => {
  it.each([
    ["nad słowem", 500, 300, 100, { left: "370px", top: "192px" }],
    ["pod słowem, gdy nad nim brak miejsca", 500, 60, 100, { left: "370px", top: "88px" }],
    ["12 px od lewej krawędzi", 10, 300, 100, { left: "12px" }],
    ["12 px od prawej krawędzi", 980, 300, 100, { left: "712px" }],
    // Definicja wyższa niż okno: przewija się po stronie, gdzie jest więcej
    // miejsca, i nigdy nie zasłania słowa.
    ["nad słowem do krawędzi okna", 500, 500, 900, { top: "12px", maxHeight: "480px" }],
    ["pod słowem do krawędzi okna", 500, 200, 900, { top: "228px", maxHeight: "528px" }],
  ])("staje %s", (_name, x, y, height, style) => {
    const word = mount();
    placeWord(word, x, y);
    sizeTooltip(height);
    fireEvent.mouseEnter(word);
    expect(tooltip()?.style).toMatchObject(style);
  });

  it("hasło złamane na dwa wiersze: omija całe, a staje przy części, którą wskazano", () => {
    const word = mount();
    const lines = [new DOMRect(900, 300, 60, 20), new DOMRect(300, 330, 80, 20)];
    vi.spyOn(word, "getClientRects").mockReturnValue(lines as unknown as DOMRectList);
    vi.spyOn(word, "getBoundingClientRect").mockReturnValue(new DOMRect(300, 300, 660, 50));
    sizeTooltip(100);
    fireEvent.mouseEnter(word, { clientY: 340 });
    expect(tooltip()?.style).toMatchObject({ left: "190px", top: "192px" });
  });

  it("przy przewijaniu idzie za słowem, a znika razem z nim", () => {
    const word = mount();
    placeWord(word, 500, 300);
    sizeTooltip(100);
    fireEvent.mouseEnter(word);

    placeWord(word, 500, 250);
    scroll();
    expect(tooltip()?.style.top).toBe("142px");

    placeWord(word, 500, -80);
    scroll();
    expect(tooltip()).toBeNull();
  });

  it("czeka ukryty, aż strona przewinie się do słowa wskazanego klawiaturą", () => {
    const word = mount();
    placeWord(word, 500, 3000);
    fireEvent.focusIn(word);
    expect(tooltip()).not.toBeVisible();

    placeWord(word, 500, 400);
    scroll();
    expect(tooltip()).toBeVisible();
  });
});

describe("WordTooltip - otwieranie i zamykanie", () => {
  it("wskaźnik na dymku trzyma go otwartym, a zejście z dymka zamyka", () => {
    const word = mount();
    fireEvent.mouseEnter(word);
    const box = tooltip()!;
    const matches = vi.spyOn(box, "matches").mockReturnValue(true);
    fireEvent.mouseLeave(word);
    wait(500);
    expect(tooltip()).toBe(box);

    matches.mockReturnValue(false);
    fireEvent.mouseLeave(box);
    wait(200);
    expect(tooltip()).toBeNull();
  });

  it("mysz odłożona na innym słowie nie zamyka dymka wskazanego klawiaturą", () => {
    render(
      <>
        <a href="#a" data-word="Jeden">
          1
        </a>
        <a href="#b" data-word="Dwa">
          2
        </a>
        <WordTooltip selector="[data-word]">{(word) => word.dataset.word}</WordTooltip>
      </>,
    );
    const word = screen.getByText("2");
    act(() => word.focus());
    fireEvent.mouseLeave(screen.getByText("1"));
    wait(500);
    expect(tooltip()).toHaveTextContent("Dwa");

    act(() => word.blur());
    wait(200);
    expect(tooltip()).toBeNull();
  });

  it("dotknięcie trzyma dymek, choć mysz odłożona obok zgłasza zejście ze słowa", () => {
    const word = mount();
    fireEvent(word, new PointerEvent("click", { bubbles: true, pointerType: "touch" }));
    fireEvent.mouseLeave(word);
    wait(500);
    expect(tooltip()).not.toBeNull();

    fireEvent.focusOut(word);
    wait(200);
    expect(tooltip()).toBeNull();
  });

  it("Escape zamyka dymek, a okno ze słowem dopiero następnym razem", () => {
    const word = mount();
    const dialog = vi.fn();
    document.addEventListener("keydown", dialog, true);
    fireEvent.focusIn(word);

    fireEvent.keyDown(word, { key: "Escape" });
    expect(tooltip()).toBeNull();
    expect(dialog).not.toHaveBeenCalled();

    fireEvent.keyDown(word, { key: "Escape" });
    expect(dialog).toHaveBeenCalledTimes(1);
    document.removeEventListener("keydown", dialog, true);
  });

  it("dotknięcie słowa otwiera, dotknięcie obok zamyka, dotknięcie dymka nie", () => {
    const word = mount();
    fireEvent.click(word);
    fireEvent.pointerDown(tooltip()!);
    fireEvent.pointerDown(word);
    expect(tooltip()).not.toBeNull();

    fireEvent.pointerDown(screen.getByText("reszta zdania"));
    expect(tooltip()).toBeNull();
  });

  it("fokus nadany po kliknięciu nie otwiera dymka", () => {
    const word = mount();
    vi.spyOn(word, "matches").mockImplementation((css) => css === ":focus:not(:focus-visible)");
    fireEvent.focusIn(word);
    expect(tooltip()).toBeNull();
  });

  it("odnośniki w dymku stoją w kolejności Tab zaraz po słowie", () => {
    render(
      <>
        <span tabIndex={0} data-word="hasło">
          hasło
        </span>
        <WordTooltip selector="[data-word]">
          {() => (
            <>
              <a href="#zrodlo">Źródło</a> <a href="#lista">Słowniczek</a>
            </>
          )}
        </WordTooltip>
      </>,
    );
    const word = screen.getByText("hasło");
    act(() => word.focus());
    const [first, last] = screen.getAllByRole("link");
    const tab = (from: HTMLElement, shiftKey = false) =>
      fireEvent.keyDown(from, { key: "Tab", shiftKey });

    expect(tab(word)).toBe(false);
    expect(first).toHaveFocus();
    wait(500);
    expect(tooltip()).not.toBeNull();

    expect(tab(first, true)).toBe(false);
    expect(word).toHaveFocus();

    // Z ostatniego odnośnika przeglądarka idzie sama, licząc już od słowa.
    act(() => last.focus());
    expect(tab(last)).toBe(true);
    expect(word).toHaveFocus();

    act(() => first.focus());
    fireEvent.keyDown(first, { key: "Escape" });
    expect(word).toHaveFocus();
    expect(tooltip()).toBeNull();
  });

  it("otwarty jest najwyżej jeden, także gdy dymki należą do dwóch źródeł", () => {
    const word = mount();
    fireEvent.mouseEnter(word);
    fireEvent.mouseEnter(screen.getByRole("link", { name: "B" }));
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    expect(tooltip()).toHaveTextContent("Druga");
  });

  it("ustępuje zaznaczaniu tekstu: nad zaznaczeniem stoi pasek cytatu", () => {
    const word = mount();
    const select = (node: Node) =>
      act(() => {
        window.getSelection()?.selectAllChildren(node);
        document.dispatchEvent(new Event("selectionchange"));
      });
    fireEvent.mouseEnter(word, { buttons: 1 });
    expect(tooltip()).toBeNull();

    fireEvent.mouseEnter(word);
    select(tooltip()!);
    expect(tooltip()).not.toBeNull();

    select(word.closest("p")!);
    expect(tooltip()).toBeNull();
    fireEvent.mouseEnter(word);
    expect(tooltip()).toBeNull();
    window.getSelection()?.removeAllRanges();
  });

  it("długą treść następnego słowa pokazuje od początku", () => {
    render(
      <>
        <b data-word="Jeden">1</b> <b data-word="Dwa">2</b>
        <WordTooltip selector="[data-word]">{(word) => word.dataset.word}</WordTooltip>
      </>,
    );
    fireEvent.mouseEnter(screen.getByText("1"));
    const text = screen.getByText("Jeden");
    text.scrollTop = 80;
    fireEvent.mouseEnter(screen.getByText("2"));
    expect(screen.getByText("Dwa")).toBe(text);
    expect(text.scrollTop).toBe(0);
  });

  it("w oknie nad stroną stoi w nim: kliknięcie go nie zamyka, a Tab wchodzi do dymka", () => {
    const showPopover = vi.fn();
    Object.assign(HTMLElement.prototype, { showPopover });
    const onOpenChange = vi.fn();
    render(
      <>
        <Dialog open onOpenChange={onOpenChange}>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>Biogram</DialogTitle>
            <a href="#nota" data-word="Nota">
              [1]
            </a>
          </DialogContent>
        </Dialog>
        <WordTooltip selector="[data-word]">{() => <a href="#zrodlo">Źródło</a>}</WordTooltip>
      </>,
    );
    wait(0);
    const word = screen.getByRole("link", { name: "[1]" });
    fireEvent.mouseEnter(word);
    expect(tooltip()?.parentElement).toBe(screen.getByRole("dialog"));
    // Warstwa nad stroną: okno nie przycina dymka ani go nie przesuwa.
    expect(showPopover).toHaveBeenCalledTimes(1);

    act(() => word.focus());
    const source = screen.getByRole("link", { name: "Źródło" });
    fireEvent.keyDown(word, { key: "Tab" });
    expect(source).toHaveFocus();
    fireEvent.keyDown(source, { key: "Tab", shiftKey: true });
    expect(word).toHaveFocus();

    const press = (el: HTMLElement) => {
      fireEvent.pointerDown(el);
      fireEvent.click(el);
      wait(0);
    };
    press(tooltip()!);
    expect(onOpenChange).not.toHaveBeenCalled();
    press(document.body);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
  });

  it("opisuje słowo dla czytnika ekranu tylko wtedy, gdy jest otwarty", () => {
    const word = mount();
    fireEvent.focusIn(word);
    expect(word).toHaveAttribute("aria-describedby", tooltip()?.id);

    fireEvent.focusOut(word);
    wait(200);
    expect(word).toHaveAttribute("aria-describedby", "lista");
  });
});
