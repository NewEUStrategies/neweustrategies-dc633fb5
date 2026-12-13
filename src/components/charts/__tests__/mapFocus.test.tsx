import { readFileSync, statSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GEO_ASSET_URL, type GeoAsset } from "@/lib/charts/types";
import { MAP_DETAIL_CODES, parseMapFocus, type CountryDetail } from "@/lib/charts/mapFocus";
import { widgetMapConfig } from "@/lib/charts/widgetConfig";
import { parseDataMapConfig } from "@/lib/charts/parse";
import { ChoroplethMap } from "../ChoroplethMap";
import { formatMapValue } from "../mapPaint";

const read = (url: string) => readFileSync("public" + url, "utf8");
const detail = (code: string): CountryDetail => JSON.parse(read("/geo/adm1-v2/" + code + ".json"));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Geometria kraju", () => {
  it("utrzymuje budżet rozmiaru mapy świata i krajów bez kompresji", () => {
    expect(statSync("public" + GEO_ASSET_URL.world).size).toBeLessThan(130_000);
    const sizes = MAP_DETAIL_CODES.map((id) => statSync("public/geo/adm1-v2/" + id + ".json").size);
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThan(4_600_000);
  });

  it("każdy wybór w edytorze istnieje na mapie świata i ma własny zasób", () => {
    const world: GeoAsset = JSON.parse(read(GEO_ASSET_URL.world));
    const overview = new Set(world.countries.filter((c) => c.d).map((c) => c.id));
    expect(new Set(MAP_DETAIL_CODES).size).toBe(238);
    let divisions = 0;
    const keys = new Set<string>();
    for (const id of MAP_DETAIL_CODES) {
      expect(overview.has(id), id).toBe(true);
      const data = detail(id);
      expect(data.id).toBe(id);
      expect(data.d).toMatch(/^M.+Z$/);
      expect(data.divisions.every((d) => d.pl && d.en && d.d.startsWith("M"))).toBe(true);
      const local = new Set(data.divisions.map((d) => d.id));
      for (const key of local) keys.add(key);
      expect(data.main?.divisions?.every((d) => local.has(d.id)) ?? true, id).toBe(true);
      divisions += data.divisions.length;
    }
    expect(divisions).toBe(4547);
    expect(keys.size).toBe(divisions);
    expect(
      Object.keys(
        parseDataMapConfig({
          divisionData: Object.fromEntries([...keys].map((id) => [id, { value: 0 }])),
        }).divisionData ?? {},
      ),
    ).toHaveLength(divisions);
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
    expect(calls).toEqual(["/geo/adm1-v2/PL.json", "/geo/adm1-v2/DE.json"]);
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

function setup(config: Record<string, string>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return new Response(read(url));
  });
  const client = new QueryClient();
  const ui = (overrides: Record<string, string>) => (
    <QueryClientProvider client={client}>
      <ChoroplethMap
        config={widgetMapConfig({ region: "world", animate: "off", ...config, ...overrides }, "pl")}
        lang="pl"
      />
    </QueryClientProvider>
  );
  const view = render(ui({}));
  return {
    ...view,
    calls,
    change: (options: Record<string, string>) => view.rerender(ui(options)),
  };
}

