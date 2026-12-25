// Warstwa danych widgetow wydarzen (event-list / event-countdown). Odczyt
// przez publikowalny klient Supabase - izolacje tenantow zapewnia RLS
// ("events public read": status = published + tenant z public_tenant_id(),
// naglowek x-tenant-host dokleja tenant-host-fetch). Modul jest OSOBNY od
// widokow, zeby rejestr prefetchu SSR widzial te same queryOptions co klient.
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { WidgetContent } from "@/lib/builder/types";
import { WIDGET_QUERY_ROOTS } from "@/lib/builder/queryKeys";
import { edgeTtlCache } from "@/lib/ssrCache";
import { asNumInRange } from "@/lib/content-model/contentValue";
import { siteMidnightMs } from "@/lib/events/countdown";

export type Lang = "pl" | "en";

/** Publiczne kolumny wydarzenia potrzebne widgetom (bez join_url/recording_url
 *  - te sa odciete grantem kolumnowym i dostepne tylko przez get_event_access). */
export interface EventListRow {
  id: string;
  slug: string;
  title_pl: string;
  title_en: string;
  description_pl: string | null;
  description_en: string | null;
  starts_at: string;
  ends_at: string | null;
  timezone: string | null;
  location: string | null;
  kind: string;
  capacity: number | null;
  cover_url: string | null;
  visibility: string;
}

/** Wiersz dla kanwy: status mowi redaktorowi, czy gosc juz to wydarzenie widzi. */
export interface CanvasEventRow extends EventListRow {
  status: string;
}

const EVENT_LIST_COLUMNS =
  "id, slug, title_pl, title_en, description_pl, description_en, starts_at, ends_at, timezone, location, kind, capacity, cover_url, visibility";

type EventScope = "upcoming" | "past" | "all";

export const EVENT_KINDS = [
  "webinar",
  "briefing",
  "roundtable",
  "ama",
  "in_person",
  "hybrid",
] as const;

export interface EventsListInput {
  scope: EventScope;
  kind: string;
  limit: number;
}

const strOf = (v: unknown): string => (typeof v === "string" ? v : "");
function safeScope(raw: string): EventScope {
  return raw === "past" || raw === "all" ? raw : "upcoming";
}

function safeKind(raw: string): string {
  return (EVENT_KINDS as readonly string[]).includes(raw) ? raw : "";
}

/** Znormalizowany input listy wydarzen - pochodna wylacznie tresci widgetu.
 *  Celowo BEZ znacznika czasu: klucz zapytania musi byc identyczny miedzy
 *  prefetchem SSR a renderem klienta; "teraz" trafia do queryFn. */
export function eventsListInput(c: WidgetContent): EventsListInput {
  return {
    scope: safeScope(strOf(c.scope)),
    kind: safeKind(strOf(c.kind)),
    limit: Math.round(asNumInRange(c.limit, 6, 1, 50)),
  };
}

/**
 * Warunek PostgREST „jeszcze sie nie skonczylo" / „juz sie skonczylo". Bez
 * `ends_at` wydarzenie trwa do konca dnia startu w strefie serwisu - ta sama
 * regula co `eventEndMs`, z ktorej widok liczy etykiete „Trwa teraz".
 */
function endFilter(scope: "upcoming" | "past", nowMs: number): string {
  const op = scope === "upcoming" ? "gt" : "lte";
  const startOp = scope === "upcoming" ? "gte" : "lt";
  const nowIso = new Date(nowMs).toISOString();
  const todayIso = new Date(siteMidnightMs(nowMs)).toISOString();
  return `ends_at.${op}.${nowIso},and(ends_at.is.null,starts_at.${startOp}.${todayIso})`;
}

async function fetchEventsListRows(input: EventsListInput): Promise<EventListRow[]> {
  let q = supabase.from("events").select(EVENT_LIST_COLUMNS).eq("status", "published");
  if (input.scope !== "all") q = q.or(endFilter(input.scope, Date.now()));
  q = q.order("starts_at", { ascending: input.scope === "upcoming" });
  if (input.kind) q = q.eq("kind", input.kind);
  const { data, error } = await q.limit(input.limit);
  if (error) throw error;
  return (data ?? []) as EventListRow[];
}

