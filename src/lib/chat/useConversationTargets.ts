// Rozmowy do wysłania jednym dotknięciem - „Przekaż dalej” i wątek z klubu.
//
// Dotknięcie wiersza od razu wysyła, więc obie listy trzymają te same reguły:
// rozmowy bez znanej nazwy nie ma, a lista staje dopiero w komplecie - wiersz
// dochodzący nad palcem oddałby wiadomość komuś innemu. Z tego samego powodu
// kolejność zostaje z chwili otwarcia: skrzynka przestawia się po każdej nowej
// wiadomości, a tu nowa rozmowa dochodzi na końcu.
import { useRef } from "react";
import { conversationDisplay, isGroupView, type ConversationDisplay } from "./display";
import { useNicknames } from "./nicknames";
import { useConversations, usePeerProfiles } from "./useConversations";

export interface ConversationTarget extends ConversationDisplay {
  id: string;
}

export function useConversationTargets(circleName: string) {
  const conversationsQ = useConversations();
  const nicknames = useNicknames().data;
  const views = (conversationsQ.data ?? []).filter((view) => !view.me.archived_at);
  // Bez członków kręgów: krąg ma własny tytuł.
  const peersQ = usePeerProfiles(
    views
      .flatMap((view) => (isGroupView(view) ? [] : view.peers.slice(0, 1)))
      .map((p) => p.user_id),
  );
  const settling = conversationsQ.isPending || peersQ.isLoading;
  const order = useRef<ReadonlyMap<string, number>>(new Map());
  if (!settling) {
    const known = order.current;
    const added = views.map((view) => view.conversation.id).filter((id) => !known.has(id));
    if (added.length > 0) {
      order.current = new Map([...known.keys(), ...added].map((id, index) => [id, index]));
    }
  }
  const place = (view: (typeof views)[number]) => order.current.get(view.conversation.id) ?? 0;
  const targets = (settling ? [] : [...views].sort((a, b) => place(a) - place(b)))
    .map((view): ConversationTarget => ({
      id: view.conversation.id,
      ...conversationDisplay(view, peersQ.data, circleName, nicknames?.get(view.conversation.id)),
    }))
    .filter((item) => item.isGroup || Boolean(peersQ.data?.get(item.peerId ?? "")?.display_name));
  return { targets, settling, queries: [conversationsQ, peersQ] };
}
