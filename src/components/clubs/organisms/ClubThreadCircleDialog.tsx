// Okno „Utwórz krąg roboczy” z wątku klubu: zwykłe tworzenie kręgu z gotową
// nazwą i odnośnikiem do wątku jako pierwszą wiadomością.
//
// Osoby wybiera wyłącznie użytkownik - `GroupCreateDialog` celowo nie przyjmuje
// listy startowej, więc wątek nie podpowiada, kto w nim pisał.
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { GroupCreateDialog } from "@/components/chat/GroupCreateDialog";
import { openChatWindow } from "@/lib/chat/chatDockBus";
import type { ThreadShare } from "@/lib/clubs/threadChatShare";
import { useThreadShareSend } from "@/lib/clubs/useThreadShareSend";
import { ensureI18n as ensureExpertRequestI18n } from "@/lib/i18n-expert-request";
import "@/lib/i18n-chat";

export function ClubThreadCircleDialog({
  open,
  onOpenChange,
  share,
  chatham,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  share: ThreadShare;
  chatham: boolean;
}) {
  ensureExpertRequestI18n();
  const { t } = useTranslation();
  const { send } = useThreadShareSend();

  const onCreated = async (conversationId: string): Promise<void> => {
    const result = await send(conversationId, share.body);
    if (result.ok) toast.success(t("chat.threadShare.circleCreated"));
    else if (result.kind === "refused") toast.error(t("chat.threadShare.refusedCircle"));
    else if (result.kind === "generic") toast.error(t("chat.threadShare.circleSendError"));
    // `rateLimited` ogłasza już `useSendMessage`. Krąg istnieje, więc otwiera się
    // zawsze - poza odmową odnośnik czeka w polu wiadomości jako szkic.
    openChatWindow({ conversationId });
  };

  return (
    <GroupCreateDialog
      // Nazwa startowa należy do wątku i do jego widoczności: przejście do innego
      // wątku albo zamknięcie klubu w trakcie zaczyna od nowa, bez starego tytułu.
      key={`${share.url} ${share.closed}`}
      open={open}
      onClose={() => onOpenChange(false)}
      onCreated={(conversationId) => void onCreated(conversationId)}
      initialTitle={share.circleTitle ?? t("chat.threadShare.circleTitle")}
      // Odnośnik wychodzi sam, bez podglądu, więc okno mówi o nim przed utworzeniem
      // kręgu - a w miejscu zamkniętym także o tym, co ten adres zdradza.
      hint={[
        t("chat.threadShare.circleHint"),
        t("chat.threadShare.circleFirstMessage"),
        share.closed ? t("chat.threadShare.closedNotice") : "",
        chatham ? t("chat.threadShare.circleHintChatham") : "",
      ]
        .filter(Boolean)
        .join("\n")}
    />
  );
}
