// Osoby przypięte do punktów widgetu „Mapa świata".
//
// Osobno od `worldMapContent.ts`, bo prefetch (paczka startowa każdej strony)
// potrzebuje z mapy wyłącznie tej listy.
import { asStr } from "@/lib/content-model/contentValue";
import type { Json, WidgetContent } from "./types";

/** Skąd biorą się etykiety i odsyłacze końców łuków. */
export type WorldMapSource = "manual" | "experts";

/** Źródło danych widgetu (treść bez pola = tryb ręczny, zgodnie z historią). */
export function worldMapSource(c: WidgetContent): WorldMapSource {
  return c.source === "experts" ? "experts" : "manual";
}

/** Rekordy tablicy `connections` bez zgadywania kształtu (treść z JSONB). */
export function worldMapRows(c: WidgetContent): Array<Record<string, unknown>> {
  return Array.isArray(c.connections)
    ? c.connections.filter(
        (x): x is Record<string, Json> => typeof x === "object" && x !== null && !Array.isArray(x),
      )
    : [];
}

/**
 * Identyfikatory profili przypiętych do końców łuków - wejście zapytania
 * `speakersByIdsQueryOptions`. Zwraca posortowaną listę bez duplikatów, żeby
 * kolejność wpisów w panelu nie unieważniała cache.
 */
export function worldMapProfileIds(c: WidgetContent): string[] {
  if (worldMapSource(c) !== "experts") return [];
  const ids = worldMapRows(c).flatMap((row) => [asStr(row.startUserId), asStr(row.endUserId)]);
  return [...new Set(ids.filter(Boolean))].sort();
}
