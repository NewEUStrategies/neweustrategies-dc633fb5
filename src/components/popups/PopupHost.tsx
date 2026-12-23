// Public host for builder popups. Mounted once in __root.tsx (lazy).
//
// Every page view: pick the first active popup whose targeting matches
// (path / device / audience) and whose frequency cap allows a show, wire its
// trigger (immediate / delay / scroll / exit-intent) and render the popup's
// builder document in a modal once it fires. Dismissal is remembered in
// localStorage per popup (settings.frequencyDays).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useLocation } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { BuilderRenderer } from "@/components/builder/organisms/BuilderRenderer";
import { beaconPopupEvent } from "@/lib/analytics/events";
import { useAuth } from "@/hooks/useAuth";
import { X } from "@/lib/lucide-shim";
import { isEmptyDocument, type Device } from "@/lib/builder/types";
import { useFocusTrap } from "@/lib/a11y/useFocusTrap";
import { useBodyScrollLock } from "@/lib/a11y/useBodyScrollLock";
import { requestOverlaySlot, cancelOverlayRequest } from "@/lib/overlayCoordinator";
import { sinceNavigationStart } from "./sinceNavigationStart";
import {
  evaluatePopupTargeting,
  isPopupFrequencyOk,
  markPopupClosedAutomatically,
  markPopupDismissed,
  POPUP_WIDTH_PX,
  useActivePopups,
  type BuilderPopup,
} from "@/lib/builder/popups";

// KOTWICA OPÓŹNIENIA (P3.8). Host montuje się dopiero przy pierwszej
// interakcji albo w punkcie ciszy (`useOverlayGates` w `__root.tsx`), więc
// PIERWSZE uzbrojenie wyzwalacza w dokumencie liczy `delay` od startu nawigacji
// (`sinceNavigationStart` - w dokumencie prerenderowanym od aktywacji), z podłogą
// 400 ms od uzbrojenia - tą samą, co
// `immediate`. Popup `immediate` pojawia się więc ~400 ms po otwarciu
// zatrzasku (dawniej ~400 ms po `load`). Kolejne uzbrojenia (nawigacja SPA)
// liczą od siebie, jak dotąd.
const IMMEDIATE_DELAY_MS = 400;
let delayAnchoredToNavigation = false;

function triggerDelayMs(configuredMs: number): number {
  if (delayAnchoredToNavigation) return configuredMs;
  delayAnchoredToNavigation = true;
  return Math.max(IMMEDIATE_DELAY_MS, configuredMs - sinceNavigationStart());
}

function viewportDevice(): Device {
  if (typeof window === "undefined") return "desktop";
  if (window.innerWidth < 768) return "mobile";
  if (window.innerWidth < 1024) return "tablet";
  return "desktop";
}

