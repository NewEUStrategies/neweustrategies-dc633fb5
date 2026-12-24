// Molekuła: okna nad rozmową. Najwyżej jedno naraz, więc stan to jedna wartość:
// które okno i - gdy dotyczy wiadomości - której.
import { useTranslation } from "react-i18next";
import { ReportUserDialog } from "@/components/network/ReportUserDialog";
import { plainMentionText } from "@/lib/chat/messageMentions";
import type { ChatMessage, ConversationView, PeerProfile } from "@/lib/chat/types";
import { viewMentionNames } from "@/lib/chat/viewMentions";
import { ChatAppearanceDialog } from "./ChatAppearanceDialog";
import { ChatConfirmDialog } from "./ChatConfirmDialog";
import { ForwardDialog } from "./ForwardDialog";
import { GroupInfoDialog } from "./GroupInfoDialog";

export type ChatWindowDialog =
  | { kind: "group" | "appearance" | "block" | "reportPerson" | "clear" }
  | { kind: "delete" | "forward" | "reportMessage"; message: ChatMessage };

export interface ChatWindowDialogsProps {
  open: ChatWindowDialog | null;
  onClose: () => void;
  conversationId: string;
  myUserId: string;
  profiles: ReadonlyMap<string, PeerProfile> | undefined;
  /** Brak, dopóki lista rozmów się nie wczyta. */
  view: ConversationView | undefined;
  isGroup: boolean;
  peerName: string;
  /** `null` w kręgu - blokada i zgłoszenie dotyczą osoby, nie rozmowy. */
  peerId: string | null;
  peerBlocked: boolean;
  onDelete: (message: ChatMessage) => void;
  onClearHistory: () => void;
  onToggleBlock: () => void;
  /** Po wyjściu z kręgu nie ma już czego pokazywać. */
  onLeftGroup?: () => void;
}

export function ChatWindowDialogs(props: ChatWindowDialogsProps) {
  const { t } = useTranslation();
  const { open, onClose, view, peerName, peerId } = props;
  const closeWhen = (next: boolean) => !next && onClose();
  const about = (kind: ChatWindowDialog["kind"]) =>
    open && open.kind === kind && "message" in open ? open.message : null;
  const confirm = (kind: ChatWindowDialog["kind"], onConfirm: () => void) => ({
    open: open?.kind === kind,
    onOpenChange: closeWhen,
    cancelLabel: t("chat.close"),
    onConfirm: () => {
      onConfirm();
      onClose();
    },
  });
  const deleted = about("delete");
  const reported = about("reportMessage");
  const forwarded = about("forward");

  return (
    <>
      <ChatConfirmDialog
        {...confirm("delete", () => deleted && props.onDelete(deleted))}
        title={t("chat.deleteMessage")}
        description={t("chat.deleteConfirm")}
        confirmLabel={t("chat.deleteMessage")}
      />
      <ChatConfirmDialog
        {...confirm("clear", props.onClearHistory)}
        title={t("chat.menu.clear")}
        description={t("chat.menu.clearConfirm")}
        confirmLabel={t("chat.menu.clear")}
      />
      <ChatConfirmDialog
        {...confirm("block", props.onToggleBlock)}
        title={t(props.peerBlocked ? "chat.block.unblockTitle" : "chat.block.blockTitle", {
          name: peerName,
        })}
        description={t(props.peerBlocked ? "chat.block.unblockConfirm" : "chat.block.blockConfirm")}
        confirmLabel={t(props.peerBlocked ? "chat.block.unblock" : "chat.block.block")}
      />
      <ForwardDialog
        message={
          // Odbiorca spoza kręgu nie zna ani slugów, ani pseudonimów z tej rozmowy.
          forwarded && {
            ...forwarded,
            body: plainMentionText(
              forwarded.body ?? "",
              view && viewMentionNames(view, props.profiles, undefined, props.myUserId),
            ),
          }
        }
        excludeConversationId={props.conversationId}
        onClose={onClose}
      />
      {peerId && (
        <ReportUserDialog
          userId={peerId}
          displayName={peerName}
          open={open?.kind === "reportPerson"}
          onOpenChange={closeWhen}
        />
      )}
      <ReportUserDialog
        messageId={reported?.id ?? null}
        open={!!reported}
        onOpenChange={closeWhen}
      />
      {props.isGroup && view && (
        <GroupInfoDialog
          view={view}
          open={open?.kind === "group"}
          onClose={onClose}
          onLeft={props.onLeftGroup}
        />
      )}
      {view && (
        <ChatAppearanceDialog view={view} open={open?.kind === "appearance"} onClose={onClose} />
      )}
    </>
  );
}