describe("Ładowanie i nawigacja", () => {
  it("odkłada geometrię do zbliżenia do ekranu, także bez animacji", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 4000, 720, 420),
    );
    let reveal = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: IntersectionObserverCallback) {
          reveal = () =>
            cb(
              [{ isIntersecting: true } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver,
            );
        }
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    const view = setup({ data: "PL;3" });
    expect(view.calls).toEqual([]);
    expect(view.container.querySelector(".skeleton-shimmer")).toBeTruthy();
    act(() => reveal());
    await waitFor(() => expect(view.calls).toEqual([GEO_ASSET_URL.world]));
  });
  it("kolejne porównania zachowują geometrię już pobranego kraju", async () => {
    const view = setup({ focusCountries: "PL" });
    const count = () => view.container.querySelectorAll(".neh-map-area").length;
    await waitFor(() => expect(count()).toBe(16));
    view.change({ focusCountries: "PL,DE" });
    await waitFor(() => expect(count()).toBe(32));
    view.change({ focusCountries: "DE,PL" });
    await waitFor(() => expect(count()).toBe(32));
    expect(view.calls).toEqual(["/geo/adm1-v2/PL.json", "/geo/adm1-v2/DE.json"]);
  });
  it("Enter otwiera regiony, przyciski i strzałki zmieniają widok, powrót korzysta z pamięci", async () => {
    const view = setup({ data: "PL;9" });
    const path = await view.findByRole("img", { name: "Polska: 9" });
    fireEvent.keyDown(path, { key: "Enter" });
    await view.findByRole("img", { name: /^Mazowieckie/ });
    const zoom = view.getByRole("button", { name: "Przybliż mapę" });
    fireEvent.click(zoom);
    const group = view.container.querySelector(".neh-map-view")!;
    expect(group.getAttribute("transform")).toContain("scale(1.5)");
    const before = group.getAttribute("transform");
    fireEvent.keyDown(zoom, { key: "ArrowRight" });
    expect(group.getAttribute("transform")).not.toBe(before);
    fireEvent.click(view.getByRole("button", { name: "Przywróć widok" }));
    expect(group.getAttribute("transform")).toContain("scale(1)");
    fireEvent.click(view.getByRole("button", { name: "Wróć do mapy" }));
    await view.findByRole("img", { name: "Polska: 9" });
    expect(view.calls).toHaveLength(2);
  });
});

describe("Dane regionów", () => {
  it("wspólna walidacja bloku i widgetu odrzuca błędne wartości i spoza palety", () => {
    const divisionData = JSON.stringify({
      "POL-3148": { value: 0, color: 3 },
      "POL-3151": { value: -8, color: 99 },
      "POL-12": { value: "1" },
      invalid: { value: 1 },
    });
    for (const result of [
      widgetMapConfig({ divisionData }, "pl"),
      parseDataMapConfig({ divisionData }),
    ]) {
      expect(result.divisionData).toEqual({
        "POL-3148": { value: 0, color: 3 },
        "POL-3151": { value: -8 },
      });
    }
    expect(parseDataMapConfig({ divisionData: "{" }).divisionData).toEqual({});
  });
  it("oddziela wyniki regionów od krajów i zachowuje kolor, zero i brak danych", async () => {
    const view = setup({
      data: "PL;9999",
      focusCountries: "PL,DE",
      divisionData: JSON.stringify({
        "POL-3148": { value: 12.5, color: 3 },
        "POL-3151": { value: 0 },
      }),
    });
    const maz = await view.findByRole("img", { name: /^Mazowieckie/ });
    expect(maz.getAttribute("style")).toContain("--chart-3");
    expect(view.container.querySelectorAll("[data-division][data-nodata]")).toHaveLength(30);
    fireEvent.focus(maz);
    expect(view.container.querySelector(".neh-tooltip")?.textContent).toContain(
      "Polska · Dane regionalne",
    );
    expect(view.container.querySelector(".neh-tooltip dd")?.textContent).toBe("12,5");
    fireEvent.click(view.getByRole("button", { name: "brak danych" }));
    expect(maz.getAttribute("opacity")).toBe("0.16");
    fireEvent.click(view.getByRole("button", { name: "Pokaż wszystko" }));
    expect(maz.hasAttribute("opacity")).toBe(false);
    fireEvent.click(view.getByRole("button", { name: "Pokaż dane" }));
    expect(view.container.querySelector("table")?.textContent).toContain("Lubelskie · Polska0");
    expect(view.container.querySelector("table")?.textContent).not.toContain("9999");
  });
  it("klasy i próg wartości wyróżniają wybrane kraje, zachowując pozostałe na mapie", async () => {
    const view = setup({ data: "PL;1\nDE;4\nNG;10", classes: "3" });
    const ng = await view.findByRole("img", { name: "Nigeria: 10" });
    fireEvent.click(view.container.querySelector("[data-map-class='0'] button")!);
    expect(ng.getAttribute("opacity")).toBe("0.16");
    view.change({ classes: "0" });
    fireEvent.click(view.getByRole("button", { name: "Filtruj" }));
    fireEvent.change(view.getByRole("slider"), { target: { value: "2" } });
    expect(ng.hasAttribute("opacity")).toBe(false);
    expect(view.getByRole("img", { name: "Polska: 1" }).getAttribute("opacity")).toBe("0.16");
  });
});
