// Rama strony na desktopie (Opcje motywu -> Układ strony).
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_MAX_WIDTH_PX,
  MAX_PAGE_MAX_WIDTH_PX,
  MIN_PAGE_MAX_WIDTH_PX,
  PAGE_FULL_MAX_WIDTH,
  pageCappedMaxWidth,
  pageMaxWidthRootCss,
  resolvePageMaxWidth,
} from "../pageWidth";
import { themeOptionsStyleCss } from "@/components/theme/css/themeOptionsCss";

describe("resolvePageMaxWidth", () => {
  it("bez zapisanego ustawienia daje szerokość domyślną", () => {
    expect(resolvePageMaxWidth(undefined)).toBe(DEFAULT_PAGE_MAX_WIDTH_PX);
    expect(resolvePageMaxWidth(null)).toBe(DEFAULT_PAGE_MAX_WIDTH_PX);
    expect(resolvePageMaxWidth({})).toBe(DEFAULT_PAGE_MAX_WIDTH_PX);
  });

  it("zwraca zapisaną szerokość zaokrągloną do piksela", () => {
    expect(resolvePageMaxWidth({ max_width: 1320 })).toBe(1320);
    expect(resolvePageMaxWidth({ max_width: 1320.6 })).toBe(1321);
  });

  it("przycina wartości spoza zakresu", () => {
    expect(resolvePageMaxWidth({ max_width: 400 })).toBe(MIN_PAGE_MAX_WIDTH_PX);
    expect(resolvePageMaxWidth({ max_width: 9999 })).toBe(MAX_PAGE_MAX_WIDTH_PX);
  });

  it("wartość nieliczbowa z bazy (jsonb) spada na domyślną", () => {
    expect(resolvePageMaxWidth({ max_width: "1200px" as unknown as number })).toBe(
      DEFAULT_PAGE_MAX_WIDTH_PX,
    );
    expect(resolvePageMaxWidth({ max_width: Number.NaN })).toBe(DEFAULT_PAGE_MAX_WIDTH_PX);
    expect(resolvePageMaxWidth({ max_width: 0 })).toBe(DEFAULT_PAGE_MAX_WIDTH_PX);
  });

  it("wyłączony limit daje `null` niezależnie od szerokości", () => {
    expect(resolvePageMaxWidth({ limit_width: false, max_width: 1300 })).toBeNull();
  });
});

describe("pageMaxWidthRootCss", () => {
  it("emituje zmienną wyłącznie dla desktopu", () => {
    expect(pageMaxWidthRootCss({ max_width: 1360 })).toBe(
      "@media (min-width: 1024px) { :root { --nes-page-max-width: 1360px; } }",
    );
  });

  it("nic nie emituje przy wyłączonym limicie", () => {
    expect(pageMaxWidthRootCss({ limit_width: false })).toBe("");
  });
});

describe("wartości `max-width` ram", () => {
  it("rama o własnej szerokości nie przekracza ramy strony, a bez zmiennej jest bez zmian", () => {
    expect(pageCappedMaxWidth(1600)).toBe("min(1600px, var(--nes-page-max-width, 1600px))");
  });

  it("rama „pełna szerokość” bez zmiennej zostaje na 100%", () => {
    expect(PAGE_FULL_MAX_WIDTH).toBe("var(--nes-page-max-width, 100%)");
  });
});

describe("CSS opcji motywu", () => {
  it("zawiera domyślną ramę strony, gdy `page_layout` nie jest zapisane", () => {
    expect(themeOptionsStyleCss({})).toContain(
      `@media (min-width: 1024px) { :root { --nes-page-max-width: ${DEFAULT_PAGE_MAX_WIDTH_PX}px; } }`,
    );
  });

  it("zawiera zapisaną szerokość ramy", () => {
    expect(themeOptionsStyleCss({ page_layout: { max_width: 1280 } })).toContain(
      "--nes-page-max-width: 1280px;",
    );
  });

  it("pomija zmienną przy wyłączonym limicie", () => {
    expect(themeOptionsStyleCss({ page_layout: { limit_width: false } })).not.toContain(
      "--nes-page-max-width",
    );
  });
});
