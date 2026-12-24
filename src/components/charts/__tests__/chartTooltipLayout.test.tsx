import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { ChartTooltip } from "../ChartTooltip";

const originalOffsetParent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent");
afterEach(() => {
  vi.restoreAllMocks();
  if (originalOffsetParent)
    Object.defineProperty(HTMLElement.prototype, "offsetParent", originalOffsetParent);
  else Reflect.deleteProperty(HTMLElement.prototype, "offsetParent");
});
const rows = [
  { name: "Revenue", value: "120", colorSlot: 1, emphasised: true },
  { name: "Total", value: "120", colorSlot: null },
];
describe("tooltip measured layout", () => {
  it.each([
    [35, 47],
    [135, 83],
  ])("leaves the pointed mark visible on a narrow drawing at y=%d", (y, expected) => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(120);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
    Object.defineProperty(HTMLElement.prototype, "offsetParent", {
      configurable: true,
      get: () => ({ clientHeight: 180 }),
    });
    const { container } = render(
      <ChartTooltip visible x={90} y={y} containerWidth={180} title="Polska" rows={rows} />,
    );
    expect(container.querySelector<HTMLElement>(".neh-tooltip")?.style.transform).toBe(
      "translate3d(30px, " + expected + "px, 0)",
    );
  });

  it.each([
    ["wysuwa się pod rysunek", 90, 160, 172],
    ["nad rysunek, gdy pod nim kończy się karta", 0, 160, -26],
    ["zostaje w rysunku, dopóki się w nim mieści", 90, 90, 102],
  ])("w wąskiej kolumnie wysoki dymek %s", (_name, below, y, expected) => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(120);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(174);
    const box = (top: number, bottom: number) => ({ top, bottom }) as DOMRect;
    const drawing = document.createElement("div");
    Object.defineProperty(drawing, "clientHeight", { value: 320 });
    drawing.getBoundingClientRect = () => box(100, 420);
    Object.defineProperty(HTMLElement.prototype, "offsetParent", {
      configurable: true,
      get: () => drawing,
    });
    const card = document.createElement("figure");
    card.getBoundingClientRect = () => box(0, 420 + below);
    const { container } = render(
      <ChartTooltip visible x={60} y={y} containerWidth={130} title="Włochy" rows={rows} />,
      { container: document.body.appendChild(card) },
    );
    expect(container.querySelector<HTMLElement>(".neh-tooltip")?.style.transform).toBe(
      `translate3d(4px, ${expected}px, 0)`,
    );
    card.remove();
  });

  it.each([
    { x: 20, y: 60, width: 400, expected: "translate3d(32px, 40px, 0)" },
    { x: 390, y: 190, width: 400, expected: "translate3d(278px, 156px, 0)" },
    { x: 10, y: 0, width: 80, expected: "translate3d(4px, 12px, 0)" },
  ])(
    "keeps the measured tooltip inside the available viewport ($x, $y)",
    ({ x, y, width, expected }) => {
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
      const parent = document.createElement("div");
      Object.defineProperty(parent, "clientHeight", { value: 200 });
      Object.defineProperty(HTMLElement.prototype, "offsetParent", {
        configurable: true,
        get: () => parent,
      });
      const { container, rerender } = render(
        <ChartTooltip
          visible
          x={x}
          y={y}
          containerWidth={width}
          title="Period"
          note="Forecast"
          rows={rows}
        />,
      );
      expect(container.querySelector<HTMLElement>(".neh-tooltip")?.style.transform).toBe(expected);
      rerender(
        <ChartTooltip visible x={x} y={y} containerWidth={width} title="Period" rows={rows} />,
      );
      expect(container.querySelector<HTMLElement>(".neh-tooltip")?.style.transform).toBe(expected);
    },
  );
  it("po schowaniu i powrocie staje przy nowym punkcie, nie przy górnej krawędzi rysunku", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
    Object.defineProperty(HTMLElement.prototype, "offsetParent", {
      configurable: true,
      get: () => ({ clientHeight: 320 }),
    });
    const tip = (visible: boolean, y: number) => (
      <ChartTooltip visible={visible} x={20} y={y} containerWidth={400} title="" rows={rows} />
    );
    const { container, rerender } = render(tip(true, 60));
    rerender(tip(false, 60));
    rerender(tip(true, 250));
    expect(container.querySelector<HTMLElement>(".neh-tooltip")?.style.transform).toBe(
      "translate3d(32px, 230px, 0)",
    );
  });

  it("clamps vertically when no positioned ancestor is available", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
    Object.defineProperty(HTMLElement.prototype, "offsetParent", {
      configurable: true,
      get: () => null,
    });
    const { container } = render(
      <ChartTooltip visible x={20} y={100} containerWidth={400} title="" rows={rows} />,
    );
    expect(container.querySelector<HTMLElement>(".neh-tooltip")?.style.transform).toBe(
      "translate3d(32px, 4px, 0)",
    );
  });
});
