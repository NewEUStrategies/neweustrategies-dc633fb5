// Rejestr wariantów bloków - używany przez toolbar Gutenberg-style
// nad aktywnym blokiem (SortableBlockItem). Pozwala szybko przełączyć
// wariant (np. "card" ↔ "split") bez otwierania panelu ustawień.
import type { ChartKind } from "@/lib/charts/types";
import type { BlockFormText } from "@/lib/i18n-block-forms";

export interface BlockVariantOption {
  key: string;
  /** Klucz słownika z nazwą. */
  label: string;
}

/**
 * Nazwy rodzajów wykresu - lista na pasku nad blokiem i w panelu opcji. Rodzaj
 * dopisany do `CHART_KINDS` bez nazwy tutaj nie skompiluje się.
 */
export const CHART_KIND_LABELS: Record<ChartKind, BlockFormText> = {
  bar: "chartColumn",
  "bar-horizontal": "chartBar",
  line: "chartLine",
  area: "chartArea",
  pie: "chartPie",
  donut: "chartDonut",
  waterfall: "chartWaterfall",
  histogram: "chartHistogram",
  boxplot: "chartBoxplot",
  beeswarm: "chartBeeswarm",
  scatter: "chartScatter",
  heatmap: "chartHeatmap",
  tornado: "chartTornado",
  fan: "chartFan",
  "index-base": "chartIndexBase",
  "percent-stacked": "chartPercentStacked",
  "small-multiples": "chartSmallMultiples",
};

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
  // Pasek zapisuje `variant`, który dla znanego rodzaju ma pierwszeństwo nad
  // `kind` (`chartKindOf`).
  chart: Object.entries(CHART_KIND_LABELS).map(([key, label]) => ({
    key,
    label: `blockForm.${label}`,
  })),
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
