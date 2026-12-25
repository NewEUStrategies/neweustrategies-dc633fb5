// Odświeżanie zapytań czatu po zdarzeniach Realtime: jedno pobranie na serię
// zdarzeń i nigdy kosztem pobrania, które już trwa.
import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** Najkrótsza przerwa między kolejnymi odświeżeniami tego samego celu. */
export const REFRESH_GAP_MS = 300;

type Refresh = () => Promise<unknown>;

const slots = new WeakMap<QueryClient, Map<string, { next: Refresh | null }>>();

/**
 * Pierwszy sygnał uruchamia `refresh` po `delayMs`, następne czekają na koniec
 * trwającego przebiegu i przerwę po nim. Ciągły strumień zdarzeń (duży krąg)
 * spowalnia więc odświeżanie, ale go nie odsuwa w nieskończoność.
 */
export function coalesceRefresh(
  qc: QueryClient,
  target: string,
  refresh: Refresh,
  delayMs = 0,
): void {
  const open = slots.get(qc) ?? new Map<string, { next: Refresh | null }>();
  slots.set(qc, open);
  const waiting = open.get(target);
  if (waiting) {
    waiting.next = refresh;
    return;
  }
  const slot: { next: Refresh | null } = { next: refresh };
  open.set(target, slot);
  const run = () => {
    const work = slot.next;
    if (!work) {
      open.delete(target);
      return;
    }
    slot.next = null;
    const rest = () => setTimeout(run, REFRESH_GAP_MS);
    work().then(rest, rest);
  };
  setTimeout(run, delayMs);
}

/** Czeka na trwające pobranie zapytania; bez pobrania wraca od razu. */
export async function currentFetch(qc: QueryClient, queryKey: QueryKey): Promise<void> {
  await qc
    .getQueryCache()
    .find({ queryKey })
    ?.promise?.catch(() => undefined);
}

/**
 * Pobranie rozpoczęte przed zdarzeniem mogło go nie objąć, a przerwanie go
 * zgubiłoby stronę historii, którą ktoś właśnie wczytuje. Stąd: najpierw koniec
 * trwającego, potem nowe.
 */
export async function refetchAfterCurrent(qc: QueryClient, queryKey: QueryKey): Promise<void> {
  await currentFetch(qc, queryKey);
  await qc.invalidateQueries({ queryKey, exact: true });
}
