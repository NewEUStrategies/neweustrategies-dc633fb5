// Pole pod klawiaturą: przewinięcie po zmniejszeniu okna i powrót po zamknięciu.
// happy-dom nie liczy układu, więc `scrollIntoView` podstawiamy: przesuwa stronę
// o tyle, ile zabrakło miejsca. Prawdziwą geometrię mierzy przeglądarka.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { useFieldAboveKeyboard } from "../useFieldAboveKeyboard";

const initialHeight = window.innerHeight;
let coarse = true;
let missing = 0;
const intoView = vi.fn(() => setScroll(window.scrollY + missing));
const scrollTo = vi.fn((options: ScrollToOptions) => setScroll(options.top ?? 0));

function setScroll(value: number) {
  Object.defineProperty(window, "scrollY", { value, configurable: true });
}
function resizeTo(height: number) {
  Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
  window.dispatchEvent(new Event("resize"));
}

function Field() {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useFieldAboveKeyboard(ref);
  return <textarea ref={ref} aria-label="Pole testowe" />;
}

beforeEach(() => {
  coarse = true;
  missing = 73;
  setScroll(0);
  resizeTo(664);
  intoView.mockClear();
  scrollTo.mockClear();
  vi.stubGlobal("scrollTo", scrollTo);
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({ matches: query === "(pointer: coarse)" && coarse })),
  );
  vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(intoView);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 280, 300, 44),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setScroll(0);
  resizeTo(initialHeight);
});

const open = () => {
  const view = render(<Field />);
  screen.getByLabelText("Pole testowe").focus();
  return view;
};

describe("useFieldAboveKeyboard", () => {
  it("odsłania pole po otwarciu klawiatury i wraca po jej zamknięciu", () => {
    open();
    resizeTo(364);
    expect(intoView).toHaveBeenCalledTimes(1);
    expect(window.scrollY).toBe(73);
    resizeTo(664);
    expect(window.scrollY).toBe(0);
  });

  it("klawiatura otwierana w kilku krokach wraca na miejsce sprzed pierwszego", () => {
    open();
    resizeTo(500);
    resizeTo(364);
    expect(window.scrollY).toBe(146);
    resizeTo(500);
    expect(scrollTo).not.toHaveBeenCalled();
    resizeTo(664);
    expect(window.scrollY).toBe(0);
  });

  it("cofa też przewinięcie, które przeglądarka dodała w trakcie pisania", () => {
    missing = 0;
    open();
    resizeTo(464);
    setScroll(58);
    resizeTo(664);
    expect(window.scrollY).toBe(0);
  });

  it("rozwinięty tymczasem pasek adresu nie blokuje powrotu", () => {
    open();
    resizeTo(364);
    resizeTo(608);
    expect(window.scrollY).toBe(0);
  });

  it("zostawia stronę w miejscu, gdy pole wyszło poza ekran", () => {
    open();
    resizeTo(364);
    setScroll(900);
    vi.spyOn(screen.getByLabelText("Pole testowe"), "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, -500, 300, 44),
    );
    resizeTo(664);
    expect(window.scrollY).toBe(900);
  });

  it("milczy bez fokusu w polu, przy myszy i po odpięciu", () => {
    const { unmount } = open();
    screen.getByLabelText("Pole testowe").blur();
    resizeTo(364);
    screen.getByLabelText("Pole testowe").focus();
    coarse = false;
    resizeTo(300);
    coarse = true;
    unmount();
    resizeTo(250);
    expect(intoView).not.toHaveBeenCalled();
  });
});
