// Bramka zminimalizowanych rozmów. Czyta sam magazyn sesji (synchronicznie, bez
// sieci), więc dopóki nic nie jest zminimalizowane, pasek nie płaci za listę
// rozmów ani profile - warstwa danych montuje się dopiero za bramką.
//
// Dymki telefonu i pigułki komputera stoją w innych miejscach paska, dlatego
// pasek montuje bramkę dwa razy; który widok widać, rozstrzyga CSS.
import { useMinimizedChats } from "@/lib/chat/minimizedChats";
import { MinimizedChatBubbles } from "./MinimizedChatBubbles";
import { MinimizedChatPills } from "./MinimizedChatPills";
import "@/lib/i18n-chat";
import "@/lib/i18n-dock";

export interface MinimizedChatsProps {
  surface: "phone" | "desktop";
  onOpenInbox: () => void;
  /**
   * Telefon: rozmowa albo panel zajmuje już miejsce nad paskiem, więc dymki
   * zasłaniałyby pole pisania. Komputer: znika tylko „+N".
   */
  chatOnScreen?: boolean;
}

export function MinimizedChats({
  surface,
  onOpenInbox,
  chatOnScreen = false,
}: MinimizedChatsProps) {
  const { minimized } = useMinimizedChats();
  if (minimized.length === 0) return null;
  if (surface === "desktop") {
    return (
      <MinimizedChatPills chats={minimized} onOpenInbox={onOpenInbox} chatOnScreen={chatOnScreen} />
    );
  }
  return chatOnScreen ? null : <MinimizedChatBubbles chats={minimized} onOpenInbox={onOpenInbox} />;
}
