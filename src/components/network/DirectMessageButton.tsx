// „Napisz" na profilach i listach osób. Widoczny tylko przy zaakceptowanym
// kontakcie - w pozostałych stanach miejsce zajmuje ConnectButton (patrz
// MessageOrConnectButton).
// Kłódka informuje, że plan nie pozwala ZACZYNAĆ rozmów, ale kliknięcie zawsze
// pyta serwer: rozmowa, która już istnieje, otwiera się w każdym planie.
import { useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, Lock, MessageCircleMore } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useViewer } from "@/lib/network/useViewer";
import { openChatWindow } from "@/lib/chat/chatDockBus";
import { toastStartConversationError } from "@/lib/chat/startConversationToast";
import { useChatAccess } from "@/lib/chat/useChatAccess";
import { useStartConversation } from "@/lib/chat/useConversations";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { useConnectionStatuses, type ConnectionState } from "@/lib/network/useConnections";
import { cn } from "@/lib/utils";
import { ensureDirectMessageI18n } from "@/lib/i18n-direct-message";
import { ContactButtonPlaceholder } from "./atoms/ContactButtonPlaceholder";
import { DirectMessageUpgradeDialog } from "./DirectMessageUpgradeDialog";

export interface DirectMessageButtonProps {
  userId: string;
  displayName: string;
  displayAvatar?: string | null;
  /** Kompaktowy przycisk h-8 (listy, kafelki wyszukiwarki). */
  compact?: boolean;
  /** Tylko ikona - do wąskich pigułek i kart w gridzie. */
  iconOnly?: boolean;
  /** Ikona z widocznym krótkim podpisem - karty osób, gdzie sama ikona ginie. */
  showLabel?: boolean;
  className?: string;
  /**
   * Opcjonalny, znany z góry status relacji (np. z batchowanego RPC).
   * Gdy pominięty, komponent pobiera status samodzielnie.
   */
  connectionState?: ConnectionState;
}

export function DirectMessageButton({
  userId,
  displayName,
  displayAvatar,
  compact,
  iconOnly,
  showLabel,
  className,
  connectionState,
}: DirectMessageButtonProps) {
  ensureDirectMessageI18n();
  const { t } = useTranslation();
  const user = useViewer();
  const modules = useCommunityModules();
  const access = useChatAccess();
  const startChat = useStartConversation();
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  const selfFetch = connectionState === undefined;
  const statusQ = useConnectionStatuses(
    selfFetch && modules.connections_enabled && user && user.id !== userId ? [userId] : [],
  );
  const resolved = connectionState ?? statusQ.data?.get(userId) ?? null;
  const isLoading = selfFetch && statusQ.isLoading;

  // Sieć kontaktów dotyczy wyłącznie zalogowanych i cudzych profili,
  // z włączonym modułem (toggle admina w community_modules).
  if (!modules.chat_enabled) return null;
  if (!user || user.id === userId) return null;

  if (isLoading) {
    return (
      <ContactButtonPlaceholder small={compact || iconOnly || showLabel} className={className} />
    );
  }

  if (resolved?.status !== "connected") return null;

  // Kłódka tylko podpowiada: klik i tak pyta serwer, bo istniejąca rozmowa
  // otwiera się w każdym planie.
  const locked = !access.canStart;

  const isBusy = startChat.isPending;

  const handleClick = (e: MouseEvent): void => {
    // W listach osoby często siedzą pod <Link>/<AppLink> - nie chcemy, żeby
    // klik w przycisk otwierał profil.
    e.preventDefault();
    e.stopPropagation();
    if (isBusy) return;
    startChat.mutate(
      { peerId: userId, peerName: displayName, peerAvatar: displayAvatar ?? null },
      {
        onSuccess: (conversationId) => openChatWindow({ conversationId }),
        onError: (error) => toastStartConversationError(t, error, () => setUpgradeOpen(true)),
      },
    );
  };

  const label = isBusy
    ? t("directMessage.opening")
    : showLabel
      ? t("directMessage.short")
      : t("directMessage.button");
  const aria = isBusy
    ? t("directMessage.ariaBusy", { name: displayName })
    : t("directMessage.ariaLabel", { name: displayName });
  const title = isBusy
    ? t("directMessage.tooltipBusy")
    : locked
      ? t("directMessage.tooltipLocked")
      : t("directMessage.tooltipEnabled");
  const Icon = isBusy ? Loader2 : locked ? Lock : MessageCircleMore;

  return (
    <>
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size={showLabel ? "sm" : "icon"}
              disabled={isBusy}
              aria-busy={isBusy}
              aria-disabled={isBusy}
              data-loading={isBusy ? "true" : undefined}
              onClick={handleClick}
              aria-label={aria}
              className={cn(
                "rounded-[6px] shrink-0 transition-colors",
                showLabel ? "h-8 gap-1.5 px-2.5" : compact || iconOnly ? "h-8 w-8" : "h-9 w-9",
                !locked && !isBusy && "hover:bg-brand/10 hover:text-brand hover:border-brand/40",
                locked && !isBusy && "text-muted-foreground hover:bg-muted/60",
                isBusy && "cursor-wait opacity-80",
                className,
              )}
            >
              <Icon className={cn("h-4 w-4", isBusy && "animate-spin")} aria-hidden />
              <span className={showLabel ? undefined : "sr-only"}>{label}</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={6}>
            {title}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <DirectMessageUpgradeDialog
        open={upgradeOpen}
        onOpenChange={setUpgradeOpen}
        name={displayName}
      />
    </>
  );
}
