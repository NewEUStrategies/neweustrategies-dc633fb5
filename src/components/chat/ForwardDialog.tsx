// Forward a (text) message to another conversation. The target list lives inside
// the dialog content, so its data (conversation list + peer profiles) is fetched
// on demand, not by every open chat window.
//
// Text-only by design: attachment paths embed the SOURCE conversation id, and
// the storage RLS admits only members of THAT conversation - forwarding a file
// would require server-side copying the object into the target conversation's
// folder (a separate, larger change). The forward action is therefore exposed
// only on text bubbles.
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { chatKeys } from "@/lib/chat/keys";
import { classifyStartConversationError } from "@/lib/chat/startConversationErrors";
import { useConversationTargets } from "@/lib/chat/useConversationTargets";
import { useSendMessage } from "@/lib/chat/useMessages";
import type { ChatMessage } from "@/lib/chat/types";
import { TargetRow, TargetsStatus } from "./ConversationTargets";

const MAX_BODY_LENGTH = 8000;

interface ForwardTargetsProps {
  message: ChatMessage | null;
  excludeConversationId: string;
  onClose: () => void;
  onForwarded?: (conversationId: string) => void;
}

export function ForwardDialog(props: ForwardTargetsProps) {
  const { t } = useTranslation();
  const { message, onClose } = props;
  return (
    <Dialog open={!!message} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm gap-0 p-0">
        <DialogHeader className="border-b border-border/60 px-4 py-3">
          <DialogTitle className="text-sm">{t("chat.forward.title")}</DialogTitle>
          <DialogDescription className="line-clamp-2 text-[12px]">
            {message?.body}
          </DialogDescription>
        </DialogHeader>
        <ForwardTargets {...props} />
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 after:absolute pointer-coarse:after:-inset-3.5 rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label={t("chat.close")}
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </DialogContent>
    </Dialog>
  );
}

function ForwardTargets({
  message,
  excludeConversationId,
  onClose,
  onForwarded,
}: ForwardTargetsProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [filter, setFilter] = useState("");
  const { targets, settling, queries } = useConversationTargets(t("chat.group.circle"));
  const { mutateAsync, isPending } = useSendMessage();
  // `isPending` dojdzie do wiersza dopiero po renderze; drugi klik z tego samego
  // odruchu musi odbić się wcześniej, inaczej wiadomość poszłaby dwa razy.
  const lock = useRef(false);
  const list = useRef<HTMLDivElement>(null);

  const others = targets.filter((item) => item.id !== excludeConversationId);
  const needle = filter.trim().toLowerCase();
  const shown = others.filter((item) => item.name.toLowerCase().includes(needle));

  // `mutateAsync`, bo wywołania zwrotne `mutate` milkną po odmontowaniu okna.
  const send = async (targetId: string): Promise<void> => {
    if (!message?.body || lock.current) return;
    lock.current = true;
    try {
      await mutateAsync({
        conversationId: targetId,
        kind: "text",
        body: message.body.slice(0, MAX_BODY_LENGTH),
        forwarded: true,
      });
      toast.success(t("chat.forward.sent"));
      onForwarded?.(targetId);
      // Zamknięte w trakcie okno mogło już otworzyć się dla innej wiadomości.
      if (list.current) onClose();
    } catch (error) {
      // Limit tempa ogłasza już `useSendMessage`.
      if (classifyStartConversationError(error) !== "rateLimited") {
        toast.error(t("chat.forward.error"));
      }
    } finally {
      lock.current = false;
    }
    // Wysyłka do rozmowy bez wczytanej historii zasiewa w pamięci samą nową
    // wiadomość - bez unieważnienia okno pokazałoby ją jako całą rozmowę.
    void queryClient.invalidateQueries({ queryKey: chatKeys.messages(user?.id, targetId) });
  };

  return (
    <>
      <div className="p-2">
        <label className="relative block">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="text"
            value={filter}
            autoFocus
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("chat.searchConversations")}
            aria-label={t("chat.searchConversations")}
            className="h-9 pointer-coarse:min-h-11 w-full rounded-[6px] border border-input bg-muted/40 !pl-[42px] pr-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
      </div>
      <div
        ref={list}
        className="max-h-[320px] overflow-y-auto px-1.5 pb-2"
        aria-busy={settling || isPending}
      >
        {shown.length > 0 ? (
          <ul className="flex flex-col gap-0.5">
            {shown.map((item) => (
              <TargetRow
                key={item.id}
                name={item.name}
                avatarUrl={item.avatarUrl}
                disabled={isPending}
                onSelect={() => void send(item.id)}
              />
            ))}
          </ul>
        ) : null}
        <TargetsStatus
          queries={queries}
          message={
            shown.length > 0 ? null : settling ? t("common.loading") : t("chat.forward.noTargets")
          }
        />
      </div>
    </>
  );
}
