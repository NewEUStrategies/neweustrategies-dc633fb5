// Lista kuponów i eksport kodów - filtr, wyszukiwarka i liczniki po stronie bazy.
//
// Jedna kampania potrafi mieć tysiące kodów, a PostgREST oddaje najwyżej 1000
// wierszy na zapytanie (także przy `.limit(10000)`): filtr w pamięci nie widział
// starszych kodów, a eksport gubił je bez słowa.
import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { couponKeys } from "@/lib/admin/couponKeys";
import type { B2bCouponRow } from "@/lib/billing/coupons";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";
import { likeLiteral, postgrestQuoted } from "@/lib/supabase/postgrestFilterValue";

export type ExtRow = B2bCouponRow & {
  campaign_id: string | null;
  grants_tier_key: string | null;
  grants_duration_days: number | null;
  assigned_company_id: string | null;
  assigned_lead_id: string | null;
};

export type CouponStatusFilter = "all" | "active" | "inactive" | "expired";

export interface CouponListFilters {
  search: string;
  status: CouponStatusFilter;
  page: number;
  pageSize: number;
}

export interface CouponListPage {
  rows: ExtRow[];
  /** Ile kuponów spełnia filtr - z bazy, nie z wczytanej strony. */
  total: number;
}

const COUPON_SELECT =
  "id, code, name, description, discount_kind, discount_percent, discount_cents, currency, active, max_redemptions, redemptions_count, valid_from, valid_until, plan_ids, organization_id, metadata, created_at, updated_at, campaign_id, grants_tier_key, grants_duration_days, assigned_company_id, assigned_lead_id";

/** Filtr `or=` „kod albo nazwa zawiera"; `null`, gdy nie ma czego szukać. */
export function couponSearchFilter(search: string): string | null {
  // PostgREST czyta `*` jako wieloznacznik bez możliwości ucieczki - wypada.
  const phrase = search.replaceAll("*", "").trim();
  if (!phrase) return null;
  const pattern = postgrestQuoted(`%${likeLiteral(phrase)}%`);
  return `code.ilike.${pattern},name.ilike.${pattern}`;
}

/** `null` przy `count: "exact"` to brak odpowiedzi, nie zero. */
function exactCount(count: number | null): number {
  if (count === null) throw new Error("count_unavailable:b2b_coupons");
  return count;
}

export async function fetchCouponPage(filters: CouponListFilters): Promise<CouponListPage> {
  let query = supabase.from("b2b_coupons").select(COUPON_SELECT, { count: "exact" });
  const search = couponSearchFilter(filters.search);
  if (search) query = query.or(search);
  if (filters.status === "active") query = query.eq("active", true);
  if (filters.status === "inactive") query = query.eq("active", false);
  if (filters.status === "expired") query = query.lt("valid_until", new Date().toISOString());
  const offset = (filters.page - 1) * filters.pageSize;
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(offset, offset + filters.pageSize - 1);
  if (error) throw error;
  return { rows: (data ?? []) as ExtRow[], total: exactCount(count) };
}

export function couponListQueryOptions(filters: CouponListFilters) {
  return queryOptions({
    queryKey: [...couponKeys.admin(), "list", filters],
    queryFn: () => fetchCouponPage(filters),
  });
}

export interface CouponStats {
  total: number;
  active: number;
  expired: number;
  redemptions: number;
}

/** Kafle listy - z całej tabeli najemcy (`admin_coupon_stats`). */
export function couponStatsQueryOptions() {
  return queryOptions({
    queryKey: [...couponKeys.admin(), "stats"],
    queryFn: async (): Promise<CouponStats> => {
      const { data, error } = await (supabase as unknown as RpcCallable).rpc("admin_coupon_stats");
      if (error) throw error;
      if (!data) throw new Error("invalid_rpc_shape:admin_coupon_stats");
      return data as CouponStats;
    },
  });
}

/* ---------------------------------------------- eksport kodów kampanii */

const EXPORT_PAGE = 1000;

export const CAMPAIGN_CODE_COLUMNS = [
  "code",
  "name",
  "active",
  "valid_until",
  "max_redemptions",
  "redemptions_count",
] as const;

export type CampaignCodeRow = Pick<ExtRow, (typeof CAMPAIGN_CODE_COLUMNS)[number]>;

/**
 * WSZYSTKIE kody kampanii, w kolejności zakładania. Liczbę podaje baza przy
 * każdej stronie, więc niepełny odczyt kończy się błędem, a nie krótszym plikiem.
 */
export async function fetchCampaignCodes(campaignId: string): Promise<CampaignCodeRow[]> {
  const codes: CampaignCodeRow[] = [];
  for (;;) {
    const { data, error, count } = await supabase
      .from("b2b_coupons")
      .select("code, name, active, valid_until, max_redemptions, redemptions_count", {
        count: "exact",
      })
      .eq("campaign_id", campaignId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(codes.length, codes.length + EXPORT_PAGE - 1);
    if (error) throw error;
    const page: CampaignCodeRow[] = data ?? [];
    codes.push(...page);
    if (codes.length >= exactCount(count)) return codes;
    if (page.length === 0) throw new Error("incomplete_export:b2b_coupons");
  }
}
