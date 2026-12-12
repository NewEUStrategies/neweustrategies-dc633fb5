import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GEO_ASSET_URL, type GeoAsset } from "@/lib/charts/types";
import { MAP_DETAIL_CODES, parseMapFocus, type CountryDetail } from "@/lib/charts/mapFocus";
import { widgetMapConfig } from "@/lib/charts/widgetConfig";
import { parseDataMapConfig } from "@/lib/charts/parse";
import { ChoroplethMap } from "../ChoroplethMap";
import { formatMapValue } from "../mapPaint";

const read = (url: string) => readFileSync("public" + url, "utf8");
const detail = (code: string): CountryDetail => JSON.parse(read("/geo/adm1-v1/" + code + ".json"));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Geometria kraju", () => {
  it("każdy wybór w edytorze istnieje na mapie świata i ma własny zasób", () => {
    const world: GeoAsset = JSON.parse(read(GEO_ASSET_URL.world));
    const overview = new Set(world.countries.filter((c) => c.d).map((c) => c.id));
    expect(new Set(MAP_DETAIL_CODES).size).toBe(238);
    let divisions = 0;
    for (const id of MAP_DETAIL_CODES) {
      expect(overview.has(id), id).toBe(true);
      const data = detail(id);
      expect(data.id).toBe(id);
      expect(data.d).toMatch(/^M.+Z$/);
      expect(data.divisions.every((d) => d.pl && d.en && d.d.startsWith("M"))).toBe(true);
      divisions += data.divisions.length;
    }
    expect(divisions).toBe(4547);
    expect(detail("PL").divisions).toHaveLength(16);
    expect(detail("DE").divisions).toHaveLength(16);
    expect(detail("NG").divisions).toHaveLength(37);
  });

  it("odmienia jednostki pulpitu i pozostawia własną jednostkę bez zmian", () => {
    expect(formatMapValue(1, "pl", " sesji")).toBe("1 sesja");
    expect(formatMapValue(2, "pl", " sesji")).toBe("2 sesje");
    expect(formatMapValue(14, "pl", " kontaktów")).toBe("14 kontaktów");
    expect(formatMapValue(1, "en", " sessions")).toBe("1 session");
    expect(formatMapValue(1, "pl", " mld EUR")).toBe("1 mld EUR");
  });

  it("blok i widget stosują te same dwa unikalne, sprawdzone kody", () => {
    const selection = { focusCountries: "pl,../PL,PL,zz,NG,US", showDivisions: "off" };
    for (const config of [parseDataMapConfig(selection), widgetMapConfig(selection, "pl")]) {
      expect(config.focusCountries).toEqual(["PL", "NG"]);
      expect(config.showDivisions).toBe(false);
      expect(config.showLegend).toBe(true);
    }
    expect(parseMapFocus(null)).toEqual([]);
    expect(parseMapFocus(["PL", "DE", "PL"])).toEqual(["PL", "DE"]);
  });
});

async function show(
  focusCountries: string,
  data = "",
  showDivisions = "on",
  lang: "pl" | "en" = "pl",
) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return new Response(read(url));
  });
  const config = widgetMapConfig({ focusCountries, data, showDivisions, animate: "off" }, lang);
  const client = new QueryClient();
  const view = render(
    <QueryClientProvider client={client}>
      <ChoroplethMap config={config} lang={lang} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(view.container.querySelector(".neh-map-area")).toBeTruthy());
  return { ...view, calls };
}

describe("Interakcje i legenda", () => {
  it("porównanie pobiera dwa kraje, zachowuje zero i odróżnia wynik krajowy od nazwy województwa", async () => {
    const { container, calls } = await show("PL,DE", "PL;0\nDE;40\nUS;500");
    expect(calls).toEqual(["/geo/adm1-v1/PL.json", "/geo/adm1-v1/DE.json"]);
    expect(container.querySelectorAll(".neh-map-area")).toHaveLength(32);
    expect(container.querySelectorAll(".neh-map-context")).toHaveLength(2);
    expect(container.querySelectorAll(".neh-map-line")).toHaveLength(3);
    expect(container.querySelector(".neh-map-legend")?.textContent).not.toContain("500");
    const maz = container.querySelector('[data-division="Mazowieckie"]')!;
    expect(maz.hasAttribute("data-nodata")).toBe(false);
    fireEvent.pointerMove(maz, { clientX: 220, clientY: 120, pointerType: "mouse" });
    const tip = () => container.querySelector(".neh-tooltip");
    expect(tip()?.textContent).toContain("Mazowieckie");
    expect(tip()?.textContent).toContain("Polska · Dane krajowe");
    expect(tip()?.querySelector("dd")?.textContent).toBe("0");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(tip()).toBeNull();
    fireEvent.pointerUp(maz, { clientX: 220, clientY: 120, pointerType: "touch" });
    expect(tip()).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(tip()).toBeNull();
    fireEvent.focus(maz);
    expect(tip()?.textContent).toContain("Mazowieckie");
    fireEvent.blur(maz);
    expect(tip()).toBeNull();
  });

  it("bez podziału w źródle pokazuje obrys i wyjaśnienie po angielsku", async () => {
    const { container } = await show("VA", "", "on", "en");
    expect(container.querySelectorAll("[data-division]")).toHaveLength(0);
    expect(container.querySelector(".neh-map-border")).toBeTruthy();
    expect(container.querySelector(".neh-map-detail-key")?.textContent).toContain(
      "No subdivision data",
    );
    expect(container.querySelector("[data-map-nodata]")?.textContent).toBe("no data");
    expect(container.querySelector("pattern")).toBeNull();
  });

  it("wyłączenie podziału usuwa granice wewnętrzne, ich legendę i cele nawigacji", async () => {
    const { container } = await show("NG", "NG;15", "off");
    expect(container.querySelectorAll(".neh-map-area")).toHaveLength(1);
    expect(container.querySelector('[data-kind="division"]')).toBeNull();
    expect(container.querySelector("[data-kind=border]")).toBeTruthy();
  });

  it("po zbliżeniu na Francję można przywrócić całe terytorium wraz z Gujaną", async () => {
    const { container, getByRole } = await show("FR", "FR;3");
    expect(container.querySelectorAll("[data-division]")).toHaveLength(96);
    fireEvent.click(getByRole("button", { name: "Całe terytorium" }));
    expect(container.querySelectorAll("[data-division]")).toHaveLength(101);
    expect(container.querySelector('[data-division="Gujana Francuska"]')).toBeTruthy();
  });
});
