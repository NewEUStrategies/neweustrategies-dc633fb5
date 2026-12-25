// Początek wątku: znikające wiadomości, starsze strony i powód, dla którego
// historia zaczyna się właśnie tutaj.
import { useTranslation } from "react-i18next";
import { Loader2, Timer } from "lucide-react";

const CHIP = "rounded-[6px] bg-[var(--chat-peer-surface)]/80 px-2.5 py-1 text-[11px] leading-4";
const BUTTON =
  "min-h-7 rounded-[6px] px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11";

/** Klucz i18n okna znikania wiadomości. */
function ttlLabelKey(ttlSeconds: number): string {
  if (ttlSeconds === 86400) return "chat.disappearing.day";
  if (ttlSeconds === 604800) return "chat.disappearing.week";
  return "chat.disappearing.quarter";
}

export interface ThreadTopProps {
  ttlSeconds?: number | null;
  hasOlder: boolean;
  loadingOlder: boolean;
  /** Starsza strona się nie wczytała: ponawia użytkownik, a nie samo przewijanie. */
  olderError: boolean;
  onLoadOlder: () => void;
  /** Członek dołączył później i wcześniejszych wiadomości nie zobaczy. */
  sinceJoining: boolean;
}

export function ThreadTop({
  ttlSeconds,
  hasOlder,
  loadingOlder,
  olderError,
  onLoadOlder,
  sinceJoining,
}: ThreadTopProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-1.5 text-center text-muted-foreground">
      {ttlSeconds ? (
        <span
          className={`${CHIP} mt-1.5 inline-flex items-center gap-1`}
          title={t("chat.disappearing.hint")}
        >
          <Timer className="h-3 w-3" aria-hidden />
          {t("chat.disappearing.active", { window: t(ttlLabelKey(ttlSeconds)) })}
        </span>
      ) : null}
      {hasOlder ? (
        <div className="flex min-h-9 flex-wrap items-center justify-center gap-x-2 py-1 pointer-coarse:min-h-11">
          {olderError && !loadingOlder ? (
            <>
              <span role="alert" className="text-xs">
                {t("chat.thread.olderError")}
              </span>
              <button
                type="button"
                onClick={onLoadOlder}
                className={`${BUTTON} bg-[var(--chat-peer-surface)] text-foreground shadow-[var(--chat-peer-shadow)]`}
              >
                {t("chat.thread.retry")}
              </button>
            </>
          ) : loadingOlder ? (
            <span role="status" className="inline-flex items-center gap-1.5 text-xs">
              <Loader2
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden
              />
              {t("common.loading")}
            </span>
          ) : (
            <button
              type="button"
              onClick={onLoadOlder}
              className={`${BUTTON} hover:text-foreground`}
            >
              {t("chat.loadOlder")}
            </button>
          )}
        </div>
      ) : (
        sinceJoining && <span className={`${CHIP} my-1.5`}>{t("chat.thread.sinceJoining")}</span>
      )}
    </div>
  );
}
