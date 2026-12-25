// „Kolor akcentu” widgetów z wydarzeniami barwił tła, a napisy i tekst na
// pełnym akcencie zostawały w kolorach marki.
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/a11y/contrast";
import { eventAccentStyle } from "@/lib/builder/eventAccent";

const vars = (value: unknown, mode: "light" | "dark" = "light") =>
  eventAccentStyle(value, mode) as Record<string, string> | undefined;

describe("eventAccentStyle", () => {
  it("bez koloru albo z zapisem spoza dozwolonych zostaje wygląd motywu", () => {
    for (const value of [undefined, "", "  ", 7, "red; background:url(x)"])
      expect(vars(value)).toBeUndefined();
  });

  it("akcent barwi tła i napisy, a tekst na nim zostaje czytelny", () => {
    for (const accent of ["#14213d", "#ffe08a", "#c02040", "#fa9346"]) {
      const style = vars(accent)!;
      expect(style["--speakers-accent"]).toBe(accent);
      expect(style["--brand-ink"]).toBe(accent);
      expect(contrastRatio(style["--brand-foreground"]!, accent)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("w ciemnym trybie zbyt ciemny akcent jaśnieje tylko w napisach", () => {
    const dark = vars("#14213d", "dark")!;
    expect(dark["--speakers-accent"]).toBe("#14213d");
    expect(dark["--brand-ink"]).toContain("white");
    expect(vars("#ffe08a", "dark")!["--brand-ink"]).toBe("#ffe08a");
  });

  it("koloru, którego nie da się policzyć, nie zgaduje", () => {
    expect(vars("var(--marka)")).toEqual({
      "--speakers-accent": "var(--marka)",
      "--brand-ink": "var(--marka)",
    });
  });
});
