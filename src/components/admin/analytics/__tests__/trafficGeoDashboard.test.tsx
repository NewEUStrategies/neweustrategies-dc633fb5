// Ruch własny i niezależne warstwy mapy w warsztacie BI.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { DashboardPeriodId } from "@/lib/admin/dashboard/period";

interface QueryState {
  isPending: boolean;
  isError: boolean;
  data: { available: boolean; report: { countries: unknown[] } } | undefined;
  refetch: () => Promise<unknown>;
}

const h = vi.hoisted(() => ({
  periods: [] as string[],
  ranges: new Map<string, unknown>(),
  trafficRanges: [] as unknown[],
  crmRanges: [] as unknown[],
  traffic: null as unknown as QueryState,
  crm: null as unknown as QueryState,
  trafficPanel: [] as { report: unknown; range: unknown }[],
  fixedT: null as null | ((key: string) => string),
  // Wartownicy zamiast prawdziwych 420/420: różne od siebie i od wartości
  // produkcyjnej, więc przechodzą tylko przez import wspólnej stałej.
  reserve: { traffic: 401, geo: 402 },
}));

// Prawdziwy słownik przez `realT` - wzorem `adminDashboard.test.tsx`. Fabryka
// NIE importuje `@/test/i18nReal` sama: ten sięga po `@/lib/i18n`, a ten po
// atrapowany właśnie `react-i18next`, i rozwiązywanie modułów staje bez
// komunikatu. `t` dojeżdża więc przez `h` po imporcie z góry pliku.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: h.fixedT, i18n: { language: "pl" }, ready: true }),
  initReactI18next: { type: "3rdParty" as const, init: () => {} },
}));

vi.mock("@/components/admin/dashboard/useDashboardData", () => ({
  // Jedno okno na okres, o STAŁEJ tożsamości - asercja „panel dostał to samo
  // okno, co odczyt" porównuje referencje, nie kształt.
  useDashboardRange: (period: string) => {
    h.periods.push(period);
    if (!h.ranges.has(period)) h.ranges.set(period, { period, marker: `okno-${period}` });
    return h.ranges.get(period);
  },
  useTrafficQuery: (range: unknown) => {
    h.trafficRanges.push(range);
    return h.traffic;
  },
  useCrmQuery: (range: unknown) => {
    h.crmRanges.push(range);
    return h.crm;
  },
}));

vi.mock("@/components/admin/dashboard/sectionReserve", () => ({
  SECTION_RESERVE_PX: h.reserve,
}));

vi.mock("@/components/admin/dashboard/TrafficPanel", () => ({
  TrafficPanel: (props: { report: unknown; range: unknown }) => {
    h.trafficPanel.push(props);
    return <div data-testid="traffic-panel" />;
  },
}));
vi.mock("@/components/charts/ChoroplethMap", () => ({
  ChoroplethMap: () => <div data-testid="geo-map" />,
}));

import { realT } from "@/test/i18nReal";
import { TrafficGeoDashboard } from "../TrafficGeoDashboard";

// Nazwa kraju wystepuje tez w liscie wyboru kraju mapy - asercje dotycza wiersza rankingu.
const ROW_ONLY = { ignore: "option, script, style" } as const;

h.fixedT = realT("pl");

const TRAFFIC_COUNTRIES = [{ code: "PL", sessions: 12, pageViews: 30 }];
const CRM_COUNTRIES = [{ code: "DE", leads: 4 }];
const TRAFFIC_REPORT = { countries: TRAFFIC_COUNTRIES, marker: "raport-ruchu" };

function pending(): QueryState {
  return { isPending: true, isError: false, data: undefined, refetch: vi.fn() };
}
function failed(): QueryState {
  return { isPending: false, isError: true, data: undefined, refetch: vi.fn() };
}
function answered(report: { countries: unknown[] }, available = true): QueryState {
  return { isPending: false, isError: false, data: { available, report }, refetch: vi.fn() };
}

/** Sekcja po tytule `<h2>` - tak, jak czyta ją administrator. */
function section(title: string): HTMLElement {
  const node = screen.getByRole("heading", { level: 2, name: title }).closest("section");
  if (!(node instanceof HTMLElement)) throw new Error(`Brak sekcji "${title}"`);
  return node;
}
const geoSection = () => section("Mapa pochodzenia");

const last = <T,>(list: readonly T[]): T | undefined => list[list.length - 1];

beforeEach(() => {
  h.periods.length = 0;
  h.ranges.clear();
  h.trafficRanges.length = 0;
  h.crmRanges.length = 0;
  h.trafficPanel.length = 0;
  h.traffic = answered(TRAFFIC_REPORT);
  h.crm = answered({ countries: CRM_COUNTRIES });
});

afterEach(cleanup);

