// Działania na wiadomości: jedna lista dla menu dymka i rzędu dotykowego, żeby
// oba miejsca zawsze oferowały to samo.
import type { TFunction } from "i18next";
import { Copy, Flag, Forward, Pencil, Reply, Star, Trash2, type LucideIcon } from "lucide-react";
import { copyMessage } from "@/lib/chat/copyMessage";
import type { MentionNames } from "@/lib/chat/messageMentions";
import type { ChatMessage } from "@/lib/chat/types";

export interface MessageActionHandlers {
  /** Brak: w tej rozmowie nie da się pisać (zablokowany rozmówca). */
  onReply?: (message: ChatMessage) => void;
  onEdit: (message: ChatMessage) => void;
  onDelete: (message: ChatMessage) => void;
  onToggleStar?: (message: ChatMessage, starred: boolean) => void;
  onForward?: (message: ChatMessage) => void;
  /** Zgłoszenie do moderacji; działanie jest tylko na cudzych wiadomościach. */
  onReport?: (message: ChatMessage) => void;
}

export interface MessageActionState extends MessageActionHandlers {
  message: ChatMessage;
  mine: boolean;
  /** Własna wiadomość tekstowa w pięciominutowym oknie edycji. */
  editable: boolean;
  starred: boolean;
  mentionNames?: MentionNames;
}

export interface MessageAction {
  id: "reply" | "copy" | "star" | "forward" | "edit" | "delete" | "report";
  icon: LucideIcon;
  label: string;
  pressed?: boolean;
  destructive?: boolean;
  run: () => void;
}

export function messageActions(state: MessageActionState, t: TFunction): MessageAction[] {
  const { message, mine, editable, starred, mentionNames } = state;
  const { onReply, onEdit, onDelete, onToggleStar, onForward, onReport } = state;
  const { body } = message;
  const actions: MessageAction[] = [];
  if (onReply) {
    actions.push({ id: "reply", icon: Reply, label: t("chat.reply"), run: () => onReply(message) });
  }
  if (body) {
    actions.push({
      id: "copy",
      icon: Copy,
      label: t("chat.copyMessage"),
      run: () => void copyMessage(body, t, mentionNames),
    });
  }
  if (onToggleStar) {
    actions.push({
      id: "star",
      icon: Star,
      label: t(starred ? "chat.star.remove" : "chat.star.add"),
      pressed: starred,
      run: () => onToggleStar(message, starred),
    });
  }
  if (onForward && message.kind === "text") {
    actions.push({
      id: "forward",
      icon: Forward,
      label: t("chat.forward.action"),
      run: () => onForward(message),
    });
  }
  if (editable) {
    actions.push({
      id: "edit",
      icon: Pencil,
      label: t("chat.editMessage"),
      run: () => onEdit(message),
    });
  }
  if (mine) {
    actions.push({
      id: "delete",
      icon: Trash2,
      label: t("chat.deleteMessage"),
      destructive: true,
      run: () => onDelete(message),
    });
  } else if (onReport) {
    actions.push({
      id: "report",
      icon: Flag,
      label: t("chat.reportMessage"),
      run: () => onReport(message),
    });
  }
  return actions;
}
