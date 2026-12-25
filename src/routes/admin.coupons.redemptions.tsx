// Zakładka Realizacje - historia użyć kuponów + CRM/subskrypcja context.
//
// Lista idzie stronami z bazy, a kafle z `admin_coupon_money` - tego samego
// źródła, co Analityka: opłacone, prawdziwe płatności minus zwroty. Dawniej
// ten ekran sumował też rezerwacje, za które nikt nie zapłacił. Granice
// zakresu to pełne doby LOKALNE (`dayRange.ts`) - „do 19 października"
// obejmuje cały 19 października.
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Loader2, Download } from "lucide-react";
import { toast } from "sonner";
import { useAdminOnly } from "@/components/admin/billing/useAdminOnly";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePickerField } from "@/components/admin/coupons/DatePickerField";
import {
  localDayEndIso,
  localDayStartIso,
  localDaysAgo,
} from "@/components/admin/coupons/dayRange";
import {
  couponMoneyQueryOptions,
  couponRedemptionsPageQueryOptions,
  fetchAllCouponRedemptions,
  REDEMPTION_CSV_COLUMNS,
  redemptionCsvRow,
  redemptionPaidMinor,
  type CouponMoneyCurrency,
} from "@/components/admin/coupons/couponMoneyQueries";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import { adminPageHead } from "@/lib/adminPageHead";
import { Stat } from "@/components/admin/coupons/atoms/Stat";
import { csvFileNameFor, toCsv } from "@/lib/csv/formatCsv";
import { downloadTextFile } from "@/lib/files/downloadBlob";
import { ensureI18n as ensureAdminCouponsI18n } from "@/lib/i18n-admin-coupons";
import { useCurrentTenantId } from "@/lib/tenant";

export const Route = createFileRoute("/admin/coupons/redemptions")({
  head: () =>
    adminPageHead(
      "Realizacje kuponów",
      "Historia użyć kuponów B2B z kwotą przed rabatem, rabatem i zapłatą w walucie realizacji oraz eksport CSV.",
    ),
  component: RedemptionsPage,
});

/** Kwoty wierszy i kafli: „100.00 PLN". */
const amount = (minor: number, currency: string) => `${(minor / 100).toFixed(2)} ${currency}`;

/** Każda waluta osobno - nigdy jedna suma; pusty okres to samo „0.00". */
function perCurrency(
  currencies: CouponMoneyCurrency[],
  pick: (money: CouponMoneyCurrency) => number,
): string {
  if (currencies.length === 0) return (0).toFixed(2);
  return currencies.map((money) => amount(pick(money), money.currency)).join(" + ");
}

