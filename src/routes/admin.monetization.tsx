import { adminPageHead } from "@/lib/adminPageHead";
import { DateInput } from "@/components/ui/date-input";
import { ensureI18n } from "@/lib/i18n-admin-monetization";
import { ensureI18n as ensureRevenueLinksI18n } from "@/lib/i18n-admin-revenue-links";
import { RevenueHubHint } from "@/components/admin/revenue/molecules/RevenueHubHint";
// Dashboard monetyzacji: metered views, użycia kuponów, ustawienia checkoutu,
// filtry po planie i organizacji. Odczyt via monetization_dashboard (RPC, staff-only).
//
// PRZENIESIONE DO HUBA (I9, SPEC §2.7, D-09): baner pod nagłówkiem prowadzi do
// kokpitu huba „Przychód i lejek" (rola huba). Przekierowanie tej trasy to
// osobna decyzja właściciela - warunek „14 dni bez rozjazdu `reconcileAll`".
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  TrendingUp,
  ShieldCheck,
  BadgePercent,
  Users,
  Ban,
  LogIn,
  HeartHandshake,
} from "lucide-react";
import { retentionFeedbackWindowQueryOptions } from "@/components/admin/pricing/retentionFeedbackWindow";
import { RetentionAggregateNote } from "@/components/admin/settings/dataRetention/RetentionAggregateNote";
import {
  localDayEndIso,
  localDayStartIso,
  localDaysAgo,
} from "@/components/admin/coupons/dayRange";
import { historyDayOf } from "@/components/admin/revenue/atoms/historyDay";
import { supabase } from "@/integrations/supabase/client";
import { billingKeys } from "@/lib/billing/keys";
import { formatMoney } from "@/lib/billing/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Database } from "@/integrations/supabase/types";
import { Label } from "@/components/ui/label";
import { uiLocale } from "@/lib/i18n/format";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/admin/monetization")({
  head: () =>
    adminPageHead(
      "Monetization",
      "Review membership orders, coupons and revenue. New European Strategies administration.",
    ),
  component: AdminMonetizationPage,
});

interface DashboardShape {
  range: { from: string; to: string };
  /**
   * (I9d-Y1) Pierwszy dzień liczony z surowych wierszy - dni wcześniejsze
   * pochodzą z anonimowego agregatu dobowego (retencja odczytów licznika
   * i dziennika licznika). Brak klucza = baza sprzed migracji 20261020161700.
   */
  aggregate_before?: string | null;
  metered_views: { total: number; members: number; anonymous: number };
  metering_events: { consumed: number; denied: number; reg_wall: number };
  /**
   * `revenue` - waluty osobno, od największej kwoty. Brak klucza = baza sprzed
   * migracji 20261225103100, gdzie jest jedna liczba podpisywana złotówkami.
   */
  orders: { total: number; paid: number; revenue_cents: number; revenue?: CurrencyCents[] };
  coupons: { total: number; active: number; redemptions: number };
  redemptions: {
    in_range: number;
    discount_cents: number;
    reserved?: number;
    discounts?: CurrencyCents[];
  };
  checkout_settings: Record<string, unknown>;
}

interface CurrencyCents {
  currency: string;
  cents: number;
}

const ALL = "__all__";

/** Lokalna północ dnia z pola daty (`YYYY-MM-DD`), nie północ UTC. */
const localMidnight = (day: string) => new Date(`${day}T00:00:00`);

/** Kwoty per waluta; brak kwot = zero w walucie zapasowej bazy. */
const amountsOf = (list: CurrencyCents[] | undefined, plnCents: number): CurrencyCents[] =>
  list && list.length > 0 ? list : [{ currency: "PLN", cents: plnCents }];

