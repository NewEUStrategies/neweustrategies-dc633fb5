import { describe, expect, it } from "vitest";
import { CODE_ROUTE_PATHS } from "@/lib/routing/codeRoutes";
import { TRANSPARENCY_NAV_ENTRIES, resolveTransparencyNav } from "../nav";
import { ALL_SECTIONS_PRIVATE } from "../visibilityModel";

describe("resolveTransparencyNav", () => {
  it("oznacza aktywną pozycję po adresie i zostawia adresy PL bez prefiksu", () => {
    const nav = resolveTransparencyNav("/rada-programowa/");
    expect(nav.lang).toBe("pl");
    expect(nav.items.filter((i) => i.active).map((i) => i.href)).toEqual(["/rada-programowa"]);
    expect(nav.items.every((i) => !i.href.startsWith("/en"))).toBe(true);
  });

  it("domyślnie pomija sekcje prywatne - czytelnik nie dostaje linku do 404", () => {
    const hrefs = resolveTransparencyNav("/przejrzystosc").items.map((i) => i.href);
    expect(hrefs).toEqual(["/przejrzystosc", "/rada-programowa", "/przejrzystosc-ai", "/statut"]);
  });

  it("pod /en prowadzi do angielskich wersji wszystkich upublicznionych stron", () => {
    const nav = resolveTransparencyNav("/en/raport-roczny", {
      ...ALL_SECTIONS_PRIVATE,
      annual_reports: true,
    });
    expect(nav.lang).toBe("en");
    expect(nav.label).toBe("Institutional transparency");
    expect(nav.items.every((i) => i.href.startsWith("/en/"))).toBe(true);
    expect(nav.items.find((i) => i.active)?.label).toBe("Annual reports");
  });

  it("każda pozycja nawigacji jest trasą kodową - moduł nie linkuje adresów 404", () => {
    for (const entry of TRANSPARENCY_NAV_ENTRIES) {
      expect(CODE_ROUTE_PATHS.has(entry.path), entry.path).toBe(true);
    }
  });
});
