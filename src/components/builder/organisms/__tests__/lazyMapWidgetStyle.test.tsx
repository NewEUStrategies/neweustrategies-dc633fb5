// STYL I USTAWIENIA ZAAWANSOWANE MAPY PO DOCZYTANIU JEJ RYSOWNIKA.
//
// Mapa danych i mapa korytarzy ładują się osobno. Ramka widgetu (odstępy, tło,
// identyfikator, własna klasa) nie może zniknąć ani zmienić się wtedy, gdy
// rysownik podmieni miejsce zastępcze.
import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WIDGETS } from "@/lib/builder/registry";
import { WidgetGateRouter, installWidgetGateFetch } from "@/test/widgetGateEnvironment";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { BuilderWidgetNode } from "../BuilderWidgetNode";
import { widget } from "./builderRendererFixtures";

installWidgetGateFetch();

describe.each(["data-map", "feature-corridor-map"] as const)("%s", (type) => {
  it("po doczytaniu mapy ramka zachowuje styl i ustawienia zaawansowane", async () => {
    const node = widget("mapa", type, {
      content: WIDGETS.find((w) => w.type === type)?.defaults() ?? {},
      style: {
        bgColor: "#102030",
        padding: { desktop: "24px 8px" },
      },
      advanced: { htmlId: "moja-mapa", cssClass: "wlasna-klasa" },
    });
    const { container } = renderWithQueryClient(
      <WidgetGateRouter>
        <BuilderWidgetNode
          widget={node}
          lang="pl"
          device="desktop"
          inRow={false}
          onlyOneBlock={false}
        />
      </WidgetGateRouter>,
    );
    const frame = () => container.querySelector<HTMLElement>('[data-widget-id="mapa"]');
    const before = frame()?.outerHTML.match(/^<[^>]*>/)?.[0];
    await waitFor(() => expect(container.querySelectorAll("svg path").length).toBeGreaterThan(20), {
      timeout: 15_000,
    });
    const styled = container.innerHTML;
    expect(styled).toContain("moja-mapa");
    expect(styled).toContain("wlasna-klasa");
    expect(styled).toMatch(/#102030|16, 32, 48/);
    expect(styled).toMatch(/24px/);
    expect(frame()?.outerHTML.match(/^<[^>]*>/)?.[0]).toBe(before);
  }, 20_000);
});
