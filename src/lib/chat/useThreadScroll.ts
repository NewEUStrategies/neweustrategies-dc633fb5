// Przewijanie wątku i ruch jego historii: trzymanie dna, start od pierwszej
// nieprzeczytanej, starsze strony bez skoku i płynne dosunięcie wierszy, gdy
// dochodzi, znika albo zwija się wiadomość.
//
// Zasada całego pliku: najpierw układ staje od razu w stanie końcowym (scroll
// na miejscu przed malowaniem), a dopiero potem transformacja prowadzi go tam
// z poprzedniej pozycji. Przerwany ruch nie zostawia więc niczego w połowie.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import {
  canAnimate,
  fadeIn,
  FLIGHT_MS,
  glide,
  glideFrom,
  newTail,
  remainingShift,
  rise,
  RISE_MS,
  threadChange,
  threadSnapshot,
  type ThreadSnapshot,
} from "./threadMotion";
import type { ChatMessage } from "./types";
import type { ThreadFlight } from "./useSendFlight";

/** Bliżej dna niż tyle: nowe wiadomości same przewijają wątek. */
const PIN_PX = 80;
/** Dalej od dna niż tyle: pokazuje się przycisk „na dół". */
const PILL_PX = 240;
/** Tyle trwa płynne przewijanie przeglądarki - przez ten czas nie poprawiamy pozycji. */
const SMOOTH_MS = 400;

const rowSelector = (id: string): string => `[data-message-id="${CSS.escape(id)}"]`;

export interface ThreadScrollOptions {
  messages: readonly ChatMessage[];
  myUserId: string;
  /** Historia jest wczytana, choćby pusta - od tej chwili nowe wiersze to nowe wiadomości. */
  ready: boolean;
  typing: boolean;
  /** Otwarcie wątku zaczyna się od separatora nieprzeczytanych. */
  startAtUnread: boolean;
  reducedMotion: boolean;
  flight?: ThreadFlight;
  /** Rząd działań pod dymkiem; przycisk „na dół" nie może go zasłonić. */
  touchRowRef: RefObject<HTMLElement | null>;
}

export interface ThreadScroll {
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Wszystko, co przewija się razem - jego rozmiar pilnuje trzymania dna. */
  contentRef: RefObject<HTMLDivElement | null>;
  /**
   * Wiersze wątku: ta część się przesuwa, gdy dochodzi wiadomość. Element musi być
   * pozycjonowany, bo od niego liczą się położenia wierszy.
   */
  threadRef: RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  pillShown: boolean;
  syncPill: () => void;
  /** Ile cudzych wiadomości doszło, gdy czytelnik był wyżej. */
  newCount: number;
  scrollToBottom: () => void;
  jumpToMessage: (messageId: string) => void;
  /** Chwilowo nie dosuwa do dna, np. gdy pod dymkiem rozwija się rząd działań. */
  releasePin: (ms: number) => void;
}

