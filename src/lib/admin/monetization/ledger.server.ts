// Rejestr monetyzacji - warstwa danych.
//
// SUMY I STRONY LICZY BAZA (`admin_monetization_ledger`). Wcześniej moduł
// czytał 50 ostatnich wierszy każdej tabeli i z nich liczył kafle: kwoty,
// liczniki i filtr środowiska dotyczyły wycinka, a zwroty nie były odjęte.
//
// IZOLACJA NAJEMCY. RPC woła klient ZALOGOWANEGO administratora: rolę i najemcę
// bierze baza z tej sesji, więc zakresu nie da się podać ani ładunkiem, ani
// hostem. Bramka `assertAdmin` (rola + zgodność hosta) stoi przed odczytem.
import {
  normalizeEnvironment,
  type DonationLedgerRow,
  type EnvironmentFilter,
  type GiftLinkLedgerRow,
  type GrantLedgerRow,
  type MonetizationLedgerRows,
  type MonetizationSection,
  type MonetizationSummary,
} from "@/lib/admin/monetization/model";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";

export type MonetizationLedgerPage = MonetizationLedgerRows & {
  environment: EnvironmentFilter;
  /** Liczba wierszy sekcji po filtrze - podstawa stronicowania. */
  total: number;
  summary: MonetizationSummary;
};

interface LedgerRpcResult {
  total: number;
  rows: unknown[];
  summary: {
    paid_totals: {
      currency: string;
      net_minor: number;
      refunds_minor: number;
      count: number;
    }[];
    donation_count: number;
    pending_count: number;
    active_grants: number;
    active_gift_links: number;
  };
}

interface DonationRpcRow {
  id: string;
  amount_minor: number;
  refunded_minor: number | null;
  currency: string;
  status: string;
  recurring: boolean;
  donor_email: string | null;
  environment: string | null;
  created_at: string;
  paid_at: string | null;
}

interface GrantRpcRow {
  id: string;
  user_id: string;
  tier_key: string;
  source: string;
  note: string | null;
  environment: string | null;
  starts_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

interface GiftLinkRpcRow {
  id: string;
  code: string;
  post_id: string;
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  redemption_count: number;
  max_redemptions: number;
}

const toDonation = (row: DonationRpcRow): DonationLedgerRow => ({
  id: row.id,
  amountCents: row.amount_minor,
  refundedCents: row.refunded_minor ?? 0,
  currency: row.currency,
  status: row.status,
  recurring: row.recurring,
  donorEmail: row.donor_email,
  environment: normalizeEnvironment(row.environment),
  createdAt: row.created_at,
  paidAt: row.paid_at,
});

const toGrant = (row: GrantRpcRow): GrantLedgerRow => ({
  id: row.id,
  userId: row.user_id,
  tierKey: row.tier_key,
  source: row.source,
  note: row.note,
  environment: normalizeEnvironment(row.environment),
  startsAt: row.starts_at,
  expiresAt: row.expires_at,
  revokedAt: row.revoked_at,
  createdAt: row.created_at,
});

const toGiftLink = (row: GiftLinkRpcRow): GiftLinkLedgerRow => ({
  id: row.id,
  code: row.code,
  postId: row.post_id,
  createdAt: row.created_at,
  expiresAt: row.expires_at,
  revokedAt: row.revoked_at,
  redemptionCount: row.redemption_count,
  maxRedemptions: row.max_redemptions,
});

function toRows(section: MonetizationSection, rows: unknown[]): MonetizationLedgerRows {
  if (section === "donations") return { section, rows: (rows as DonationRpcRow[]).map(toDonation) };
  if (section === "grants") return { section, rows: (rows as GrantRpcRow[]).map(toGrant) };
  return { section, rows: (rows as GiftLinkRpcRow[]).map(toGiftLink) };
}

export async function loadMonetizationLedger(input: {
  /** Klient sesji administratora z `context.supabase` - nigdy serwisowy. */
  client: RpcCallable;
  environment: EnvironmentFilter;
  section: MonetizationSection;
  page: number;
  pageSize: number;
}): Promise<MonetizationLedgerPage> {
  const { data, error } = await input.client.rpc("admin_monetization_ledger", {
    p_environment: input.environment,
    p_section: input.section,
    p_limit: input.pageSize,
    p_offset: (input.page - 1) * input.pageSize,
  });
  if (error) throw new Error(error.message);
  const result = data as LedgerRpcResult | null;
  // Pusta odpowiedź to nie pusty rejestr - panel ma pokazać błąd, nie zera.
  if (!result || !Array.isArray(result.rows)) {
    throw new Error("admin_monetization_ledger: unexpected_shape");
  }
  const { summary } = result;
  return {
    ...toRows(input.section, result.rows),
    environment: input.environment,
    total: result.total,
    summary: {
      paidTotals: summary.paid_totals.map((total) => ({
        currency: total.currency,
        netCents: total.net_minor,
        refundsCents: total.refunds_minor,
        count: total.count,
      })),
      donationCount: summary.donation_count,
      pendingCount: summary.pending_count,
      activeGrants: summary.active_grants,
      activeGiftLinks: summary.active_gift_links,
    },
  };
}
