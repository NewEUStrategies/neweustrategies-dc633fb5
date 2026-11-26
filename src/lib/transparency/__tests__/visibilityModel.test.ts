import { describe, expect, it } from "vitest";
import {
  ALL_SECTIONS_PRIVATE,
  TRANSPARENCY_SECTION_PATHS,
  isPathPubliclyVisible,
  resolveTransparencyVisibility,
  resolveTransparencyVisibilityValue,
  transparencySectionForPath,
} from "../visibilityModel";
import { CODE_ROUTE_PATHS } from "@/lib/routing/codeRoutes";

describe("resolveTransparencyVisibility", () => {
  it("brak mapy, brak klucza i zły kształt = wszystkie sekcje prywatne", () => {
    expect(resolveTransparencyVisibility(undefined)).toEqual(ALL_SECTIONS_PRIVATE);
    expect(resolveTransparencyVisibility({})).toEqual(ALL_SECTIONS_PRIVATE);
    expect(resolveTransparencyVisibilityValue(["funding"])).toEqual(ALL_SECTIONS_PRIVATE);
    expect(resolveTransparencyVisibilityValue("funding")).toEqual(ALL_SECTIONS_PRIVATE);
  });

  it("publiczna jest WYŁĄCZNIE wartość boolean true - ta sama reguła co funkcja SQL", () => {
    const visibility = resolveTransparencyVisibility({
      transparency_visibility: {
        funding: true,
        annual_reports: "true",
        corrections_policy: 1,
        publishing_principles: null,
      },
    });
    expect(visibility).toEqual({
      funding: true,
      annual_reports: false,
      corrections_policy: false,
      publishing_principles: false,
    });
  });
});

describe("ścieżki sekcji", () => {
  it("każda sekcja ma trasę kodową, a ścieżka rozpoznaje sekcję także z ukośnikiem", () => {
    for (const path of Object.values(TRANSPARENCY_SECTION_PATHS)) {
      expect(CODE_ROUTE_PATHS.has(path), path).toBe(true);
    }
    expect(transparencySectionForPath("/finansowanie/")).toBe("funding");
    expect(transparencySectionForPath("/statut")).toBeNull();
  });

  it("strony spoza sekcji są zawsze widoczne, sekcje - tylko upublicznione", () => {
    expect(isPathPubliclyVisible("/statut", ALL_SECTIONS_PRIVATE)).toBe(true);
    expect(isPathPubliclyVisible("/raport-roczny", ALL_SECTIONS_PRIVATE)).toBe(false);
    expect(
      isPathPubliclyVisible("/raport-roczny", { ...ALL_SECTIONS_PRIVATE, annual_reports: true }),
    ).toBe(true);
  });
});