export function useThreadScroll(options: ThreadScrollOptions): ThreadScroll {
  const { messages, myUserId, ready, typing, startAtUnread, reducedMotion, flight, touchRowRef } =
    options;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const [pillShown, setPillShown] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const pinnedRef = useRef(true);
  const releasedUntilRef = useRef(0);
  const snapshotRef = useRef<ThreadSnapshot | null>(null);
  const startedRef = useRef(false);
  const typingRef = useRef(typing);
  // Gdzie wątek stał w ostatniej namalowanej klatce, bez trwających transformacji.
  const restRef = useRef({ top: 0, height: 0 });
  const glideRef = useRef<{ animation: Animation; from: number } | null>(null);

  const remember = useCallback(() => {
    const el = scrollRef.current;
    const thread = threadRef.current;
    if (el && thread) {
      restRef.current = { top: thread.offsetTop - el.scrollTop, height: thread.offsetHeight };
    }
  }, []);

  /**
   * Zdejmuje trwający ruch i mówi, ile wątek ma do przejścia ze swojej namalowanej
   * pozycji. Lecące kopie przestawia na nowe miejsce.
   */
  const release = useCallback(
    (el: HTMLElement, moved: number): number => {
      const running = glideRef.current;
      const left = running ? remainingShift(running.animation, running.from) : 0;
      running?.animation.finish();
      glideRef.current = null;
      flight?.lift(moved);
      return glideFrom(moved + left, el.clientHeight);
    },
    [flight],
  );
  const glideThread = useCallback((thread: HTMLElement, from: number, duration: number) => {
    if (Math.abs(from) < 1) return;
    glideRef.current = { animation: glide(thread, from, duration), from };
  }, []);

  const syncPill = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Rząd przewinięty poza kadr nie może chować licznika nowych wiadomości.
    const row = touchRowRef.current?.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const covered = !!row && row.top < box.bottom && row.bottom > box.top;
    setPillShown(!covered && el.scrollHeight - el.scrollTop - el.clientHeight > PILL_PX);
  }, [touchRowRef]);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < PIN_PX;
    if (pinnedRef.current) setNewCount(0);
    // Pole zwinięte po „Wyślij" samo przesuwa dno i zgłasza przewinięcie, zanim odezwie
    // się ResizeObserver - a to on ma poprowadzić wątek z namalowanego miejsca.
    if (!pinnedRef.current || !flight?.busy()) remember();
    syncPill();
  }, [flight, remember, syncPill]);

  const releasePin = useCallback((ms: number) => {
    releasedUntilRef.current = Math.max(releasedUntilRef.current, Date.now() + ms);
  }, []);

  const scrollTo = useCallback(
    (el: HTMLElement, top: number) => {
      if (!reducedMotion) releasePin(SMOOTH_MS);
      el.scrollTo({ top, behavior: reducedMotion ? "auto" : "smooth" });
    },
    [reducedMotion, releasePin],
  );

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedRef.current = true;
    setPillShown(false);
    setNewCount(0);
    scrollTo(el, el.scrollHeight);
  }, [scrollTo]);

  const jumpToMessage = useCallback(
    (messageId: string) => {
      const el = scrollRef.current;
      const row = el?.querySelector<HTMLElement>(rowSelector(messageId));
      if (!el || !row) return;
      pinnedRef.current = false;
      // Przewijamy wyłącznie kontener: `scrollIntoView` ruszyłby też całą stronę.
      // `scrollTo` zwalnia trzymanie dna, bo pierwsze klatki skoku są jeszcze przy
      // nim, a w świeżo otwartym wątku ResizeObserver odzywa się właśnie wtedy.
      const offset =
        row.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        (el.clientHeight - row.clientHeight) / 2;
      scrollTo(el, el.scrollTop + offset);
      row.classList.add("chat-jump-flash");
      window.setTimeout(() => row.classList.remove("chat-jump-flash"), 1600);
    },
    [scrollTo],
  );

  const standAtStart = useCallback(
    (el: HTMLElement) => {
      const divider = startAtUnread ? el.querySelector("[data-unread-divider]") : null;
      startedRef.current = divider !== null;
      el.scrollTop = divider
        ? el.scrollTop + divider.getBoundingClientRect().top - el.getBoundingClientRect().top - 8
        : el.scrollHeight;
      pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < PIN_PX;
      remember();
      syncPill();
    },
    [startAtUnread, remember, syncPill],
  );

  // Całość przed malowaniem, żeby żadna klatka nie pokazała układu w połowie.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const thread = threadRef.current;
    if (!el || !thread) return;
    const before = snapshotRef.current;
    if (!before) {
      if (!ready && messages.length === 0) return;
      snapshotRef.current = threadSnapshot(messages);
      standAtStart(el);
      return;
    }

    const change = threadChange(before, messages, myUserId, Date.now());
    const tail = newTail(before, messages);
    const olderAdded = messages.findIndex((message) => message.id === before.ids[0]) > 0;
    const typingChanged = typingRef.current !== typing;
    snapshotRef.current = threadSnapshot(messages);
    typingRef.current = typing;
    // Potwierdzenie wysyłki, edycja i gwiazdka zostawiają scroll i trwający ruch w spokoju.
    // Liczba wierszy nie wystarcza: pełna strona po odświeżeniu ma ich tyle samo, choć innych.
    const sameRows = before.ids.length === messages.length && tail.length === 0;
    if (change.kind === "still" && sameRows && !typingChanged) return;
    const rest = restRef.current;
    // Historia z pamięci nie zna jeszcze nieprzeczytanych. Gdy dojdą, a czytelnik się
    // nie ruszył, wątek zaczyna się od nich, jak przy pierwszym otwarciu.
    if (startAtUnread && !startedRef.current && pinnedRef.current && change.kind !== "sent") {
      standAtStart(el);
      return;
    }

    // Własna wiadomość zawsze zjeżdża na dół: to odpowiedź na stuknięcie „Wyślij".
    if (change.kind === "sent") {
      pinnedRef.current = true;
      setPillShown(false);
      setNewCount(0);
    }
    if (pinnedRef.current) {
      el.scrollTop = el.scrollHeight;
    } else if (olderAdded) {
      // Dół wątku zostaje tam, gdzie był - starsza strona dochodzi wyłącznie nad nim.
      el.scrollTop = thread.offsetTop + thread.offsetHeight - (rest.top + rest.height);
    } else {
      const arrived = tail.filter((message) => message.sender_id !== myUserId).length;
      if (arrived > 0) setNewCount((count) => count + arrived);
    }

    const moved = rest.top - (thread.offsetTop - el.scrollTop);
    const movedBelow = moved + rest.height - thread.offsetHeight;
    remember();
    if (reducedMotion || !canAnimate(thread)) return;

    if (change.kind === "collapsed") {
      const rows = [...thread.querySelectorAll<HTMLElement>("[data-message-id]")];
      const tombstone = rows.at(change.index)?.dataset.messageId === change.id;
      const viewTop = el.scrollTop - thread.offsetTop;
      rows.forEach((row, index) => {
        if (tombstone && index === change.index) {
          fadeIn(row);
          return;
        }
        const from = index < change.index ? moved : movedBelow;
        const reach = Math.abs(from);
        const visible =
          row.offsetTop + row.offsetHeight + reach > viewTop &&
          row.offsetTop - reach < viewTop + el.clientHeight;
        if (visible && reach >= 1) glide(row, from, FLIGHT_MS);
      });
      return;
    }

    const sent = change.kind === "sent";
    const arrived = change.kind === "arrived" && pinnedRef.current ? change.ids : [];
    const typingOnly = typingChanged && tail.length === 0 && pinnedRef.current;
    if (!sent && arrived.length === 0 && !typingOnly) return;

    // Nowy dymek mierzy swoje miejsce dopiero po zdjęciu poprzedniego ruchu.
    const shift = release(el, moved);
    const bubbleOf = (id: string) =>
      thread.querySelector<HTMLElement>(`${rowSelector(id)} [data-chat-bubble]`);
    if (sent) {
      const bubble = bubbleOf(change.id);
      if (bubble && !flight?.start(change.id, bubble)) rise(bubble);
    }
    for (const id of arrived) {
      const row = thread.querySelector(rowSelector(id));
      if (row) rise(row);
    }
    glideThread(thread, shift, sent ? FLIGHT_MS : RISE_MS + 40);
  }, [
    messages,
    typing,
    ready,
    myUserId,
    startAtUnread,
    reducedMotion,
    flight,
    remember,
    release,
    glideThread,
    standAtStart,
  ]);

  // Zdjęcia, reakcje i „Wyślij ponownie" dokładają wysokość po efektach wyżej,
  // a klawiatura telefonu i dok zmniejszają samo okno - dno trzyma się dalej.
  useEffect(() => {
    const el = scrollRef.current;
    const content = contentRef.current;
    const thread = threadRef.current;
    if (!el || !content || !thread || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (pinnedRef.current && Date.now() >= releasedUntilRef.current) {
        el.scrollTop = el.scrollHeight;
        // Po „Wyślij" pole, cytat i tacka zwijają się w innej klatce niż dochodzi dymek.
        const moved = restRef.current.top - (thread.offsetTop - el.scrollTop);
        if (flight?.busy() && Math.abs(moved) >= 1) {
          glideThread(thread, release(el, moved), FLIGHT_MS);
        }
      }
      remember();
    });
    observer.observe(content);
    // Krótka rozmowa stoi przy dnie, więc rośnie sam wątek, a nie cała treść.
    observer.observe(thread);
    observer.observe(el);
    return () => observer.disconnect();
  }, [remember, release, glideThread, flight]);

  return {
    scrollRef,
    contentRef,
    threadRef,
    onScroll,
    pillShown,
    syncPill,
    newCount,
    scrollToBottom,
    jumpToMessage,
    releasePin,
  };
}
