// Wysyłka wątku do rozmowy - wspólna dla „Wyślij w wiadomości” i pierwszej
// wiadomości nowego kręgu. Importują ją wyłącznie leniwe okna.
//
// Nieudana wysyłka zostawia treść jako szkic w tej rozmowie, żeby odnośnik nie
// przepadł. Wyjątkiem jest odmowa: do tej osoby napisać się nie da, więc szkic
// wisiałby na liście rozmów bez drogi wysłania.
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { getDraft, setDraft } from "@/lib/chat/drafts";
import { chatKeys } from "@/lib/chat/keys";
import { classifyStartConversationError } from "@/lib/chat/startConversationErrors";
import { useSendMessage } from "@/lib/chat/useMessages";

export type ThreadShareSendResult =
  { ok: true } | { ok: false; kind: "rateLimited" | "refused" | "generic" };

/** Dopisuje treść do szkicu; istniejącego tekstu nie zastępuje i nie powtarza. */
function appendDraft(uid: string, conversationId: string, body: string): void {
  const draft = getDraft(uid, conversationId);
  if (draft.includes(body)) return;
  setDraft(uid, conversationId, draft.trim() === "" ? body : `${draft}\n${body}`);
}

/** Po udanej ponownej próbie szkic z poprzedniej nie może zostać do wysłania drugi raz. */
function dropDraft(uid: string, conversationId: string, body: string): void {
  const draft = getDraft(uid, conversationId);
  if (draft === body) setDraft(uid, conversationId, "");
  else if (draft.endsWith(`\n${body}`)) {
    setDraft(uid, conversationId, draft.slice(0, -(body.length + 1)));
  }
}

export function useThreadShareSend() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const uid = user?.id;
  const { mutateAsync, isPending } = useSendMessage();

  // `mutateAsync`, bo wywołania zwrotne `mutate` milkną po odmontowaniu okna,
  // a wynik ma dojść także wtedy, gdy użytkownik zdążył je zamknąć.
  const send = async (conversationId: string, body: string): Promise<ThreadShareSendResult> => {
    let result: ThreadShareSendResult = { ok: true };
    try {
      await mutateAsync({ conversationId, kind: "text", body });
      if (uid) dropDraft(uid, conversationId, body);
    } catch (error) {
      const kind = classifyStartConversationError(error);
      result = { ok: false, kind: kind === "rateLimited" || kind === "refused" ? kind : "generic" };
      if (uid && kind !== "refused") appendDraft(uid, conversationId, body);
    }
    // Wysyłka do rozmowy bez wczytanej historii zasiewa w pamięci samą nową
    // wiadomość - bez unieważnienia okno pokazałoby ją jako całą rozmowę.
    void queryClient.invalidateQueries({ queryKey: chatKeys.messages(uid, conversationId) });
    return result;
  };

  return { send, isPending };
}
