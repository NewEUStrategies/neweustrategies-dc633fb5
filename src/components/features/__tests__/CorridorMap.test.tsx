// Mapa połączeń: nazwy miejscowości, wskazanie trasy i zapis tras słowami.
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GEO_ASSET_URL, type GeoAsset } from "@/lib/charts/types";
import { parseCorridorMarkers, parseCorridors } from "@/lib/features/parse";
import type { CorridorMapConfig } from "@/lib/features/types";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { loadStylesheets } from "@/test/stylesheetLoading";
import { CorridorMap } from "../CorridorMap";

const LABELS_CSS = "data:text/css,.nes-map-label%7B%7D";
vi.mock("@/components/maps/map-labels.css?url", () => ({
  default: "data:text/css,.nes-map-label%7B%7D",
}));

vi.mock("@/lib/charts/geoQuery", () => ({
  geoAssetQueryOptions: (region: "europe") => ({
    queryKey: ["geo", region],
    queryFn: async () => {
      const geo: GeoAsset = JSON.parse(readFileSync(`public${GEO_ASSET_URL[region]}`, "utf8"));
      return { ...geo, countries: geo.countries.filter((c) => c.id === "PL") };
    },
  }),
}));

loadStylesheets();
afterEach(cleanup);

const config = (over: Partial<CorridorMapConfig> = {}): CorridorMapConfig => ({
  title: "",
  description: "",
  source: "",
  region: "europe",
  corridors: parseCorridors(
    "Północ; 1; 54.35,18.65 Gdańsk > 52.23,21.01 Warszawa > 50.06,19.94 Kraków\nZachód; 2; 52.52,13.40 Berlin > 52.23,21.01 Warszawa",
  ),
  markers: parseCorridorMarkers("52.23,21.01; Warszawa"),
  highlightCountries: ["PL"],
  labels: "all",
  animate: false,
  ...over,
});

async function show(over?: Partial<CorridorMapConfig>) {
  const { container, rerender, queryClient } = renderWithQueryClient(
    <CorridorMap lang="pl" config={config(over)} />,
  );
  /** Zmiana treści w edytorze. */
  const update = (next: Partial<CorridorMapConfig>) =>
    rerender(
      <QueryClientProvider client={queryClient}>
        <CorridorMap lang="pl" config={config(next)} />
      </QueryClientProvider>,
    );
  await waitFor(() => expect(container.querySelector(".nes-map-label")).not.toBeNull());
  /** Nazwy stale widoczne na mapie. */
  const names = () =>
    [...container.querySelectorAll('.nes-map-label:not([data-wide-from="hover"])')].map(
      (el) => el.textContent,
    );
  /** Przebieg trasy podany w dymku. */
  const tooltip = () => container.querySelector(".neh-tip-facts dd")?.textContent;
  const point = (route: number) =>
    fireEvent.pointerMove(container.querySelectorAll(".nes-corridor-hit")[route], {
      pointerType: "mouse",
    });
  return { container, names, update, tooltip, point };
}

describe("mapa połączeń", () => {
  it.each([
    ["all", ["Warszawa", "Gdańsk", "Kraków", "Berlin"]],
    ["nodes", ["Warszawa"]],
    ["none", []],
  ] as const)("nazwy „%s”: stale widoczne są %j", async (labels, expected) => {
    const { names } = await show({ labels });
    expect(names()).toEqual(expected);
  });

  it("wskazana trasa mówi, którędy biegnie, i przygasza to, co do niej nie należy", async () => {
    const { container, point, tooltip } = await show();
    point(1);
    expect(tooltip()).toBe("Berlin → Warszawa");
    const dimmed = [...container.querySelectorAll(".nes-map-label[data-dim]")];
    expect(dimmed.map((el) => el.textContent)).toEqual(["Gdańsk", "Kraków"]);
  });

  it("legenda wyróżnia trasę bez dymka, który został po poprzedniej", async () => {
    const { container, point, tooltip } = await show();
    point(1);
    const legend = screen.getByText("Północ", { selector: "li > span" });
    fireEvent.pointerEnter(legend.parentElement as HTMLElement, { pointerType: "mouse" });
    expect(tooltip()).toBeUndefined();
    const dimmed = [...container.querySelectorAll(".nes-map-label[data-dim]")];
    expect(dimmed.map((el) => el.textContent)).toEqual(["Berlin"]);
  });

  it("dotknięcie morza zamyka dymek trasy", async () => {
    const { container, tooltip } = await show();
    fireEvent.click(container.querySelectorAll(".nes-corridor-hit")[0]);
    expect(tooltip()).toBe("Gdańsk → Warszawa → Kraków");
    fireEvent.click(container.querySelector(".nes-map-countries") as Element);
    expect(tooltip()).toBeUndefined();
  });

  it("usunięcie wskazanej trasy w edytorze nie wywraca mapy", async () => {
    const { container, point, update } = await show();
    point(1);
    update({ corridors: config().corridors.slice(0, 1) });
    expect(container.querySelectorAll(".nes-corridor-hit")).toHaveLength(1);
    expect(container.querySelector(".nes-map-label[data-dim]")).toBeNull();
  });

  it("klawiatura zatrzymuje się tylko na miejscowościach widocznych w kadrze", async () => {
    await show({
      corridors: parseCorridors("Atlantyk; 1; 40.71,-74.01 Nowy Jork > 51.51,-0.13 Londyn"),
      markers: [],
    });
    expect(screen.getAllByRole("img").map((el) => el.getAttribute("aria-label"))).toEqual([
      "Londyn, Atlantyk",
    ]);
  });

  // Arkusz dochodzący dopiero z rysunkiem wstrzymywał React, a ten chował na ten czas cały widget.
  it.each([
    ["mapa", {}],
    ["pusty stan", { corridors: [], markers: [] }],
  ])("%s ma arkusz nazw już w HTML serwera", (_, over) => {
    const html = renderToString(
      <QueryClientProvider client={new QueryClient()}>
        <CorridorMap lang="pl" config={config(over)} />
      </QueryClientProvider>,
    );
    expect(html).toContain(`href="${LABELS_CSS}" data-precedence="default"`);
  });

  it("tabela pod mapą podaje każdą trasę słowami", async () => {
    await show({ labels: "none" });
    expect(screen.getByText("Gdańsk → Warszawa → Kraków")).toBeTruthy();
  });
});