export const eventsListQueryOptions = (c: WidgetContent, _lang: Lang) => {
  const input = eventsListInput(c);
  return queryOptions({
    queryKey: [WIDGET_QUERY_ROOTS.eventList, input] as const,
    queryFn: () =>
      edgeTtlCache(`builder:event-list:${JSON.stringify(input)}`, 60_000, () =>
        fetchEventsListRows(input),
      ),
    staleTime: 60_000,
    gcTime: 10 * 60_000,
  });
};

/** Pojedyncze wydarzenie po id (event-countdown w trybie "event"). */
async function fetchEventById(eventId: string): Promise<EventListRow | null> {
  const { data, error } = await supabase
    .from("events")
    .select(EVENT_LIST_COLUMNS)
    .eq("id", eventId)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as EventListRow | null;
}

/**
 * To samo wydarzenie, ale BEZ filtra publikacji - wyłącznie dla KANWY buildera.
 *
 * Picker wydarzeń celowo pokazuje szkice i oznacza ich status, bo redaktor ma
 * podpiąć widget PRZED publikacją wydarzenia (patrz nagłówek `EventPicker`).
 * Zapytanie publiczne odcina wtedy wiersz (`status = published`), więc karta
 * w edytorze pokazywała pustkę dokładnie w tym momencie pracy, w którym miała
 * pomagać - redaktor nie widział, co właśnie podpiął.
 *
 * Dwie rzeczy są tu celowe i nie wolno ich scalić z zapytaniem publicznym:
 *   * OSOBNY korzeń klucza - szkic nie ma prawa wylądować w cache'u dzielonym
 *     ze stroną publiczną ani w danych zdehydratowanych z SSR,
 *   * BRAK `edgeTtlCache` - ten cache żyje na krawędzi i jest wspólny dla
 *     żądań; wrzucenie do niego nieopublikowanego wydarzenia byłoby wyciekiem
 *     treści, a nie optymalizacją.
 * Dostęp i tak rozstrzyga RLS ("events staff read"): gościowi to zapytanie
 * zwróci `null`, więc nawet wywołane poza panelem niczego nie odsłania.
 */
async function fetchEventByIdAnyStatus(eventId: string): Promise<CanvasEventRow | null> {
  const { data, error } = await supabase
    .from("events")
    .select(`${EVENT_LIST_COLUMNS}, status`)
    .eq("id", eventId)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as CanvasEventRow | null;
}

export const eventByIdForCanvasQueryOptions = (eventId: string) =>
  queryOptions({
    queryKey: [WIDGET_QUERY_ROOTS.eventByIdCanvas, eventId] as const,
    queryFn: () => (eventId ? fetchEventByIdAnyStatus(eventId) : Promise.resolve(null)),
    staleTime: 60_000,
    gcTime: 10 * 60_000,
  });

export const eventByIdQueryOptions = (eventId: string) =>
  queryOptions({
    queryKey: [WIDGET_QUERY_ROOTS.eventById, eventId] as const,
    queryFn: () =>
      eventId
        ? edgeTtlCache(`builder:event-by-id:${eventId}`, 60_000, () => fetchEventById(eventId))
        : Promise.resolve(null),
    staleTime: 60_000,
    gcTime: 10 * 60_000,
  });

/** Liczniki RSVP (going/interested) dla kart wydarzen - definerowe RPC,
 *  bo wiersze event_rsvps sa owner-only. */
export interface EventRsvpCount {
  going: number;
  interested: number;
}

async function fetchRsvpCounts(eventIds: string[]): Promise<Map<string, EventRsvpCount>> {
  const out = new Map<string, EventRsvpCount>();
  if (eventIds.length === 0) return out;
  const { data, error } = await supabase.rpc("get_event_rsvp_counts", {
    p_event_ids: eventIds,
  });
  if (error) throw error;
  for (const row of (data ?? []) as Array<{
    event_id: string;
    going: number;
    interested: number;
  }>) {
    out.set(row.event_id, {
      going: Math.max(0, row.going ?? 0),
      interested: Math.max(0, row.interested ?? 0),
    });
  }
  return out;
}

export const eventRsvpCountsQueryOptions = (eventIds: string[]) => {
  const ids = Array.from(new Set(eventIds)).sort();
  return queryOptions({
    queryKey: [WIDGET_QUERY_ROOTS.eventRsvpCounts, ids] as const,
    queryFn: () => fetchRsvpCounts(ids),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  });
};
