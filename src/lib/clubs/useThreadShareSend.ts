// Wysyłka wątku do rozmowy - wspólna dla „Wyślij w wiadomości” i pierwszej
// wiadomości nowego kręgu. Importują ją wyłącznie leniwe okna.
//
// Nieudana wysyłka zostawia treść jako szkic w tej rozmowie, żeby odnośnik nie
// przepadł. Wyjątkiem jest odmowa: do tej osoby napisać się nie da, więc szkic
// wisiałby na liście rozmów bez drogi wysłania.
import { useAuth } from "@/hooks/useAuth";
import { appendDraft, removeFromDraft } from "@/lib/chat/drafts";
import { classifyStartConversationError } from "@/lib/chat/startConversationErrors";
import { useSendMessage } from "@/lib/chat/useMessages";

export type ThreadShareSendResult =
  { ok: true } | { ok: false; kind: "rateLimited" | "refused" | "generic" };

export function useThreadShareSend() {
  const { user } = useAuth();
  const uid = user?.id;
  const { mutateAsync } = useSendMessage({ keepFailed: false });

  // `mutateAsync`, bo wywołania zwrotne `mutate` milkną po odmontowaniu okna,
  // a wynik ma dojść także wtedy, gdy użytkownik zdążył je zamknąć.
  const send = async (conversationId: string, body: string): Promise<ThreadShareSendResult> => {
    try {
      await mutateAsync({ conversationId, kind: "text", body });
      if (uid) removeFromDraft(uid, conversationId, body);
      return { ok: true };
    } catch (error) {
      const kind = classifyStartConversationError(error);
      if (uid && kind !== "refused") appendDraft(uid, conversationId, body);
      return { ok: false, kind: kind === "rateLimited" || kind === "refused" ? kind : "generic" };
    }
  };

  return { send };
}
