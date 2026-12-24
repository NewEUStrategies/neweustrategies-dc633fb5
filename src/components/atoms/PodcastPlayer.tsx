import { PlatformSelect } from "@/components/ui/platform-select";
// HTML5 audio podcast player atom - variants: mini/full/sticky.
// World-class UX: keyboard accessible, A11Y labelled, speed control,
// 15s skip, seek slider, time display.
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Play, Pause, Rewind, FastForward, Volume2, VolumeX } from "lucide-react";
import { formatDuration } from "@/lib/podcast/types";
import { ensureI18n as ensurePlayerI18n } from "@/lib/i18n-podcast-player";
import { announcePlayback, subscribePlayback } from "@/lib/audio/playbackBus";
import { hasCategoryConsent } from "@/lib/ads/consent";
import { AUDIO_POSITION_KEY_PREFIX } from "@/lib/consent/consentScopedStorage";
import {
  PLAYBACK_RATES,
  DEFAULT_PLAYBACK_RATE,
  readStoredPlaybackRate,
  writeStoredPlaybackRate,
} from "@/lib/audio/playbackRate";

type Variant = "mini" | "full" | "sticky";

/** Przyciski obok listy prędkości mają jej wysokość (35 px, na dotyku 44 px). */
const ROUND_BUTTON =
  "flex h-(--form-field-height) w-(--form-field-height) shrink-0 items-center justify-center rounded-full hover:bg-muted";

interface Props {
  src: string;
  variant?: Variant;
  initialDuration?: number;
  title?: string;
  /** Cover art shown on the OS lock screen / media session, when available. */
  coverUrl?: string | null;
  showSpeed?: boolean;
  autoPlay?: boolean;
  className?: string;
  lang?: "pl" | "en";
  /**
   * Rejestruje zewnętrzny seek (sekundy) - lista rozdziałów na stronie
   * odcinka przeskakuje nim do znacznika i od razu startuje odtwarzanie.
   */
  registerSeek?: (seek: (seconds: number) => void) => void;
}

// Tempo odtwarzania jest wspólną preferencją wszystkich playerów
// (localStorage "audio-rate", patrz src/lib/audio/playbackRate.ts) - czytelnik
// ustawia raz i obowiązuje w podcastach oraz globalnym odtwarzaczu TTS.

// Trwałość pozycji odtwarzania per `src` (localStorage). Wspólny prefiks klucza
// z globalnym playerem TTS. Dostęp chroniony pod kątem SSR i trybu prywatnego,
// a odczyt i zapis - zgodą funkcjonalną (pozycja zapisuje się sama, bez
// działania słuchacza; uzasadnienie w `src/lib/audio/positionMemory.ts`).
const POSITION_KEY_PREFIX = AUDIO_POSITION_KEY_PREFIX;
// Poniżej tego progu (s) nie zapisujemy/nie przywracamy - offset jest trywialny.
const POSITION_MIN_SECONDS = 5;
// Odstęp od końca (s), przy którym uznajemy materiał za "prawie skończony".
const POSITION_END_MARGIN = 5;
// Throttle zapisu pozycji (ms).
const POSITION_SAVE_INTERVAL = 5000;

function positionKey(src: string): string {
  return `${POSITION_KEY_PREFIX}${src}`;
}

