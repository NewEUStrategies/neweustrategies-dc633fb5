// „Zapytanie do eksperta" na profilu eksperta: otwiera globalne okno zapytania
// z wypełnionym odbiorcą. Stoi także obok „Napisz", bo ekspert może nie
// przyjmować nowych rozmów i wtedy zapytanie to jedyna droga - w każdym planie.
import { useTranslation } from "react-i18next";
import { MessageSquareQuote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useViewer } from "@/lib/network/useViewer";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { useMyExpertRequestQuota } from "@/lib/chat/useExpertRequests";
import { expertRequestGateOpen } from "@/lib/chat/expertRequestGate";
import { openExpertRequestDialog } from "@/lib/chat/expertRequestDialogBus";
import { expertRequestQuotaState } from "@/lib/chat/expertRequestQuota";
import { useMyBlocks } from "@/lib/chat/useBlocks";
import { ensureI18n as ensureExpertRequestI18n } from "@/lib/i18n-expert-request";

export interface ExpertRequestButtonProps {
  expertId: string;
  expertName: string;
  expertAvatar?: string | null;
  /**
   * Per-user zgoda odbiorcy na zapytania (profiles.expert_requests_enabled).
   * undefined = nieznana (traktowana jak włączona, domyślna wartość kolumny).
   */
  recipientEnabled?: boolean;
  /** Zwarta wersja (ikona + krótka etykieta) na listy/karty. */
  compact?: boolean;
  /** Wariant „tylko ikona" (h-8 w-8) - gęsty pasek akcji na profilu eksperta. */
  iconOnly?: boolean;
  className?: string;
}

export function ExpertRequestButton({
  expertId,
  expertName,
  expertAvatar,
  recipientEnabled,
  compact,
  iconOnly,
  className,
}: ExpertRequestButtonProps) {
  ensureExpertRequestI18n();
  const { t } = useTranslation();
  const user = useViewer();
  const modules = useCommunityModules();
  const quotaQ = useMyExpertRequestQuota();
  const quota = quotaQ.data;
  const blocksQ = useMyBlocks();

  // Bramka funkcji: globalny przełącznik tenanta (z czatem, bo przyjęte zapytanie
  // otwiera rozmowę) ORAZ zgoda eksperta. Wyłączenie
  // po którejkolwiek stronie chowa przycisk (serwer i tak odrzuci wysyłkę).
  if (
    !expertRequestGateOpen({
      globalEnabled: modules.chat_enabled && modules.expert_requests_enabled,
      recipientEnabled,
    })
  )
    return null;

  // Anon / własny profil -> nie serwujemy przycisku.
  if (!user || user.id === expertId) return null;
  // Baza odmówi, gdy blokada jest po którejkolwiek stronie, ale mówimy tylko
  // o własnej: cudza ma zostać niewidoczna aż do neutralnej odmowy.
  if (blocksQ.data?.has(expertId)) return null;
  // Miejsce zajęte od razu, żeby przycisk nie „wskakiwał" po odpowiedzi serwera.
  if (quotaQ.isPending || blocksQ.isPending) {
    return (
      <Button
        type="button"
        variant="outline"
        size={iconOnly ? "icon" : compact ? "sm" : "default"}
        disabled
        aria-hidden
        className={cn(
          "h-8 gap-1.5 opacity-60 pointer-events-none",
          iconOnly && "w-8 shrink-0",
          className,
        )}
      >
        <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden />
        {!iconOnly && (
          <span className={cn(compact && "hidden sm:inline")}>
            {compact ? t("expertRequest.ctaShort") : t("expertRequest.cta")}
          </span>
        )}
      </Button>
    );
  }

  // Licznik tylko tam, gdzie pula naprawdę ogranicza.
  const state = quota ? expertRequestQuotaState(quota) : null;
  const exhausted = state === "exhausted";
  const hasAllowance = !!quota && (exhausted || state === "available");
  const tooltip = hasAllowance
    ? `${t("expertRequest.cta")} (${quota.remaining}/${quota.quota})`
    : t("expertRequest.cta");

  const button = (
    <Button
      type="button"
      variant="outline"
      size={iconOnly ? "icon" : compact ? "sm" : "default"}
      className={cn(
        "h-8 gap-1.5 transition-colors hover:bg-brand/10 hover:text-brand hover:border-brand/40 [&_svg]:transition-colors",
        iconOnly && "relative w-8 shrink-0",
        className,
      )}
      aria-label={`${t("expertRequest.cta")}: ${expertName}`}
      onClick={() =>
        openExpertRequestDialog({
          recipientId: expertId,
          recipientName: expertName,
          recipientAvatar: expertAvatar ?? null,
        })
      }
    >
      <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden />
      {!iconOnly && (
        <span className={cn(compact && "hidden sm:inline")}>
          {compact ? t("expertRequest.ctaShort") : t("expertRequest.cta")}
        </span>
      )}
      {hasAllowance && !iconOnly && (
        <span
          className={cn(
            "ml-0.5 rounded-[6px] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-foreground",
            exhausted ? "bg-brand/15" : "bg-primary/10",
          )}
        >
          {quota.remaining}/{quota.quota}
        </span>
      )}
      {/* W trybie ikonowym pula jest tylko sygnałem wyczerpania - pełna
          informacja („x/y") żyje w tooltipie, żeby nie rozpychać paska akcji. */}
      {hasAllowance && iconOnly && exhausted && (
        <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-brand" />
      )}
    </Button>
  );

  if (!iconOnly) return button;

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          {tooltip}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
