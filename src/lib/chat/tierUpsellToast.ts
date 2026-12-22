// Odmowa z powodu progu planu: jeden toast z przejściem do cennika dla każdego
// wejścia do czatu, które nie ma własnego okna z zachętą.
import type { TFunction } from "i18next";
import { toast } from "sonner";

export function toastChatTierUpsell(t: TFunction): void {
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
