// Informacje o kręgu i zarządzanie nim. Widok pokazuje akcje właściciela tylko
// właścicielowi, ale zakazów pilnuje baza - każda odmowa ma swój komunikat.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DoorOpen, Pencil, UserRoundPlus, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  GROUP_DESCRIPTION_MAX,
  GROUP_MEMBER_LIMIT,
  GROUP_TITLE,
  isGroupTitleValid,
  toastGroupError,
} from "@/lib/chat/groupRules";
import { textLength } from "@/lib/chat/expertRequestForm";
import type { ConversationView } from "@/lib/chat/types";
import { useChatAccess } from "@/lib/chat/useChatAccess";
import { useSetGroupDescription } from "@/lib/chat/useConversations";
import { useLeaveGroup, useRenameGroup } from "@/lib/chat/useGroups";
import { cn } from "@/lib/utils";
import { ChatConfirmDialog } from "./ChatConfirmDialog";
import { ChatIconButton } from "./ChatIconButton";
import { ChatPlanNotice } from "./ChatPlanNotice";
import { GroupInviteForm } from "./GroupInviteForm";
import { GROUP_ROW_ACTION_CLASS, GroupMembersList } from "./GroupMembersList";
import { GroupTextForm } from "./GroupTextForm";

/** Otwarty formularz - najwyżej jeden naraz. */
type Panel = "title" | "description" | "invite" | null;

export interface GroupInfoDialogProps {
  view: ConversationView;
  open: boolean;
  onClose: () => void;
  /** Po udanym wyjściu z kręgu. */
  onLeft?: () => void;
}

