// Wspólne typy i schematy Zod dla menedżera menu (klient + serwer).
// Trzymane poza `.functions.ts` / `.server.ts`, żeby były bezpiecznie
// importowalne przez builder i admin UI.
import { z } from "zod";

export const MENU_ITEM_VISIBILITIES = ["all", "guest", "auth"] as const;
/** Widoczność pozycji: wszyscy / tylko niezalogowani / tylko zalogowani. */
export type MenuItemVisibility = (typeof MENU_ITEM_VISIBILITIES)[number];

export const MENU_ITEM_TYPES = ["page", "post", "category", "tag", "custom"] as const;
export type MenuItemType = (typeof MENU_ITEM_TYPES)[number];

export const megaColumnLinkSchema = z.object({
  label_pl: z.string().max(200).default(""),
  label_en: z.string().max(200).default(""),
  href: z.string().max(1000).default(""),
  icon: z.string().max(64).default(""),
});
export type MegaColumnLink = z.infer<typeof megaColumnLinkSchema>;

export const megaColumnSchema = z.object({
  title_pl: z.string().max(200).default(""),
  title_en: z.string().max(200).default(""),
  href: z.string().max(1000).default(""),
  links: z.array(megaColumnLinkSchema).max(30).default([]),
});
export type MegaColumn = z.infer<typeof megaColumnSchema>;

/** Sufit napisu nad kartą wyróżnionego wpisu („Wyróżniony wpis"). */
export const MEGA_FEATURED_LABEL_MAX = 40;

export const megaConfigSchema = z.object({
  columns_per_row: z.number().int().min(1).max(6).default(4),
  width: z.enum(["container", "full"]).default("container"),
  columns: z.array(megaColumnSchema).max(12).default([]),
  featured_post_id: z.guid().nullable().default(null),
  // Karta wyróżnionego wpisu: ukrycie i nadpisania prezentacji. Pola są
  // OPCJONALNE i BEZ wartości domyślnych: brak pola znaczy „jak dotąd"
  // (karta widoczna, napis, tytuł i okładka z wpisu), więc konfiguracje
  // zapisane przed tą zmianą czytają się bez różnic, a pozycje bez nadpisań
  // nie dokładają pustych kluczy do menu w stanie odwodnionym SSR
  // (`compactMenuWithItems`). Puste wartości zdejmuje edytor
  // (`updateMegaFeatured`), a widok czyta je przez `megaFeaturedCard`.
  featured_hidden: z.boolean().optional(),
  featured_label_pl: z.string().max(MEGA_FEATURED_LABEL_MAX).optional(),
  featured_label_en: z.string().max(MEGA_FEATURED_LABEL_MAX).optional(),
  featured_title_pl: z.string().max(200).optional(),
  featured_title_en: z.string().max(200).optional(),
  featured_image_url: z.string().max(1000).optional(),
});
export type MegaConfig = z.infer<typeof megaConfigSchema>;

/**
 * Opcjonalne pola karty wyróżnionego wpisu (`megaConfigSchema`). Jedna lista
 * dla edytora (zdejmowanie pustych wartości) i projekcji przesyłki menu
 * (konfiguracja domyślna = żadne z tych pól nie występuje).
 */
export const MEGA_FEATURED_CARD_KEYS = [
  "featured_hidden",
  "featured_label_pl",
  "featured_label_en",
  "featured_title_pl",
  "featured_title_en",
  "featured_image_url",
] as const satisfies readonly (keyof MegaConfig)[];
export type MegaFeaturedCardKey = (typeof MEGA_FEATURED_CARD_KEYS)[number];

export const DEFAULT_MEGA_CONFIG: MegaConfig = {
  columns_per_row: 4,
  width: "container",
  columns: [],
  featured_post_id: null,
};

// SCHEMATY ZAPISU - WYŁĄCZNIE DLA WALIDATORA SERWERA (`menu.functions.ts`).
// Ten moduł jest wspólny z klientem (builder i panel czytają stąd typy oraz
// `parseMegaConfig`), a kompilator Start zdejmuje walidator z bundla
// przeglądarki. Bundler nie umie jednak dowieść, że budowa schematu zod nie ma
// skutków ubocznych, więc po zdjęciu nieużywanej nazwy zostawiał w chunku
// startowym klienta samo wywołanie (~550 bajtów wykonywanych przy każdym
// starcie strony). Stąd zapis `/* @__PURE__ */ (() => ...)()`: wartość, typ
// i moment budowy na serwerze są te same co dotąd, a bundler dostaje jedno
// bezargumentowe wywołanie, które wolno mu usunąć w całości, gdy nikt nie
// czyta wyniku. Sama adnotacja na łańcuchu `z.object({...})` nie wystarcza -
// wywołania w argumentach zostają.
export const menuItemInputSchema = /* @__PURE__ */ (() =>
  z.object({
    // Klientowe `local_id` służy tylko do zbudowania hierarchii po stronie serwera
    // przed insertem (parent_local_id -> nowo wygenerowane UUID).
    local_id: z.string().min(1).max(64),
    parent_local_id: z.string().min(1).max(64).nullable(),
    position: z.number().int().min(0).max(9999),
    item_type: z.enum(MENU_ITEM_TYPES),
    ref_id: z.guid().nullable(),
    label_pl: z.string().trim().min(1).max(200),
    label_en: z.string().trim().max(200).default(""),
    href: z.string().trim().max(1000).default(""),
    target: z.enum(["_self", "_blank"]).default("_self"),
    css_class: z.string().trim().max(200).default(""),
    visibility: z.enum(MENU_ITEM_VISIBILITIES).default("all"),
    icon: z.string().trim().max(64).default(""),
    mega_enabled: z.boolean().default(false),
    mega_config: megaConfigSchema.default(DEFAULT_MEGA_CONFIG),
  }))();
export type MenuItemInput = z.infer<typeof menuItemInputSchema>;

export const saveMenuInputSchema = /* @__PURE__ */ (() =>
  z.object({
    menu_key: z.string().min(1).max(64),
    items: z.array(menuItemInputSchema).max(500),
  }))();
export type SaveMenuInput = z.infer<typeof saveMenuInputSchema>;

export interface MenuItemRow {
  id: string;
  menu_id: string;
  parent_id: string | null;
  position: number;
  item_type: MenuItemType;
  ref_id: string | null;
  label_pl: string;
  label_en: string;
  href: string;
  target: string;
  css_class: string;
  visibility: MenuItemVisibility;
  icon: string;
  mega_enabled: boolean;
  mega_config: MegaConfig;
  /**
   * Martwy link: wskazany wiersz (strona, wpis, kategoria, tag) nie istnieje
   * albo nie jest publiczny, ewentualnie własny link `/category/<slug>`
   * prowadzi do kategorii, której w najemcy nie ma. Pole LICZONE przy odczycie
   * (`refResolution.ts`), nie kolumna: publiczne menu takiej pozycji nie
   * renderuje, panel pokazuje przy niej ostrzeżenie. Brak pola = link żywy.
   */
  ref_broken?: boolean;
}

export interface MenuWithItems {
  id: string;
  key: string;
  name: string;
  items: MenuItemRow[];
}

// Parsowanie luźne - uszkodzony rekord nie może wywalić SSR-a.
export function parseMegaConfig(input: unknown): MegaConfig {
  const parsed = megaConfigSchema.safeParse(input);
  return parsed.success ? parsed.data : DEFAULT_MEGA_CONFIG;
}