export function PopupHost() {
  const { i18n } = useTranslation();
  const { session } = useAuth();
  const loc = useLocation();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState<BuilderPopup | null>(null);
  // Popups already shown (or dismissed) in this app session - never re-trigger
  // on client-side navigation within the same visit.
  const shownRef = useRef<Set<string>>(new Set());
  const panelRef = useRef<HTMLDivElement | null>(null);
  const releaseSlotRef = useRef<(() => void) | null>(null);

  useEffect(() => setMounted(true), []);

  const onAdminSurface = loc.pathname.startsWith("/admin") || loc.pathname.startsWith("/login");
  const { data: popups } = useActivePopups(mounted && !onAdminSurface);

  const lang: "pl" | "en" = (i18n.language ?? "pl").startsWith("pl") ? "pl" : "en";

  // First eligible popup for this page view.
  const candidate = useMemo(() => {
    if (!mounted || onAdminSurface || open || !popups?.length) return null;
    const ctx = { path: loc.pathname, device: viewportDevice(), isLoggedIn: !!session };
    return (
      popups.find(
        (p) =>
          !shownRef.current.has(p.id) &&
          // Runtime fallback for "no document yet": an active popup whose
          // builder document is empty is silently skipped (never render an
          // empty modal to a visitor). The admin editor surfaces this as a
          // create-first-section empty state instead.
          !isEmptyDocument(p.builder_data) &&
          evaluatePopupTargeting(p.settings, ctx) &&
          isPopupFrequencyOk(p.id, p.settings.frequencyDays),
      ) ?? null
    );
  }, [mounted, onAdminSurface, open, popups, loc.pathname, session]);

  // Wire the candidate's trigger.
  useEffect(() => {
    if (!candidate) return;
    const s = candidate.settings;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let onScroll: (() => void) | null = null;
    let onMouseLeave: ((e: MouseEvent) => void) | null = null;

    let disposed = false;
    // fire() only ASKS to open - the overlay coordinator defers the grant
    // behind the consent banner / another marketing overlay (e.g. the
    // newsletter popup), so overlays never stack.
    const fire = () => {
      // Targeted builder popups outrank the generic newsletter popup (priority 1).
      void requestOverlaySlot(`builder-popup:${candidate.id}`, {
        marketing: true,
        priority: 1,
      }).then((release) => {
        if (disposed) {
          release();
          return;
        }
        shownRef.current.add(candidate.id);
        releaseSlotRef.current = release;
        setOpen(candidate);
        beaconPopupEvent("view", candidate.id);
      });
    };

    if (s.trigger === "immediate") {
      timer = setTimeout(fire, triggerDelayMs(IMMEDIATE_DELAY_MS));
    } else if (s.trigger === "delay") {
      timer = setTimeout(fire, triggerDelayMs(Math.max(1, s.delaySeconds) * 1000));
    } else if (s.trigger === "scroll") {
      onScroll = () => {
        const el = document.documentElement;
        const total = el.scrollHeight - el.clientHeight;
        if (total <= 0) return;
        if ((window.scrollY / total) * 100 >= s.scrollPercent) {
          fire();
          if (onScroll) window.removeEventListener("scroll", onScroll);
        }
      };
      window.addEventListener("scroll", onScroll, { passive: true });
    } else if (s.trigger === "exit-intent") {
      onMouseLeave = (e: MouseEvent) => {
        if (e.clientY <= 0) {
          fire();
          if (onMouseLeave) document.removeEventListener("mouseleave", onMouseLeave);
        }
      };
      document.addEventListener("mouseleave", onMouseLeave);
    }

    return () => {
      disposed = true;
      cancelOverlayRequest(`builder-popup:${candidate.id}`);
      if (timer) clearTimeout(timer);
      if (onScroll) window.removeEventListener("scroll", onScroll);
      if (onMouseLeave) document.removeEventListener("mouseleave", onMouseLeave);
    };
  }, [candidate]);

  // `close` = wybór odwiedzającego (X, tło, Escape) - zapis wyboru zawsze;
  // zmiana trasy przy otwartym popupie to zakończenie bez jego działania -
  // limit na urządzeniu tylko za zgodą marketingową (`popups.ts`).
  const finish = useCallback((byUser: boolean) => {
    setOpen((prev) => {
      if (prev) {
        if (byUser) markPopupDismissed(prev.id);
        else markPopupClosedAutomatically(prev.id);
      }
      return null;
    });
    releaseSlotRef.current?.();
    releaseSlotRef.current = null;
  }, []);
  const close = useCallback(() => finish(true), [finish]);

  useEffect(() => {
    if (releaseSlotRef.current) finish(false);
  }, [loc.pathname, finish]);

  useEffect(
    () => () => {
      releaseSlotRef.current?.();
      releaseSlotRef.current = null;
    },
    [],
  );

  // Escape closes; focus trap moves focus in on open and restores it on close.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);
  useFocusTrap(panelRef, !!open);
  useBodyScrollLock(!!open);

  // Growth analytics: a click on any CTA (link/button) inside the panel - other
  // than the close control - counts as one conversion for this showing.
  useEffect(() => {
    if (!open) return;
    const node = panelRef.current;
    if (!node) return;
    let converted = false;
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest("a[href], button");
      if (!el || el.getAttribute("data-popup-close") === "true") return;
      if (converted) return;
      converted = true;
      beaconPopupEvent("conversion", open.id);
    };
    node.addEventListener("click", onClick);
    return () => node.removeEventListener("click", onClick);
  }, [open]);

  if (!open) return null;

  const s = open.settings;

  const alignClass =
    s.position === "top"
      ? "items-start pt-10"
      : s.position === "bottom"
        ? "items-end pb-10"
        : "items-center";

  const panelStyle: CSSProperties & Record<"--nes-stretch", string> = {
    width: "100%",
    maxWidth: `${POPUP_WIDTH_PX[s.width]}px`,
    borderRadius: `${s.borderRadiusPx}px`,
    // Sekcja rozciągnięta kończy się na krawędzi popupu.
    "--nes-stretch": "50%",
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={open.name}
      className={`fixed inset-0 z-[100] flex justify-center p-4 backdrop-blur-sm animate-in fade-in ${alignClass}`}
      style={{ backgroundColor: s.overlayColor }}
      onClick={s.closeOnOverlay ? close : undefined}
    >
      <div
        ref={panelRef}
        className="relative max-h-[92vh] overflow-y-auto bg-background text-foreground shadow-2xl border border-border animate-in zoom-in-95"
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Przycisk zamkniecia jest wymuszany, gdy klikniecie tla NIE zamyka
            popupu - inaczej na urzadzeniu dotykowym (bez klawisza Escape) popup
            bylby niemozliwy do zamkniecia (pulapka a11y/UX). */}
        {(s.showCloseButton || !s.closeOnOverlay) && (
          <button
            type="button"
            data-popup-close="true"
            aria-label={lang === "pl" ? "Zamknij" : "Close"}
            onClick={close}
            className="absolute top-3 right-3 z-20 h-9 w-9 rounded-[6px] bg-foreground/10 hover:bg-foreground/20 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        {/* Urządzenie z okna, jak `@media`: okno 420-1080 px na komputerze
            dostawało ustawienia telefonu albo tabletu. */}
        <BuilderRenderer doc={open.builder_data} lang={lang} deviceFromWindow />
      </div>
    </div>
  );
}
