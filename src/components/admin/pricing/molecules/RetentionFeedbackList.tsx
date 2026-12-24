// Molekuła: ostatnie odpowiedzi odchodzących klientów.
//
// Powód, komentarz, data i to, czy kontroferta została pokazana i przyjęta -
// z kodem kuponu, jeśli powstał. Trzy stany po prawej są rozłączne i mają
// znaczenie biznesowe: PRZYJĘTA (klient zostaje z rabatem), ODRZUCONA (widział
// ofertę i mimo to odszedł) i kreska (oferty nie było - np. wyłączona).
// Rozróżnienie „odrzucona" i „nie pokazano" jest jedynym sposobem, by odczytać
// z panelu, czy rabat nie działa, czy po prostu nie doszedł do klienta.
//
// POWÓD SŁOWAMI PANELU (I9, Z-S7-08): `not_given` i `stripe:<kod>` przez
// wspólny `RetentionReasonText` - ta sama reguła co karta powodów w hubie.
import { useTranslation } from "react-i18next";

import { RetentionReasonText } from "@/components/admin/pricing/atoms/RetentionReasonText";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { RetentionFeedbackRow } from "@/lib/retention/queries";

/** Ile odpowiedzi pokazujemy - przegląd, nie eksport. */
const VISIBLE_LIMIT = 25;

export function RetentionFeedbackList({ feedback }: { feedback: RetentionFeedbackRow[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const ta = (k: string, opts?: Record<string, unknown>) => t(`adminPricing.${k}`, opts);
  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "en" ? "en-GB" : "pl-PL");
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{ta("retention.feedbackHeading")}</CardTitle>
      </CardHeader>
      <CardContent>
        {feedback.length === 0 ? (
          <p className="text-sm text-muted-foreground">{ta("retention.feedbackEmpty")}</p>
        ) : (
          <div className="divide-y divide-border">
            {feedback.slice(0, VISIBLE_LIMIT).map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {row.reason_label === null ? (
                      "-"
                    ) : (
                      <RetentionReasonText label={row.reason_label} />
                    )}
                  </div>
                  {row.comment && (
                    <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {row.comment}
                    </div>
                  )}
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {fmtDate(row.created_at)}
                  </div>
                </div>
                <div className="shrink-0 text-right text-xs">
                  {row.offer_accepted ? (
                    <span className="inline-flex h-5 items-center rounded-md bg-brand/10 px-1.5 font-medium leading-none text-brand-ink dark:text-brand">
                      {ta("retention.offerAccepted")}
                      {row.coupon_code ? ` · ${row.coupon_code}` : ""}
                    </span>
                  ) : row.offer_shown ? (
                    <span className="inline-flex h-5 items-center rounded-md bg-muted px-1.5 leading-none text-muted-foreground">
                      {ta("retention.offerDeclined")}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
