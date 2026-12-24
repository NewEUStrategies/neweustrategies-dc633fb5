// Wiadomość głosowa w dymku: odtwarzanie, postęp i czas. Powierzchnię i kolor
// tekstu daje dymek.
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Mic, MicOff, Pause, Play } from "lucide-react";
import "@/lib/i18n-chat";
import { useAttachmentUrl } from "@/lib/chat/attachments";
import { formatVoiceDuration } from "@/lib/chat/voice";
import { TOUCH_BOX } from "@/lib/ui/touchScreen";
import { cn } from "@/lib/utils";

export function AttachmentAudio({
  path,
  duration,
  mine,
}: {
  /** `null` po terminie przechowywania. */
  path: string | null;
  duration: number | null;
  mine: boolean;
}) {
  const { t } = useTranslation();
  const urlQ = useAttachmentUrl(path);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1
  const [elapsed, setElapsed] = useState(0);
  // Odświeżony adres podmieniamy dopiero po zatrzymaniu: zmiana `src` w trakcie
  // cofnęłaby odtwarzanie na początek.
  const [src, setSrc] = useState<string>();
  if (!playing && urlQ.data && src !== urlQ.data) setSrc(urlQ.data);

  // Callback ref: React calls it with null on unmount - pause mid-playback
  // audio there (a detached <audio> element can keep playing otherwise).
  const setAudioRef = useCallback((el: HTMLAudioElement | null) => {
    if (!el) audioRef.current?.pause();
    audioRef.current = el;
  }, []);

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) el.pause();
    else void el.play();
  };

  if (!path) {
    return (
      <div className="flex max-w-full items-center gap-2 px-2 py-1.5 text-xs" data-icon-inherit>
        <MicOff className="h-4 w-4 shrink-0" aria-hidden />
        {t("chat.files.expiredVoice")}
        {duration !== null && (
          <span className="tabular-nums opacity-80">{formatVoiceDuration(duration)}</span>
        )}
      </div>
    );
  }

  return (
    <div className="flex w-[220px] max-w-full items-center gap-2.5 px-2 py-1.5" data-icon-inherit>
      {src && (
        <audio
          ref={setAudioRef}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setProgress(0);
            setElapsed(0);
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            const totalSeconds = duration ?? el.duration ?? 0;
            setElapsed(el.currentTime);
            setProgress(totalSeconds > 0 ? Math.min(1, el.currentTime / totalSeconds) : 0);
          }}
        />
      )}
      <button
        type="button"
        onClick={toggle}
        disabled={!src}
        className={cn(
          TOUCH_BOX,
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-current/10 transition-colors hover:bg-current/20 focus-visible:outline-2 focus-visible:outline-current disabled:opacity-50",
        )}
        aria-label={playing ? t("chat.voice.pause") : t("chat.voice.play")}
        title={playing ? t("chat.voice.pause") : t("chat.voice.play")}
      >
        {playing ? (
          <Pause className="h-4 w-4" aria-hidden />
        ) : (
          <Play className="ml-0.5 h-4 w-4" aria-hidden />
        )}
      </button>
      <span className="min-w-0 flex-1">
        <span
          className="block h-1.5 overflow-hidden rounded-full bg-current/20"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-label={t("chat.voice.message")}
        >
          <span
            className={cn(
              "block h-full rounded-full transition-[width] duration-150",
              mine ? "bg-current" : "bg-[var(--chat-user-to)]",
            )}
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </span>
        <span
          className={cn(
            "mt-1 flex items-center gap-1 text-[11px] tabular-nums",
            !mine && "text-muted-foreground",
          )}
        >
          <Mic className="h-3 w-3" aria-hidden />
          {playing || elapsed > 0
            ? formatVoiceDuration(elapsed)
            : formatVoiceDuration(duration ?? 0)}
        </span>
      </span>
    </div>
  );
}
