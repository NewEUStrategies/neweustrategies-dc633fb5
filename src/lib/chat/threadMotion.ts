// Ruch historii wątku: co się zmieniło między dwoma renderami i jak płynnie
// dosunąć wiersze na nowe miejsca (FLIP, same transformacje i przezroczystość).
import type { ChatMessage } from "./types";

export const FLIGHT_MS = 300;
export const RISE_MS = 180;
/** Szybki początek i długie, łagodne dojście - bez odbicia. */
export const SETTLE = "cubic-bezier(0.22, 1, 0.36, 1)";

/** Żywa wiadomość ma chwilę; starsza przyszła z nadrabiania po przerwie w sieci. */
const LIVE_MS = 15_000;
/** Więcej nowych naraz to nadrabianie zaległości, nie rozmowa. */
const LIVE_AT_ONCE = 2;

export interface ThreadSnapshot {
  readonly ids: readonly string[];
  readonly deleted: ReadonlySet<string>;
}

export function threadSnapshot(messages: readonly ChatMessage[]): ThreadSnapshot {
  return {
    ids: messages.map((message) => message.id),
    deleted: new Set(messages.flatMap((message) => (message.deleted_at ? message.id : []))),
  };
}

/**
 * `still` obejmuje wszystko, co ma pojawić się bez ruchu: historię, starsze
 * strony, nadrabianie po zerwaniu połączenia i potwierdzenie wysyłki.
 */
export type ThreadChange =
  | { kind: "still" }
  | { kind: "sent"; id: string }
  | { kind: "arrived"; ids: readonly string[] }
  /** Usunięta treść albo odrzucony wiersz: `index` to miejsce, które się zwęża. */
  | { kind: "collapsed"; index: number; id: string };

const STILL: ThreadChange = { kind: "still" };

/** Wiadomości, które doszły pod ostatnią znaną - starsze strony tu nie wchodzą. */
export function newTail(before: ThreadSnapshot, messages: readonly ChatMessage[]): ChatMessage[] {
  const known = new Set(before.ids);
  let from = messages.length;
  while (from > 0 && !known.has(messages[from - 1].id)) from--;
  return messages.slice(from);
}

export function threadChange(
  before: ThreadSnapshot,
  messages: readonly ChatMessage[],
  myUserId: string,
  now: number,
): ThreadChange {
  const fresh = newTail(before, messages);
  const last = fresh.at(-1);
  if (last) {
    if (last.pending && last.sender_id === myUserId) return { kind: "sent", id: last.id };
    const live = fresh.every(
      (message) => !message.failed && now - Date.parse(message.created_at) < LIVE_MS,
    );
    return live && fresh.length <= LIVE_AT_ONCE
      ? { kind: "arrived", ids: fresh.map((message) => message.id) }
      : STILL;
  }

  const removed = before.ids.length - messages.length;
  if (removed === 1) {
    const index = before.ids.findIndex((id, i) => messages[i]?.id !== id);
    return { kind: "collapsed", index, id: before.ids[index] };
  }
  if (removed === 0) {
    const index = messages.findIndex(
      (message, i) =>
        !!message.deleted_at && before.ids[i] === message.id && !before.deleted.has(message.id),
    );
    if (index >= 0) return { kind: "collapsed", index, id: messages[index].id };
  }
  return STILL;
}

/** Przeglądarka bez Web Animations (i testy bez układu) pokazuje od razu stan końcowy. */
export const canAnimate = (element: Element): boolean => typeof element.animate === "function";

/** Ile z przesunięcia zostało do przejścia - punkt startu następnego ruchu. */
export function remainingShift(animation: Animation | null, from: number): number {
  const progress = animation?.effect?.getComputedTiming().progress;
  return typeof progress === "number" ? from * (1 - progress) : 0;
}

/**
 * Przesunięcie, od którego rusza historia. Zmiana większa niż ekran (powrót
 * z dawnej historii na dół) nie ma czego śledzić, więc zostaje krótkie dojście.
 */
export function glideFrom(shift: number, viewport: number): number {
  if (Math.abs(shift) <= viewport) return shift;
  return Math.sign(shift) * Math.min(viewport, 96);
}

export function glide(element: Element, from: number, duration: number): Animation {
  return element.animate([{ transform: `translate3d(0, ${from}px, 0)` }, { transform: "none" }], {
    duration,
    easing: SETTLE,
  });
}

/** Wejście wiadomości, która nie leci z pola: miękkie uniesienie na miejscu. */
export function rise(element: Element): Animation {
  return element.animate(
    [
      { opacity: 0, transform: "translate3d(0, 8px, 0) scale(0.98)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: RISE_MS, easing: SETTLE },
  );
}

/** Ślad po usuniętej wiadomości pojawia się na miejscu treści. */
export function fadeIn(element: Element): Animation {
  return element.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: RISE_MS,
    easing: "ease-out",
  });
}
