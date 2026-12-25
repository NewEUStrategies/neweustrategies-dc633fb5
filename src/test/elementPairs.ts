// Ten sam element w obu edytorach: blok CMS Gutenberg i widget CMS Elementor.
// Wspólne dla bramek, które porównują bibliotekę i panel opcji obu silników.
import { IMPLEMENTED_BLOCKS } from "@/lib/blocks/registry";
import type { BlockType } from "@/lib/blocks/types";
import { WIDGETS } from "@/lib/builder/registry";
import type { WidgetType } from "@/lib/builder/types";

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

export const ELEMENT_PAIRS: readonly [BlockType, WidgetType][] = [
  ...IMPLEMENTED_BLOCKS.flatMap((type): [BlockType, WidgetType][] =>
    isWidget(type) ? [[type, type]] : [],
  ),
  ...RENAMED,
];
