// Wysyłka wątku do rozmowy - wspólna dla „Wyślij w wiadomości” i pierwszej
// wiadomości nowego kręgu. Importują ją wyłącznie leniwe okna.
//
// Nieudana wysyłka zostawia treść jako szkic w tej rozmowie, żeby odnośnik nie
// przepadł. Wyjątkiem jest odmowa: do tej osoby napisać się nie da, więc szkic
// wisiałby na liście rozmów bez drogi wysłania.
import { useAuth } from "@/hooks/useAuth";
import { appendDraft, removeFromDraft } from "@/lib/chat/drafts";
import { sendErrorKey } from "@/lib/chat/sendErrors";
import { classifyStartConversationError } from "@/lib/chat/startConversationErrors";
import { useSendMessage } from "@/lib/chat/useMessages";

/** `announced`: powód powiedział już `useSendMessage`, drugi komunikat byłby zbędny. */
export type ThreadShareSendResult = { ok: true } | { ok: false; announced: boolean };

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
      if (uid && classifyStartConversationError(error) !== "refused") {
        appendDraft(uid, conversationId, body);
      }
      return { ok: false, announced: sendErrorKey(error) !== null };
    }
  };

  return { send };
}
