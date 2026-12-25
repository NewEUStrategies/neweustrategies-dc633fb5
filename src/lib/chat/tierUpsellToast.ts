// Odmowa z powodu progu planu: jeden toast z przejściem do cennika dla każdego
// wejścia do czatu, które nie ma własnego okna z zachętą.
import type { TFunction } from "i18next";
import { toast } from "sonner";
import { ensureI18n as ensureExpertRequestI18n } from "@/lib/i18n-expert-request";

export function toastChatTierUpsell(t: TFunction): void {
  ensureExpertRequestI18n();
  toast.error(t("expertRequest.chatGate.tierDisabledToast"), {
    // Otwarte okno modalne wyłącza klik w całej reszcie strony, więc bez tego
    // „Zobacz plany” z odmowy przy wyborze osoby byłoby martwym przyciskiem.
    className: "pointer-events-auto",
    action: {
      label: t("expertRequest.chatGate.openPricing"),
      onClick: () => {
        window.location.href = "/pricing";
      },
    },
  });
}
