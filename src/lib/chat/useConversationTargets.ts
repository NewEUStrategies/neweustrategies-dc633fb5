// Rozmowy do wysłania jednym dotknięciem - „Przekaż dalej” i wątek z klubu.
//
// Dotknięcie wiersza od razu wysyła, więc obie listy trzymają te same reguły:
// rozmowy bez znanej nazwy nie ma, a lista staje dopiero w komplecie - wiersz
// dochodzący nad palcem oddałby wiadomość komuś innemu.
import { conversationDisplay, isGroupView, type ConversationDisplay } from "./display";
import { useConversations, usePeerProfiles } from "./useConversations";

export interface ConversationTarget extends ConversationDisplay {
  id: string;
}

export function useConversationTargets(circleName: string) {
  const conversationsQ = useConversations();
  const views = (conversationsQ.data ?? []).filter((view) => !view.me.archived_at);
  // Bez członków kręgów: krąg ma własny tytuł.
  const peersQ = usePeerProfiles(
    views
      .flatMap((view) => (isGroupView(view) ? [] : view.peers.slice(0, 1)))
      .map((p) => p.user_id),
  );
  const settling = conversationsQ.isPending || peersQ.isLoading;
  const targets = (settling ? [] : views)
    .map((view): ConversationTarget => ({
      id: view.conversation.id,
      ...conversationDisplay(view, peersQ.data, circleName),
    }))
    .filter((item) => item.isGroup || Boolean(peersQ.data?.get(item.peerId ?? "")?.display_name));
  return { targets, settling, queries: [conversationsQ, peersQ] };
}
