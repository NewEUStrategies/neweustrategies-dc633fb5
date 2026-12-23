// Shared types & helpers for widget content editors.
import { toJson } from "@/lib/builder/types";
import type { Json, WidgetNode } from "@/lib/builder/types";

export type Item = Record<string, unknown>;

/** Zmiana treści widgetu na miejscu, w bieżącym dokumencie. */
export type UpdateContent = (mut: (content: WidgetNode["content"]) => void) => void;

/** Wejście edytora treści widgetu. */
export interface EditorProps {
  c: WidgetNode["content"];
  lang: "pl" | "en";
  setContent: (key: string, value: Json) => void;
  /**
   * Zmiana liczona z BIEŻĄCEJ treści widgetu, nie z tej z ostatniego renderu:
   * wysyłka obrazu kończy się też po zamknięciu panelu.
   */
  updateContent?: UpdateContent;
}

export function itemsOf(source: Item, key: string): Item[] {
  const stored = source[key];
  if (!Array.isArray(stored)) return [];
  return (stored as unknown[]).filter(
    (x): x is Item => typeof x === "object" && x !== null && !Array.isArray(x),
  );
}

type ListChange = (items: readonly Item[]) => Item[];

/** Zapis listy widgetu, do podania jako `onChange` wspólnej listy pozycji. */
export function saveItems(
  key: string,
  { setContent, updateContent }: Pick<EditorProps, "setContent" | "updateContent">,
) {
  return (items: readonly Item[], change: ListChange) => {
    if (!updateContent) return setContent(key, toJson(items));
    updateContent((content) => {
      content[key] = toJson(change(itemsOf(content, key)));
    });
  };
}

/** To samo dla listy wewnątrz pozycji (sesje dnia, linki kolumny). */
export function saveNestedItems(key: string, changeItem: (next: (item: Item) => Item) => void) {
  return (_: readonly Item[], change: ListChange) =>
    changeItem((item) => ({ ...item, [key]: change(itemsOf(item, key)) }));
}

/** Tekst pozycji w edytowanym języku; bez tłumaczenia - ten, który jest, jak na stronie. */
export function itemText(item: Item, key: string, lang: "pl" | "en"): string {
  const texts = [item[`${key}_${lang}`], item[`${key}_pl`], item[`${key}_en`], item[key]];
  return texts.find((text): text is string => typeof text === "string" && text !== "") ?? "";
}

/** Identyfikator nowej pozycji; niepowtarzalny także przy szybkim dodawaniu. */
export const newItemId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
