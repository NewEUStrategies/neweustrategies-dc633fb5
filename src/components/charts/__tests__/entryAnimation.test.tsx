// Opcja „Animuj pojawianie się": wykres i mapa poza ekranem czekają schowane na
// wejście, a po wyłączeniu opcji stoją narysowane od razu.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChartBlockView, DataMapBlockView } from "@/components/blocks/DataVizViews";
import type { Json } from "@/lib/content-model/json";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { installWidgetGateFetch } from "@/test/widgetGateEnvironment";

installWidgetGateFetch();

/** Obserwator, dla którego każdy element stoi poniżej ekranu. */
class BelowTheFold {
  constructor(private readonly report: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() {
    this.report([{ isIntersecting: false }]);
  }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", BelowTheFold);
});

const CHART = { kind: "bar", categories: ["a", "b"], series: [{ name: "Seria", values: [1, 2] }] };
const MAP = { region: "europe", values: [{ id: "PL", value: 12 }] };

describe("animacja wejścia", () => {
  it.each([
    ["wykres", ChartBlockView, CHART],
    ["mapa", DataMapBlockView, MAP],
  ])("%s", (_name, View, data) => {
    const waits = (animate: Json) => {
      const { container, unmount } = renderWithQueryClient(
        <View data={{ ...data, animate }} lang="pl" />,
      );
      const armed = container.querySelector(".neh-armed") !== null;
      unmount();
      return armed;
    };
    expect(waits(true)).toBe(true);
    expect(waits(false)).toBe(false);
  });
});
