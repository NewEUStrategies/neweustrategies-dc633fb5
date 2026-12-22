// Miejsce nad polem dla listy otwieranej w górę: co ją utnie i kiedy pomiar się
// odświeża. Prawdziwy układ sprawdza przeglądarka; tu liczą się same reguły.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useRoomAbove } from "../useRoomAbove";

/** Górna krawędź elementu w oknie, wpisana wprost w znacznik testu. */
function topOf(element: Element): number {
  return Number((element as HTMLElement).dataset.top ?? 0);
}

function Layer({ enabled = true }: { enabled?: boolean }) {
  const [ref, room] = useRoomAbove(enabled);
  return (
    <div data-testid="layer" ref={ref}>
      {room === null ? "brak" : room}
    </div>
  );
}

const room = () => screen.getByTestId("layer").textContent;

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(0, topOf(this));
  });
  // happy-dom nie liczy układu, więc `offsetParent` wskazujemy znacznikiem.
  Object.defineProperty(HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get(this: HTMLElement) {
      return this.closest("[data-anchor]");
    },
  });
});

afterEach(() => {
  cleanup();
  document.documentElement.style.removeProperty("--sticky-header-h");
  Reflect.deleteProperty(HTMLElement.prototype, "offsetParent");
  vi.restoreAllMocks();
});

describe("useRoomAbove", () => {
  it("liczy od góry pola do góry okna i zostawia odstęp", () => {
    render(
      <div data-anchor data-top="300">
        <Layer />
      </div>,
    );
    expect(room()).toBe("292");
  });

  it("ucina ją najniższy przodek, który przycina zawartość", () => {
    render(
      <div data-top="100" style={{ overflowY: "hidden" }}>
        <div data-top="40" style={{ overflowY: "auto" }}>
          <div data-anchor data-top="300">
            <Layer />
          </div>
        </div>
      </div>,
    );
    expect(room()).toBe("192");
  });

  it("przyklejony nagłówek strony liczy się tylko poza warstwą `fixed`", () => {
    document.documentElement.style.setProperty("--sticky-header-h", "64px");
    const anchor = (
      <div data-anchor data-top="300">
        <Layer />
      </div>
    );
    render(<div>{anchor}</div>);
    expect(room()).toBe("228");
    cleanup();
    render(<div style={{ position: "fixed" }}>{anchor}</div>);
    expect(room()).toBe("292");
  });

  it("nie schodzi poniżej zera i mierzy ponownie po zmianie okna", () => {
    const { container } = render(
      <div data-anchor data-top="5">
        <Layer />
      </div>,
    );
    expect(room()).toBe("0");
    (container.firstElementChild as HTMLElement).dataset.top = "208";
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(room()).toBe("200");
  });

  it("wyłączony nie mierzy", () => {
    render(
      <div data-anchor data-top="300">
        <Layer enabled={false} />
      </div>,
    );
    expect(room()).toBe("brak");
  });
});
