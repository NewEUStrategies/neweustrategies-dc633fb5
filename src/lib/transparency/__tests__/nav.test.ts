import { describe, expect, it } from "vitest";
import { CODE_ROUTE_PATHS } from "@/lib/routing/codeRoutes";
import { TRANSPARENCY_NAV_ENTRIES, resolveTransparencyNav } from "../nav";

describe("resolveTransparencyNav", () => {
  it("oznacza aktywną pozycję po adresie i zostawia adresy PL bez prefiksu", () => {
    const nav = resolveTransparencyNav("/finansowanie/");
    expect(nav.lang).toBe("pl");
    expect(nav.items.filter((i) => i.active).map((i) => i.href)).toEqual(["/finansowanie"]);
    expect(nav.items.every((i) => !i.href.startsWith("/en"))).toBe(true);
  });

  it("pod /en prowadzi do angielskich wersji wszystkich stron modułu", () => {
    const nav = resolveTransparencyNav("/en/raport-roczny");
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
