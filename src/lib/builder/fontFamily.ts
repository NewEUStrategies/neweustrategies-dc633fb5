/**
 * Krój WYBRANY w panelu widżetu. Bez wyboru wszystko pisze czcionką serwisu -
 * klasy `font-serif` i `font-mono` też na nią wskazują (`styles.css`), więc
 * wybrany krój musi przyjść stąd, a nie z klasy.
 */
export function resolveFontFamily(font?: string): string | undefined {
  switch (font) {
    case "display":
      return 'var(--font-display, "Red Hat Display", system-ui, sans-serif)';
    case "serif":
      return '"Iowan Old Style", "Palatino Linotype", Georgia, "Times New Roman", serif';
    case "sans":
      return "var(--font-sans, system-ui, -apple-system, sans-serif)";
    case "mono":
      return 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace';
    default:
      return undefined;
  }
}
