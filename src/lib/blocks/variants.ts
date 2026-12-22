// Rejestr wariantów bloków - używany przez toolbar Gutenberg-style
// nad aktywnym blokiem (SortableBlockItem). Pozwala szybko przełączyć
// wariant (np. "card" ↔ "split") bez otwierania panelu ustawień.

export interface BlockVariantOption {
  key: string;
  /** Klucz słownika z nazwą. */
  label: string;
}

// Klucz mapy = Block.type. Wartość = lista wariantów zapisywanych do
// block.data.variant. Blok bez wpisu = brak toolbara wariantów.
export const BLOCK_VARIANTS: Record<string, BlockVariantOption[]> = {
  "author-bio": [
    { key: "card", label: "blockForm.card" },
    { key: "split", label: "blockForm.authorSplit" },
    { key: "inline", label: "blockForm.authorInline" },
    { key: "profile", label: "blockForm.authorProfile" },
  ],

  // Cytat: warianty spójne z rendererem `renderQuote` i edytorem `QuoteBlock`.
  quote: [
    { key: "default", label: "blockForm.quoteLine" },
    { key: "plain", label: "blockForm.quoteMark" },
    { key: "card", label: "blockForm.card" },
    { key: "minimal", label: "blockForm.minimal" },
  ],
  // Szybkie przełączanie rodzaju wykresu. Toolbar zapisuje data.variant;
  // parseChartConfig czyta variant z pierwszeństwem nad kind (o ile variant
  // JEST znanym rodzajem), a edytor wykresu utrzymuje oba klucze w zgodzie.
  //
  // LISTA MUSI OBEJMOWAĆ KAŻDY RODZAJ Z `CHART_KINDS`, i nie jest to kwestia
  // wygody. Toolbar zapisuje `variant`, a `variant` ma pierwszeństwo - więc
  // rodzaj, którego na tej liście nie ma, jest z toolbara NIEOSIĄGALNY, a przy
  // okazji nie da się do niego wrócić po jednym kliknięciu w inny wariant.
  // Tak było z mostkiem: siedział w typie i w edytorze bloku, ale nie tutaj,
  // więc toolbar pokazywał sześć wariantów i żaden nie był aktywny.
  // Zgodności pilnuje bramka `src/lib/charts/__tests__/chartKinds.test.ts`.
  chart: [
    { key: "bar", label: "blocks.editors.chart.kinds.bar" },
    { key: "bar-horizontal", label: "blocks.editors.chart.kinds.barHorizontal" },
    { key: "line", label: "blocks.editors.chart.kinds.line" },
    { key: "area", label: "blocks.editors.chart.kinds.area" },
    { key: "pie", label: "blocks.editors.chart.kinds.pie" },
    { key: "donut", label: "blocks.editors.chart.kinds.donut" },
    { key: "waterfall", label: "blocks.editors.chart.kinds.waterfall" },
    { key: "histogram", label: "blocks.editors.chart.kinds.histogram" },
    { key: "boxplot", label: "blocks.editors.chart.kinds.boxplot" },
    { key: "beeswarm", label: "blocks.editors.chart.kinds.beeswarm" },
    { key: "scatter", label: "blocks.editors.chart.kinds.scatter" },
    { key: "heatmap", label: "blocks.editors.chart.kinds.heatmap" },
    { key: "tornado", label: "blocks.editors.chart.kinds.tornado" },
    { key: "fan", label: "blocks.editors.chart.kinds.fan" },
    { key: "index-base", label: "blocks.editors.chart.kinds.indexBase" },
    { key: "percent-stacked", label: "blocks.editors.chart.kinds.percentStacked" },
    { key: "small-multiples", label: "blocks.editors.chart.kinds.smallMultiples" },
  ],
};

export function getBlockVariants(type: string): BlockVariantOption[] | null {
  // Tylko WŁASNE klucze katalogu: `BLOCK_VARIANTS[type]` czytane wprost szło
  // przez łańcuch prototypów i dla `constructor` / `toString` oddawało funkcję,
  // na której `.map` toolbara wywracał render (typ bloku przychodzi z bazy).
  return Object.hasOwn(BLOCK_VARIANTS, type) ? BLOCK_VARIANTS[type] : null;
}

/** Tokeny kolorystyki bloku (block.data.colorPalette) - te same, których
 *  używa publiczny renderer, żeby podgląd 1:1 zgadzał się ze stroną. */
export const BLOCK_PALETTE_KEYS = [
  "neutral",
  "brand",
  "primary",
  "accent",
  "success",
  "warning",
  "danger",
] as const;

export type BlockPaletteKey = (typeof BLOCK_PALETTE_KEYS)[number];

export const BLOCK_PALETTE_VAR: Record<string, string> = {
  neutral: "var(--foreground)",
  brand: "var(--brand, var(--primary))",
  primary: "var(--primary)",
  accent: "var(--accent-foreground, var(--primary))",
  success: "var(--success, #16a34a)",
  warning: "var(--warning, #FA9346)",
  danger: "var(--destructive)",
};

/**
 * Kolor akcentu dla `block.data.colorPalette` - wspólny odczyt edytora,
 * toolbara i renderera publicznego. Tylko WŁASNE klucze katalogu (jak
 * `getBlockVariants`): wartość z bazy typu `constructor` szła przez łańcuch
 * prototypów i wstawiała do stylu tekst funkcji zamiast koloru.
 */
export function blockPaletteVar(palette: string): string {
  return Object.hasOwn(BLOCK_PALETTE_VAR, palette)
    ? BLOCK_PALETTE_VAR[palette]
    : BLOCK_PALETTE_VAR.neutral;
}

/** Typy bloków, których kolorystyka jest edytowana z toolbara widgetu. */
const PALETTE_TYPES = new Set(["quote"]);

export function hasBlockPalette(type: string): boolean {
  return PALETTE_TYPES.has(type);
}
