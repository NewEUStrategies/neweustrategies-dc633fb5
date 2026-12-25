// BRAMKA: wariant wpisany w szablonie musi istnieć w schemacie widgetu.
//
// Domyślny nagłówek ustawiał newsletterowi wariant `link`, którego widget nie
// znał, więc w wąskim pasku obok logo lądował pełny formularz.
import { describe, expect, it } from "vitest";
import { EVENT_PAGE_TEMPLATES } from "@/lib/events/eventPageTemplates";
import { defaultDocFor } from "../chromeDefaults";
import { buildHomepageDocument } from "../homepageTemplate";
import { STARTER_TEMPLATES } from "../starterTemplates";
import { WIDGETS } from "../registry";
import { WIDGET_SCHEMAS } from "../schemas";
import type { WidgetContent, WidgetType } from "../types";

interface FoundWidget {
  type: WidgetType;
  content: WidgetContent;
}

/** Wszystkie widgety w dowolnie zagnieżdżonej strukturze (dokument, sekcje, lista). */
function collectWidgets(value: unknown, out: FoundWidget[] = []): FoundWidget[] {
  if (Array.isArray(value)) {
    for (const item of value) collectWidgets(item, out);
  } else if (value && typeof value === "object") {
    const node = value as { kind?: unknown; type?: WidgetType; content?: WidgetContent };
    if (node.kind === "widget" && node.type) {
      out.push({ type: node.type, content: node.content ?? {} });
    }
    for (const child of Object.values(value)) collectWidgets(child, out);
  }
  return out;
}

function unknownVariants(widgets: readonly FoundWidget[]): string[] {
  return widgets.flatMap(({ type, content }) => {
    const field = WIDGET_SCHEMAS[type]?.find((f) => f.key === "variant");
    const { variant } = content;
    if (!field?.options || typeof variant !== "string" || variant === "") return [];
    return field.options.some((option) => option.value === variant) ? [] : [`${type}: ${variant}`];
  });
}

describe("warianty widgetów w szablonach", () => {
  it.each<[string, () => unknown]>([
    ["domyślny nagłówek", () => defaultDocFor("header")],
    ["domyślna stopka", () => defaultDocFor("footer")],
    ["strona główna", buildHomepageDocument],
    ["szablony startowe", () => STARTER_TEMPLATES.map((template) => template.build())],
    ["podstrony wydarzenia", () => EVENT_PAGE_TEMPLATES.map((template) => template.build())],
  ])("%s: tylko warianty ze schematu", (_name, build) => {
    const widgets = collectWidgets(build());
    expect(widgets.length).toBeGreaterThan(0);
    expect(unknownVariants(widgets)).toEqual([]);
  });

  it("ustawienia nowego widgetu używają tylko wariantów ze schematu", () => {
    expect(
      unknownVariants(WIDGETS.map(({ type, defaults }) => ({ type, content: defaults() }))),
    ).toEqual([]);
  });
});
