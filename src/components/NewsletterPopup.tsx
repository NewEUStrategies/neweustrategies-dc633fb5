// Popup REJESTRACJI konta (newsletter to w nim wyłącznie opcjonalny checkbox)
// w trzech układach:
// - "showcase" - galeria kadrów + formularz, 1:1 z projektem referencyjnym
// - "stacked"  - klasyczny dialog (okładka u góry, formularz pod nią)
// - "split"    - grafika po lewej, formularz po prawej
// Triggery: delay / scroll / exit-intent. Frequency gating w localStorage.
// Paleta: ciemna / jasna / automatyczna (motyw strony) - patrz popupDesign.
// Mountowany globalnie w __root.tsx.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { uiLang } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { useLocation } from "@tanstack/react-router";
import { useNewsletterSettings } from "@/hooks/useNewsletterSettings";
import { useAuth } from "@/hooks/useAuth";
import { trackNewsletterPopupEvent } from "@/lib/newsletter/popupTelemetry";
import {
  markNewsletterPopupClosedAutomatically,
  markNewsletterPopupDismissed,
  shouldShowNewsletterPopup,
} from "@/lib/newsletter/popupFrequency";
import "@/lib/i18n-signup-popup";
import { X, Send } from "@/lib/lucide-shim";
import { useFocusTrap } from "@/lib/a11y/useFocusTrap";
import { useBodyScrollLock } from "@/lib/a11y/useBodyScrollLock";
import { useTheme } from "@/components/ThemeProvider";
import { requestOverlaySlot, cancelOverlayRequest } from "@/lib/overlayCoordinator";
import { whenIdle } from "@/lib/ads/idle";
import { sinceNavigationStart } from "@/components/popups/sinceNavigationStart";
import { loadPopupContent, type PopupContent } from "@/lib/newsletter/popupContent";
import { warmPopupImages, POPUP_COVER_SIZES, POPUP_SIDE_SIZES } from "@/lib/newsletter/popupImages";
import { PopupImage } from "@/components/atoms/PopupImage";
import {
  effectivePopupMode,
  popupPaletteVars,
  resolvePopupDesign,
  resolvePopupPalette,
} from "@/lib/newsletter/popupDesignResolve";

// Per-visit guard: once the popup has been granted a slot in this app session,
// never re-arm its trigger on client-side navigation (mirrors PopupHost's
// shownRef). Survives route changes; resets on a full reload.
let shownThisSession = false;

// KOTWICA OPÓŹNIENIA (P3.8). Korzeń montuje popup dopiero przy pierwszej
// interakcji albo w punkcie ciszy (`useOverlayGates`), więc liczenie
// `popup_delay_seconds` od montażu przesuwałoby popup o cały czas do zatrzasku.
// PIERWSZE uzbrojenie w dokumencie liczy więc opóźnienie od startu nawigacji
// (`sinceNavigationStart` - w dokumencie prerenderowanym od aktywacji, nie od
// startu prerenderu), z podłogą 1 s od uzbrojenia (popup nie miga w klatce
// montażu). Kolejne uzbrojenia (nawigacja SPA, zmiana ustawień) liczą od
// siebie, jak dotąd.
let delayAnchoredToNavigation = false;
const MIN_TRIGGER_DELAY_MS = 1_000;

function triggerDelayMs(configuredMs: number): number {
  if (delayAnchoredToNavigation) return configuredMs;
  delayAnchoredToNavigation = true;
  return Math.max(MIN_TRIGGER_DELAY_MS, configuredMs - sinceNavigationStart());
}

