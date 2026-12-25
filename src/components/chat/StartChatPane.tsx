// Zakładka „nowa wiadomość": wyszukiwarka osób albo, bez prawa do rozpoczynania
// rozmów, informacja o planie.
import { useChatAccess } from "@/lib/chat/useChatAccess";
import { ChatPlanNotice } from "./ChatPlanNotice";
import { ConversationListSkeleton } from "./ConversationList";
import { NewChatSearch } from "./NewChatSearch";

export function StartChatPane({ onOpened }: { onOpened: (conversationId: string) => void }) {
  const access = useChatAccess();
  if (access.isPending) return <ConversationListSkeleton />;
  return access.canStart ? <NewChatSearch onOpened={onOpened} /> : <ChatPlanNotice />;
}
