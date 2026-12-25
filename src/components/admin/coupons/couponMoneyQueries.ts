// Pieniądze z kuponów - JEDNO źródło dla zakładek Realizacje i Analityka.
//
// Każda z nich liczyła „Przychód netto" po swojemu (Realizacje z rezerwacjami,
// obie bez zwrotów). Definicja mieszka teraz w bazie (`_coupon_redemption_money`):
// płatność prawdziwa i opłacona, po rabacie i po zwrotach, każda waluta osobno.
import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { couponKeys } from "@/lib/admin/couponKeys";
import { analyticsCouponsPrefixKey } from "@/lib/analytics/queryKeys";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";

/** Stan płatności za realizację; opisy przy funkcji w migracji 20261225103000. */
export type CouponRedemptionState = "paid" | "reserved" | "void" | "test" | "unlinked";

export interface CouponMoneyCurrency {
  currency: string;
  paid: number;
  discount_minor: number;
  refunds_minor: number;
  net_minor: number;
  reserved: number;
  reserved_minor: number;
}

export interface CouponMoney {
  /** Kupony utworzone w oknie i ile z nich ma opłacone wykorzystanie. */
  issued: number;
  issued_converted: number;
  /** Realizacje w oknie według stanu płatności. */
  paid: number;
  reserved: number;
  /** Od największej kwoty netto. */
  currencies: CouponMoneyCurrency[];
}

/**
 * Klucz pod prefiksem analityki kuponów najemcy: trafiają w niego i mutacje
 * kuponów, i zdarzenie `coupon.redeemed.v1`. Kwoty czyta wyłącznie administrator.
 */
export function couponMoneyQueryOptions(
  tenantId: string | null,
  fromIso: string | null,
  toIso: string | null,
) {
  return queryOptions({
    queryKey: [...analyticsCouponsPrefixKey(tenantId ?? ""), "money", fromIso, toIso],
    enabled: Boolean(tenantId),
    staleTime: 30_000,
    retry: 1,
    queryFn: async (): Promise<CouponMoney> => {
      const { data, error } = await (supabase as unknown as RpcCallable).rpc("admin_coupon_money", {
        p_from: fromIso,
        p_to: toIso,
      });
      if (error) throw error;
      if (!data) throw new Error("invalid_rpc_shape:admin_coupon_money");
      return data as CouponMoney;
    },
  });
}

export interface CouponRedemptionItem {
  id: string;
  coupon_id: string;
  user_id: string | null;
  order_id: string | null;
  created_at: string;
  effects_applied_at: string | null;
  code: string | null;
  name: string | null;
  grants_tier_key: string | null;
  currency: string;
  state: CouponRedemptionState;
  original_minor: number;
  discount_minor: number;
  refunds_minor: number;
  net_minor: number;
}

export interface CouponRedemptionsPage {
  total: number;
  rows: CouponRedemptionItem[];
}

async function fetchCouponRedemptionsPage(
  fromIso: string | null,
  toIso: string | null,
  limit: number,
  offset: number,
): Promise<CouponRedemptionsPage> {
  const { data, error } = await (supabase as unknown as RpcCallable).rpc(
    "admin_coupon_redemptions",
    { p_from: fromIso, p_to: toIso, p_limit: limit, p_offset: offset },
  );
  if (error) throw error;
  if (!data) throw new Error("invalid_rpc_shape:admin_coupon_redemptions");
  return data as CouponRedemptionsPage;
}

export function couponRedemptionsPageQueryOptions(
  fromIso: string | null,
  toIso: string | null,
  page: number,
  pageSize: number,
) {
  return queryOptions({
    queryKey: [...couponKeys.redemptions(fromIso, toIso), page, pageSize],
    staleTime: 30_000,
    queryFn: () => fetchCouponRedemptionsPage(fromIso, toIso, pageSize, (page - 1) * pageSize),
  });
}

const EXPORT_PAGE = 1000;

/** Wszystkie realizacje okna do pliku; niepełny odczyt = błąd, nie krótszy plik. */
export async function fetchAllCouponRedemptions(
  fromIso: string | null,
  toIso: string | null,
): Promise<CouponRedemptionItem[]> {
  // Mapa po id: realizacja dodana w trakcie przesuwa strony i powtarza wiersz.
  const byId = new Map<string, CouponRedemptionItem>();
  for (let offset = 0; ; offset += EXPORT_PAGE) {
    const page = await fetchCouponRedemptionsPage(fromIso, toIso, EXPORT_PAGE, offset);
    for (const row of page.rows) byId.set(row.id, row);
    if (offset + EXPORT_PAGE >= page.total) return [...byId.values()];
    if (page.rows.length === 0) throw new Error("incomplete_export:admin_coupon_redemptions");
  }
}

/** Zapłacono = cena po rabacie, PRZED zwrotem; bez płatności nie ma kwoty. */
export function redemptionPaidMinor(row: CouponRedemptionItem): number {
  return row.net_minor + row.refunds_minor;
}

export const REDEMPTION_CSV_COLUMNS = [
  "date",
  "code",
  "user_id",
  "order_id",
  "original",
  "discount",
  "paid",
  "currency",
  "refunded",
  "net",
  "state",
] as const;

/**
 * Wiersz pliku księgowego. Pierwsze osiem kolumn ma kolejność dawnego pliku;
 * `paid` rezerwacji to 0, bo nikt jeszcze nie zapłacił.
 */
export function redemptionCsvRow(row: CouponRedemptionItem): (string | number | null)[] {
  return [
    row.created_at,
    row.code,
    row.user_id,
    row.order_id,
    row.original_minor / 100,
    row.discount_minor / 100,
    redemptionPaidMinor(row) / 100,
    row.currency,
    row.refunds_minor / 100,
    row.net_minor / 100,
    row.state,
  ];
}