function RedemptionsPage() {
  // Słownik modułu kuponów w chunku trasy - patrz komentarz przy ensureI18n
  // w lib/i18n-admin-coupons.ts. Komunikat awarii jest WSPÓLNY z zakładką
  // Analityki, więc musi stać w słowniku, nie w bliźniaku językowym.
  ensureAdminCouponsI18n();
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const L = (pl: string, en: string) => (lang === "pl" ? pl : en);

  // Domyślnie: ostatnie 30 dni PEŁNYMI dobami (od północy 30 dni temu do
  // końca dzisiejszej doby) - stały klucz zapytania, niezależny od godziny.
  const [from, setFrom] = useState<Date | undefined>(() => localDaysAgo(30));
  const [to, setTo] = useState<Date | undefined>(() => localDaysAgo(0));

  const fromIso = localDayStartIso(from);
  const toIso = localDayEndIso(to);

  // Strona pamięta okres, dla którego ją wybrano - nowy okres zaczyna od pierwszej.
  const rangeKey = `${fromIso}|${toIso}`;
  const [paging, setPaging] = useState({ rangeKey, page: 1 });
  const [pageSize, setPageSize] = useState(50);
  const page = paging.rangeKey === rangeKey ? paging.page : 1;

  const q = useQuery({
    ...couponRedemptionsPageQueryOptions(fromIso, toIso, page, pageSize),
    // Poprzednia strona zostaje do czasu nowej, ale nigdy pod innym okresem.
    placeholderData: paging.rangeKey === rangeKey ? keepPreviousData : undefined,
  });
  const rows = q.data?.rows ?? [];
  const total = q.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  useEffect(() => {
    if (q.isSuccess && page > lastPage) setPaging({ rangeKey, page: lastPage });
  }, [q.isSuccess, page, lastPage, rangeKey]);

  // Kwoty zamówień baza oddaje wyłącznie administratorowi.
  const canSeeMoney = useAdminOnly();
  const moneyOptions = couponMoneyQueryOptions(useCurrentTenantId(), fromIso, toIso);
  const moneyQ = useQuery({
    ...moneyOptions,
    enabled: Boolean(moneyOptions.enabled) && canSeeMoney,
  });
  const money = moneyQ.data;
  const refunded = money?.currencies.filter((c) => c.refunds_minor > 0) ?? [];

  /**
   * AWARIA ODCZYTU NIE MOŻE WYGLĄDAĆ JAK PUSTY ZAKRES. Kafle pokazują wtedy
   * kreski (zero jest twierdzeniem o pieniądzach, kreska nie), lista mówi
   * o niedostępności zamiast o braku realizacji, a eksport jest zablokowany.
   */
  const failed = q.isError;
  const moneyStat = (pick: (currencies: CouponMoneyCurrency[]) => string) =>
    money && !moneyQ.isError ? pick(money.currencies) : "-";

  const exportCsv = useMutation({
    mutationFn: async () => {
      const all = await fetchAllCouponRedemptions(fromIso, toIso);
      downloadTextFile(
        toCsv(REDEMPTION_CSV_COLUMNS, all.map(redemptionCsvRow)),
        csvFileNameFor("coupon-redemptions", new Date().toISOString()),
        "text/csv;charset=utf-8",
        true,
      );
    },
    onSuccess: () => toast.success(t("adminCoupons.csvExported")),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div className="grid grid-cols-2 gap-3 w-full max-w-md">
          <DatePickerField value={from} onChange={setFrom} label={L("Od", "From")} />
          <DatePickerField value={to} onChange={setTo} label={L("Do", "To")} />
        </div>
        <Button
          variant="outline"
          className="h-10"
          onClick={() => exportCsv.mutate()}
          disabled={failed || exportCsv.isPending}
        >
          {" "}
          {exportCsv.isPending ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Download className="h-4 w-4 mr-2" />
          )}
          {L("Eksport CSV", "Export CSV")}
        </Button>
      </div>

      {(failed || (canSeeMoney && moneyQ.isError)) && (
        <div
          role="alert"
          className="rounded-[6px] border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <p className="font-medium text-destructive">{t("adminCoupons.loadError.title")}</p>
          <p className="mt-1 text-muted-foreground">{t("adminCoupons.loadError.hint")}</p>
        </div>
      )}

      {!canSeeMoney && (
        <p className="text-sm text-muted-foreground" role="note">
          {t("adminCoupons.analytics.adminOnly")}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Stat
          label={L("Realizacje", "Redemptions")}
          value={failed || !q.data ? "-" : String(total)}
        />
        <Stat
          label={L("Przychód netto", "Net revenue")}
          value={moneyStat((c) => perCurrency(c, (m) => m.net_minor))}
        />
        <Stat
          label={L("Rabat udzielony", "Discount granted")}
          value={moneyStat((c) => perCurrency(c, (m) => m.discount_minor))}
        />
        <Stat
          label={t("adminCoupons.money.reserved")}
          value={money && !moneyQ.isError ? String(money.reserved) : "-"}
        />
      </div>
      {canSeeMoney && (
        <p className="text-xs text-muted-foreground">
          {t("adminCoupons.money.definition")}
          {refunded.length > 0 && (
            <>
              {" "}
              {t("adminCoupons.money.refunds", {
                amounts: perCurrency(refunded, (m) => m.refunds_minor),
              })}
            </>
          )}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{L("Historia realizacji", "Redemption log")}</CardTitle>
        </CardHeader>
        <CardContent>
          {q.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-6">
              <Loader2 className="h-4 w-4 animate-spin" />
              {L("Wczytywanie…", "Loading…")}
            </div>
          ) : failed ? (
            <p className="text-sm text-muted-foreground py-6">
              {t("adminCoupons.loadError.placeholder")}
            </p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6">
              {L("Brak realizacji w zakresie.", "No redemptions in range.")}
            </p>
          ) : (
            <div className="overflow-x-auto -mx-4 px-4">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground uppercase">
                  <tr className="border-b border-border/60">
                    <th className="text-left py-2 pr-3">{L("Data", "Date")}</th>
                    <th className="text-left py-2 pr-3">{L("Kod", "Code")}</th>
                    <th className="text-left py-2 pr-3">{L("Użytkownik", "User")}</th>
                    <th className="text-left py-2 pr-3">{L("Przed rabatem", "Before discount")}</th>
                    <th className="text-left py-2 pr-3">{L("Rabat", "Discount")}</th>
                    <th className="text-left py-2 pr-3">{L("Zapłacono", "Paid")}</th>
                    <th className="text-left py-2 pr-3">{t("adminCoupons.money.refunded")}</th>
                    <th className="text-left py-2 pr-3">{t("adminCoupons.money.state")}</th>
                    <th className="text-left py-2 pr-3">{L("Plan", "Plan")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-border/40">
                      <td className="py-3 pr-3 text-xs">
                        {new Date(r.created_at).toLocaleString(lang)}
                      </td>
                      <td className="py-3 pr-3">
                        <code className="font-mono font-semibold text-sm">{r.code ?? "-"}</code>
                        {r.name && <div className="text-xs text-muted-foreground">{r.name}</div>}
                      </td>
                      <td className="py-3 pr-3 text-xs font-mono">
                        {r.user_id ? r.user_id.slice(0, 8) : "-"}
                      </td>
                      <td className="py-3 pr-3 text-muted-foreground">
                        {amount(r.original_minor, r.currency)}
                      </td>
                      <td className="py-3 pr-3 text-emerald-600">
                        -{amount(r.discount_minor, r.currency)}
                      </td>
                      <td className="py-3 pr-3 font-medium">
                        {r.state === "paid" ? amount(redemptionPaidMinor(r), r.currency) : "-"}
                      </td>
                      <td className="py-3 pr-3">
                        {r.refunds_minor > 0 ? `-${amount(r.refunds_minor, r.currency)}` : "-"}
                      </td>
                      <td className="py-3 pr-3">
                        <Badge variant={r.state === "paid" ? "secondary" : "outline"}>
                          {t(`adminCoupons.money.states.${r.state}`)}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3">
                        {r.grants_tier_key ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline">{r.grants_tier_key}</Badge>
                            {r.effects_applied_at ? (
                              <Badge
                                variant="secondary"
                                title={new Date(r.effects_applied_at).toLocaleString(lang)}
                              >
                                {L("nadano", "granted")}
                              </Badge>
                            ) : r.state === "reserved" ? (
                              <Badge variant="outline" className="text-brand-ink border-brand/50">
                                {L("czeka na płatność", "awaiting payment")}
                              </Badge>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!failed && (
            <AdminPagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={(next) => setPaging({ rangeKey, page: next })}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPaging({ rangeKey, page: 1 });
              }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
