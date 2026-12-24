// Organizm: cala strona listy kuponow B2B. Trasa
// `src/routes/admin.coupons.index.tsx` jest juz cienkim opakowaniem.
//
// KLUCZE z fabryki `couponKeys` (S1): dawna stala `ADMIN_COUPONS_KEY` byla
// druga kopia tego samego napisu; katalog warstw czyta wspolne
// `couponTiersQueryOptions()` (ten sam wpis cache co kampanie).
// `code` - filtr z adresu (`/admin/coupons?code=`, deep link z huba).
//
// Wyszukiwarka, filtr i kafle licza sie W BAZIE (`couponListQueries.ts`): przy
// kampanii na ponad 1000 kodow lista w pamieci gubila starsze bez slowa.
import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ensureI18n as ensureAdminCouponsI18n } from "@/lib/i18n-admin-coupons";
import { Plus, Trash2, Copy, Check, Loader2, Link2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { confirmDialog } from "@/lib/appDialogs";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  couponKeys,
  couponTiersQueryOptions,
  invalidateCouponQueries,
} from "@/lib/admin/couponQueries";
import { useCurrentTenantId } from "@/lib/tenant";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Stat } from "../atoms/Stat";
import {
  couponListQueryOptions,
  couponStatsQueryOptions,
  type CouponStatusFilter,
  type ExtRow,
} from "../couponListQueries";
import { CouponCreateDialog } from "./CouponCreateDialog";

export type { ExtRow };

