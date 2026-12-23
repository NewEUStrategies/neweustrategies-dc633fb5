// Wspólny model obu widgetów odliczania (`event-countdown` i karty): skąd jest
// data, w której z trzech faz jest wydarzenie i czego brakuje redaktorowi.
//
// Koniec ma znaczenie: licznik znał tylko start, więc po dojściu do zera
// zapraszał do udziału także tygodnie po wydarzeniu.
//
// KANWA CZYTA INNYM ZAPYTANIEM NIŻ STRONA (jak `PromoCardView`): picker
// pozwala wybrać szkic, a publiczne zapytanie szkicu nie odda.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { WidgetContent } from "@/lib/builder/types";
import {
  eventByIdForCanvasQueryOptions,
  eventByIdQueryOptions,
  type EventListRow,
} from "@/lib/builder/eventsQuery";
import {
  countdownParts,
  eventEndMs,
  eventPhase,
  parseCountdownTarget,
  type CountdownParts,
  type EventPhase,
} from "@/lib/events/countdown";
import { useBuilderMode } from "@/lib/content-model/editorCanvas";
import { MOTION_IDLE_TICK_MS, useMotionGate } from "@/lib/performance/motionGate";
import { safeUrl } from "@/lib/sanitize";
import { getBool, getStr, type Lang } from "./frame";

export function locStr(c: WidgetContent, base: string, lang: Lang): string {
  return getStr(c, `${base}_${lang}`) || getStr(c, `${base}_pl`) || getStr(c, `${base}_en`);
}

export type CountdownHintKey =
  "countdownDate" | "pickEvent" | "eventMissing" | "eventDraft" | "countdownHidden" | "loadFailed";

export interface EventCountdown {
  eventId: string;
  eventRow: EventListRow | null;
  title: string;
  startMs: number | null;
  /** `null` w SSR i w pierwszym renderze klienta - wtedy widok rysuje „--". */
  nowMs: number | null;
  phase: EventPhase;
  parts: CountdownParts | null;
  href: string;
  /** Napis redaktora na przycisku; pusty = napis domyślny danej fazy. */
  ctaLabel: string;
  /** Komunikat redaktora na tę fazę; pusty = napis domyślny. */
  phaseText: string;
  /** Czytelnik nie widzi widgetu: brak daty albo „ukryj po zakończeniu". */
  hidden: boolean;
  /** Podpowiedź dla redaktora (`builder.eventHints.*`), wyłącznie w kanwie. */
  hint: CountdownHintKey | null;
}

/** Tekst redaktora; fabryczny „Wydarzenie trwa!" nie jest jego decyzją. */
function authored(c: WidgetContent, base: string, lang: Lang, factory: string): string {
  const value = locStr(c, base, lang);
  return value === factory ? "" : value;
}

export function useEventCountdown(
  c: WidgetContent,
  lang: Lang,
  { liveDefault, ticking = true }: { liveDefault: string; ticking?: boolean },
): EventCountdown {
  const inBuilder = useBuilderMode() !== null;
  const eventMode = getStr(c, "mode") === "event";
  const eventId = eventMode ? getStr(c, "eventId") : "";

  const publicQ = useQuery({
    ...eventByIdQueryOptions(eventId),
    enabled: !!eventId && !inBuilder,
  });
  const canvasQ = useQuery({
    ...eventByIdForCanvasQueryOptions(eventId),
    enabled: !!eventId && inBuilder,
  });
  const eventRow = (eventId ? (inBuilder ? canvasQ.data : publicQ.data) : null) ?? null;

  const startMs = parseCountdownTarget(
    eventMode ? (eventRow?.starts_at ?? "") : getStr(c, "targetAt"),
  );
  const endMs = startMs === null ? null : eventEndMs(startMs, eventRow?.ends_at);

  // „Teraz" startuje dopiero po montażu - SSR i pierwszy render klienta są
  // identyczne (placeholdery), więc hydratacja nigdy się nie rozjeżdża.
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    if (startMs !== null) setNowMs(Date.now());
  }, [startMs]);
  const phase =
    startMs === null || endMs === null || nowMs === null
      ? "before"
      : eventPhase(startMs, endMs, nowMs);

  // Bramka ruchu (P3.5): do pierwszej interakcji albo punktu ciszy zegar tyka
  // co minutę (cyfra sekund stoi), potem co sekundę. Samo otwarcie niczego
  // nie przelicza - pierwszy takt sekundnika przychodzi pełną sekundę później.
  // Po starcie i bez licznika na ekranie wystarczy takt pilnujący zmiany fazy.
  const counting = startMs !== null && ticking;
  const motion = useMotionGate(counting);
  const everySecond = counting && phase === "before" && getBool(c, "showSeconds", true);
  const tickMs = !motion ? MOTION_IDLE_TICK_MS : everySecond ? 1000 : 30_000;
  useEffect(() => {
    if (startMs === null) return;
    const interval = window.setInterval(() => setNowMs(Date.now()), tickMs);
    return () => window.clearInterval(interval);
  }, [startMs, tickMs]);

  const eventTitle = eventRow
    ? lang === "pl"
      ? eventRow.title_pl || eventRow.title_en
      : eventRow.title_en || eventRow.title_pl
    : "";
  const eventHref = eventRow ? `/events/${eventRow.slug}` : "";
  const ended = phase === "ended";
  // Po wydarzeniu przycisk prowadzi na jego stronę, a nie do zapisów. Ręczna
  // data nie musi być wydarzeniem (koniec promocji, nabór), więc tam zostaje
  // to, co wpisał redaktor - także jego tekst „po odliczaniu".
  const overEvent = ended && eventMode;
  const hiddenAfterEnd = ended && getBool(c, "hideAfterEnd", false);

  let hint: CountdownHintKey | null = null;
  if (eventMode && !eventId) hint = "pickEvent";
  else if (eventMode && canvasQ.isError && !eventRow) hint = "loadFailed";
  else if (eventMode && canvasQ.isSuccess && !eventRow) hint = "eventMissing";
  else if (startMs === null) hint = eventMode ? null : "countdownDate";
  else if (canvasQ.data && canvasQ.data.status !== "published") hint = "eventDraft";
  else if (hiddenAfterEnd) hint = "countdownHidden";

  return {
    eventId,
    eventRow,
    title: locStr(c, "title", lang) || eventTitle,
    startMs,
    nowMs,
    phase,
    parts: startMs !== null && nowMs !== null ? countdownParts(startMs, nowMs) : null,
    href: overEvent ? eventHref : safeUrl(getStr(c, "href"), "") || eventHref,
    ctaLabel: overEvent ? "" : locStr(c, "ctaLabel", lang),
    phaseText: ended
      ? locStr(c, "endedText", lang) ||
        (eventMode ? "" : authored(c, "doneText", lang, liveDefault))
      : locStr(c, "doneText", lang),
    hidden: startMs === null || hiddenAfterEnd,
    hint: inBuilder ? hint : null,
  };
}
