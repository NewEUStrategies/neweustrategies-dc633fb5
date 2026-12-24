// Dodawanie osób do istniejącego kręgu (tylko właściciel).
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { toastGroupError } from "@/lib/chat/groupRules";
import { useAddGroupMembers } from "@/lib/chat/useGroups";
import { useSelectedPeople } from "@/lib/chat/useSelectedPeople";
import { GroupMemberPicker } from "./GroupMemberPicker";

export interface GroupInviteFormProps {
  conversationId: string;
  memberIds: ReadonlySet<string>;
  /** Ile osób jeszcze się zmieści. */
  capacity: number;
  onDone: () => void;
  onNavigate: () => void;
}

export function GroupInviteForm({
  conversationId,
  memberIds,
  capacity,
  onDone,
  onNavigate,
}: GroupInviteFormProps) {
  const { t } = useTranslation();
  const { selected, toggle } = useSelectedPeople();
  const addMembers = useAddGroupMembers();

  const submit = () =>
    addMembers.mutate(
      { conversationId, memberIds: [...selected.keys()] },
      {
        onSuccess: (added) => {
          if (added > 0) toast.success(t("chat.group.added", { count: added }));
          if (added === 0) toast.info(t("chat.group.noneAdded"));
          else if (added < selected.size) toast.info(t("chat.group.someSkipped"));
          onDone();
        },
        onError: (error) => toastGroupError(t, error, "chat.group.addMembersError"),
      },
    );

  return (
    <section
      aria-label={t("chat.group.addMembers")}
      className="rounded-[6px] border border-border/60 p-3"
    >
      <p className="mb-2 text-xs text-muted-foreground">{t("chat.group.newcomers")}</p>
      <GroupMemberPicker
        selected={selected}
        onToggle={toggle}
        excludeIds={memberIds}
        capacity={capacity}
        onNavigate={onNavigate}
      />
      <div className="mt-2 flex justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-[6px] pointer-coarse:min-h-11"
          onClick={onDone}
        >
          {t("chat.group.cancel")}
        </Button>
        <Button
          type="button"
          size="sm"
          className="rounded-[6px] pointer-coarse:min-h-11"
          disabled={selected.size === 0 || addMembers.isPending}
          onClick={submit}
        >
          {t("chat.group.addMembers")}
        </Button>
      </div>
    </section>
  );
}
