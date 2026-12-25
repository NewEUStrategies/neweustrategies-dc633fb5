// Stan ostatniej własnej wiadomości pod wątkiem. Ma stałą wysokość, więc jego
// pojawienie się nie rusza dymków.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ChatMessage } from "@/lib/chat/types";
import { cn } from "@/lib/utils";

/** Zwykła wysyłka mieści się w tym czasie, a zegar na dymku i tak już ją pokazuje. */
const SLOW_SEND_MS = 600;

function SlowSend() {
  const { t } = useTranslation();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_SEND_MS);
    return () => clearTimeout(timer);
  }, []);
  return slow ? t("chat.sending") : null;
}

export interface ThreadStatusProps {
  last: ChatMessage | undefined;
  myUserId: string;
  peerLastReadAt: string | null;
  className?: string;
}

export function ThreadStatus({ last, myUserId, peerLastReadAt, className }: ThreadStatusProps) {
  const { t } = useTranslation();
  const own = last?.sender_id === myUserId && !last.failed && !last.deleted_at ? last : undefined;
  const seen =
    !!own &&
    !own.pending &&
    !!peerLastReadAt &&
    Date.parse(peerLastReadAt) >= Date.parse(own.created_at);
  return (
    <div
      role="status"
      className={cn(
        "mt-1 min-h-4 pr-1 text-right text-[11px] leading-4 text-muted-foreground",
        className,
      )}
    >
      {own?.pending ? <SlowSend key={own.id} /> : seen ? t("chat.seen") : null}
    </div>
  );
}
