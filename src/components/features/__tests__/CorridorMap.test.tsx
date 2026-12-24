// Mapa połączeń: nazwy miejscowości, wskazanie trasy i zapis tras słowami.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GEO_ASSET_URL, type GeoAsset } from "@/lib/charts/types";
import { parseCorridorMarkers, parseCorridors } from "@/lib/features/parse";
import type { CorridorMapConfig } from "@/lib/features/types";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { CorridorMap } from "../CorridorMap";

vi.mock("@/lib/charts/geoQuery", () => ({
  geoAssetQueryOptions: (region: "europe") => ({
    queryKey: ["geo", region],
    queryFn: async () => {
      const geo: GeoAsset = JSON.parse(readFileSync(`public${GEO_ASSET_URL[region]}`, "utf8"));
      return { ...geo, countries: geo.countries.filter((c) => c.id === "PL") };
    },
  }),
}));

afterEach(cleanup);

async function show(labels: CorridorMapConfig["labels"]) {
  const { container } = renderWithQueryClient(
    <CorridorMap
      lang="pl"
      config={{
        region: "europe",
        corridors: parseCorridors(
          "Północ; 1; 54.35,18.65 Gdańsk > 52.23,21.01 Warszawa > 50.06,19.94 Kraków\nZachód; 2; 52.52,13.40 Berlin > 52.23,21.01 Warszawa",
        ),
        markers: parseCorridorMarkers("52.23,21.01; Warszawa"),
        highlightCountries: ["PL"],
        labels,
        animate: false,
      }}
    />,
  );
  await waitFor(() => expect(container.querySelector(".nes-map-label")).not.toBeNull());
  /** Nazwy stale widoczne na mapie. */
  const names = () =>
    [...container.querySelectorAll('.nes-map-label:not([data-wide-from="hover"])')].map(
      (el) => el.textContent,
    );
  return { container, names };
}

describe("mapa połączeń", () => {
  it.each([
    ["all", ["Warszawa", "Gdańsk", "Kraków", "Berlin"]],
    ["nodes", ["Warszawa"]],
    ["none", []],
  ] as const)("nazwy „%s”: stale widoczne są %j", async (labels, expected) => {
    const { names } = await show(labels);
    expect(names()).toEqual(expected);
  });

  it("wskazana trasa mówi, którędy biegnie, i przygasza to, co do niej nie należy", async () => {
    const { container } = await show("all");
    const west = container.querySelectorAll(".nes-corridor-hit")[1];
    fireEvent.pointerMove(west, { pointerType: "mouse" });
    const tooltip = container.querySelector<HTMLElement>(".neh-tooltip");
    expect(within(tooltip as HTMLElement).getByText("Berlin → Warszawa")).toBeTruthy();
    const dimmed = [...container.querySelectorAll(".nes-map-label[data-dim]")];
    expect(dimmed.map((el) => el.textContent)).toEqual(["Gdańsk", "Kraków"]);
  });

  it("tabela pod mapą podaje każdą trasę słowami", async () => {
    await show("none");
    expect(screen.getByText("Gdańsk → Warszawa → Kraków")).toBeTruthy();
  });
});
