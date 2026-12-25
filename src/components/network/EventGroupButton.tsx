// Krąg czatu dla uczestników wydarzenia. Zakłada go prowadzący albo redakcja;
// kolejne kliknięcie otwiera ten sam krąg w /messages.
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useNavigate } from "@tanstack/react-router";
import { UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useViewer } from "@/lib/network/useViewer";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { useCreateEventGroup } from "@/lib/network/useConnections";
import "@/lib/i18n-network";

const REFUSALS: readonly (readonly [string, string])[] = [
  ["chatham house", "network.eventGroupChatham"],
  ["group already exists", "network.eventGroupNotMember"],
  ["no attendees", "network.eventGroupEmpty"],
  ["no eligible members", "network.eventGroupEmpty"],
  ["role required", "network.eventGroupForbidden"],
];

/** Słownik czatu dopiero przy odmowie: stronę wydarzenia otwierają też goście. */
async function explainRefusal(t: TFunction, error: Error): Promise<void> {
  const fallback = "network.eventGroupError";
  try {
    const [{ toastGroupError }] = await Promise.all([
      import("@/lib/chat/groupRules"),
      import("@/lib/i18n-chat"),
    ]);
    toastGroupError(t, error, fallback);
  } catch {
    // Zerwane połączenie zabiera też ten plik: zostaje zdanie wczytane ze stroną.
    toast.error(t(fallback));
  }
}

export function EventGroupButton({
  eventId,
  hostUserId,
  eventStatus,
}: {
  eventId: string;
  hostUserId: string | null;
  eventStatus: string;
}) {
  const { t } = useTranslation();
  const { isAdmin, roles } = useAuth();
  const user = useViewer();
  const modules = useCommunityModules();
  const navigate = useNavigate();
  const createGroup = useCreateEventGroup();

  // Autor bez roli redaktora dostałby od serwera odmowę, więc go tu nie ma.
  const canManage =
    !!user && (isAdmin || roles.includes("editor") || (!!hostUserId && user.id === hostUserId));
  if (!modules.chat_enabled || !canManage || eventStatus !== "published") return null;

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[6px] border border-border/60 bg-muted/30 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium leading-snug">{t("network.eventGroupTitle")}</p>
        <p className="text-xs leading-snug text-muted-foreground">{t("network.eventGroupHint")}</p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="gap-1.5 pointer-coarse:min-h-11"
        disabled={createGroup.isPending}
        onClick={() =>
          createGroup.mutate(eventId, {
            onSuccess: (conversationId) => {
              toast.success(t("network.eventGroupCreated"));
              void navigate({ to: "/messages", search: { c: conversationId } });
            },
            onError: (error) => {
              const refusal = REFUSALS.find(([needle]) => error.message.includes(needle));
              if (refusal) toast.error(t(refusal[1]));
              else void explainRefusal(t, error);
            },
          })
        }
      >
        <UsersRound className="h-3.5 w-3.5" aria-hidden />
        {t("network.eventGroupOpen")}
      </Button>
    </div>
  );
}
