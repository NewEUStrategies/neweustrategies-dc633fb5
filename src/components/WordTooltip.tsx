// Dymek przy słowie w tekście: kiedy się otwiera i zamyka oraz gdzie staje.
// Wspólny dla słowniczka i przypisów; treść i wygląd podaje wywołujący.
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useIsomorphicLayoutEffect } from "@/lib/react/useIsomorphicLayoutEffect";
import { cn } from "@/lib/utils";

/** Najmniejszy odstęp dymka od krawędzi okna i odstęp od słowa, px. */
const GUTTER = 12;
const GAP = 8;

/** Zamyka dymek otwarty przy innym słowie: dwa naraz stałyby jeden na drugim. */
let closeOpen: (() => void) | null = null;

/** Podpina nasłuchy w fazie przechwytywania; zwraca funkcję, która je zdejmuje. */
function listen(target: EventTarget, handlers: Record<string, (e: never) => void>): () => void {
  const all = Object.entries(handlers) as [string, EventListener][];
  for (const [type, handler] of all) target.addEventListener(type, handler, true);
  return () => {
    for (const [type, handler] of all) target.removeEventListener(type, handler, true);
  };
}

/**
 * Dymek leży na końcu strony, a odnośniki w nim mają w kolejności Tab stać zaraz
 * po słowie: Tab wchodzi ze słowa do dymka, a z ostatniego odnośnika idzie dalej.
 */
function tabThrough(e: KeyboardEvent, word: HTMLElement, box: HTMLElement) {
  const links = Array.from(box.querySelectorAll<HTMLElement>("a[href]"));
  const from = document.activeElement;
  if (!links.length) return;
  if (from === (e.shiftKey ? links[0] : word)) {
    e.preventDefault();
    (e.shiftKey ? word : links[0]).focus();
  } else if (!e.shiftKey && from === links[links.length - 1]) {
    // Bez `preventDefault`: przeglądarka przechodzi dalej już od słowa.
    word.focus();
  }
}

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  /** Słowa, które otwierają dymek. */
  selector: string;
  /** Gdzie ich szukać; bez tego na całej stronie. */
  containerRef?: RefObject<HTMLElement | null>;
  /** Treść dymka danego słowa; pusta - słowo nie ma dymka. */
  children: (word: HTMLElement) => ReactNode;
}

export function WordTooltip({ selector, containerRef, children, className, ...rest }: Props) {
  const [at, setAt] = useState<{ word: HTMLElement; line: number } | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(undefined);
  const id = useId();

  // Zwłoka daje czas przejść wskaźnikiem ze słowa na dymek, a wskaźnik na dymku
  // go zatrzymuje - inaczej nie dałoby się kliknąć odnośnika w środku.
  const hideSoon = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const box = tip.current;
      if (!box?.matches(":hover") && !box?.contains(document.activeElement)) setAt(null);
    }, 200);
  }, []);

  useEffect(() => {
    const root = containerRef ? containerRef.current : document;
    if (!root) return;
    const show = (e: Event) => {
      const word = (e.target as Element).closest?.<HTMLElement>(selector);
      // Fokus nadany po kliknięciu (powrót z listy przypisów) nie otwiera dymka:
      // zasłoniłby wiersz, do którego czytelnik wrócił.
      if (!word || (e.type === "focusin" && word.matches(":focus:not(:focus-visible)"))) return;
      window.clearTimeout(timer.current);
      const { clientY } = e as MouseEvent;
      const line = Array.from(word.getClientRects()).findIndex(
        (rect) => rect.top <= clientY && clientY <= rect.bottom,
      );
      setAt({ word, line: Math.max(line, 0) });
    };
    const hide = (e: Event) => {
      if ((e.target as Element).matches?.(selector)) hideSoon();
    };
    const off = listen(root, {
      mouseenter: show,
      focusin: show,
      // iPhone nie zgłasza ponownego najechania po dotknięciu pustego miejsca.
      click: show,
      mouseleave: hide,
      focusout: hide,
    });
    return () => {
      off();
      window.clearTimeout(timer.current);
    };
  }, [containerRef, selector, hideSoon]);

  const content = at && children(at.word);
  const open = Boolean(content);

  useIsomorphicLayoutEffect(() => {
    const box = tip.current;
    if (!at || !box) return;
    const { word, line } = at;
    const close = () => setAt(null);
    closeOpen?.();
    closeOpen = close;

    let seen = false;
    const place = () => {
      // Hasło złamane na dwa wiersze: dymek omija całe, a w poziomie staje przy
      // części, którą wskazano.
      const { top, bottom } = word.getBoundingClientRect();
      const part = word.getClientRects()[line];
      const visible = Boolean(part) && bottom >= 0 && top <= window.innerHeight;
      // Fokus przychodzi, zanim strona przewinie się do słowa, więc dymek czeka
      // ukryty; zamyka się dopiero, gdy widoczne już słowo wyjdzie z okna.
      if (seen && !visible) return close();
      seen = visible;
      box.style.visibility = visible ? "visible" : "hidden";
      if (!visible) return;

      const width = box.offsetWidth;
      const height = box.scrollHeight + box.offsetHeight - box.clientHeight;
      const roomAbove = top - GAP - GUTTER;
      const roomBelow = window.innerHeight - bottom - GAP - GUTTER;
      const above = height <= roomAbove || roomAbove >= roomBelow;
      const left = part.left + (part.width - width) / 2;
      box.style.left = `${Math.max(GUTTER, Math.min(left, window.innerWidth - width - GUTTER))}px`;
      box.style.top = `${above ? top - GAP - Math.min(height, roomAbove) : bottom + GAP}px`;
      // Definicja dłuższa niż miejsce po lepszej stronie przewija się w dymku,
      // zamiast zasłonić słowo.
      box.style.maxHeight = `${above ? roomAbove : roomBelow}px`;
    };
    place();

    const described = word.getAttribute("aria-describedby");
    word.setAttribute("aria-describedby", id);
    const off = listen(window, {
      scroll: place,
      resize: place,
      keydown: (e: KeyboardEvent) => {
        if (e.key === "Tab") tabThrough(e, word, box);
        if (e.key !== "Escape") return;
        // Okno, w którym stoi słowo, zamknie dopiero następny Escape.
        e.stopPropagation();
        if (box.contains(document.activeElement)) word.focus();
        close();
      },
      pointerdown: (e: PointerEvent) => {
        const target = e.target as Node;
        if (!word.contains(target) && !box.contains(target)) close();
      },
    });
    return () => {
      off();
      if (closeOpen === close) closeOpen = null;
      if (described === null) word.removeAttribute("aria-describedby");
      else word.setAttribute("aria-describedby", described);
    };
  }, [at, open, id]);

  if (!open) return null;
  return createPortal(
    <div
      {...rest}
      ref={tip}
      id={id}
      role="tooltip"
      className={cn(
        "fixed z-[100] w-max overflow-y-auto overscroll-contain break-words border bg-popover px-3 py-2 text-popover-foreground shadow-lg",
        className,
      )}
      onMouseLeave={hideSoon}
    >
      {content}
    </div>,
    document.body,
  );
}
