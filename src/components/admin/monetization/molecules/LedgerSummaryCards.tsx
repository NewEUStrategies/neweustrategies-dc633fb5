// Molekuła: kafelki podsumowania rejestru (kwoty per waluta + liczniki).
import { useTranslation } from "react-i18next";
import { formatMoney } from "@/lib/billing/types";
import type { EnvironmentFilter, MonetizationSummary } from "@/lib/admin/monetization/model";

function Card({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[6px] border border-border p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function LedgerSummaryCards({
  summary,
  environment,
  lang,
}: {
  summary: MonetizationSummary;
  environment: EnvironmentFilter;
  lang: "pl" | "en";
}) {
  const { t } = useTranslation();
  const paid =
    summary.paidTotals.length === 0
      ? t("adminMonetization.summary.noPaid", { lng: lang })
      : summary.paidTotals
          .map((total) => formatMoney(total.netCents, total.currency, lang))
          .join(" / ");
  const refunds = summary.paidTotals
    .filter((total) => total.refundsCents > 0)
    .map((total) => formatMoney(total.refundsCents, total.currency, lang))
    .join(" / ");
  return (
    <div data-testid="ledger-summary" className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
      <Card
        label={t(
          environment === "sandbox"
            ? "adminMonetization.summary.paidSandbox"
            : "adminMonetization.summary.paid",
          { lng: lang },
        )}
        value={paid}
        hint={
          refunds
            ? t("adminMonetization.summary.refunds", { lng: lang, amount: refunds })
            : undefined
        }
      />
      <Card
        label={t("adminMonetization.summary.donations", { lng: lang })}
        value={String(summary.donationCount)}
      />
      <Card
        label={t("adminMonetization.summary.pending", { lng: lang })}
        value={String(summary.pendingCount)}
      />
      <Card
        label={t("adminMonetization.summary.grants", { lng: lang })}
        value={String(summary.activeGrants)}
      />
      <Card
        label={t("adminMonetization.summary.giftLinks", { lng: lang })}
        value={String(summary.activeGiftLinks)}
      />
    </div>
  );
}
