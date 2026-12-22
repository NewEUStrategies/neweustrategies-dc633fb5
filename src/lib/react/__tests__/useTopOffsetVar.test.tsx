// Pomiar góry powłoki: zmienna CSS ma być gotowa przed malowaniem i nie wolno
// jej przepisywać bez zmiany wartości ani w trakcie zwężania nagłówka.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { useTopOffsetVar } from "../useTopOffsetVar";

let resize: (() => void) | null = null;
let observed: Element[] = [];
const disconnect = vi.fn();

class ResizeObserverStub {
  constructor(callback: () => void) {
    resize = callback;
  }
  observe(element: Element): void {
    observed.push(element);
  }
  unobserve(): void {}
  disconnect(): void {
    disconnect();
  }
}

let top = 0;

function Shell() {
  const ref = useTopOffsetVar("--test-top");
  return <div data-testid="shell" ref={ref} />;
}

function setScroll(y: number): void {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
}

beforeEach(() => {
  resize = null;
  observed = [];
  disconnect.mockReset();
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, top, 0, 0),
  );
  setScroll(0);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setScroll(0);
});

describe("useTopOffsetVar", () => {
  it("ustawia zmienną od razu przy podpięciu i liczy ją od góry dokumentu", () => {
    top = 172.6;
    setScroll(40);
    const { getByTestId } = render(<Shell />);
    expect(getByTestId("shell").style.getPropertyValue("--test-top")).toBe("213px");
    expect(observed).toEqual([document.body]);
  });

  it("zmiana układu nad elementem odświeża wartość, równa wartość nie jest przepisywana", () => {
    top = 173;
    const { getByTestId } = render(<Shell />);
    const write = vi.spyOn(getByTestId("shell").style, "setProperty");
    top = 173.3;
    resize?.();
    expect(write).not.toHaveBeenCalled();
    top = 93;
    resize?.();
    expect(write).toHaveBeenCalledExactlyOnceWith("--test-top", "93px");
  });

  it("po przewinięciu strony czeka - zwężający się nagłówek nie rusza wysokości", () => {
    top = 173;
    const { getByTestId } = render(<Shell />);
    setScroll(12);
    top = 120;
    resize?.();
    expect(getByTestId("shell").style.getPropertyValue("--test-top")).toBe("173px");
    setScroll(0);
    resize?.();
    expect(getByTestId("shell").style.getPropertyValue("--test-top")).toBe("120px");
  });

  it("zmiana układu w trakcie przewinięcia dochodzi do głosu po powrocie na górę", () => {
    // Otwarcie wątku z przewiniętej listy: zakładki znikają, obserwator milczy,
    // a router przewija stronę na górę już bez zmiany rozmiaru `body`.
    top = 227;
    const { getByTestId } = render(<Shell />);
    setScroll(157);
    top = -19;
    resize?.();
    window.dispatchEvent(new Event("scroll"));
    expect(getByTestId("shell").style.getPropertyValue("--test-top")).toBe("227px");
    setScroll(0);
    top = 138;
    window.dispatchEvent(new Event("scroll"));
    expect(getByTestId("shell").style.getPropertyValue("--test-top")).toBe("138px");
  });

  it("odpięcie rozłącza obserwatora i nasłuch, a brak obserwatora nie wywraca pomiaru", () => {
    top = 10;
    const { getByTestId: detached, unmount } = render(<Shell />);
    const node = detached("shell");
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
    top = 40;
    window.dispatchEvent(new Event("scroll"));
    expect(node.style.getPropertyValue("--test-top")).toBe("10px");
    top = 10;

    vi.stubGlobal("ResizeObserver", undefined);
    const { getByTestId } = render(<Shell />);
    expect(getByTestId("shell").style.getPropertyValue("--test-top")).toBe("10px");
  });
});
