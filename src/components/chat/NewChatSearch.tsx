// Wybór osoby do nowej rozmowy: klik otwiera rozmowę (istniejącą albo nową).
import { useTranslation } from "react-i18next";
import { toastStartConversationError } from "@/lib/chat/startConversationToast";
import { useStartConversation } from "@/lib/chat/useConversations";
import { ContactSearch } from "./ContactSearch";

export function NewChatSearch({ onOpened }: { onOpened: (conversationId: string) => void }) {
  const { t } = useTranslation();
  const start = useStartConversation();

  return (
    <ContactSearch
      autoFocus
      className="p-2"
      resultsClassName="-mx-1"
      renderPerson={(person, content) => (
        <button
          type="button"
          disabled={start.isPending}
          onClick={() =>
            start.mutate(
              {
                peerId: person.id,
                peerName: person.display_name,
                peerAvatar: person.avatar_url,
              },
              {
                onSuccess: (conversationId) => onOpened(conversationId),
                onError: (error) => toastStartConversationError(t, error),
              },
            )
          }
          className="flex w-full items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 pointer-coarse:min-h-11"
        >
          {content}
        </button>
      )}
    />
  );
}
