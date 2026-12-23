// JEDNO MENU WIDGETÓW: ten sam element ma w „CMS Elementor” i „CMS Gutenberg”
// tę samą nazwę, kategorię i ikonę. Rejestry silników są osobne, więc bez tej
// bramki rozjeżdżają się przy pierwszej zmianie w jednym z nich.
import { describe, expect, it } from "vitest";
import { BLOCK_SPECS, IMPLEMENTED_BLOCKS } from "@/lib/blocks/registry";
import type { BlockType } from "@/lib/blocks/types";
import { BUILDER_LABELS_EN } from "@/lib/builder/labelsEn";
import { WIDGETS, WIDGET_MAP } from "@/lib/builder/registry";
import type { WidgetType } from "@/lib/builder/types";
import { ELEMENT_CATEGORIES } from "@/lib/content-model/elementCategories";
import { blocksCoreEn, blocksCorePl } from "@/lib/i18n-admin-blocks";
import { editorPanelEn, editorPanelPl } from "@/lib/i18n-editor-panel";

const WIDGET_TYPES = new Set<string>(WIDGETS.map((widget) => widget.type));
const isWidget = (type: string): type is WidgetType => WIDGET_TYPES.has(type);

/** Ten sam element pod innym typem w każdym z silników. */
const RENAMED: readonly [BlockType, WidgetType][] = [
  ["separator", "divider"],
  ["search", "search-form"],
  ["tag-cloud", "tags"],
  ["categories-list", "categories"],
  ["post-featured-image", "post-cover"],
  ["breadcrumbs", "post-breadcrumbs"],
  ["author-bio", "post-author-card"],
  ["post-stats", "post-meta"],
  ["countdown", "event-countdown"],
  ["pricing-table", "pricing"],
  ["cta-section", "cta"],
  ["team-grid", "team-member-grid"],
];

/** Mapy różnych dostawców: OpenStreetMap w bloku, Google w widgecie. */
const DIFFERENT_NAMES = new Set<string>(["map"]);

const PAIRS: readonly [BlockType, WidgetType][] = [
  ...IMPLEMENTED_BLOCKS.flatMap((type): [BlockType, WidgetType][] =>
    isWidget(type) ? [[type, type]] : [],
  ),
  ...RENAMED,
];

const names = {
  pl: blocksCorePl.blocks.types as Record<string, string>,
  en: blocksCoreEn.blocks.types as Record<string, string>,
};

const aboutPl: Record<string, string> = editorPanelPl.editorPanel.about;
const aboutEn: Record<string, string> = editorPanelEn.editorPanel.about;

const iconName = (icon: { displayName?: string }) => icon.displayName;

describe("ten sam element w obu bibliotekach", () => {
  it.each(PAIRS)("%s i %s mają tę samą ikonę, kategorię, nazwę i opis", (block, widget) => {
    const spec = BLOCK_SPECS[block];
    const def = WIDGET_MAP[widget];
    expect({ icon: iconName(def.icon), category: def.category }).toEqual({
      icon: iconName(spec.icon),
      category: spec.category,
    });
    for (const about of [aboutPl, aboutEn]) expect(about[widget]).toBe(about[block]);
    if (DIFFERENT_NAMES.has(block)) return;
    expect(def.label).toBe(names.pl[block]);
    expect(BUILDER_LABELS_EN[def.label] ?? def.label).toBe(names.en[block]);
  });
});

/** Napisy, pod którymi w jednej bibliotece stoi więcej niż jeden element. */
function repeated(entries: readonly (readonly [string, string | undefined])[]) {
  const owners = new Map<string, string[]>();
  for (const [owner, value] of entries) {
    if (value) owners.set(value, [...(owners.get(value) ?? []), owner]);
  }
  return [...owners].filter(([, list]) => list.length > 1);
}

const TILES = WIDGETS.filter((widget) => !widget.hiddenInPalette);

describe("kafelki jednej biblioteki", () => {
  it("nie powtarzają ikony - inaczej nie da się ich odróżnić bez czytania", () => {
    expect(repeated(TILES.map((w) => [w.type, iconName(w.icon)]))).toEqual([]);
    expect(
      repeated(IMPLEMENTED_BLOCKS.map((type) => [type, iconName(BLOCK_SPECS[type].icon)])),
    ).toEqual([]);
  });

  it("nie powtarzają nazwy w żadnym języku", () => {
    expect(repeated(TILES.map((w) => [w.type, w.label]))).toEqual([]);
    expect(repeated(TILES.map((w) => [w.type, BUILDER_LABELS_EN[w.label] ?? w.label]))).toEqual([]);
    for (const lang of ["pl", "en"] as const) {
      expect(repeated(IMPLEMENTED_BLOCKS.map((type) => [type, names[lang][type]]))).toEqual([]);
    }
  });

  it("mają opis w obu językach, a opisów bez elementu nie ma", () => {
    const described = Object.keys(aboutPl).sort();
    const types = new Set<string>([...TILES.map((w) => w.type), ...IMPLEMENTED_BLOCKS]);
    expect(described).toEqual([...types].sort());
    expect(Object.keys(aboutEn).sort()).toEqual(described);
    expect(described.filter((type) => aboutEn[type] === aboutPl[type])).toEqual([]);
  });

  it("leżą w kategoriach, które panel umie nazwać", () => {
    for (const category of ELEMENT_CATEGORIES) {
      expect(editorPanelPl.editorPanel.categories[category]).toBeTruthy();
      expect(editorPanelEn.editorPanel.categories[category]).toBeTruthy();
    }
    expect(TILES.map((w) => w.category).filter((c) => !ELEMENT_CATEGORIES.includes(c))).toEqual([]);
  });
});
