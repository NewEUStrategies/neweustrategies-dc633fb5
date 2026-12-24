// Skład kręgu: role, dostępność i - dla właściciela - usuwanie osób.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Crown, UserRoundMinus } from "lucide-react";
import { toast } from "sonner";
import { toastGroupError } from "@/lib/chat/groupRules";
import { useOnlineUsers } from "@/lib/chat/presence";
import type { ConversationView } from "@/lib/chat/types";
import { usePeerProfiles } from "@/lib/chat/useConversations";
import { useRemoveGroupMember } from "@/lib/chat/useGroups";
import { ChatAvatar } from "./ChatAvatar";
import { ChatConfirmDialog } from "./ChatConfirmDialog";
import { ChatIconButton } from "./ChatIconButton";

/** Ikona akcji w wierszu kończy się w jednej linii z krzyżykiem okna, nie jej tło. */
export const GROUP_ROW_ACTION_CLASS = "-mr-1.5 pointer-coarse:-mr-3.5";

export function GroupMembersList({ view, isOwner }: { view: ConversationView; isOwner: boolean }) {
  const { t } = useTranslation();
  const online = useOnlineUsers();
  const removeMember = useRemoveGroupMember();
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  // Ja na początku, dalej według kolejności dołączania.
  const members = [view.me, ...view.peers];
  const profilesQ = usePeerProfiles(members.map((member) => member.user_id));

  const confirmRemoval = () => {
    if (!removing) return;
    removeMember.mutate(
      { conversationId: view.conversation.id, userId: removing.id },
      {
        onSuccess: () => toast.success(t("chat.group.removed", { name: removing.name })),
        onError: (error) => toastGroupError(t, error, "chat.group.removeError"),
      },
    );
  };

  return (
    <>
      <ul className="flex flex-col gap-0.5" aria-label={t("chat.group.membersLabel")}>
        {members.map(({ user_id: id, role }) => {
          const isMe = id === view.me.user_id;
          const profile = profilesQ.data?.get(id);
          const name = isMe ? t("chat.group.you") : (profile?.display_name ?? "...");
          return (
            <li key={id} className="flex min-h-10 items-center gap-2.5 py-1.5">
              <ChatAvatar
                name={profile?.display_name ?? name}
                avatarUrl={profile?.avatar_url}
                online={online.has(id)}
                size="sm"
              />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{name}</span>
              {role === "owner" && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  <Crown className="h-3 w-3" aria-hidden />
                  {t("chat.group.owner")}
                </span>
              )}
              {isOwner && !isMe && profile && (
                <ChatIconButton
                  icon={UserRoundMinus}
                  label={t("chat.group.remove", { name })}
                  hasPopup="dialog"
                  className={GROUP_ROW_ACTION_CLASS}
                  onClick={() => {
                    if (!removeMember.isPending) setRemoving({ id, name });
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      <ChatConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("chat.group.removeTitle", { name: removing?.name ?? "" })}
        description={t("chat.group.removeConfirm")}
        confirmLabel={t("chat.group.removeAction")}
        cancelLabel={t("chat.group.cancel")}
        onConfirm={confirmRemoval}
      />
    </>
  );
}
