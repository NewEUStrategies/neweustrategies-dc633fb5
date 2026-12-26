// EDYCJA ZBIORCZA TYTUŁÓW I OPISÓW SEO - reguły bez Reacta i bez sieci.
//
// Niezapisane zmiany to mapa „treść -> pola różne od zapisanych". Każda zmiana
// pamięta WERSJĘ wiersza (`base` = `updated_at`), na której powstała, a nie tę
// z ostatniego odświeżenia listy: inaczej odświeżenie w tle po cichu
// podniosłoby wersję i zapis nadpisałby cudzą pracę bez ostrzeżenia.
import type { SeoBulkFailure, SeoBulkResult } from "@/lib/content.functions";
import { SEO_BULK_BATCH, SEO_DESCRIPTION_MAX_CHARS, SEO_TITLE_MAX_CHARS } from "@/lib/seo/limits";
import type { SeoContentRow } from "@/lib/seo/seoContentQuery";

export const SEO_BULK_FIELDS = [
  "seo_title_pl",
  "seo_title_en",
  "seo_description_pl",
  "seo_description_en",
] as const;
export type SeoBulkField = (typeof SEO_BULK_FIELDS)[number];
export type SeoBulkLang = "pl" | "en";

export interface SeoBulkItem {
  kind: "post" | "page";
  row: SeoContentRow;
}

export interface SeoBulkChange {
  kind: SeoBulkItem["kind"];
  id: string;
  /** Tylko pola różne od zapisanych; `null` = wyczyść nadpisanie. */
  fields: Partial<Record<SeoBulkField, string | null>>;
  /** `updated_at` wiersza, na którym powstała zmiana. */
  base: string;
  /** Widok (filtry), w którym redaktor pisze - trzyma wiersz na liście. */
  view?: string;
  /** Dlaczego ostatni zapis się nie udał. */
  problem?: SeoBulkFailure;
}

export type SeoBulkChanges = ReadonlyMap<string, SeoBulkChange>;

export const NO_CHANGES: SeoBulkChanges = new Map();

export const seoBulkKey = (item: { kind: string; id: string }): string => `${item.kind}-${item.id}`;
const keyOf = ({ kind, row }: SeoBulkItem) => seoBulkKey({ kind, id: row.id });

export const seoBulkMaxChars = (field: SeoBulkField): number =>
  field.startsWith("seo_title") ? SEO_TITLE_MAX_CHARS : SEO_DESCRIPTION_MAX_CHARS;

/** Postać do zapisu: jedna linia, bez skrajnych odstępów, pusto = `null`. */
export const cleanSeoText = (value: string | null | undefined): string | null =>
  value?.replace(/\s+/g, " ").trim() || null;

/** Mapa bez pozycji, które przestały się różnić, i z podmienioną `next`. */
function withChange(changes: SeoBulkChanges, key: string, next: SeoBulkChange): SeoBulkChanges {
  const copy = new Map(changes);
  if (Object.keys(next.fields).length > 0) copy.set(key, next);
  else copy.delete(key);
  return copy;
}

/** Zmiana jednego pola. Wartość równa zapisanej wycofuje zmianę. */
export function editSeoField(
  changes: SeoBulkChanges,
  item: SeoBulkItem,
  field: SeoBulkField,
  value: string | null,
  view?: string,
): SeoBulkChanges {
  const key = keyOf(item);
  const { kind, row } = item;
  const current = changes.get(key) ?? { kind, id: row.id, fields: {}, base: row.updated_at };
  const { [field]: _previous, ...fields } = current.fields;
  if (value !== (row[field] ?? null)) Object.assign(fields, { [field]: value });
  return withChange(changes, key, { ...current, fields, view });
}

/**
 * Porządek po wyjściu z pola: skrajne odstępy znikają, a pole równe zapisanemu
 * przestaje być zmianą. W trakcie pisania tego nie robimy - spacja na końcu
 * słowa znikałaby redaktorowi spod palców.
 */
export function settleSeoChange(changes: SeoBulkChanges, item: SeoBulkItem): SeoBulkChanges {
  const key = keyOf(item);
  const change = changes.get(key);
  if (!change) return changes;
  const fields: SeoBulkChange["fields"] = {};
  for (const field of SEO_BULK_FIELDS) {
    if (!(field in change.fields)) continue;
    const value = cleanSeoText(change.fields[field]);
    if (value !== cleanSeoText(item.row[field])) fields[field] = value;
  }
  return withChange(changes, key, { ...change, fields });
}

export function dropSeoChange(changes: SeoBulkChanges, item: SeoBulkItem): SeoBulkChanges {
  const copy = new Map(changes);
  copy.delete(keyOf(item));
  return copy;
}

/** Świadome „użyj mojej wersji": zmiana przechodzi na bieżącą wersję wiersza. */
export function rebaseSeoChanges(
  changes: SeoBulkChanges,
  items: readonly SeoBulkItem[],
): SeoBulkChanges {
  const copy = new Map(changes);
  for (const item of items) {
    const key = keyOf(item);
    const change = copy.get(key);
    if (change?.problem !== "conflict") continue;
    copy.set(key, { ...change, base: item.row.updated_at, problem: undefined });
  }
  return copy;
}

/** Ładunki zapisu podzielone na porcje. Konflikt czeka na decyzję redaktora. */
export function seoBulkBatches(changes: SeoBulkChanges) {
  const items = [...changes.values()]
    .filter((change) => change.problem !== "conflict")
    .map(({ kind, id, fields, base }) => ({
      kind,
      id,
      baseUpdatedAt: base,
      fields: Object.fromEntries(
        Object.entries(fields).map(([field, value]) => [field, cleanSeoText(value)]),
      ) as SeoBulkChange["fields"],
    }));
  return Array.from({ length: Math.ceil(items.length / SEO_BULK_BATCH) }, (_, index) =>
    items.slice(index * SEO_BULK_BATCH, (index + 1) * SEO_BULK_BATCH),
  );
}
export type SeoBulkBatch = ReturnType<typeof seoBulkBatches>[number];

/** Zapisane znikają ze zmian, odrzucone zostają z powodem. */
export function applySeoResults(
  changes: SeoBulkChanges,
  results: readonly SeoBulkResult[],
): SeoBulkChanges {
  const copy = new Map(changes);
  for (const result of results) {
    const key = seoBulkKey(result);
    const change = copy.get(key);
    if (!change) continue;
    if (result.status === "saved") copy.delete(key);
    else copy.set(key, { ...change, problem: result.status });
  }
  return copy;
}

/** Wiersze listy po zapisie: nowe wartości i wersja, bez czekania na odczyt. */
export function mergeSavedRows(
  kind: SeoBulkItem["kind"],
  rows: readonly SeoContentRow[],
  batch: SeoBulkBatch,
  results: readonly SeoBulkResult[],
): SeoContentRow[] {
  const saved = new Map(
    results.flatMap((result) =>
      result.kind === kind && result.status === "saved"
        ? [[result.id, result.updatedAt] as const]
        : [],
    ),
  );
  const fieldsOf = new Map(batch.map((item) => [seoBulkKey(item), item.fields]));
  return rows.map((row) =>
    saved.has(row.id)
      ? {
          ...row,
          ...fieldsOf.get(seoBulkKey({ kind, id: row.id })),
          updated_at: saved.get(row.id) ?? row.updated_at,
        }
      : row,
  );
}
