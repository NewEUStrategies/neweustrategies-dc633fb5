// Gdzie ląduje element dodany BEZ wskazania miejsca myszą: kliknięty
// w bibliotece albo wklejony. Jedna reguła dla obu dróg:
//   * za zaznaczonym elementem tego samego rodzaju,
//   * a gdy zaznaczony jest element nadrzędny - na jego końcu,
//   * bez zaznaczenia - na końcu dokumentu, w nowej sekcji.
//
// Dotąd biblioteka brała bez zaznaczenia (a także przy zaznaczonej SEKCJI)
// pierwszą kolumnę dokumentu, więc widget dodany podczas pracy na dole strony
// lądował na jej początku, poza ekranem. Wklejenie widgetu na pustą stronę nie
// robiło nic.
import type { ClipEnvelope } from "./clipboard";
import { nodePath, type NodeRef } from "./nodePath";
import {
  cloneColumn,
  cloneInner,
  cloneSection,
  cloneWidget,
  isColumnVisibleToEditor,
  newColumn,
  newSection,
  type NodeKind,
} from "./operations";
import type { BuilderDocument, ColumnNode, SectionChild, SectionNode, WidgetNode } from "./types";

/** Zaznaczenie w edytorze albo węzeł dokumentu. */
export interface NodeAddress {
  kind: NodeKind | null;
  id: string | null;
}

function insertAfter<T>(list: T[], sibling: T | undefined, node: T): void {
  list.splice(sibling ? list.indexOf(sibling) + 1 : list.length, 0, node);
}

function pushSection(d: BuilderDocument, children: SectionChild[]): void {
  d.sections.push({ ...newSection([]), children });
}

/**
 * Kolumna sekcji na nowy widget: pierwsza PUSTA (świeżo wstawiony układ
 * wypełnia się od lewej), a gdy wszystkie mają treść - ostatnia. Kolumny
 * z regułą dostępu odpadają, bo kanwa może ich nie rysować.
 */
function sectionColumn(section: SectionNode): ColumnNode {
  section.children ??= [];
  const columns = section.children
    .flatMap((child) => (child?.kind === "inner-section" ? (child.columns ?? []) : [child]))
    .filter(isColumnVisibleToEditor);
  const target = columns.find((column) => !column.children?.length) ?? columns[columns.length - 1];
  if (target) return target;
  const created = newColumn();
  const tabs = section.tabs?.enabled ? section.tabs : undefined;
  if (tabs) created.tabId = tabs.defaultTabId ?? tabs.items[0]?.id;
  section.children.push(created);
  return created;
}

function targetColumn(d: BuilderDocument, path: readonly NodeRef[]): ColumnNode {
  const column = path.find((ref) => ref.kind === "column");
  if (column) return column.node;
  const inner = path.find((ref) => ref.kind === "inner-section");
  if (inner) {
    inner.node.columns ??= [];
    const visible = inner.node.columns.find(isColumnVisibleToEditor);
    if (visible) return visible;
    const created = newColumn();
    inner.node.columns.push(created);
    return created;
  }
  const section = path.find((ref) => ref.kind === "section");
  if (section) return sectionColumn(section.node);
  const created = newColumn();
  pushSection(d, [created]);
  return created;
}

export function insertWidgets(
  d: BuilderDocument,
  widgets: readonly WidgetNode[],
  at: NodeAddress,
): void {
  const path = nodePath(d, at.kind, at.id);
  const column = targetColumn(d, path);
  column.children ??= [];
  const selected = path.find((ref) => ref.kind === "widget");
  const index = selected ? column.children.indexOf(selected.node) + 1 : column.children.length;
  column.children.splice(index, 0, ...widgets);
}

/** Nowe sekcje wchodzą za sekcją, w której stoi zaznaczenie. */
export function insertSections(
  d: BuilderDocument,
  sections: readonly SectionNode[],
  at: NodeAddress,
): void {
  const current = nodePath(d, at.kind, at.id).find((ref) => ref.kind === "section");
  const index = current ? d.sections.indexOf(current.node) + 1 : d.sections.length;
  d.sections.splice(index, 0, ...sections);
}

/** Zakładka kontenera: sąsiad zna właściwą, a obca nie istnieje w tej sekcji. */
function adoptTab<T extends SectionChild>(
  node: T,
  section: SectionNode,
  sibling?: SectionChild,
): T {
  const known = section.tabs?.items.some((tab) => tab.id === node.tabId);
  const tabId = sibling ? sibling.tabId : known ? node.tabId : undefined;
  const { tabId: _source, ...rest } = node;
  return (tabId ? { ...rest, tabId } : rest) as T;
}

/**
 * Wkleja zawartość schowka z nowymi identyfikatorami i zwraca węzeł do
 * zaznaczenia (przy kilku widgetach - ostatni).
 */
export function pasteClip(
  d: BuilderDocument,
  clip: ClipEnvelope,
  at: NodeAddress,
): { kind: NodeKind; id: string } {
  const path = nodePath(d, at.kind, at.id);
  const section = path.find((ref) => ref.kind === "section")?.node;
  // Dziecko sekcji, w którym (albo na którym) stoi zaznaczenie.
  const below = path[1];
  const child =
    below?.kind === "column" || below?.kind === "inner-section" ? below.node : undefined;
  switch (clip.kind) {
    case "widget":
    case "widgets": {
      const widgets = (clip.kind === "widget" ? [clip.node] : clip.nodes).map(cloneWidget);
      insertWidgets(d, widgets, at);
      return { kind: "widget", id: widgets[widgets.length - 1].id };
    }
    case "section": {
      const node = cloneSection(clip.node);
      insertAfter(d.sections, section, node);
      return { kind: "section", id: node.id };
    }
    case "inner-section": {
      const node = cloneInner(clip.node);
      if (section) {
        section.children ??= [];
        insertAfter(section.children, child, adoptTab(node, section, child));
      } else pushSection(d, [node]);
      return { kind: "inner-section", id: node.id };
    }
    case "column": {
      const node = cloneColumn(clip.node);
      const inner = path.find((ref) => ref.kind === "inner-section");
      if (inner) {
        const column = path.find((ref) => ref.kind === "column");
        inner.node.columns ??= [];
        delete node.tabId;
        insertAfter(inner.node.columns, column?.node, node);
      } else if (section) {
        section.children ??= [];
        insertAfter(section.children, child, adoptTab(node, section, child));
      } else pushSection(d, [node]);
      return { kind: "column", id: node.id };
    }
  }
}