export function GroupInfoDialog({ view, open, onClose, onLeft }: GroupInfoDialogProps) {
  const { t } = useTranslation();
  const [panel, setPanel] = useState<Panel>(null);
  // Poza treścią okna: zamknięcie w trakcie wychodzenia nie gubi `onLeft`.
  const leaveGroup = useLeaveGroup();

  useEffect(() => {
    if (!open) setPanel(null);
  }, [open]);

  const leave = () =>
    leaveGroup.mutate(view.conversation.id, {
      onSuccess: () => {
        toast.success(t("chat.group.left"));
        onClose();
        onLeft?.();
      },
      onError: (error) => toastGroupError(t, error, "chat.group.leaveError"),
    });

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="flex max-h-[90dvh] max-w-md flex-col gap-0 p-0"
        onOpenAutoFocus={(event) => {
          // Fokus na oknie, nie na ołówku: jego dymek zjadałby pierwszy Escape.
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        onEscapeKeyDown={(event) => {
          // Pierwszy Escape porzuca edycję, dopiero następny zamyka okno.
          if (!panel) return;
          event.preventDefault();
          setPanel(null);
        }}
      >
        {/* Pierwsza linia nazwy, ołówek i krzyżyk okna mają wspólny środek (24 px od
            góry), także gdy nazwa zajmuje dwie linie. */}
        <DialogHeader className="border-b border-border/60 pb-3 pl-4 pr-12 pt-2.5 text-left pointer-coarse:pt-0.5">
          <div className="flex min-w-0 items-start gap-2">
            <span className="flex h-7 shrink-0 items-center pointer-coarse:h-11">
              <UsersRound className="h-4 w-4 text-muted-foreground" aria-hidden />
            </span>
            <DialogTitle className="min-w-0 break-words py-1 text-sm leading-5 pointer-coarse:py-3">
              {view.conversation.title?.trim() || t("chat.group.circle")}
            </DialogTitle>
            {view.me.role === "owner" && panel !== "title" && (
              <ChatIconButton
                icon={Pencil}
                label={t("chat.group.rename")}
                onClick={() => setPanel("title")}
              />
            )}
          </div>
          <DialogDescription className="text-[12px]">
            {t("chat.group.members", { count: view.peers.length + 1 })}
          </DialogDescription>
        </DialogHeader>
        <GroupInfoBody
          view={view}
          panel={panel}
          onPanel={setPanel}
          onClose={onClose}
          leaving={leaveGroup.isPending}
          onLeave={leave}
        />
      </DialogContent>
    </Dialog>
  );
}

function GroupInfoBody({
  view,
  panel,
  onPanel,
  onClose,
  leaving,
  onLeave,
}: {
  view: ConversationView;
  panel: Panel;
  onPanel: (panel: Panel) => void;
  onClose: () => void;
  leaving: boolean;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  const renameGroup = useRenameGroup();
  const setDescription = useSetGroupDescription();
  const access = useChatAccess();
  const [leaveOpen, setLeaveOpen] = useState(false);

  const conversationId = view.conversation.id;
  const isOwner = view.me.role === "owner";
  const memberIds = new Set([view.me.user_id, ...view.peers.map((peer) => peer.user_id)]);
  const description = view.conversation.description?.trim() ?? "";
  const close = () => onPanel(null);

  const rename = (title: string) =>
    renameGroup.mutate(
      { conversationId, title },
      {
        onSuccess: () => {
          close();
          toast.success(t("chat.group.renamed"));
        },
        onError: (error) => toastGroupError(t, error, "chat.group.renameError"),
      },
    );

  const describe = (next: string) =>
    setDescription.mutate(
      { conversationId, description: next },
      {
        onSuccess: () => {
          close();
          toast.success(t("chat.group.descriptionSaved"));
        },
        onError: (error) => toastGroupError(t, error, "chat.group.descriptionError"),
      },
    );

  const leaveText =
    view.peers.length === 0 ? "leaveConfirmLast" : isOwner ? "leaveConfirmOwner" : "leaveConfirm";

  return (
    <>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4">
        {panel === "title" && (
          <GroupTextForm
            label={t("chat.group.titleLabel")}
            placeholder={t("chat.group.titlePlaceholder")}
            initial={view.conversation.title ?? ""}
            max={GROUP_TITLE.max}
            saveLabel={t("chat.group.renameSave")}
            pending={renameGroup.isPending}
            validate={(title) =>
              isGroupTitleValid(title) ? undefined : t("chat.group.titleInvalid")
            }
            onSave={rename}
            onCancel={close}
          />
        )}

        <section aria-label={t("chat.group.descriptionLabel")}>
          {panel === "description" ? (
            <GroupTextForm
              label={t("chat.group.descriptionLabel")}
              placeholder={t("chat.group.descriptionPlaceholder")}
              initial={description}
              max={GROUP_DESCRIPTION_MAX}
              rows={3}
              saveLabel={t("chat.group.descriptionSave")}
              pending={setDescription.isPending}
              validate={(text) =>
                textLength(text) > GROUP_DESCRIPTION_MAX
                  ? t("chat.group.descriptionTooLong")
                  : undefined
              }
              onSave={describe}
              onCancel={close}
            />
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("chat.group.descriptionLabel")}
                </h3>
                {isOwner && (
                  <ChatIconButton
                    icon={Pencil}
                    label={t("chat.group.descriptionEdit")}
                    onClick={() => onPanel("description")}
                    className={GROUP_ROW_ACTION_CLASS}
                  />
                )}
              </div>
              <p
                className={cn(
                  "whitespace-pre-wrap break-words text-[13px] leading-relaxed",
                  description ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {description || t("chat.group.descriptionEmpty")}
              </p>
            </>
          )}
        </section>

        <GroupMembersList view={view} isOwner={isOwner} />

        {isOwner &&
          (memberIds.size >= GROUP_MEMBER_LIMIT ? (
            <p className="text-xs text-muted-foreground">{t("chat.group.tooMany")}</p>
          ) : panel === "invite" && !access.canStart ? (
            <ChatPlanNotice onNavigate={onClose} />
          ) : panel === "invite" ? (
            <GroupInviteForm
              conversationId={conversationId}
              memberIds={memberIds}
              capacity={GROUP_MEMBER_LIMIT - memberIds.size}
              onDone={close}
              onNavigate={onClose}
            />
          ) : (
            <ActionButton icon={UserRoundPlus} onClick={() => onPanel("invite")}>
              {t("chat.group.addMembers")}
            </ActionButton>
          ))}

        <ActionButton
          icon={DoorOpen}
          disabled={leaving}
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => setLeaveOpen(true)}
        >
          {t("chat.group.leave")}
        </ActionButton>
      </div>

      <ChatConfirmDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title={t("chat.group.leaveTitle")}
        description={t(`chat.group.${leaveText}`)}
        confirmLabel={t("chat.group.leave")}
        cancelLabel={t("chat.group.cancel")}
        onConfirm={onLeave}
      />
    </>
  );
}

function ActionButton({
  icon: Icon,
  className,
  children,
  ...button
}: {
  icon: typeof Pencil;
  disabled?: boolean;
  className?: string;
  onClick: () => void;
  children: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn("w-full rounded-[6px] text-[12px] pointer-coarse:min-h-11", className)}
      {...button}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {children}
    </Button>
  );
}
