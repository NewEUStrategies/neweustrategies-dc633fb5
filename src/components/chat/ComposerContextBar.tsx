// Pasek nad polem wiadomości: edycja własnej wiadomości albo odpowiedź na cudzą.
import { useTranslation } from "react-i18next";
import { Pencil, X } from "lucide-react";
import "@/lib/i18n-chat";
import type { ReplyBarState, ReplyPreview } from "@/lib/chat/composerRules";
import { plainMentionText } from "@/lib/chat/messageMentions";

const BAR = "mb-1.5 flex justify-between gap-2 rounded-[6px] bg-muted/60 px-2.5 py-1.5";
const CLOSE =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11";

const PREVIEW_LABEL = {
  deleted: "chat.deletedMessage",
  photo: "chat.photo",
  voice: "chat.voice.message",
  file: "chat.file",
} as const satisfies Record<Exclude<ReplyPreview["kind"], "body">, string>;

export interface ComposerContextBarProps {
  state: ReplyBarState;
  /** Slug -> nazwa, żeby cytat brzmiał jak dymek. */
  mentionNames?: ReadonlyMap<string, string>;
  onCancelEdit: () => void;
  onClearReply: () => void;
}

export function ComposerContextBar({
  state,
  mentionNames,
  onCancelEdit,
  onClearReply,
}: ComposerContextBarProps) {
  const { t } = useTranslation();
  if (state.kind === "hidden") return null;

  if (state.kind === "editing") {
    return (
      <div className={`${BAR} items-center`}>
        <div className="flex min-w-0 items-center gap-1.5 text-[11px]">
          <Pencil className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
          <span className="font-medium">{t("chat.editingMessage")}</span>
        </div>
        <button
          type="button"
          onClick={onCancelEdit}
          className={CLOSE}
          aria-label={t("chat.cancelEdit")}
          title={t("chat.cancelEdit")}
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
    );
  }

  const { author, preview } = state;
  return (
    <div className={`${BAR} items-start`}>
      <div className="min-w-0 text-[11px]">
        <span className="block font-medium text-foreground">
          {t("chat.replyingTo")}
          {author ? ` - ${author}` : ""}
        </span>
        <span className="block truncate text-muted-foreground">
          {preview.kind === "body"
            ? plainMentionText(preview.body, mentionNames)
            : t(PREVIEW_LABEL[preview.kind])}
        </span>
      </div>
      <button type="button" onClick={onClearReply} className={CLOSE} aria-label={t("chat.close")}>
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}
