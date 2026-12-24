// Karta w wątku: zapytanie do eksperta, od którego zaczęła się ta rozmowa.
// Bez niej przyjęte zapytanie otwierało pusty wątek bez tematu.
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircleQuestion } from "lucide-react";
import type { ThreadRequest } from "@/lib/chat/threadContext";
import { ensureI18n as ensureExpertRequestI18n } from "@/lib/i18n-expert-request";
import { cn } from "@/lib/utils";

/** Tyle znaków mieści się w trzech wierszach karty także w wąskiej szufladzie. */
const SHORT_REASON = 130;

export function ThreadRequestCard({ row, box }: ThreadRequest) {
  ensureExpertRequestI18n();
  const { t } = useTranslation();
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  const long = row.reason.length > SHORT_REASON || row.reason.split("\n").length > 3;
  return (
    <section className="mx-auto my-3 w-full max-w-[26rem] rounded-[16px] bg-[var(--chat-peer-surface)] px-4 py-3 text-[13px] leading-5 text-foreground shadow-[var(--chat-peer-shadow)]">
      <div className="flex items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
        <MessageCircleQuestion className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="truncate">
          {t(box === "received" ? "chat.thread.requestFrom" : "chat.thread.requestTo", {
            name: row.counterpart_name ?? t("expertRequest.unknownPerson"),
          })}
        </span>
      </div>
      <h3 className="mt-1 break-words text-[14px] font-semibold leading-5">{row.subject}</h3>
      <div
        id={reasonId}
        className={cn("mt-0.5 whitespace-pre-line break-words", long && !open && "line-clamp-3")}
      >
        {row.reason}
      </div>
      {long && (
        <button
          type="button"
          onClick={() => setOpen((shown) => !shown)}
          aria-expanded={open}
          aria-controls={reasonId}
          className="-mx-1 min-h-6 rounded-[6px] px-1 text-xs font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
        >
          {t(open ? "chat.thread.requestLess" : "chat.thread.requestMore")}
        </button>
      )}
    </section>
  );
}
