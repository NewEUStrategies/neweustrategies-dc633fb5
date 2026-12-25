// Przycisk „Poproś o wprowadzenie" - widoczny na profilu autora tylko gdy:
//   - user jest zalogowany,
//   - nie ogląda swojego profilu,
//   - nie jest z targetem połączony (status != connected),
//   - istnieje wspólny kontakt MOŻLIWY DO WSKAZANIA (mutualVisibleCount > 0),
//     bo bez wspólnego mostu wprowadzenie nie ma sensu (baza i tak by odmówiła),
//   - tę osobę wolno zaprosić: `request_introduction` pyta o to samo co
//     `canInvite` (blokada, widoczność profilu, ustawienie zaproszeń).
//
// Dlaczego `mutualVisibleCount`, a nie `mutualCount`: dialog niżej każe wybrać
// most z listy MOICH kontaktów, a ta jest odsiewana przez `discoverable`
// i najemcę. `mutualCount` jest faktem grafu i liczy także mosty, których baza
// nie ma prawa nazwać - bramkowanie nim otwierało CTA prowadzące do listy,
// z której nie dało się nic wybrać (migracja 20260913172000).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useViewer } from "@/lib/network/useViewer";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { useConnectionStatuses } from "@/lib/network/useConnections";
import { useMyIntroductions } from "@/lib/network/useIntroductions";
import { RequestIntroductionDialog } from "./RequestIntroductionDialog";
import "@/lib/i18n-network";

export interface RequestIntroductionButtonProps {
  userId: string;
  displayName: string;
}

export function RequestIntroductionButton({ userId, displayName }: RequestIntroductionButtonProps) {
  const { t } = useTranslation();
  const user = useViewer();
  const modules = useCommunityModules();
  const [open, setOpen] = useState(false);

  const enabled = modules.connections_enabled && !!user && user.id !== userId;
  const statusesQ = useConnectionStatuses(enabled ? [userId] : []);
  const state = statusesQ.data?.get(userId);
  const introsQ = useMyIntroductions("requester");

  if (!enabled) return null;
  // Podczas ladowania statusu pokazujemy stabilny, disabled placeholder zamiast
  // znikac - w przeciwnym razie CTA "wskakuje" po chwili (layout shift), mirror
  // wzorca z ExpertRequestButton/DirectMessageButton.
  if (statusesQ.isPending) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled
        aria-hidden
        className="h-8 gap-1.5 opacity-60 pointer-events-none"
      >
        <UsersRound className="h-3.5 w-3.5" aria-hidden />
        {t("network.introductions.requestCta")}
      </Button>
    );
  }
  if (!state) return null;
  if (state.status === "connected") return null;
  if (state.status === "none" && !state.canInvite) return null;
  if (state.mutualVisibleCount === 0) return null;

  return (
    <>
      <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => setOpen(true)}>
        <UsersRound className="h-3.5 w-3.5" />
        {t("network.introductions.requestCta")}
      </Button>
      <RequestIntroductionDialog
        open={open}
        onOpenChange={setOpen}
        targetId={userId}
        targetName={displayName}
        existing={introsQ.data ?? []}
      />
    </>
  );
}
