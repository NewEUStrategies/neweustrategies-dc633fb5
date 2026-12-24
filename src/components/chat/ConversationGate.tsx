// Okno rozmowy pokazujemy dopiero, gdy wiadomo, że rozmowa należy do czytelnika.
// Zły albo nieaktualny odnośnik dawał pusty wątek z działającym polem pisania.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircleOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConversationLookup } from "@/lib/chat/useConversationLookup";
import "@/lib/i18n-chat";

/** Zarys wątku w tej samej geometrii, więc podmiana na treść nie rusza układu. */
export function ThreadSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-busy="true" className="min-h-0 flex-1 space-y-3 p-4">
      <div className="skeleton-shimmer h-4 w-1/3 rounded-[6px]" />
      <div className="skeleton-shimmer ml-auto h-12 w-2/3 rounded-[10px]" />
      <div className="skeleton-shimmer h-16 w-3/4 rounded-[10px]" />
      <div className="skeleton-shimmer ml-auto h-10 w-1/2 rounded-[10px]" />
      <div className="skeleton-shimmer h-14 w-2/3 rounded-[10px]" />
      <span className="sr-only">{t("chat.inbox.opening")}</span>
    </div>
  );
}

export interface ConversationGateProps {
  conversationId: string;
  onBack: () => void;
  children: ReactNode;
}

export function ConversationGate({ conversationId, onBack, children }: ConversationGateProps) {
  const { t } = useTranslation();
  const { status, retry } = useConversationLookup(conversationId);
  if (status === "found") return children;
  if (status === "checking") return <ThreadSkeleton />;

  const missing = status === "missing";
  return (
    <div
      role="alert"
      className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
    >
      <MessageCircleOff className="h-8 w-8 text-muted-foreground/60" aria-hidden />
      <h2 className="text-base font-semibold">
        {t(missing ? "chat.inbox.notFoundTitle" : "chat.inbox.openError")}
      </h2>
      {missing && (
        <p className="max-w-[320px] text-sm text-muted-foreground">
          {t("chat.inbox.notFoundBody")}
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {!missing && (
          <Button type="button" onClick={retry}>
            {t("chat.inbox.retry")}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onBack}>
          {t("chat.inbox.backToList")}
        </Button>
      </div>
    </div>
  );
}