function AdminMonetizationPage() {
  ensureI18n();
  ensureRevenueLinksI18n();
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const L = (pl: string, en: string) => (lang === "pl" ? pl : en);

  const [from, setFrom] = useState(() => historyDayOf(localDaysAgo(30).toISOString()) ?? "");
  const [to, setTo] = useState(() => historyDayOf(localDaysAgo(0).toISOString()) ?? "");
  const [planId, setPlanId] = useState<string>(ALL);
  const [orgId, setOrgId] = useState<string>(ALL);
  const validRange =
    Number.isFinite(Date.parse(from)) && Number.isFinite(Date.parse(to)) && from <= to;

  const plansQ = useQuery({
    queryKey: [...billingKeys.admin.monetization(), "plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("access_plans")
        .select("id, name_pl, name_en")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const orgsQ = useQuery({
    queryKey: [...billingKeys.admin.monetization(), "orgs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("member_organizations")
        .select("id, name")
        .order("name")
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const dashQ = useQuery({
    queryKey: [...billingKeys.admin.monetization(), from, to, planId, orgId],
    enabled: validRange,
    queryFn: async (): Promise<DashboardShape> => {
      const { data, error } = await supabase.rpc("monetization_dashboard", {
        _from: localDayStartIso(localMidnight(from)) ?? undefined,
        _to: localDayEndIso(localMidnight(to)) ?? undefined,
        // „Wszystkie" = brak parametru: RPC rozumie wyłącznie NULL, każdy inny
        // identyfikator (także same zera) zawęża do planu, którego nie ma.
        ...(planId === ALL ? {} : { _plan_id: planId }),
        ...(orgId === ALL ? {} : { _organization_id: orgId }),
      });
      if (error) throw error;
      if (!data) throw new Error("Empty monetization dashboard response");
      return data as unknown as DashboardShape;
    },
  });

  const fmt = new Intl.NumberFormat(uiLocale(lang));
  const money = (list: CurrencyCents[]) =>
    list.map((row) => formatMoney(row.cents, row.currency, lang));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold flex items-center gap-2">
          <TrendingUp className="h-5 w-5" />
          {L("Dashboard monetyzacji", "Monetization dashboard")}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {L(
            "Widoki mierzone, użycia kuponów, przychody i status checkoutu — z filtrami po organizacji i planie.",
            "Metered views, coupon usage, revenue and checkout status — filtered by organisation and plan.",
          )}
        </p>
      </header>

      <RevenueHubHint
        tab="overview"
        hint={t("adminRevenue.moduleLinks.monetization.movedHint")}
        action={t("adminRevenue.moduleLinks.monetization.movedAction")}
      />

      <Card>
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <Label htmlFor="monetization-from" className="text-xs">
                {L("Od", "From")}
              </Label>
              <DateInput
                id="monetization-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="monetization-to" className="text-xs">
                {L("Do", "To")}
              </Label>
              <DateInput
                id="monetization-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">{L("Plan", "Plan")}</Label>
              <Select value={planId} onValueChange={setPlanId}>
                <SelectTrigger aria-label={L("Plan", "Plan")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{L("Wszystkie plany", "All plans")}</SelectItem>
                  {(plansQ.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {(lang === "pl" ? p.name_pl : p.name_en) || p.name_pl || p.name_en || p.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">{L("Organizacja", "Organisation")}</Label>
              <Select value={orgId} onValueChange={setOrgId}>
                <SelectTrigger aria-label={L("Organizacja", "Organisation")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{L("Wszystkie", "All")}</SelectItem>
                  {(orgsQ.data ?? []).map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {!validRange && <p role="alert">{t("adminMonetization.rangeError")}</p>}
      {(plansQ.isError || orgsQ.isError) && (
        <p role="alert">{t("adminMonetization.filtersError")}</p>
      )}
      {dashQ.isError && <p role="alert">{t("adminMonetization.dataError")}</p>}
      {validRange && dashQ.isPending && (
        <p role="status">{t("adminMonetization.dashboardLoading")}</p>
      )}
      {validRange && dashQ.data && !dashQ.isError && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <MetricCard
              icon={<Users className="h-4 w-4" />}
              label={L("Widoki mierzone", "Metered views")}
              value={fmt.format(dashQ.data?.metered_views.total ?? 0)}
              hint={L(
                `${dashQ.data?.metered_views.members ?? 0} członków · ${dashQ.data?.metered_views.anonymous ?? 0} anon`,
                `${dashQ.data?.metered_views.members ?? 0} members · ${dashQ.data?.metered_views.anonymous ?? 0} anon`,
              )}
            />
            <MetricCard
              icon={<Ban className="h-4 w-4" />}
              label={L("Odmowy paywalla", "Paywall denials")}
              value={fmt.format(dashQ.data?.metering_events.denied ?? 0)}
            />
            <MetricCard
              icon={<LogIn className="h-4 w-4" />}
              label={L("Ściana rejestracji", "Register wall")}
              value={fmt.format(dashQ.data?.metering_events.reg_wall ?? 0)}
            />
            <MetricCard
              icon={<BadgePercent className="h-4 w-4" />}
              label={L("Aktywne kupony", "Active coupons")}
              value={`${dashQ.data?.coupons.active ?? 0} / ${dashQ.data?.coupons.total ?? 0}`}
            />
            <MetricCard
              icon={<BadgePercent className="h-4 w-4" />}
              label={L("Użycia kuponów", "Coupon redemptions")}
              value={fmt.format(dashQ.data?.redemptions.in_range ?? 0)}
              hint={t("adminMonetization.dashboard.couponHint", {
                discount: money(
                  amountsOf(
                    dashQ.data.redemptions.discounts,
                    dashQ.data.redemptions.discount_cents,
                  ),
                ).join(" + "),
                reserved: fmt.format(dashQ.data.redemptions.reserved ?? 0),
              })}
            />
            <MetricCard
              icon={<TrendingUp className="h-4 w-4" />}
              label={t("adminMonetization.dashboard.revenue")}
              value={money(amountsOf(dashQ.data.orders.revenue, dashQ.data.orders.revenue_cents))}
              hint={t("adminMonetization.dashboard.ordersHint", {
                paid: fmt.format(dashQ.data.orders.paid),
                total: fmt.format(dashQ.data.orders.total),
              })}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {t("adminMonetization.dashboard.definition")}
            {planId !== ALL && ` ${t("adminMonetization.dashboard.planScope")}`}
            {orgId !== ALL && ` ${t("adminMonetization.dashboard.organizationScope")}`}
          </p>
          {/* Okno sięgające przed granicę retencji: skąd liczby starszych dni. */}
          <RetentionAggregateNote before={dashQ.data.aggregate_before ?? null} from={from} />

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" />
                {L("Ustawienia checkoutu", "Checkout settings")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                {[
                  ["allow_promotion_codes", L("Kody Stripe", "Stripe codes")],
                  ["automatic_tax", L("Automatyczny VAT", "Automatic tax")],
                  ["tax_id_collection", L("Zbieranie NIP", "Tax ID collection")],
                  ["invoice_creation", L("Faktury", "Invoices")],
                ].map(([key, label]) => {
                  const v = dashQ.data?.checkout_settings?.[key];
                  const on = v === true;
                  return (
                    <div
                      key={key}
                      className="rounded-md border border-border/60 px-3 py-2 flex items-center justify-between"
                    >
                      <span>{label}</span>
                      <span
                        className={
                          on
                            ? "text-xs font-semibold text-emerald-600"
                            : "text-xs text-muted-foreground"
                        }
                      >
                        {on ? L("Włączone", "On") : L("Wyłączone", "Off")}
                      </span>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </>
      )}
      <RetentionSummarySection />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Retencja odchodzących: skrót z retention_feedback (90 dni) - odpowiedzi,
// przyjęte kontrofertki i najczęstsze powody; konfiguracja w /admin/pricing.
//
// JEDNA `queryFn` (S1 def. 13). Pulpit trzymał pod kluczem
// `["admin","retention-feedback"]` własne zapytanie (`limit(100)` bez okna),
// a zakładka Retencja w Cenniku - inne pod tym samym kluczem: kto pierwszy
// wypełnił cache, ten decydował, co widzi drugi ekran. Teraz oba czytają ten
// sam wpis (`retentionFeedbackWindowQueryOptions`: okno 90 dni i „tylko
// odpowiedzi z powodem" po stronie bazy).
// ---------------------------------------------------------------------------
type RetentionFeedbackRow = Database["public"]["Tables"]["retention_feedback"]["Row"];

function RetentionSummarySection() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const L = (pl: string, en: string) => (lang === "pl" ? pl : en);

  const feedbackQ = useQuery(retentionFeedbackWindowQueryOptions());

  const stats = useMemo(() => {
    const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
    // Wyłącznie odpowiedzi z powodem - ta sama reguła co `retentionStats`:
    // wiersz przepływu anulowania bez powodu (`started`/`abandoned`, S2) to
    // ani odpowiedź ankiety, ani odejście, więc nie wchodzi do żadnej liczby.
    const recent = (feedbackQ.data?.rows ?? []).filter(
      (row): row is RetentionFeedbackRow & { reason_label: string } =>
        row.reason_label !== null && new Date(row.created_at).getTime() >= cutoff,
    );
    const shown = recent.filter((row) => row.offer_shown);
    const accepted = recent.filter((row) => row.offer_accepted);
    const byReason = new Map<string, number>();
    for (const row of recent) {
      byReason.set(row.reason_label, (byReason.get(row.reason_label) ?? 0) + 1);
    }
    const topReasons = [...byReason.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return {
      total: recent.length,
      accepted: accepted.length,
      acceptRate: shown.length > 0 ? Math.round((accepted.length / shown.length) * 100) : null,
      topReasons,
    };
  }, [feedbackQ.data]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <HeartHandshake className="h-4 w-4" aria-hidden="true" />
            {L("Retencja odchodzących (90 dni)", "Churn retention (90 days)")}
          </span>
          <Button asChild size="sm" variant="outline" className="h-7">
            {/* Prosto na zakładkę Retencja (S1, `?tab=` w URL) - bez parametru
                skrót lądował na zakładce domyślnej (segmenty) cennika. */}
            <Link to="/admin/pricing" search={{ tab: "retention" }}>
              {L("Konfiguruj w Cenniku", "Configure in Pricing")}
            </Link>
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {feedbackQ.isError ? (
          <p role="alert">{t("adminMonetization.retentionError")}</p>
        ) : feedbackQ.isPending ? (
          <p role="status">{t("adminMonetization.dashboardLoading")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-border/60 px-3 py-2">
              <div className="text-xs text-muted-foreground">
                {L("Odpowiedzi ankiety", "Survey responses")}
              </div>
              <div className="text-xl font-bold">{stats.total}</div>
            </div>
            <div className="rounded-md border border-border/60 px-3 py-2">
              <div className="text-xs text-muted-foreground">
                {L("Przyjęte kontrofertki", "Accepted counter-offers")}
              </div>
              <div className="text-xl font-bold">
                {stats.accepted}
                {stats.acceptRate !== null && (
                  <span className="ml-2 text-sm font-medium text-muted-foreground">
                    ({stats.acceptRate}%)
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-md border border-border/60 px-3 py-2">
              <div className="text-xs text-muted-foreground">
                {L("Najczęstsze powody", "Top reasons")}
              </div>
              {stats.topReasons.length === 0 ? (
                <div className="text-sm text-muted-foreground">-</div>
              ) : (
                <ul className="mt-0.5 space-y-0.5 text-sm">
                  {stats.topReasons.map(([label, count]) => (
                    <li key={label} className="flex items-center justify-between gap-2">
                      <span className="truncate">{label}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function MetricCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  /** Lista = kwoty w różnych walutach, każda w osobnym wierszu. */
  value: string | string[];
  hint?: string;
}) {
  return (
    <Card>
      <CardContent className="pt-5 pb-4">
        <div className="flex items-center justify-between text-xs uppercase text-muted-foreground">
          <span>{label}</span>
          <span className="text-foreground/60">{icon}</span>
        </div>
        {[value].flat().map((line, index) => (
          <div
            key={line}
            className={index === 0 ? "text-2xl font-semibold mt-1" : "text-sm font-semibold"}
          >
            {line}
          </div>
        ))}
        {hint && <div className="text-[11px] text-muted-foreground mt-0.5">{hint}</div>}
      </CardContent>
    </Card>
  );
}
