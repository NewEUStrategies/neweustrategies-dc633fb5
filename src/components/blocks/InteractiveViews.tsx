// Publiczne renderery dla Phase 4 batch 9:
// accordion, tabs, countdown, progress.

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useCallback,
  type KeyboardEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { displayText, hasContent } from "@/lib/content-model/displayText";
import { richTextHtml } from "@/lib/content-model/richTextHtml";
import type { Json } from "@/lib/blocks/types";
import { parseCountdownTarget } from "@/lib/events/countdown";
import { sanitizeHtml } from "@/lib/sanitize";
import { useRevealOnScroll } from "@/hooks/useRevealOnScroll";
import { MOTION_IDLE_TICK_MS, useMotionGate } from "@/lib/performance/motionGate";
import { ChevronDown } from "lucide-react";
import "@/lib/i18n-public";

type Lang = "pl" | "en";

const L = {
  pl: { days: "dni", hours: "godz.", minutes: "min", seconds: "s", expired: "Zakończono" },
  en: { days: "days", hours: "hrs", minutes: "min", seconds: "s", expired: "Ended" },
} as const;

// Shared HTML policy (forbids iframe/form/script/style + inline handlers),
// identical to the rest of the blocks engine - see lib/sanitize.
function clean(html: string): string {
  return sanitizeHtml(richTextHtml(html));
}

interface ItemLite {
  label: string;
  body: string;
}

function parseItems(raw: Json[] | undefined, key: "title" | "label"): ItemLite[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((i) => {
      const o = (i ?? {}) as Record<string, Json>;
      return { label: displayText(o[key]), body: displayText(o.body) };
    })
    .filter(hasContent);
}

// ===== Accordion =====

interface AccordionProps {
  items?: Json[];
  allowMultiple?: boolean;
  /** Język treści - napisy zastępcze idą w języku bloku, nie interfejsu. */
  lang?: Lang;
  cls?: string;
}

export function AccordionView({ items, allowMultiple = false, lang = "pl", cls }: AccordionProps) {
  const { t } = useTranslation();
  const parsed = useMemo(() => parseItems(items, "title"), [items]);
  const uid = useId();
  const [open, setOpen] = useState<Set<number>>(() => new Set());

  const toggle = useCallback(
    (idx: number) => {
      setOpen((prev) => {
        const next = new Set(prev);
        if (next.has(idx)) {
          next.delete(idx);
        } else {
          if (!allowMultiple) next.clear();
          next.add(idx);
        }
        return next;
      });
    },
    [allowMultiple],
  );

  if (parsed.length === 0) return null;

  return (
    <div className={`divide-y divide-border rounded-lg border border-border bg-card ${cls ?? ""}`}>
      {parsed.map((it, idx) => {
        const isOpen = open.has(idx);
        return (
          <div key={idx}>
            <button
              type="button"
              onClick={() => toggle(idx)}
              id={`${uid}-header-${idx}`}
              aria-expanded={isOpen}
              aria-controls={`${uid}-panel-${idx}`}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-muted/40 transition-colors"
            >
              <span>{it.label || t("blocksUi.accordionSection", { lng: lang, n: idx + 1 })}</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
                aria-hidden
              />
            </button>
            {/* Treść zwiniętej sekcji zostaje w HTML-u: wyszukiwarka i czytnik bez
                JavaScriptu inaczej nie wiedziały, że istnieje. */}
            <div
              id={`${uid}-panel-${idx}`}
              role="region"
              aria-labelledby={`${uid}-header-${idx}`}
              hidden={!isOpen}
              className="px-4 pb-4 pt-1 text-sm text-muted-foreground prose prose-sm max-w-none dark:prose-invert"
              dangerouslySetInnerHTML={{ __html: clean(it.body) }}
            />
          </div>
        );
      })}
    </div>
  );
}

// ===== Tabs =====

interface TabsProps {
  items?: Json[];
  orientation?: "horizontal" | "vertical";
  /** Język treści - napisy zastępcze idą w języku bloku, nie interfejsu. */
  lang?: Lang;
  cls?: string;
}

