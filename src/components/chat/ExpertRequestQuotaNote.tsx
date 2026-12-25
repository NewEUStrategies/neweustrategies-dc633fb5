// Stan miesięcznej puli zapytań: ile zostało i kiedy się odnowi. Ten sam pasek
// w oknie zapytania i w profilu, więc obie powierzchnie mówią to samo.
import { useTranslation } from "react-i18next";
import {
  expertRequestQuotaRenewal,
  expertRequestQuotaState,
  isExpertRequestQuotaLimited,
} from "@/lib/chat/expertRequestQuota";
import type { ExpertRequestQuota } from "@/lib/chat/useExpertRequests";
import { cn } from "@/lib/utils";

export function ExpertRequestQuotaNote({ quota }: { quota: ExpertRequestQuota }) {
  const { t, i18n } = useTranslation();
  const state = expertRequestQuotaState(quota);
  const text = {
    direct: () => t("expertRequest.quota.direct"),
    none: () => t("expertRequest.quota.none"),
    exhausted: () => t("expertRequest.quota.exhausted", { quota: quota.quota }),
    available: () =>
      t("expertRequest.quota.remaining", { remaining: quota.remaining, quota: quota.quota }),
  }[state]();

  return (
    <p
      role="status"
      className={cn(
        "rounded-[6px] border px-3 py-2 text-xs font-medium",
        state === "none" || state === "exhausted"
          ? "border-brand/40 bg-brand/10 text-brand-ink dark:text-brand"
          : "border-border bg-muted/40 text-muted-foreground",
      )}
    >
      {text}
      {isExpertRequestQuotaLimited(quota) && (
        <span className="mt-0.5 block font-normal">
          {t("expertRequest.quota.renews", { date: expertRequestQuotaRenewal(i18n.language) })}{" "}
          {t("expertRequest.quota.cancelledCounts")}
        </span>
      )}
    </p>
  );
}