export function CouponsListPage({ code }: { code?: string } = {}) {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - patrz
  // komentarz przy ensureI18n w lib/i18n-admin-coupons.ts.
  ensureAdminCouponsI18n();
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [filterStatus, setFilterStatus] = useState<CouponStatusFilter>("all");
  const [search, setSearch] = useState(code ?? "");
  // Nowy `?code=` (link z huba, krok wstecz w historii) ustawia filtr od nowa;
  // wpisywanie w pole adresu nie zmienia, więc nie ma wyścigu z operatorem.
  useEffect(() => {
    setSearch(code ?? "");
  }, [code]);
  // Najemca TYLKO do unieważnienia analityki kuponów po mutacji (jej klucz
  // niesie najemcę - `invalidateCouponQueries`); sama lista jest odczytem RLS.
  const tenantId = useCurrentTenantId();

  // Strona pamięta filtr, dla którego ją wybrano - inny filtr zaczyna od pierwszej.
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const filterKey = `${filterStatus}|${debouncedSearch}`;
  const [paging, setPaging] = useState({ filterKey, page: 1 });
  const [pageSize, setPageSize] = useState(50);
  const page = paging.filterKey === filterKey ? paging.page : 1;

  const couponsQ = useQuery({
    ...couponListQueryOptions({ search: debouncedSearch, status: filterStatus, page, pageSize }),
    // Poprzednia strona (przygaszona) zostaje do czasu nowej - bez skoku układu.
    placeholderData: keepPreviousData,
  });
  const statsQ = useQuery(couponStatsQueryOptions());

  const plansQ = useQuery({
    queryKey: couponKeys.plans(),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("access_plans")
        .select("id, name_pl, name_en, active")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const tiersQ = useQuery(couponTiersQueryOptions());

  // RLS nie zgłasza błędu przy wierszu, którego nie wolno zmienić albo którego
  // już nie ma - oddaje zero wierszy, a kod, który miał zgasnąć, dalej działa.
  const assertRowChanged = (changed: { id: string }[] | null) => {
    if (!changed?.length) throw new Error(t("adminCoupons.notChanged"));
  };

  const toggle = useMutation({
    mutationFn: async (row: ExtRow) => {
      const { data, error } = await supabase
        .from("b2b_coupons")
        .update({ active: !row.active })
        .eq("id", row.id)
        .select("id");
      if (error) throw error;
      assertRowChanged(data);
    },
    // Lista ORAZ analityka kuponów (`@/lib/admin/couponQueries`). Samo `active`
    // dziś rankingu nie zmienia (`b2b_coupons_analytics` tej kolumny nie
    // czyta), ale jedna ścieżka unieważniania dla KAŻDEJ mutacji kuponu jest
    // tańsza niż pilnowanie, które kolumny funkcja agregująca akurat czyta.
    onSuccess: () => invalidateCouponQueries(qc, tenantId),
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from("b2b_coupons").delete().eq("id", id).select("id");
      if (error) throw error;
      assertRowChanged(data);
    },
    onSuccess: () => invalidateCouponQueries(qc, tenantId),
    onError: (e: Error) => toast.error(e.message),
  });

  // Dialog APLIKACJI, nie natywny `confirm`: natywne okno blokuje cala karte,
  // nie da sie go ostylowac ani oznaczyc jako destrukcyjne, a przegladarka
  // pozwala uzytkownikowi zablokowac kolejne takie okna - wtedy `confirm`
  // zwraca `false` bez pytania i przycisk kasowania cicho przestaje dzialac.
  const askAndRemove = async (row: ExtRow) => {
    const potwierdzone = await confirmDialog({
      title: t("adminCoupons.deleteCoupon"),
      description: t("adminCoupons.deleteCouponBody", { code: row.code }),
      destructive: true,
      confirmLabel: t("adminCoupons.deleteConfirm"),
    });
    if (potwierdzone) remove.mutate(row.id);
  };

  const rows = couponsQ.data?.rows ?? [];
  const total = couponsQ.data?.total ?? 0;
  // Skasowanie ostatniego kodu na stronie cofa na ostatnią istniejącą.
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  useEffect(() => {
    if (couponsQ.isSuccess && page > lastPage) setPaging({ filterKey, page: lastPage });
  }, [couponsQ.isSuccess, page, lastPage, filterKey]);

  // Odmowa odczytu (RLS, sieć) NIE jest pustym rejestrem: kafle pokazują kreskę
  // zamiast zer, a lista komunikat błędu zamiast „Brak wyników." - ten sam
  // wzorzec, co zakładki Realizacje i Analityka.
  const failed = couponsQ.isError;
  const stats = statsQ.data;
  const stat = (n: number | undefined) => (statsQ.isError || n === undefined ? "-" : String(n));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t("adminCoupons.searchCodeName")}
            placeholder={t("adminCoupons.searchCodeName")}
            className="h-10 w-56 rounded-[6px]"
          />
          <Select
            value={filterStatus}
            onValueChange={(v) => setFilterStatus(v as CouponStatusFilter)}
          >
            <SelectTrigger className="h-10 w-40 rounded-[6px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("adminCoupons.all")}</SelectItem>
              <SelectItem value="active">{t("adminCoupons.active")}</SelectItem>
              <SelectItem value="inactive">{t("adminCoupons.inactive")}</SelectItem>
              <SelectItem value="expired">{t("adminCoupons.expired")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="h-10 rounded-[6px]">
              <Plus className="h-4 w-4 mr-2" />
              {t("adminCoupons.newCoupon")}
            </Button>
          </DialogTrigger>
          <CouponCreateDialog
            plans={plansQ.data ?? []}
            tiers={tiersQ.data ?? []}
            onCreated={() => {
              setOpen(false);
              void invalidateCouponQueries(qc, tenantId);
            }}
          />
        </Dialog>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label={t("adminCoupons.total")} value={stat(stats?.total)} />
        <Stat label={t("adminCoupons.active")} value={stat(stats?.active)} />
        <Stat label={t("adminCoupons.totalRedemptions")} value={stat(stats?.redemptions)} />
        <Stat label={t("adminCoupons.expired")} value={stat(stats?.expired)} />
      </div>
      {/* Awaria samych liczników; nieczytelną listę opisuje komunikat niżej. */}
      {statsQ.isError && !failed ? (
        <p role="alert" className="text-sm text-destructive">
          {t("adminCoupons.statsError")}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("adminCoupons.couponList")}</CardTitle>
        </CardHeader>
        <CardContent>
          {couponsQ.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-6">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("adminCoupons.loading")}
            </div>
          ) : failed ? (
            <div
              role="alert"
              className="rounded-[6px] border border-destructive/40 bg-destructive/5 p-4 text-sm"
            >
              <p className="font-medium text-destructive">{t("adminCoupons.loadError.title")}</p>
              <p className="mt-1 text-muted-foreground">{t("adminCoupons.loadError.hint")}</p>
            </div>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6">{t("adminCoupons.results")}</p>
          ) : (
            <div
              className={`overflow-x-auto -mx-4 px-4 ${couponsQ.isPlaceholderData ? "opacity-60" : ""}`}
              aria-busy={couponsQ.isPlaceholderData}
            >
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground uppercase">
                  <tr className="border-b border-border/60">
                    <th className="text-left py-2 pr-3">{t("adminCoupons.code")}</th>
                    <th className="text-left py-2 pr-3">{t("adminCoupons.discount")}</th>
                    <th className="text-left py-2 pr-3">{t("adminCoupons.uses")}</th>
                    <th className="text-left py-2 pr-3">{t("adminCoupons.validity")}</th>
                    <th className="text-left py-2 pr-3">{t("adminCoupons.planSubscription")}</th>
                    <th className="text-left py-2 pr-3">{t("adminCoupons.status")}</th>
                    <th className="text-right py-2">{t("adminCoupons.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} className="border-b border-border/40">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2">
                          <code className="font-mono font-semibold text-sm">{c.code}</code>
                          <button
                            type="button"
                            aria-label={t("adminCoupons.copyCode")}
                            className="text-muted-foreground hover:text-foreground"
                            onClick={() => {
                              void navigator.clipboard.writeText(c.code);
                              toast.success(t("adminCoupons.copied"));
                            }}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          {c.campaign_id && (
                            <Link2
                              className="h-3.5 w-3.5 text-brand"
                              role="img"
                              aria-label={t("adminCoupons.campaignLink")}
                            />
                          )}
                        </div>
                        {c.name && <div className="text-xs text-muted-foreground">{c.name}</div>}
                      </td>
                      <td className="py-3 pr-3">
                        {c.discount_kind === "percent"
                          ? `${c.discount_percent}%`
                          : `${((c.discount_cents ?? 0) / 100).toFixed(2)} ${c.currency ?? ""}`}
                      </td>
                      <td className="py-3 pr-3">
                        {c.redemptions_count}
                        {c.max_redemptions != null ? ` / ${c.max_redemptions}` : ""}
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        {c.valid_from ? new Date(c.valid_from).toLocaleDateString(lang) : "-"}
                        {" → "}
                        {c.valid_until
                          ? new Date(c.valid_until).toLocaleDateString(lang)
                          : t("adminCoupons.unlimited2")}
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        {c.grants_tier_key ? (
                          <span className="inline-flex items-center gap-1">
                            <Badge variant="outline" className="text-xs">
                              {c.grants_tier_key}
                            </Badge>
                            {/* Trójnik, nie `&&`: przy 0 dni `&&` renderował literał „0". */}
                            {c.grants_duration_days ? (
                              <span className="text-muted-foreground">
                                {c.grants_duration_days}d
                              </span>
                            ) : null}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {c.active ? (
                          <Badge className="bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/10">
                            <Check className="h-3 w-3 mr-1" />
                            {t("adminCoupons.active2")}
                          </Badge>
                        ) : (
                          <Badge variant="secondary">{t("adminCoupons.inactive2")}</Badge>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Switch
                            checked={c.active}
                            onCheckedChange={() => toggle.mutate(c)}
                            aria-label={t("adminCoupons.toggleActive")}
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("adminCoupons.deleteAction")}
                            onClick={() => void askAndRemove(c)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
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
              onPageChange={(next) => setPaging({ filterKey, page: next })}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPaging({ filterKey, page: 1 });
              }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
