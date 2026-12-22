// Miejsce nad polem dla listy otwieranej w górę: co ją utnie i kiedy pomiar się
// odświeża. Prawdziwy układ sprawdza przeglądarka; tu liczą się same reguły.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useRoomAbove } from "../useRoomAbove";

/** Górna krawędź elementu w oknie, wpisana wprost w znacznik testu. */
function topOf(element: Element): number {
  return Number((element as HTMLElement).dataset.top ?? 0);
}

function Layer({ enabled = true, orBelow = false }: { enabled?: boolean; orBelow?: boolean }) {
  const [ref, room, above] = useRoomAbove(enabled, orBelow);
  return (
    <div data-testid="layer" data-side={above ? "nad" : "pod"} ref={ref}>
      {room === null ? "brak" : room}
    </div>
  );
}

const room = () => screen.getByTestId("layer").textContent;
const side = () => screen.getByTestId("layer").dataset.side;

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(0, topOf(this), 0, Number(this.dataset.height ?? 0));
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
  document.documentElement.style.removeProperty("--mbb-space");
  vi.unstubAllGlobals();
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

describe("useRoomAbove - pole w środku strony (`orBelow`)", () => {
  /** Okno 800 px, nagłówek 100 px, pasek członka 50 px, pole wysokie na 100 px. */
  function field(top: number, clip?: { top: number; height: number }) {
    const anchor = (
      <div data-anchor data-top={top} data-height="100">
        <Layer orBelow />
      </div>
    );
    render(
      clip === undefined ? (
        anchor
      ) : (
        <div data-top={clip.top} data-height={clip.height} style={{ overflowY: "auto" }}>
          {anchor}
        </div>
      ),
    );
  }

  beforeEach(() => {
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("visualViewport", undefined);
    document.documentElement.style.setProperty("--sticky-header-h", "100px");
    document.documentElement.style.setProperty("--mbb-space", "50px");
  });

  it("staje pod polem, dopóki mieści się tam cała", () => {
    field(300);
    expect([side(), room()]).toEqual(["pod", "342"]);
  });

  it("przechodzi nad pole, gdy pod nim jest mniej miejsca", () => {
    field(600);
    expect([side(), room()]).toEqual(["nad", "492"]);
  });

  it("zostaje pod polem, gdy nad nim jest jeszcze ciaśniej", () => {
    field(420);
    expect([side(), room()]).toEqual(["nad", "312"]);
    cleanup();
    vi.stubGlobal("innerHeight", 600);
    field(200);
    expect([side(), room()]).toEqual(["pod", "242"]);
  });

  it("liczy dolną krawędź przodka, który przycina zawartość", () => {
    field(300, { top: 0, height: 450 });
    expect([side(), room()]).toEqual(["nad", "192"]);
  });

  it("nie wychodzi z `<main>`, bo stopka strony maluje się nad nim", () => {
    render(
      <main data-top="100" data-height="450">
        <div data-anchor data-top="300" data-height="100">
          <Layer orBelow />
        </div>
      </main>,
    );
    expect([side(), room()]).toEqual(["nad", "192"]);
  });

  it("REGRESJA: warstwa `fixed` wychodzi z `<main>`, więc jej on nie ogranicza", () => {
    // Czat na telefonie poziomo staje na nagłówku i na stopce strony.
    render(
      <main data-top="107" data-height="30">
        <div style={{ position: "fixed" }}>
          <div data-anchor data-top="273">
            <Layer />
          </div>
        </div>
      </main>,
    );
    expect(room()).toBe("265");
  });

  it("liczy pas nad klawiaturą telefonu, a nie całe okno", () => {
    // Klawiatura zasłania dół okna: widać pas 340 px, pole stoi tuż nad nią.
    vi.stubGlobal(
      "visualViewport",
      Object.assign(new EventTarget(), { offsetTop: 0, height: 340 }),
    );
    field(230);
    expect([side(), room()]).toEqual(["nad", "122"]);
  });
});