export function NewsletterPopup() {
  const { data: s } = useNewsletterSettings();
  // P17: zaproszenie do założenia konta nie ma sensu dla kogoś, kto konto ma
  // i jest zalogowany. Bramka czyta wyłącznie USTALONĄ sesję - w trakcie
  // rozruchu (sesja jeszcze nieznana) popup i tak czeka na swój wyzwalacz,
  // a zmiana sesji przerywa oczekujące żądanie slotu (zależność efektu).
  const { session } = useAuth();
  const signedIn = session !== null;
  const { theme } = useTheme();
  const { i18n, t } = useTranslation();

  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState<PopupContent | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const releaseSlotRef = useRef<(() => void) | null>(null);
  useFocusTrap(panelRef, open);
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const viewport = window.visualViewport;
    let frame = 0;
    const revealFocusedField = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const target = document.activeElement;
        if (target instanceof HTMLElement && target !== panel && panel?.contains(target)) {
          target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        }
      });
    };
    // Native focus scrolling may leave a field clipped by the nested panel.
    // Resize also matters when the focused field stays active as height changes.
    panel?.addEventListener("focusin", revealFocusedField);
    window.addEventListener("resize", revealFocusedField);
    viewport?.addEventListener("resize", revealFocusedField);
    return () => {
      cancelAnimationFrame(frame);
      panel?.removeEventListener("focusin", revealFocusedField);
      window.removeEventListener("resize", revealFocusedField);
      viewport?.removeEventListener("resize", revealFocusedField);
    };
  }, [open]);

  // Jeden jezyk dla calego popupu: kod dla dzieci i serwera oraz wybor tresci
  // z blizniaczych kolumn. Dotad ta sama derywacja powtarzala sie w siedmiu
  // miejscach jako `lang`.
  const lang = uiLang(i18n.language);

  useEffect(() => {
    // Popup rejestracji jest niezależny od trybu newslettera (`mode`) - ten
    // steruje wyłącznie formularzem newslettera. Jedyną bramką jest własny
    // przełącznik popupu w Admin -> Popupy.
    if (!s?.popup_enabled) return;
    if (signedIn) return;

    if (
      loc.pathname.startsWith("/admin") ||
      loc.pathname.startsWith("/auth") ||
      loc.pathname.startsWith("/login")
    )
      return;
    if (shownThisSession) return;
    if (!shouldShowNewsletterPopup(s.popup_frequency_days)) return;

    // "impression" = popup kwalifikuje się do pokazania na tej odsłonie
    // (wszystkie bramki przeszły); "open" = faktycznie się pojawił.
    trackNewsletterPopupEvent({
      event: "impression",
      lang: lang,
      layout: s.popup_layout,
      source: "popup",
    });

    let timer: ReturnType<typeof setTimeout> | null = null;
    let onScroll: (() => void) | null = null;
    let onMouseLeave: ((e: MouseEvent) => void) | null = null;
    let disposed = false;
    let triggered = false;
    let prepared: Promise<PopupContent> | null = null;
    let warmTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelWarm: (() => void) | undefined;
    const prepare = () => {
      if (!prepared) {
        warmPopupImages(s);
        prepared = loadPopupContent(s).catch((error: unknown) => {
          prepared = null;
          throw error;
        });
      }
      return prepared;
    };
    // Use the existing trigger delay as preparation time. Data-saver visitors
    // only download resources when the trigger actually fires. No SSR fetch
    // or initial hydration work is added to the root route.
    //
    // Wyzwalacze scroll/exit-intent NIE mają czasu do odczekania, więc
    // przygotowanie (chunki treści popupu, obrazy) startuje na PIERWSZY sygnał
    // użytkownika - `scroll`, `pointermove` albo `touchstart` (P1.3, TP-4).
    // Dawniej szło po stałej 1 s od montażu, czyli zawsze w oknie pomiaru,
    // także u odwiedzającego, który nie przewinie ani nie ruszy myszą.
    // Wyzwalacz jest bez zmian, a przewinięcie albo ruch myszy do krawędzi
    // zawsze poprzedza wyzwolenie, więc przygotowanie startuje przed nim (w
    // najgorszym razie razem z nim - `trigger()` i tak czeka na `prepare()`).
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    const delayMs =
      s.popup_trigger === "delay"
        ? triggerDelayMs(Math.max(MIN_TRIGGER_DELAY_MS, s.popup_delay_seconds * 1000))
        : 0;
    function warm() {
      cancelWarm = whenIdle(() => {
        void prepare().catch(() => {});
      }, 500);
    }
    function stopWarmSignals() {
      window.removeEventListener("scroll", onFirstSignal);
      window.removeEventListener("pointermove", onFirstSignal);
      window.removeEventListener("touchstart", onFirstSignal);
    }
    function onFirstSignal() {
      stopWarmSignals();
      warm();
    }
    if (!connection?.saveData) {
      if (s.popup_trigger === "delay") {
        warmTimer = setTimeout(warm, Math.max(0, delayMs - 1500));
      } else {
        const passive: AddEventListenerOptions = { passive: true };
        window.addEventListener("scroll", onFirstSignal, passive);
        window.addEventListener("pointermove", onFirstSignal, passive);
        window.addEventListener("touchstart", onFirstSignal, passive);
      }
    }

    // The trigger only ASKS to open - the overlay coordinator defers the
    // grant behind the consent banner / another marketing overlay.
    const trigger = () => {
      if (triggered) return;
      triggered = true;
      // A complete panel (including its close button and focus targets) must
      // be ready before taking over the page. Failed imports leave it usable.
      void prepare()
        .then((ready) => {
          if (disposed) return;
          return requestOverlaySlot("newsletter-popup", { marketing: true, priority: 0 }).then(
            (release) => {
              if (disposed) {
                release();
                return;
              }
              shownThisSession = true;
              releaseSlotRef.current = release;
              setContent(ready);
              setOpen(true);
              trackNewsletterPopupEvent({
                event: "open",
                lang: lang,
                layout: s.popup_layout,
                source: "popup",
              });
            },
          );
        })
        .catch(() => {
          if (disposed) return;
          trackNewsletterPopupEvent({
            event: "error",
            lang,
            layout: s.popup_layout,
            source: "popup",
            errorCode: "content_load_failed",
          });
        });
    };

    if (s.popup_trigger === "delay") {
      timer = setTimeout(trigger, delayMs);
    } else if (s.popup_trigger === "scroll") {
      onScroll = () => {
        const doc = document.documentElement;
        const total = doc.scrollHeight - doc.clientHeight;
        if (total <= 0) return;
        const pct = (window.scrollY / total) * 100;
        if (pct >= Math.max(1, s.popup_scroll_percent)) {
          trigger();
          if (onScroll) window.removeEventListener("scroll", onScroll);
        }
      };
      window.addEventListener("scroll", onScroll, { passive: true });
    } else if (s.popup_trigger === "exit-intent") {
      onMouseLeave = (e: MouseEvent) => {
        if (e.clientY <= 0) {
          trigger();
          if (onMouseLeave) document.removeEventListener("mouseleave", onMouseLeave);
        }
      };
      document.addEventListener("mouseleave", onMouseLeave);
    }

    return () => {
      disposed = true;
      cancelOverlayRequest("newsletter-popup");
      if (timer) clearTimeout(timer);
      if (warmTimer) clearTimeout(warmTimer);
      stopWarmSignals();
      cancelWarm?.();
      if (onScroll) window.removeEventListener("scroll", onScroll);
      if (onMouseLeave) document.removeEventListener("mouseleave", onMouseLeave);
    };
  }, [s, loc.pathname, lang, signedIn]);

  // `pickLocalized` zamiast recznego warunku: puste tlumaczenie (albo ciag
  // z samych spacji) siega po drugi jezyk, zamiast pokazac popup bez tytulu.
  const title = pickLocalized(s, "popup_title", lang);
  const desc = pickLocalized(s, "popup_description", lang);
  // Dwie drogi zakończenia (`src/lib/newsletter/popupFrequency.ts`): `close` to
  // wybór odwiedzającego (X, tło, Escape) - zapis wyboru zawsze; `endDisplay`
  // to zakończenie bez jego działania - limit na urządzeniu tylko za zgodą
  // marketingową, inaczej w pamięci karty.
  const finish = useCallback((byUser: boolean) => {
    if (byUser) markNewsletterPopupDismissed();
    else markNewsletterPopupClosedAutomatically();
    setOpen(false);
    setContent(null);
    releaseSlotRef.current?.();
    releaseSlotRef.current = null;
  }, []);
  const close = useCallback(() => finish(true), [finish]);

  // A route change or disabling the popup ends its display. In particular,
  // a link to /login must not leave the signup modal above the new page.
  useEffect(() => {
    if (releaseSlotRef.current) finish(false);
  }, [loc.pathname, s?.popup_enabled, s?.popup_layout, s?.popup_doc, finish]);

  useEffect(
    () => () => {
      releaseSlotRef.current?.();
      releaseSlotRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!s?.popup_enabled || !open || !content) return null;
  // Popup nie zamyka się sam: po udanym zapisie zostaje otwarty z komunikatem
  // sukcesu, a użytkownik zamyka go świadomie (X lub Esc).
  const onSuccess = () => {
    markNewsletterPopupDismissed();
  };

  const showcase = s.popup_layout === "showcase";
  const split = s.popup_layout === "split";
  const eyebrow = pickLocalized(s, "popup_eyebrow", lang) || "Newsletter";

  // Paleta: kolumny = wariant ciemny, popup_design.light = jasny, "auto"
  // podąża za motywem strony. Jedna funkcja obsługuje wszystkie układy.
  const design = resolvePopupDesign(s.popup_design);
  const mode = effectivePopupMode(design, theme);
  const palette = resolvePopupPalette(s, mode);
  const radiusPx = Math.max(0, s.popup_border_radius_px ?? 6);
  const popupStyle: React.CSSProperties = {
    backgroundColor: palette.bg,
    color: palette.fg,
    borderRadius: `${radiusPx}px`,
    ...popupPaletteVars(palette, radiusPx),
  };

  const popupBody =
    content.kind === "showcase" ? (
      <content.Component
        settings={s}
        lang={lang}
        mode={mode}
        onClose={close}
        onSuccess={onSuccess}
        titleId="nl-popup-title"
      />
    ) : content.kind === "document" ? (
      s.popup_doc ? (
        <content.Component doc={s.popup_doc} settings={s} lang={lang} source="popup" />
      ) : null
    ) : (
      <content.Component settings={s} lang={lang} onSuccess={onSuccess} />
    );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nl-popup-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in"
      style={{ backgroundColor: palette.overlay }}
      onClick={close}
    >
      {showcase ? (
        // Panel showcase w całości pochodzi ze wspólnego komponentu - dokładnie
        // ten sam markup renderuje podgląd w panelu admina.
        // Na telefonie panel przewija się w pionie; `overflow-x-clip`
        // + `overscroll-contain` odbierają mu przy tym możliwość przesuwania
        // w poziomie (samo `overflow-y: auto` wymusza `overflow-x: auto`).
        <div
          ref={panelRef}
          className="my-4 w-full max-h-[92vh] overflow-y-auto overflow-x-clip overscroll-contain md:overflow-visible"
          style={{ maxWidth: `${design.panel.maxWidthPx}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          {popupBody}
        </div>
      ) : (
        <div
          ref={panelRef}
          className={
            split
              ? "relative w-full max-w-4xl my-4 max-h-[92vh] overflow-y-auto md:overflow-hidden shadow-2xl border border-white/10 grid grid-cols-1 md:grid-cols-2"
              : "relative w-full max-w-lg my-4 max-h-[92vh] overflow-y-auto shadow-2xl border border-white/10"
          }
          style={popupStyle}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label={t("common.close")}
            onClick={close}
            // Bez domyślnego niebieskiego ringu przeglądarki - focus-visible
            // rysujemy sami w kolorze palety popupu.
            className="absolute top-3 right-3 z-20 h-9 w-9 rounded-[6px] bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nl-accent,#FA9346)]"
            style={{ color: palette.fg, WebkitTapHighlightColor: "transparent" }}
          >
            <X className="w-4 h-4" />
          </button>

          {s.popup_doc ? (
            <div className="p-6 lg:p-8 space-y-3 md:max-h-[92vh] md:overflow-y-auto">
              {popupBody}
            </div>
          ) : split ? (
            <>
              <div
                className="relative h-40 sm:h-56 md:h-auto md:min-h-[560px] bg-cover bg-center"
                style={{
                  backgroundImage: `linear-gradient(135deg, ${palette.gradFrom}, ${palette.gradTo})`,
                }}
                aria-hidden="true"
              >
                {s.popup_side_image_url && (
                  <PopupImage
                    src={s.popup_side_image_url}
                    sizes={POPUP_SIDE_SIZES}
                    fetchPriority="high"
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
                {!s.popup_side_image_url && (
                  <div className="absolute inset-0 flex items-center justify-center p-6 md:p-8 text-center">
                    <div className="space-y-2">
                      <div
                        className="text-[10px] sm:text-xs uppercase tracking-[0.3em]"
                        style={{ color: palette.muted }}
                      >
                        {eyebrow}
                      </div>
                      <div
                        className="font-display text-xl sm:text-2xl md:text-3xl"
                        style={{ color: palette.fg }}
                      >
                        {title}
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="p-5 sm:p-6 md:p-8 lg:p-10 md:max-h-[92vh] md:overflow-y-auto">
                <div className="flex items-start justify-between gap-3 mb-2 pr-10 md:pr-0">
                  <h2
                    id="nl-popup-title"
                    className="font-display text-2xl sm:text-3xl leading-tight"
                  >
                    {title}
                  </h2>
                  <Send
                    className="w-6 h-6 sm:w-7 sm:h-7 shrink-0 mt-1"
                    style={{ color: palette.accent }}
                  />
                </div>
                {desc && (
                  <p className="text-sm mb-5 leading-relaxed" style={{ color: palette.muted }}>
                    {desc}
                  </p>
                )}
                {popupBody}
              </div>
            </>
          ) : (
            <>
              {s.popup_cover_url && (
                <PopupImage
                  src={s.popup_cover_url}
                  sizes={POPUP_COVER_SIZES}
                  fetchPriority="high"
                  alt=""
                  width={800}
                  height={350}
                  className="w-full aspect-[16/7] object-cover"
                />
              )}
              <div className="p-6 lg:p-8 space-y-3">
                <h2 id="nl-popup-title" className="font-display text-2xl">
                  {title}
                </h2>
                {desc && (
                  <p className="text-sm" style={{ color: palette.muted }}>
                    {desc}
                  </p>
                )}
                {popupBody}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