function readStoredPosition(src: string): number {
  if (typeof window === "undefined") return 0;
  if (!hasCategoryConsent("functional")) return 0;
  try {
    const raw = window.localStorage.getItem(positionKey(src));
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function writeStoredPosition(src: string, seconds: number): void {
  if (typeof window === "undefined") return;
  if (!hasCategoryConsent("functional")) return;
  try {
    window.localStorage.setItem(positionKey(src), String(Math.floor(seconds)));
  } catch {
    /* private mode / quota - ignorujemy */
  }
}

function clearStoredPosition(src: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(positionKey(src));
  } catch {
    /* noop */
  }
}

/** Czy pozycja `t` w materiale o długości `dur` warta jest zapisania/przywrócenia. */
function isRestorablePosition(t: number, dur: number): boolean {
  if (t <= POSITION_MIN_SECONDS) return false;
  if (Number.isFinite(dur) && dur > 0 && t >= dur - POSITION_END_MARGIN) return false;
  return true;
}

export function PodcastPlayer({
  src,
  variant = "full",
  initialDuration = 0,
  title,
  coverUrl,
  showSpeed = true,
  autoPlay = false,
  className,
  lang = "pl",
  registerSeek,
}: Props) {
  // Rejestracja slownika w chunku odtwarzacza (nie w entry) - patrz lib/i18n-*.
  ensurePlayerI18n();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Unikalny identyfikator instancji na szynie arbitrażu odtwarzania.
  const playerId = useId();
  // Znacznik czasu ostatniego zapisu pozycji (throttle) + strażnik jednorazowego
  // przywrócenia pozycji per `src`.
  const lastSaveRef = useRef(0);
  const restoredSrcRef = useRef<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(initialDuration);
  // SSR-parity: start od domyślnego tempa, zapisana preferencja wchodzi w
  // efekcie po montażu (initializer rozjechałby hydratację <PlatformSelect value>).
  const [speed, setSpeed] = useState<number>(DEFAULT_PLAYBACK_RATE);
  const [muted, setMuted] = useState(false);
  /**
   * Sekunda, do ktorej czytelnik WLASNIE przewinal - tresc regionu
   * `aria-live`. `null` = nic jeszcze nie oglaszamy, wiec region startuje pusty
   * i nie czyta sie przy samym wejsciu na strone.
   */
  const [seekedToSeconds, setSeekedToSeconds] = useState<number | null>(null);

  useEffect(() => {
    setSpeed(readStoredPlaybackRate());
  }, []);

  const changeSpeed = (value: number) => {
    setSpeed(value);
    writeStoredPlaybackRate(value);
  };

  // Stan `playing` napędzają realne zdarzenia elementu <audio>, nie tylko własny
  // toggle - dzięki temu pauza z zewnątrz (OS, inna karta, szyna arbitrażu) też
  // aktualizuje ikonę. Tu również trwałość/odtworzenie pozycji per `src`.
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;

    const maybeRestore = () => {
      if (restoredSrcRef.current === src) return;
      restoredSrcRef.current = src;
      const stored = readStoredPosition(src);
      if (isRestorablePosition(stored, a.duration)) {
        try {
          a.currentTime = stored;
          setTime(stored);
        } catch {
          /* seek niedostępny dla źródła - ignorujemy */
        }
      }
    };

    const onTime = () => {
      setTime(a.currentTime || 0);
      const now = Date.now();
      if (now - lastSaveRef.current >= POSITION_SAVE_INTERVAL) {
        lastSaveRef.current = now;
        if (isRestorablePosition(a.currentTime, a.duration))
          writeStoredPosition(src, a.currentTime);
      }
    };
    const onLoaded = () => {
      setDuration(a.duration || initialDuration);
      maybeRestore();
    };
    const onPlay = () => {
      setPlaying(true);
      // Start ⇒ inne odtwarzacze (inne PodcastPlayer + globalny TTS) pauzują.
      announcePlayback(playerId);
    };
    const onPause = () => {
      setPlaying(false);
      if (isRestorablePosition(a.currentTime, a.duration)) writeStoredPosition(src, a.currentTime);
    };
    const onEnded = () => {
      setPlaying(false);
      clearStoredPosition(src);
    };

    a.addEventListener("timeupdate", onTime);
    a.addEventListener("loadedmetadata", onLoaded);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("ended", onEnded);
    // Metadane mogą być już dostępne (cache/preload) zanim podpięliśmy listener.
    if (a.readyState >= 1 /* HAVE_METADATA */) {
      setDuration(a.duration || initialDuration);
      maybeRestore();
    }
    // Zsynchronizuj początkowy stan (np. gdy `autoPlay` zdążył wystartować
    // zanim podpięliśmy listenery) i - jeśli już gramy - przejmij szynę.
    if (!a.paused) {
      setPlaying(true);
      announcePlayback(playerId);
    }
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("loadedmetadata", onLoaded);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("ended", onEnded);
    };
  }, [src, initialDuration, playerId]);

  // Arbitraż: gdy zagra inny player, pauzujemy ten. Pauza wyemituje zdarzenie
  // `pause`, które zsynchronizuje stan/ikonę.
  useEffect(() => {
    const unsubscribe = subscribePlayback((activeId) => {
      if (activeId !== playerId) audioRef.current?.pause();
    });
    return unsubscribe;
  }, [playerId]);

  // Media Session API - lockscreen / klawisze multimedialne + metadane na
  // mobile. Feature-detect + no-op na SSR / w nieobsługiwanych przeglądarkach.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const a = audioRef.current;
    const ms = navigator.mediaSession;
    if (playing) {
      try {
        ms.metadata = new MediaMetadata({
          title: title ?? "Podcast",
          ...(coverUrl
            ? { artwork: [{ src: coverUrl, sizes: "512x512", type: "image/jpeg" }] }
            : {}),
        });
      } catch {
        /* MediaMetadata niedostępne - pomijamy metadane */
      }
      const setHandler = (
        action: MediaSessionAction,
        handler: MediaSessionActionHandler | null,
      ) => {
        try {
          ms.setActionHandler(action, handler);
        } catch {
          /* akcja nieobsługiwana w tej przeglądarce */
        }
      };
      setHandler("play", () => {
        void a?.play();
      });
      setHandler("pause", () => {
        a?.pause();
      });
      setHandler("seekbackward", () => {
        if (a) a.currentTime = Math.max(0, a.currentTime - 15);
      });
      setHandler("seekforward", () => {
        if (a) a.currentTime = Math.min(a.duration || 0, a.currentTime + 15);
      });
      setHandler("seekto", (details) => {
        if (a && typeof details.seekTime === "number") a.currentTime = details.seekTime;
      });
    }
    ms.playbackState = playing ? "playing" : "paused";
  }, [playing, title]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed]);
  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  // Udostępnij funkcję seek rodzicowi (lista rozdziałów): przeskocz do
  // znacznika i od razu odtwarzaj. clamp do [0, duration], gdy znamy długość.
  useEffect(() => {
    if (!registerSeek) return;
    registerSeek((seconds: number) => {
      const a = audioRef.current;
      if (!a) return;
      const target = Math.max(0, Math.min(seconds, a.duration || seconds));
      a.currentTime = target;
      setTime(target);
      setSeekedToSeconds(Math.floor(target));
      void a.play();
    });
  }, [registerSeek]);

  // Stan `playing` napędzają zdarzenia audio (patrz efekt wyżej); toggle tylko
  // steruje odtwarzaniem.
  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play();
    else a.pause();
  };

  const skip = (delta: number) => {
    const a = audioRef.current;
    if (!a) return;
    const target = Math.max(0, Math.min(a.duration || duration, a.currentTime + delta));
    a.currentTime = target;
    // Zapowiedz liczymy z WARTOSCI DOCELOWEJ, nie z odczytu `a.currentTime`
    // po zapisie: przy zrodle bez metadanych przegladarka potrafi zignorowac
    // seek, a czytnik ekranu dostalby wtedy komunikat o pozycji, ktorej nie ma.
    setSeekedToSeconds(Math.floor(target));
  };

  const onSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = Number(e.target.value);
    if (audioRef.current) audioRef.current.currentTime = v;
    setTime(v);
    setSeekedToSeconds(Math.floor(v));
  };

  // Etykiety transportu ida ze SLOWNIKA (`lib/i18n-podcast-player`), a `lng`
  // honoruje prop `lang`: odtwarzacz montuje sie tez w podgladzie redakcyjnym,
  // gdzie jezyk PODGLADU jest wybierany zakladka, nie jezykiem panelu. Wczesniej
  // byla tu lokalna para obiektow `pl`/`en` - dwa rownolegle zestawy literalow,
  // ktorych bramka parytetu PL/EN nie widziala wcale.
  const { t } = useTranslation();
  const label = (key: string, params?: Record<string, string>): string =>
    t(`podcastPlayer.${key}`, { ...params, lng: lang });

  const compact = variant === "mini";

  return (
    <div
      data-podcast-player
      data-variant={variant}
      className={[
        "@container rounded-lg border border-border bg-card text-foreground p-3",
        variant === "sticky"
          ? "fixed bottom-0 left-0 right-0 z-30 rounded-none border-x-0 border-b-0 shadow-2xl"
          : "",
        className ?? "",
      ].join(" ")}
      role="region"
      aria-label={title ?? label("region")}
    >
      <audio ref={audioRef} src={src} preload="metadata" autoPlay={autoPlay} />

      {/* Pełny zestaw kontrolek mieści się w jednym rzędzie dopiero od 28 rem
          własnej szerokości. W węższej kolumnie i na telefonie oś czasu schodzi
          pod przyciski, zamiast znikać pod listą prędkości. */}
      <div className="flex flex-wrap items-center gap-3 @md:flex-nowrap">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? label("pause") : label("play")}
          className="h-11 w-11 shrink-0 rounded-full bg-brand text-brand-foreground flex items-center justify-center hover:scale-105 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
        </button>

        {!compact && (
          <>
            <button
              type="button"
              onClick={() => skip(-15)}
              aria-label={label("rewind")}
              className={`${ROUND_BUTTON} border border-border`}
            >
              <Rewind className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => skip(15)}
              aria-label={label("forward")}
              className={`${ROUND_BUTTON} border border-border`}
            >
              <FastForward className="w-4 h-4" />
            </button>
          </>
        )}

        <div
          className={`min-w-0 grow ${compact ? "basis-[140px]" : "order-last basis-full @md:order-none @md:basis-0"}`}
        >
          {title && !compact && <div className="text-xs font-medium truncate mb-1">{title}</div>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* `role="timer"` z `aria-live="off"` JEST decyzja dostepnosciowa, nie
              brakiem jej: tekst zmienia sie raz na sekunde przez cala dlugosc
              odcinka, wiec region "polite" zamienilby czytnik ekranu w licznik
              czytany bez przerwy i zaglusszylby wszystko inne na stronie.
              Zwrotna informacje o pozycji daje region nizej - odzywa sie
              WYLACZNIE po dzialaniu czytelnika (przewiniecie, skok do
              rozdzialu), czyli wtedy, kiedy jest o co pytac. */}
            <span
              role="timer"
              aria-live="off"
              aria-label={label("elapsed")}
              className="text-[11px] tabular-nums text-muted-foreground w-10"
            >
              {formatDuration(time)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={1}
              value={time}
              onChange={onSeek}
              aria-label={label("seek")}
              aria-valuetext={formatDuration(time)}
              className="order-last h-1 min-w-0 grow basis-full accent-brand @[10rem]:order-none @[10rem]:basis-0"
            />
            <span
              aria-label={label("total")}
              className="text-[11px] tabular-nums text-muted-foreground"
            >
              {formatDuration(duration)}
            </span>
          </div>
          {/* Jedyna droga zwrotna po przewinieciu dla osoby, ktora nie widzi
            suwaka. Pusty do pierwszego dzialania, zeby nie czytal sie przy
            samym wejsciu na strone. */}
          <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
            {seekedToSeconds === null
              ? ""
              : label("seekedTo", { time: formatDuration(seekedToSeconds) })}
          </span>
        </div>

        {!compact && showSpeed && (
          <PlatformSelect
            aria-label={label("speed")}
            value={speed}
            onChange={(e) => changeSpeed(Number(e.target.value))}
            className="ml-auto w-20 shrink-0 text-xs"
          >
            {PLAYBACK_RATES.map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </PlatformSelect>
        )}

        {!compact && (
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? label("unmute") : label("mute")}
            className={`${ROUND_BUTTON} text-muted-foreground`}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
      </div>
    </div>
  );
}