export function TabsView({ items, orientation = "horizontal", lang = "pl", cls }: TabsProps) {
  const { t } = useTranslation();
  const parsed = useMemo(() => parseItems(items, "label"), [items]);
  const [active, setActive] = useState(0);
  const uid = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  if (parsed.length === 0) return null;

  const vert = orientation === "vertical";
  // Przycięty do bieżącej listy: po usunięciu zakładek na kanwie buildera
  // żadna nie była wybrana, a wszystkie miały `tabIndex=-1`.
  const current = Math.min(active, parsed.length - 1);

  // Wzorzec WAI-ARIA „Tabs": niewybrane zakładki mają `tabIndex=-1`, więc
  // bez strzałek klawiatura w ogóle nie dochodziła do pozostałych paneli.
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = parsed.length - 1;
    const keys: Record<string, number> = {
      [vert ? "ArrowDown" : "ArrowRight"]: current === last ? 0 : current + 1,
      [vert ? "ArrowUp" : "ArrowLeft"]: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className={`${vert ? "flex gap-4" : "space-y-3"} ${cls ?? ""}`}>
      <div
        role="tablist"
        aria-orientation={orientation}
        className={
          vert
            ? "flex flex-col border-r border-border min-w-[140px]"
            : "flex flex-wrap gap-1 border-b border-border"
        }
      >
        {parsed.map((it, idx) => {
          const selected = idx === current;
          return (
            <button
              key={idx}
              ref={(node) => {
                tabRefs.current[idx] = node;
              }}
              role="tab"
              type="button"
              id={`${uid}-tab-${idx}`}
              aria-selected={selected}
              aria-controls={`${uid}-panel-${idx}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(idx)}
              onKeyDown={onTabKeyDown}
              className={[
                "text-sm font-medium px-3 py-2 transition-colors",
                vert ? "text-left border-r-2" : "border-b-2 -mb-px",
                selected
                  ? "text-primary border-primary"
                  : "text-muted-foreground border-transparent hover:text-foreground",
              ].join(" ")}
            >
              {it.label || t("blocksUi.tabFallback", { lng: lang, n: idx + 1 })}
            </button>
          );
        })}
      </div>
      <div className="flex-1">
        {parsed.map((it, idx) => (
          <div
            key={idx}
            role="tabpanel"
            id={`${uid}-panel-${idx}`}
            aria-labelledby={`${uid}-tab-${idx}`}
            hidden={idx !== current}
            className="text-sm text-foreground prose prose-sm max-w-none dark:prose-invert"
            dangerouslySetInnerHTML={{ __html: clean(it.body) }}
          />
        ))}
      </div>
    </div>
  );
}

// ===== Countdown =====

interface CountdownProps {
  targetAt?: string;
  label?: string;
  expiredText?: string;
  lang?: Lang;
  cls?: string;
}

function diff(
  target: number,
  now: number,
): { d: number; h: number; m: number; s: number; done: boolean } {
  const delta = Math.max(0, target - now);
  const done = delta === 0;
  const totalSec = Math.floor(delta / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return { d, h, m, s, done };
}

/**
 * Komórka pierwszego przejścia: DOKŁADNIE ta sama struktura i te same klasy co
 * `Cell` niżej, tylko bez wartości. Rozjazd struktury byłby tym samym defektem
 * co rozjazd tekstu.
 */
function PlaceholderCell({ unit }: { unit: string }) {
  return (
    <div className="flex flex-col items-center px-3 py-2 rounded-lg bg-card border border-border min-w-[64px]">
      <span className="text-2xl font-bold tabular-nums text-foreground">--</span>
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{unit}</span>
    </div>
  );
}

/**
 * Komórka z wartością. Na poziomie modułu, nie w renderze: komponent
 * definiowany w ciele `CountdownView` był co takt NOWYM typem, więc React
 * odmontowywał i montował od zera wszystkie cztery komórki co sekundę.
 */
function Cell({ value, unit }: { value: number; unit: string }) {
  return (
    <div className="flex flex-col items-center px-3 py-2 rounded-lg bg-card border border-border min-w-[64px]">
      <span className="text-2xl font-bold tabular-nums text-foreground">
        {value.toString().padStart(2, "0")}
      </span>
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{unit}</span>
    </div>
  );
}

export function CountdownView({ targetAt, label, expiredText, lang = "pl", cls }: CountdownProps) {
  const t = L[lang];
  const labelId = useId();
  const target = useMemo(() => parseCountdownTarget(targetAt ?? ""), [targetAt]);

  // „TERAZ" STARTUJE DOPIERO PO MONTAŻU, więc SSR i pierwszy render klienta są
  // identyczne (placeholdery „--"). Wcześniej `useState(() => Date.now())`
  // wpisywało do HTML-a SEKUNDY policzone na serwerze - a zegar Workers jest
  // kwantowany do ostatniego I/O i dokument jedzie do cache'a brzegowego na
  // godziny, więc klient MUSIAŁ policzyć inną liczbę. React 19 przy rozjeździe
  // tekstu porzuca całe serwerowe poddrzewo. Ten blok jedzie w SSR, bo jest
  // importowany eager do publicznego renderera bloków.
  //
  // Wzorzec przeniesiony 1:1 z `EventCountdownView` („SSR i pierwszy render
  // klienta są identyczne, więc hydratacja nigdy się nie rozjeżdża").
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (target === null) return;
    setNow(Date.now());
  }, [target]);
  // Bramka ruchu (P3.5): do pierwszej interakcji albo punktu ciszy zegar tyka
  // co minutę (cyfra sekund stoi), potem co sekundę. Samo otwarcie niczego
  // nie przelicza - pierwszy takt przychodzi pełną sekundę później.
  const motion = useMotionGate(target !== null);
  const tickMs = motion ? 1000 : MOTION_IDLE_TICK_MS;
  useEffect(() => {
    if (target === null) return;
    const id = window.setInterval(() => setNow(Date.now()), tickMs);
    return () => window.clearInterval(id);
  }, [target, tickMs]);

  if (target === null) return null;

  // Wzorzec WAI-ARIA `timer`: wartość zmieniająca się co sekundę NIE jest
  // regionem na żywo. Wcześniejsze `aria-live="polite"` kazało czytnikowi
  // ogłaszać każdy takt, więc zagłuszał resztę strony; `timer` ma domyślnie
  // `aria-live="off"` (wpisane jawnie dla czytników bez wartości domyślnej),
  // a czytelnik sprawdza licznik sam. Nazwa z etykiety bloku.
  const timerProps = {
    role: "timer",
    "aria-live": "off",
    "aria-labelledby": label ? labelId : undefined,
  } as const;

  // Pierwsze przejście (serwer + hydratacja): struktura ta sama, wartości
  // nieznane. Bez tego kroku placeholder i wynik miałyby różne drzewa.
  if (now === null) {
    return (
      <div className={`flex flex-col items-start gap-2 ${cls ?? ""}`}>
        {label ? (
          <span id={labelId} className="text-sm text-muted-foreground">
            {label}
          </span>
        ) : null}
        <div className="flex items-center gap-2" {...timerProps}>
          <PlaceholderCell unit={t.days} />
          <PlaceholderCell unit={t.hours} />
          <PlaceholderCell unit={t.minutes} />
          <PlaceholderCell unit={t.seconds} />
        </div>
      </div>
    );
  }

  const { d, h, m, s, done } = diff(target, now);
  const finished = expiredText && expiredText.trim() ? expiredText : t.expired;

  if (done) {
    // Koniec odliczania to jednorazowa zmiana stanu - `status` (uprzejmy region
    // na żywo) ogłasza go raz; kolejne takty renderują ten sam tekst, więc
    // drzewo dostępności się nie zmienia i nic nie jest powtarzane.
    return (
      <div
        role="status"
        className={`inline-flex items-center justify-center px-4 py-3 rounded-lg bg-muted text-sm font-medium text-foreground ${cls ?? ""}`}
      >
        {finished}
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-start gap-2 ${cls ?? ""}`}>
      {label ? (
        <span id={labelId} className="text-sm text-muted-foreground">
          {label}
        </span>
      ) : null}
      <div className="flex items-center gap-2" {...timerProps}>
        <Cell value={d} unit={t.days} />
        <Cell value={h} unit={t.hours} />
        <Cell value={m} unit={t.minutes} />
        <Cell value={s} unit={t.seconds} />
      </div>
    </div>
  );
}

// ===== Progress =====

interface ProgressProps {
  value?: number;
  label?: string;
  showValue?: boolean;
  color?: "primary" | "success" | "warning" | "danger";
  cls?: string;
}

const PROGRESS_COLORS: Record<NonNullable<ProgressProps["color"]>, string> = {
  primary: "bg-primary",
  success: "bg-emerald-500",
  warning: "bg-brand",
  danger: "bg-destructive",
};

export function ProgressView({
  value = 0,
  label,
  showValue = true,
  color = "primary",
  cls,
}: ProgressProps) {
  const v = Math.max(0, Math.min(100, value));
  const fill = PROGRESS_COLORS[color];
  // Wypełnienie animuje się od 0 przy pierwszym wejściu w viewport; SSR,
  // elementy widoczne od razu i prefers-reduced-motion pokazują stan końcowy
  // natychmiast (współdzielony wzorzec useRevealOnScroll - zero migotania).
  const { ref, state } = useRevealOnScroll<HTMLDivElement>(true);
  if (!label && v === 0) return null;
  return (
    <div ref={ref} className={`w-full space-y-1.5 ${cls ?? ""}`}>
      {label || showValue ? (
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-foreground">{label}</span>
          {showValue ? <span className="tabular-nums text-muted-foreground">{v}%</span> : null}
        </div>
      ) : null}
      <div
        className="w-full h-2 rounded-full bg-foreground/10 overflow-hidden"
        role="progressbar"
        aria-valuenow={v}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label || undefined}
      >
        <div
          className={`h-full ${fill} transition-[width] duration-700 ease-out motion-reduce:transition-none`}
          style={{ width: `${state === "armed" ? 0 : v}%` }}
        />
      </div>
    </div>
  );
}
