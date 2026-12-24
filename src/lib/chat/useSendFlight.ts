// Lot wiadomości spina dwa miejsca, które się nie znają: pole wpisywania (skąd)
// i listę (dokąd, gdy wiersz już stoi). Plan powstaje przy wysłaniu, start - w
// liście, w tej samej klatce co nowy wiersz.
import { useMemo, useRef, type RefObject } from "react";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import type { SendMessageInput } from "./useMessages";
import { flightOrigin, fly, lift, type FlightOrigin } from "./sendMotion";
import { canAnimate, FLIGHT_MS } from "./threadMotion";

/** Tyle najwyżej mija od „Wyślij" do dymka w wątku, także na wolnym telefonie. */
const TAKEOFF_MS = 1000;

export interface ThreadFlight {
  /** Startuje zaplanowany lot; `false` = ta wiadomość wchodzi zwykłym uniesieniem. */
  start: (messageId: string, bubble: HTMLElement) => boolean;
  /** Podnosi kopie, które jeszcze lecą, gdy historia przesuwa się wyżej. */
  lift: (by: number) => void;
  /** Od „Wyślij" do lądowania: pole się wtedy zwija, a wątek ma nie skoczyć. */
  busy: () => boolean;
}

export interface SendFlight {
  layerRef: RefObject<HTMLDivElement | null>;
  plan: (messageId: string, input: SendMessageInput) => void;
  flight: ThreadFlight;
}

export function useSendFlight(): SendFlight {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const plannedRef = useRef<{ messageId: string; origin: FlightOrigin | null } | null>(null);
  const busyUntilRef = useRef(0);
  const reducedMotion = usePrefersReducedMotion();
  return useMemo(
    () => ({
      layerRef,
      plan: (messageId, input) => {
        const root = layerRef.current?.parentElement;
        if (!root || reducedMotion) return;
        const origin = flightOrigin(root, { body: input.body, withFiles: !!input.files?.length });
        plannedRef.current = { messageId, origin };
        busyUntilRef.current = performance.now() + TAKEOFF_MS;
      },
      flight: {
        start: (messageId, bubble) => {
          const layer = layerRef.current;
          const planned = plannedRef.current;
          if (!layer || planned?.messageId !== messageId) return false;
          plannedRef.current = null;
          busyUntilRef.current = performance.now() + FLIGHT_MS;
          if (!planned.origin || !canAnimate(bubble)) return false;
          fly(layer, bubble, planned.origin);
          return true;
        },
        lift: (by) => {
          if (layerRef.current) lift(layerRef.current, by);
        },
        // Kopia liczy czas od pierwszej namalowanej klatki, więc na wolnym telefonie
        // leci jeszcze, gdy termin od „Wyślij" już minął.
        busy: () =>
          performance.now() < busyUntilRef.current || !!layerRef.current?.childElementCount,
      },
    }),
    [reducedMotion],
  );
}