describe("TrafficGeoDashboard - okno czasu", () => {
  it("startuje od miesiąca i czyta oba odczyty z TEGO SAMEGO okna", () => {
    render(<TrafficGeoDashboard />);

    expect(h.periods[0]).toBe("month");
    expect(screen.getByRole("button", { name: "Ten miesiąc" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    const month = h.ranges.get("month");
    expect(last(h.trafficRanges)).toBe(month);
    expect(last(h.crmRanges)).toBe(month);
  });

  it("zakładka okresu przestawia okno ruchu, kontaktów i panelu naraz", () => {
    render(<TrafficGeoDashboard />);

    fireEvent.click(screen.getByRole("button", { name: "Rok" }));

    const year = h.ranges.get("year" satisfies DashboardPeriodId);
    expect(last(h.periods)).toBe("year");
    expect(screen.getByRole("button", { name: "Rok" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Ten miesiąc" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(last(h.trafficRanges)).toBe(year);
    expect(last(h.crmRanges)).toBe(year);
    expect(last(h.trafficPanel)?.range).toBe(year);
  });
});

describe("TrafficGeoDashboard - sekcja ruchu", () => {
  it("rezerwuje miejsce do czasu odczytu i przekazuje raport z właściwym zakresem", () => {
    h.traffic = pending();
    const { rerender } = render(<TrafficGeoDashboard />);
    const traffic = within(section("Ruch na stronie"));
    expect(traffic.getByRole("status").style.minHeight).toBe(`${h.reserve.traffic}px`);
    expect(traffic.queryByTestId("traffic-panel")).toBeNull();

    h.traffic = answered(TRAFFIC_REPORT);
    rerender(<TrafficGeoDashboard />);
    expect(traffic.getByTestId("traffic-panel")).toBeTruthy();
    expect(last(h.trafficPanel)?.report).toBe(TRAFFIC_REPORT);
    expect(last(h.trafficPanel)?.range).toBe(h.ranges.get("month"));
  });
});

describe("TrafficGeoDashboard - niezależne warstwy mapy", () => {
  it("ruch jest widoczny, kiedy odczyt kontaktów jeszcze trwa", () => {
    h.crm = pending();
    render(<TrafficGeoDashboard />);

    const geo = within(geoSection());
    expect(geo.getByText("Polska", ROW_ONLY)).toBeTruthy();
    fireEvent.click(geo.getByRole("button", { name: "Kontakty CRM" }));
    expect(geo.getByRole("status").textContent).toContain("Wczytywanie...");
    expect(geo.getByRole("status").style.minHeight).toBe(`${h.reserve.geo}px`);
    fireEvent.click(geo.getByRole("button", { name: "Ruch" }));
    expect(geo.getByText("Polska", ROW_ONLY)).toBeTruthy();
  });

  it.each(["Ruch", "Kontakty CRM"] as const)(
    "awaria warstwy %s pozwala ponowić tylko jej zapytanie i obejrzeć drugą warstwę",
    (layer) => {
      const broken = failed();
      if (layer === "Ruch") h.traffic = broken;
      else h.crm = broken;

      render(<TrafficGeoDashboard />);
      const geo = within(geoSection());
      expect(geo.getByRole("button", { name: layer })).toHaveAccessibleDescription("Błąd odczytu");
      expect(
        geo.getByRole("button", { name: layer === "Ruch" ? "Kontakty CRM" : "Ruch" }),
      ).toHaveAccessibleDescription("Dane dostępne");
      fireEvent.click(geo.getByRole("button", { name: layer }));
      expect(geo.getByRole("alert").textContent).toContain("Nie udało się wczytać danych.");
      fireEvent.click(geo.getByRole("button", { name: "Spróbuj ponownie" }));
      expect(broken.refetch).toHaveBeenCalledTimes(1);

      const other = layer === "Ruch" ? h.crm : h.traffic;
      expect(other.refetch).not.toHaveBeenCalled();
      fireEvent.click(
        geo.getByRole("button", { name: layer === "Ruch" ? "Kontakty CRM" : "Ruch" }),
      );
      expect(geo.getByText(layer === "Ruch" ? "Niemcy" : "Polska", ROW_ONLY)).toBeTruthy();
      expect(geo.queryByRole("alert")).toBeNull();
    },
  );

  it("po nieudanym odświeżeniu oznacza nadal dostępne dane jako poprzedni odczyt", () => {
    h.traffic = { ...failed(), data: { available: true, report: TRAFFIC_REPORT } };
    render(<TrafficGeoDashboard />);
    const geo = within(geoSection());

    expect(geo.getByRole("alert")).toBeTruthy();
    expect(geo.getByRole("status").textContent).toContain("ostatniego udanego odczytu");
    expect(geo.getByText("Polska", ROW_ONLY)).toBeTruthy();

    fireEvent.click(geo.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(h.traffic.refetch).toHaveBeenCalledTimes(1);
    expect(h.crm.refetch).not.toHaveBeenCalled();
  });

  it("brak źródła i pusty odczyt mają osobne komunikaty", () => {
    h.traffic = answered({ countries: [] });
    h.crm = answered({ countries: [] }, false);
    render(<TrafficGeoDashboard />);

    const geo = within(geoSection());
    expect(geo.getByText("Brak danych geograficznych w tym okresie.")).toBeTruthy();
    fireEvent.click(geo.getByRole("button", { name: "Kontakty CRM" }));
    expect(geo.getByRole("status").textContent).toContain("Źródło jeszcze niedostępne");
    expect(geo.queryByText("Brak danych geograficznych w tym okresie.")).toBeNull();
    expect(geo.queryByRole("alert")).toBeNull();
  });
});
