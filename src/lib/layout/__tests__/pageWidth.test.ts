// Rama strony na desktopie (Opcje motywu -> Układ strony): skalowana z
// szerokością ekranu, z progiem desktopu i maksimum.
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_MAX_WIDTH_PX,
  DEFAULT_PAGE_WIDTH_PCT,
  MAX_PAGE_MAX_WIDTH_PX,
  MAX_PAGE_WIDTH_PCT,
  MIN_PAGE_MAX_WIDTH_PX,
  MIN_PAGE_WIDTH_PCT,
  PAGE_FRAME_FLOOR_PX,
  PAGE_FULL_MAX_WIDTH,
  pageCappedMaxWidth,
  pageFrameCssValue,
  pageFrameWidthAt,
  pageMaxWidthRootCss,
  resolvePageFrame,
} from "../pageWidth";
import { themeOptionsStyleCss } from "@/components/theme/css/themeOptionsCss";

const DEFAULT_FRAME = {
  pct: DEFAULT_PAGE_WIDTH_PCT,
  maxPx: DEFAULT_PAGE_MAX_WIDTH_PX,
  floorPx: PAGE_FRAME_FLOOR_PX,
};

describe("resolvePageFrame", () => {
  it("bez zapisanego ustawienia daje ramę domyślną (80% ekranu, 1024-2048 px)", () => {
    expect(resolvePageFrame(undefined)).toEqual(DEFAULT_FRAME);
    expect(resolvePageFrame(null)).toEqual(DEFAULT_FRAME);
    expect(resolvePageFrame({})).toEqual(DEFAULT_FRAME);
    expect(DEFAULT_FRAME).toEqual({ pct: 80, maxPx: 2048, floorPx: 1024 });
  });

  it("zwraca zapisane wartości zaokrąglone do liczb całkowitych", () => {
    expect(resolvePageFrame({ width_pct: 85, max_width: 1920 })).toEqual({
      ...DEFAULT_FRAME,
      pct: 85,
      maxPx: 1920,
    });
    expect(resolvePageFrame({ width_pct: 77.6, max_width: 1600.4 })).toMatchObject({
      pct: 78,
      maxPx: 1600,
    });
  });

  it("przycina wartości spoza zakresu", () => {
    expect(resolvePageFrame({ width_pct: 10, max_width: 400 })).toMatchObject({
      pct: MIN_PAGE_WIDTH_PCT,
      maxPx: MIN_PAGE_MAX_WIDTH_PX,
    });
    expect(resolvePageFrame({ width_pct: 140, max_width: 9999 })).toMatchObject({
      pct: MAX_PAGE_WIDTH_PCT,
      maxPx: MAX_PAGE_MAX_WIDTH_PX,
    });
  });

  it("wartość nieliczbowa z bazy (jsonb) spada na domyślną", () => {
    expect(
      resolvePageFrame({
        width_pct: "80%" as unknown as number,
        max_width: "1200px" as unknown as number,
      }),
    ).toEqual(DEFAULT_FRAME);
    expect(resolvePageFrame({ width_pct: Number.NaN, max_width: 0 })).toEqual(DEFAULT_FRAME);
  });

  it("wyłączona rama daje `null` niezależnie od wartości", () => {
    expect(resolvePageFrame({ limit_width: false, width_pct: 70, max_width: 1300 })).toBeNull();
  });

  it("maksimum nigdy nie jest mniejsze od progu desktopu (poprawny `clamp`)", () => {
    expect(MIN_PAGE_MAX_WIDTH_PX).toBeGreaterThanOrEqual(PAGE_FRAME_FLOOR_PX);
  });
});

describe("pageFrameWidthAt - skalowanie na ekranach desktopowych", () => {
  it("domyślna rama to ten sam udział ekranu na każdym monitorze między progami", () => {
    const frame = resolvePageFrame({});
    expect(pageFrameWidthAt(frame, 1280)).toBe(1024);
    expect(pageFrameWidthAt(frame, 1440)).toBe(1152);
    expect(pageFrameWidthAt(frame, 1920)).toBe(1536);
    expect(pageFrameWidthAt(frame, 2560)).toBe(2048);
    for (const screen of [1280, 1440, 1680, 1920, 2560]) {
      expect(pageFrameWidthAt(frame, screen)! / screen).toBeCloseTo(0.8, 2);
    }
  });

  it("najmniejszy desktop zostaje pełny (próg 1024 px), a rama rośnie bez skoku", () => {
    const frame = resolvePageFrame({});
    expect(pageFrameWidthAt(frame, 1024)).toBe(1024);
    expect(pageFrameWidthAt(frame, 1100)).toBe(1024);
    let previous = 0;
    for (let screen = 1024; screen <= 3840; screen += 16) {
      const width = pageFrameWidthAt(frame, screen)!;
      expect(width).toBeGreaterThanOrEqual(previous);
      expect(width).toBeLessThanOrEqual(screen);
      previous = width;
    }
  });

  it("monitor ultraszeroki dostaje maksimum", () => {
    const frame = resolvePageFrame({});
    expect(pageFrameWidthAt(frame, 3440)).toBe(2048);
    expect(pageFrameWidthAt(frame, 3840)).toBe(2048);
  });

  it("telefon, tablet i wyłączona rama nie mają ramy", () => {
    expect(pageFrameWidthAt(resolvePageFrame({}), 1023)).toBeNull();
    expect(pageFrameWidthAt(resolvePageFrame({ limit_width: false }), 1920)).toBeNull();
  });
});

describe("CSS ramy", () => {
  it("wartość ramy to `clamp(próg, procent vw, maksimum)`", () => {
    expect(pageFrameCssValue(DEFAULT_FRAME)).toBe("clamp(1024px, 80vw, 2048px)");
  });

  it("emituje zmienną wyłącznie dla desktopu", () => {
    expect(pageMaxWidthRootCss({ width_pct: 85, max_width: 1920 })).toBe(
      "@media (min-width: 1024px) { :root { --nes-page-max-width: clamp(1024px, 85vw, 1920px); } }",
    );
  });

  it("nic nie emituje przy wyłączonej ramie", () => {
    expect(pageMaxWidthRootCss({ limit_width: false })).toBe("");
  });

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
      "@media (min-width: 1024px) { :root { --nes-page-max-width: clamp(1024px, 80vw, 2048px); } }",
    );
  });

  it("zawiera zapisaną ramę", () => {
    expect(themeOptionsStyleCss({ page_layout: { width_pct: 75, max_width: 1800 } })).toContain(
      "--nes-page-max-width: clamp(1024px, 75vw, 1800px);",
    );
  });

  it("pomija zmienną przy wyłączonej ramie", () => {
    expect(themeOptionsStyleCss({ page_layout: { limit_width: false } })).not.toContain(
      "--nes-page-max-width",
    );
  });
});
