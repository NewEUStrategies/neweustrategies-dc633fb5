// Godzina, dopisek o edycji, gwiazdka i potwierdzenie - końcówka dymka.
//
// Potwierdzenie ma stałą szerokość i jeden rysunek na wszystkie stany: zegar
// przenika się z fajką, druga fajka dochodzi obok. Dzięki temu przejście
// z „wysyłanie" do „przeczytano" nie rusza ani tekstu, ani szerokości dymka.
import { useTranslation } from "react-i18next";
import { CircleAlert, Clock, Star } from "lucide-react";
import type { ReceiptState } from "@/lib/chat/receipts";
import { cn } from "@/lib/utils";

const FADE = "transition-opacity duration-200 motion-reduce:transition-none";

function ReceiptMark({ state, own }: { state: ReceiptState; own: boolean }) {
  const { t } = useTranslation();
  const label = t(`chat.receipt.${state}`);
  const readInk = own ? "var(--chat-user-tick-read)" : "var(--chat-tick-read-surface)";
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-receipt={state}
      className="relative inline-block h-3.5 w-4 shrink-0"
      style={state === "read" ? { color: readInk } : undefined}
    >
      <Clock
        className={cn(
          "absolute left-0.5 top-px h-3 w-3",
          FADE,
          state === "pending" ? "opacity-100" : "opacity-0",
        )}
        aria-hidden
      />
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={state === "read" ? 3 : 2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="absolute -top-px left-0 h-4 w-4"
        aria-hidden
      >
        <path
          d="M18 6 7 17l-5-5"
          className={cn(FADE, state === "pending" ? "opacity-0" : "opacity-100")}
        />
        <path
          d="m22 10-7.5 7.5L13 16"
          className={cn(
            FADE,
            state === "delivered" || state === "read" ? "opacity-100" : "opacity-0",
          )}
        />
      </svg>
    </span>
  );
}

export interface MessageMetaProps {
  time: string;
  edited: boolean;
  starred: boolean;
  /** `null` na cudzych i usuniętych wiadomościach. */
  receipt: ReceiptState | null;
  /** Nieudana wysyłka: ostrzeżenie w miejscu potwierdzenia, opis stoi pod dymkiem. */
  failed: boolean;
  /** Na własnym dymku kolor tekstu, na jasnej lub ciemnej powierzchni - szary. */
  own: boolean;
  className?: string;
}

export function MessageMeta({
  time,
  edited,
  starred,
  receipt,
  failed,
  own,
  className,
}: MessageMetaProps) {
  const { t } = useTranslation();
  return (
    <span
      data-icon-inherit
      className={cn(
        "inline-flex h-4 select-none items-center gap-1 whitespace-nowrap text-[11px] font-normal not-italic leading-4 tabular-nums",
        !own && "text-muted-foreground",
        className,
      )}
    >
      {starred && (
        <Star
          className="h-3 w-3 shrink-0 fill-current"
          role="img"
          aria-label={t("chat.star.starred")}
        />
      )}
      {edited && <span>{t("chat.edited")}</span>}
      <span>{time}</span>
      {failed ? (
        <CircleAlert className="mx-0.5 h-3 w-3 shrink-0" aria-hidden />
      ) : (
        receipt && <ReceiptMark state={receipt} own={own} />
      )}
    </span>
  );
}
