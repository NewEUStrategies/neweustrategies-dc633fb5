// CSV EDYCJI ZBIORCZEJ SEO - eksport i import tytułów oraz opisów.
//
// Import NICZEGO nie zapisuje: dopisuje różnice do niezapisanych zmian, które
// redaktor ogląda na ekranie i zatwierdza tym samym przyciskiem, co ręczne.
// Pusta komórka znaczy „bez zmian" - czyszczenie nadpisania robi się na
// ekranie, żeby przypadkiem pusty arkusz nie skasował opisów całego serwisu.
//
// Kolumna `updated_at` broni przed starym plikiem: jeśli ktoś zapisał treść po
// eksporcie, różnica z pliku trafia do zmian jako KONFLIKT do rozstrzygnięcia,
// zamiast po cichu przywrócić wartość sprzed cudzej poprawki.
import { neutralizeCsvFormula, toCsv } from "@/lib/csv/formatCsv";
import { parseCsv } from "@/lib/csv/parseCsv";
import {
  cleanSeoText,
  SEO_BULK_FIELDS,
  seoBulkKey,
  seoBulkMaxChars,
  type SeoBulkChange,
  type SeoBulkChanges,
  type SeoBulkField,
  type SeoBulkItem,
} from "@/lib/seo/seoBulkEdit";

const COLUMNS = ["type", "id", "path", "title", ...SEO_BULK_FIELDS, "updated_at"] as const;

/** Ścieżki stron z drzewa rodziców (pętla w drzewie urywa ścieżkę). */
function pagePaths(items: readonly SeoBulkItem[], homepageId: string | null) {
  const pages = new Map(
    items.flatMap(({ kind, row }) => (kind === "page" ? [[row.id, row] as const] : [])),
  );
  return (id: string | null | undefined): string => {
    if (id && id === homepageId) return "/";
    const slugs: string[] = [];
    const seen = new Set<string>();
    for (let page = pages.get(id ?? ""); page && !seen.has(page.id);) {
      seen.add(page.id);
      slugs.unshift(page.slug);
      page = pages.get(page.parent_id ?? "");
    }
    return `/${slugs.join("/")}`;
  };
}

export function seoBulkToCsv(
  /** Eksportowane wiersze (po filtrach). */
  items: readonly SeoBulkItem[],
  /** Wszystkie treści - z nich składa się ścieżka rodziców. */
  all: readonly SeoBulkItem[],
  options: { homepageId: string | null; delimiter: "," | ";" },
): string {
  const pathOf = pagePaths(all, options.homepageId);
  return toCsv(
    COLUMNS,
    items.map(({ kind, row }) => [
      kind,
      row.id,
      kind === "page"
        ? pathOf(row.id)
        : `${row.parent_page_id ? pathOf(row.parent_page_id) : ""}/${row.slug}`,
      row.title_pl || row.title_en,
      ...SEO_BULK_FIELDS.map((field) => row[field]),
      row.updated_at,
    ]),
    options.delimiter,
  );
}

export interface SeoImport {
  changes: SeoBulkChanges;
  /** Treści, w których plik coś zmienia. */
  changed: number;
  unchanged: number;
  /** Klucze treści zmienionych na stronie po eksporcie - czekają na decyzję. */
  stale: string[];
  /** Numery wierszy pliku z identyfikatorem spoza listy. */
  unknown: number[];
  /** Komórki dłuższe, niż przyjmie zapis. */
  tooLong: Array<{ line: number; field: SeoBulkField; max: number }>;
}

/** Apostrof dopisany przy eksporcie przez ochronę przed formułami. */
const withoutGuard = (cell: string): string =>
  cell.startsWith("'") && neutralizeCsvFormula(cell.slice(1)) === cell ? cell.slice(1) : cell;

/** `null` = to nie jest plik tej edycji (brak `id` albo wszystkich kolumn SEO). */
export function readSeoBulkCsv(
  text: string,
  items: readonly SeoBulkItem[],
  changes: SeoBulkChanges,
): SeoImport | null {
  const { header, rows, rowNumbers } = parseCsv(text.replace(/^\uFEFF/, ""));
  const names = header.map((name) => name.trim().toLowerCase());
  const idAt = names.indexOf("id");
  const versionAt = names.indexOf("updated_at");
  const columns = SEO_BULK_FIELDS.flatMap((field) => {
    const at = names.indexOf(field);
    return at < 0 ? [] : [{ field, at }];
  });
  if (idAt < 0 || columns.length === 0) return null;

  // Identyfikatory są unikalne w obu tabelach, więc kolumna `type` jest tylko
  // informacją dla człowieka.
  const byId = new Map(items.map((item) => [item.row.id, item]));
  const next = new Map(changes);
  const changed = new Set<string>();
  const unchanged = new Set<string>();
  const stale = new Set<string>();
  const unknown: number[] = [];
  const tooLong: SeoImport["tooLong"] = [];

  rows.forEach((cells, index) => {
    const line = rowNumbers[index] ?? index + 2;
    const item = byId.get((cells[idAt] ?? "").trim().toLowerCase());
    if (!item) {
      unknown.push(line);
      return;
    }
    const fields: SeoBulkChange["fields"] = {};
    let skipped = false;
    for (const { field, at } of columns) {
      const value = cleanSeoText(withoutGuard((cells[at] ?? "").trim()));
      if (value === null || value === cleanSeoText(item.row[field])) continue;
      const max = seoBulkMaxChars(field);
      if (value.length > max) {
        tooLong.push({ line, field, max });
        skipped = true;
      } else fields[field] = value;
    }
    const key = seoBulkKey({ kind: item.kind, id: item.row.id });
    if (Object.keys(fields).length === 0) {
      if (!skipped) unchanged.add(key);
      return;
    }
    const exported = Date.parse(cells[versionAt] ?? "");
    const isStale = !Number.isNaN(exported) && exported !== Date.parse(item.row.updated_at);
    const current = next.get(key);
    next.set(key, {
      kind: item.kind,
      id: item.row.id,
      base: item.row.updated_at,
      ...current,
      fields: { ...current?.fields, ...fields },
      problem: isStale ? "conflict" : current?.problem,
    });
    changed.add(key);
    if (isStale) stale.add(key);
  });

  return {
    changes: next,
    changed: changed.size,
    unchanged: unchanged.size,
    stale: [...stale],
    unknown,
    tooLong,
  };
}
