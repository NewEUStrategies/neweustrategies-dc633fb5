// Globalne ustawienia spisu treści (Table of Contents) i schemat nadpisania per wpis/strona.
// Zapisywane w site_settings pod kluczem `toc_defaults`.
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { adminToast } from "@/lib/adminToasts";
import { toJson } from "@/lib/builder/types";
import { useSiteSetting } from "@/lib/useSiteSetting";
import type { Block, BlocksDoc, LocalizedBlocks } from "@/lib/blocks/types";
import { resolveBlockAnchors } from "@/lib/blocks/anchors";
import { blocksInOrder, visibleBlocks } from "@/lib/blocks/nested";
import { inlineHtmlToText, looksLikeInlineHtml } from "@/lib/blocks/inlineHtml";

import { slugifyAnchor } from "@/lib/content/anchorSlug";

export const TOC_LAYOUTS = ["boxed", "inline", "sticky-sidebar"] as const;
export type TocLayout = (typeof TOC_LAYOUTS)[number];

/**
 * Trzy warianty kolumnowego układu spisu treści (parytet z Foxiz):
 * - `col-1`     - jedna kolumna, pełna szerokość (domyślnie)
 * - `col-2`     - dwie kolumny, pełna szerokość (długie ToC dzielone na pół)
 * - `half`      - jedna kolumna, połowa szerokości bloku treści
 */
export const TOC_COLUMNS = ["col-1", "col-2", "half"] as const;
export type TocColumns = (typeof TOC_COLUMNS)[number];

const COLOR = z.string().min(1);

export const TocDefaultsSchema = z
  .object({
    enabled: z.boolean().default(true),
    layout: z.enum(TOC_LAYOUTS).default("boxed"),
    columns: z.enum(TOC_COLUMNS).default("col-1"),
    /** Po którym akapicie treści wstawić ToC. 0 = na górze, -1 = ukryj w treści (tylko sidebar). */
    position: z.number().int().min(-1).max(20).default(3),
    /** Czy pokazywać ToC bezpośrednio w treści (pod przyciskiem odsłuchu, nad ContentRenderer).
     *  Domyślnie `false` — ToC jest widoczny tylko w prawym sidebarze. */
    showInBody: z.boolean().default(false),
    minHeadings: z.number().int().min(1).max(20).default(3),
    /** Minimalny poziom pobieranych nagłówków (1 = H1, 2 = H2, ...). */
    minLevel: z.number().int().min(1).max(6).default(2),
    /** Maksymalny poziom pobieranych nagłówków. */
    maxLevel: z.number().int().min(1).max(6).default(3),
    sticky: z.boolean().default(false),
    ordered: z.boolean().default(false),
    titlePl: z.string().default("Spis treści"),
    titleEn: z.string().default("Table of contents"),
    colors: z
      .object({
        bg: COLOR.default("#f8fafc"),
        bgDark: COLOR.default("#1e293b"),
        accent: COLOR.default("#FA9346"),
        border: COLOR.default("#e2e8f0"),
        borderDark: COLOR.default("#334155"),
        text: COLOR.default("#0f172a"),
        textDark: COLOR.default("#e2e8f0"),
      })
      .prefault({}),
  })
  .prefault({});

export type TocDefaults = z.infer<typeof TocDefaultsSchema>;
export const TOC_DEFAULTS: TocDefaults = TocDefaultsSchema.parse({});
export const TOC_SETTING_KEY = "toc_defaults";

/**
 * Nadpisanie per wpis/strona. `null` = użyj globalnych.
 *
 * TYP, NIE SCHEMAT ZOD: dawny `TocOverrideSchema` nie miał ani jednego
 * wywołania (służył tylko za źródło `z.infer`), a bundler zostawiał jego
 * budowę w chunku ustawień klienta jako gołe wywołanie. Alias niżej jest
 * dokładnie tym, co dawało `z.infer` (pola częściowe i nullowalne, całość
 * nullowalna).
 */
export type TocOverride = {
  enabled?: boolean | null;
  layout?: TocLayout | null;
  columns?: TocColumns | null;
  position?: number | null;
  showInBody?: boolean | null;
  sticky?: boolean | null;
} | null;

/** Scala globalne z per-wpis override. */
export function mergeTocSettings(
  defaults: TocDefaults,
  override: TocOverride | null | undefined,
): TocDefaults {
  if (!override) return defaults;
  return {
    ...defaults,
    enabled: override.enabled ?? defaults.enabled,
    layout: override.layout ?? defaults.layout,
    columns: override.columns ?? defaults.columns,
    position: override.position ?? defaults.position,
    showInBody: override.showInBody ?? defaults.showInBody,
    sticky: override.sticky ?? defaults.sticky,
  };
}

