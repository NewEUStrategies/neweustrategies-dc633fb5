// Panel monetyzacji (admin) - CZYSTA logika domenowa rejestru: wpłaty,
// przydziały członkostwa i linki prezentowe w jednym widoku.
//
// Filtr środowiska, sumy i liczniki liczy baza (`admin_monetization_ledger`):
// liczone tutaj obejmowały tylko 50 ostatnich wierszy i pomijały zwroty.
// Zostają statusy wiersza, maskowanie danych i kształty.
//
// Izolacja najemcy też jest w bazie - RPC bierze go z sesji administratora.

/** Środowisko operatora płatności; `unknown` = wiersz sprzed kolumny `environment`. */
export type MonetizationEnvironment = "live" | "sandbox" | "unknown";

/** Wybór w panelu: „wszystkie" albo konkretne środowisko. */
export type EnvironmentFilter = "all" | "live" | "sandbox";

/** Kolejność = kolejność renderowania przełącznika. */
export const ENVIRONMENT_FILTERS: readonly EnvironmentFilter[] = ["all", "live", "sandbox"];

/** Sekcje rejestru - kolejność = kolejność zakładek. */
export const MONETIZATION_SECTIONS = ["donations", "grants", "giftLinks"] as const;

export type MonetizationSection = (typeof MONETIZATION_SECTIONS)[number];

export interface DonationLedgerRow {
  id: string;
  amountCents: number;
  /** Zwrócona część wpłaty - także przy statusie `paid` (zwrot częściowy). */
  refundedCents: number;
  currency: string;
  status: string;
  recurring: boolean;
  donorEmail: string | null;
  environment: MonetizationEnvironment;
  createdAt: string;
  paidAt: string | null;
}

export interface GrantLedgerRow {
  id: string;
  userId: string;
  tierKey: string;
  source: string;
  note: string | null;
  /** Po darowiźnie źródłowej; `unknown` = nadanie spoza płatności (ręczne, kupon). */
  environment: MonetizationEnvironment;
  startsAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface GiftLinkLedgerRow {
  id: string;
  code: string;
  postId: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  redemptionCount: number;
  maxRedemptions: number;
}

/** Jedna strona jednej sekcji rejestru. */
export type MonetizationLedgerRows =
  | { section: "donations"; rows: DonationLedgerRow[] }
  | { section: "grants"; rows: GrantLedgerRow[] }
  | { section: "giftLinks"; rows: GiftLinkLedgerRow[] };

/**
 * Surowa wartość kolumny `donations.environment` -> domena.
 * NULL/pusto/nieznana etykieta = `unknown`, nigdy ciche „live": wiersz sprzed
 * migracji nie może udawać wpłaty produkcyjnej w sprawozdaniu.
 */
export function normalizeEnvironment(raw: string | null | undefined): MonetizationEnvironment {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "live" || value === "production") return "live";
  if (value === "sandbox" || value === "test") return "sandbox";
  return "unknown";
}

export type GrantStatus = "active" | "revoked" | "expired" | "scheduled";

/** Status nadania w danej chwili (odwzorowanie warunków z current_membership_tier). */
export function grantStatus(
  grant: Pick<GrantLedgerRow, "startsAt" | "expiresAt" | "revokedAt">,
  now: Date,
): GrantStatus {
  if (grant.revokedAt) return "revoked";
  const nowMs = now.getTime();
  if (Date.parse(grant.startsAt) > nowMs) return "scheduled";
  if (grant.expiresAt && Date.parse(grant.expiresAt) <= nowMs) return "expired";
  return "active";
}

export type GiftLinkStatus = "active" | "revoked" | "expired" | "exhausted";

/**
 * Status linku prezentowego - lustro warunków z `redeem_gift_link`:
 * unieważnienie > wygaśnięcie > wyczerpany budżet (`cap > 0 AND count >= cap`).
 */
export function giftLinkStatus(
  link: Pick<GiftLinkLedgerRow, "expiresAt" | "revokedAt" | "redemptionCount" | "maxRedemptions">,
  now: Date,
): GiftLinkStatus {
  if (link.revokedAt) return "revoked";
  if (link.expiresAt && Date.parse(link.expiresAt) <= now.getTime()) return "expired";
  if (link.maxRedemptions > 0 && link.redemptionCount >= link.maxRedemptions) return "exhausted";
  return "active";
}

export interface CurrencyTotal {
  currency: string;
  /** Kwota po zwrotach. */
  netCents: number;
  refundsCents: number;
  count: number;
}

export interface MonetizationSummary {
  /**
   * Wpłaty rozliczone po zwrotach, od największej; każda waluta osobno. Przy
   * „wszystkich" środowiskach tylko produkcyjne - testowe to nie przychód.
   */
  paidTotals: CurrencyTotal[];
  donationCount: number;
  pendingCount: number;
  activeGrants: number;
  activeGiftLinks: number;
}

/**
 * Adres darczyńcy w widoku listy - panel służy do uzgadniania wpłat, nie do
 * eksportu bazy adresowej, więc pokazujemy skrót (RODO: minimalizacja).
 */
export function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const name = email.slice(0, at);
  const domain = email.slice(at + 1);
  const head = name.slice(0, 2);
  return `${head}${name.length > 2 ? "***" : ""}@${domain}`;
}

/** Kod prezentowy w widoku listy - wystarczy prefiks do rozpoznania wiersza. */
export function maskGiftCode(code: string): string {
  return code.length <= 6 ? code : `${code.slice(0, 6)}...`;
}
