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
    // Okno nad stroną zobaczyłoby fokus już na swoim ostatnim odnośniku i zawróciło
    // go na początek.
    e.stopPropagation();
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
  /** Selektor słów spoza `containerRef`, które też otwierają dymek. */
  also?: string;
  /** Treść dymka danego słowa; pusta - słowo nie ma dymka. */
  children: (word: HTMLElement) => ReactNode;
}

export function WordTooltip({ selector, containerRef, also, children, className, ...rest }: Props) {
  const [at, setAt] = useState<{ word: HTMLElement; line: number } | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(undefined);
  const tapped = useRef(false);
  const id = useId();

  // Zwłoka daje czas przejść wskaźnikiem ze słowa na dymek, a wskaźnik na dymku
  // go zatrzymuje - inaczej nie dałoby się kliknąć odnośnika w środku. Fokus klawiatury
  // i dotknięcie też trzymają dymek: mysz odłożona na innym słowie zgłasza zejście z niego,
  // gdy strona sama się przewinie.
  const hideSoon = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const box = tip.current;
      if (tapped.current || box?.matches(":hover") || box?.contains(document.activeElement)) return;
      setAt((now) => (now?.word.matches(":focus-visible") ? now : null));
    }, 200);
  }, []);

  useEffect(() => {
    // Nasłuch stoi na dokumencie, a kontener sprawdzamy przy zdarzeniu: przejście na inny
    // wpis bywa podmianą całego artykułu i nasłuch zostałby na odłączonym elemencie.
    const wordAt = (e: Event) => {
      const word = (e.target as Element).closest?.<HTMLElement>(selector);
      const ours = !containerRef || containerRef.current?.contains(word ?? null);
      return word && (ours || (also && word.matches(also))) ? word : null;
    };
    const show = (e: Event) => {
      const word = wordAt(e);
      if (!word) return;
      const { buttons, clientY } = e as MouseEvent;
      // Fokus nadany po kliknięciu (powrót z listy przypisów) nie otwiera dymka:
      // zasłoniłby wiersz, do którego czytelnik wrócił. Tak samo wskaźnik, który
      // zaznacza tekst: nad zaznaczeniem stoi pasek cytatu.
      const quiet =
        e.type === "focusin"
          ? word.matches(":focus:not(:focus-visible)")
          : Boolean(buttons) || window.getSelection()?.isCollapsed === false;
      if (quiet) return;
      tapped.current = (e as PointerEvent).pointerType === "touch";
      window.clearTimeout(timer.current);
      const line = Math.max(
        Array.from(word.getClientRects()).findIndex(
          (rect) => rect.top <= clientY && clientY <= rect.bottom,
        ),
        0,
      );
      setAt((prev) => (prev?.word === word && prev.line === line ? prev : { word, line }));
    };
    const hide = (e: Event) => {
      if (wordAt(e) !== e.target) return;
      if (e.type === "focusout") tapped.current = false;
      hideSoon();
    };
    const off = listen(document, {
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
  }, [containerRef, selector, also, hideSoon]);

  const content = at && children(at.word);
  const open = Boolean(content);

  useIsomorphicLayoutEffect(() => {
    const box = tip.current;
    const body = text.current;
    if (!at || !box || !body) return;
    const { word, line } = at;
    const close = () => setAt(null);
    closeOpen?.();
    closeOpen = close;
    // Ten sam element służy kolejnym słowom: długa definicja zaczyna się od początku.
    body.scrollTop = 0;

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
      const height = body.scrollHeight + box.offsetHeight - box.clientHeight;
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
      selectionchange: () => {
        const selection = window.getSelection();
        if (selection?.isCollapsed === false && !box.contains(selection.anchorNode)) close();
      },
    });
    return () => {
      off();
      if (closeOpen === close) closeOpen = null;
      if (described === null) word.removeAttribute("aria-describedby");
      else word.setAttribute("aria-describedby", described);
    };
  }, [at, open, id]);

  const mount = useCallback((node: HTMLDivElement | null) => {
    tip.current = node;
    node?.showPopover?.();
  }, []);

  if (!open) return null;
  // Okno nad stroną zatrzymuje w sobie fokus i kliknięcia, więc dymek jego słowa stoi
  // w nim, a `popover` wynosi go ponad przycięcie i przesunięcie okna.
  const dialog = "showPopover" in HTMLElement.prototype && at?.word.closest('[role="dialog"]');
  return createPortal(
    <div
      {...rest}
      ref={mount}
      id={id}
      role="tooltip"
      popover="manual"
      className={cn(
        "fixed z-[100] flex w-max flex-col overflow-visible border bg-popover text-popover-foreground shadow-lg",
        className,
      )}
      onMouseLeave={hideSoon}
    >
      {/* Przerwa między słowem a dymkiem należy do dymka: wolny wskaźnik go nie gubi. */}
      <span aria-hidden style={{ position: "absolute", inset: `-${GAP}px 0`, zIndex: -1 }} />
      <div ref={text} className="min-h-0 overflow-y-auto overscroll-contain break-words px-3 py-2">
        {content}
      </div>
    </div>,
    dialog || document.body,
  );
}