// ---------- Heading extraction ----------

export interface HeadingItem {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
  anchor: string;
}

export interface HeadingCounts {
  h1: number;
  h2: number;
  h3: number;
  h4: number;
  h5: number;
  h6: number;
  total: number;
}

/**
 * Kotwica nagłówka. Deleguje do JEDNEGO kanonicznego slugifikatora
 * (lib/content/anchorSlug); wcześniej ten moduł miał własny pipeline BEZ
 * transliteracji liter atomowych, więc spis treści linkował do `#…-ma-ych-…`,
 * gdy silnik richtext wyemitował `#…-malych-…`.
 */
export const slugifyHeading = slugifyAnchor;

/**
 * Wyciąga nagłówki H1-H6 z dokumentu blockowego: widoczne, także z kolumn i grup,
 * bez tych, przy których redaktor wyłączył „Pokaż w spisie treści".
 *
 * Kotwice pochodzą z JEDNEJ derywacji dokumentu (lib/blocks/anchors), tej samej,
 * z której korzysta renderer nagłówków - dzięki temu `href="#…"` w spisie treści
 * i `id` w wyrenderowanym `<h2>` są identyczne również wtedy, gdy dokument
 * zawiera dwa nagłówki o tej samej treści (deduplikacja `-2`, `-3`).
 */
export function extractHeadingsFromBlocks(doc: BlocksDoc | null | undefined): HeadingItem[] {
  return extractHeadingsFromBlockList(doc?.blocks);
}

/**
 * Wariant przyjmujący płaską listę bloków. Pozwala wywołującemu podać STABILNĄ
 * referencję (`allBlocks` renderera) - derywacja kotwic jest po niej cache'owana,
 * więc spis treści nie przelicza mapy przy każdym renderze.
 */
export function extractHeadingsFromBlockList(
  blocks: readonly Block[] | null | undefined,
): HeadingItem[] {
  if (!blocks?.length) return [];
  const anchors = resolveBlockAnchors(blocks);
  const items: HeadingItem[] = [];
  for (const b of blocksInOrder(visibleBlocks(blocks))) {
    if (b.type !== "heading" || b.data.inToc === false) continue;
    const rawLevel = Number(b.data.level ?? 2);
    const level = Math.min(6, Math.max(1, rawLevel)) as HeadingItem["level"];
    const raw = String(b.data.text ?? "");
    const text = (looksLikeInlineHtml(raw) ? inlineHtmlToText(raw) : raw).trim();

    if (!text) continue;
    const anchor = anchors.get(b.id)?.id ?? slugifyHeading(text);
    items.push({ level, text, anchor });
  }
  return items;
}

export function countHeadings(items: HeadingItem[]): HeadingCounts {
  const c: HeadingCounts = { h1: 0, h2: 0, h3: 0, h4: 0, h5: 0, h6: 0, total: 0 };
  for (const h of items) {
    c[`h${h.level}` as `h${1 | 2 | 3 | 4 | 5 | 6}`] += 1;
    c.total += 1;
  }
  return c;
}

/** Skrót używany w metaboxach: liczy H1/H2/H3 dla obu języków wpisu. */
export function countPostHeadings(localized: LocalizedBlocks | null | undefined): {
  pl: HeadingCounts;
  en: HeadingCounts;
} {
  return {
    pl: countHeadings(extractHeadingsFromBlocks(localized?.pl)),
    en: countHeadings(extractHeadingsFromBlocks(localized?.en)),
  };
}

export function useTocDefaults(): TocDefaults {
  const raw = useSiteSetting<TocDefaults>(TOC_SETTING_KEY, TOC_DEFAULTS);
  const parsed = TocDefaultsSchema.safeParse(raw);
  return parsed.success ? parsed.data : TOC_DEFAULTS;
}

export function useSaveTocDefaults() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (next: TocDefaults) => {
      const { error } = await supabase
        .from("site_settings")
        .upsert({ key: TOC_SETTING_KEY, value: toJson(next) }, { onConflict: "tenant_id,key" });
      if (error) throw error;
      return next;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site_settings_public", "all"] });
      // Komunikat ze WSPÓLNEGO słownika toastów panelu. Wcześniej stały tu
      // polskie napisy wpisane wprost w kod, więc administrator z interfejsem
      // po angielsku dostawał po zapisie zdanie po polsku - i żadna bramka tego
      // nie widziała, bo tekst jednojęzyczny to nie rozgałęzienie po języku.
      toast.success(adminToast.settingsSaved());
    },
    onError: (e: Error) => toast.error(e.message || adminToast.error()),
  });
}
