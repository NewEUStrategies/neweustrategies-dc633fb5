// Własny system darowizn oparty o Stripe (server-only).
//
// Dwa tryby wpłaty:
//   * jednorazowa  -> Checkout Session `mode: "payment"` z `price_data`,
//   * cykliczna    -> Checkout Session `mode: "subscription"` z `price_data`
//                     i interwałem miesięcznym.
//
// Każda sesja ma odpowiednik w tabeli `donations` (status `pending`), więc
// webhook nie musi zgadywać kontekstu: wystarczy `metadata.donationId`.
// Darowizna nie jest sprzedażą towaru ani usługi, dlatego świadomie NIE
// włączamy tu `managed_payments` ani `automatic_tax` (inaczej niż w checkoucie
// planów i biletów).
//
// PODSTAWA PRAWNO-PODATKOWA modelu (dlaczego wolno zbierać u operatora i
// dlaczego bez podatku w sesji): docs/WDROZENIE_DAROWIZNY_WLASNY_CHECKOUT_2026-08-06.md.
// Zmiana któregokolwiek z tych ustawień wymaga aktualizacji tamtego dokumentu.
import type Stripe from "stripe";
import type { Database } from "@/integrations/supabase/types";
import { getStripeClient, getStripeErrorMessage, type StripeEnv } from "@/lib/stripe.server";
import { normalizeCheckoutLocale, type CheckoutLocale } from "@/lib/billing/checkoutLocale";
import { ga4PurchaseConsentForRequest } from "@/lib/analytics/ga4PurchaseConsent.server";
import {
  DONATIONS_DEFAULTS,
  DONATIONS_SETTINGS_KEY,
  checkDonationAmount,
  parseDonationsConfig,
  usesInternalDonations,
  type DonationsConfig,
} from "@/lib/billing/donationsConfig";

type SessionCreateParams = Parameters<Stripe["checkout"]["sessions"]["create"]>[0];
type DonationUpdate = Database["public"]["Tables"]["donations"]["Update"];

/**
 * Nazwa pozycji i opis widoczne w formularzu Stripe - ramka nie ma dostępu do
 * naszego i18n, więc treść musi trafić do sesji w języku kupującego.
 */
const DONATION_CHECKOUT_COPY: Record<
  CheckoutLocale,
  Record<"once" | "recurring", { name: string; description: string }>
> = {
  pl: {
    once: {
      name: "Darowizna",
      description: "Wsparcie działalności analitycznej New European Strategies",
    },
    recurring: {
      name: "Darowizna miesięczna",
      description: "Cykliczne wsparcie działalności analitycznej New European Strategies",
    },
  },
  en: {
    once: {
      name: "Donation",
      description: "Support the research work of New European Strategies",
    },
    recurring: {
      name: "Monthly donation",
      description: "Recurring support for the research work of New European Strategies",
    },
  },
};

export interface DonationSessionInput {
  /**
   * Środowisko bramki ROZSTRZYGNIĘTE PO STRONIE SERWERA (`resolveEnvironment`
   * w warstwie server fn - w produkcji zawsze `live`). Stempluje wiersz, więc
   * webhook z innego środowiska nie ma prawa go zaksięgować.
   */
  environment: StripeEnv;
  amountCents: number;
  recurring: boolean;
  donorEmail?: string | null;
  donorName?: string | null;
  message?: string | null;
  userId?: string | null;
  returnUrl: string;
  /** Klucz limitu żądań - hash IP albo identyfikator użytkownika. */
  rateKey: string;
  /** Język formularza Stripe (ramka nie dziedziczy naszego i18n). */
  locale?: CheckoutLocale;
}

export type DonationSessionResult =
  { ok: true; clientSecret: string; donationId: string } | { ok: false; error: string };

/**
 * Konfiguracja darowizn NAJEMCY z `site_settings` (fallback: wartości domyślne).
 *
 * Klucz główny tabeli to `(tenant_id, key)` (20260714113000), więc odczyt po
 * samym `key` przy dwóch najemcach z ustawieniami kończył się błędem
 * `maybeSingle` i domyślkami, a przy jednym wierszu - konfiguracją CUDZEGO
 * najemcy (min/max/waluta/tryb zbiórki). Najemcę podaje wołający: z hosta
 * żądania (powierzchnie publiczne) albo z naszego wiersza - nigdy z ładunku.
 * Brak najemcy to domyślki, nie „pierwszy lepszy wiersz".
 */
export async function loadDonationsConfig(tenantId: string | null): Promise<DonationsConfig> {
  if (!tenantId) return DONATIONS_DEFAULTS;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("site_settings")
    .select("value")
    .eq("tenant_id", tenantId)
    .eq("key", DONATIONS_SETTINGS_KEY)
    .maybeSingle();
  if (error) {
    console.error("[donations] settings read failed", error.message);
    return DONATIONS_DEFAULTS;
  }
  return parseDonationsConfig(data?.value);
}

/**
 * Limit żądań: 10 prób otwarcia checkoutu na 10 minut dla jednego podmiotu.
 * Formularz jest publiczny (darowizna bez konta), więc bez tej bramki byłby
 * darmowym generatorem sesji u operatora.
 *
 * Fail-OPEN (domyślka wspólnego limitera): awaria bazy nie może zablokować
 * wpłat - najwyżej przepuści garść dodatkowych sesji, których i tak nikt nie
 * opłaci.
 */
async function allowDonationAttempt(rateKey: string): Promise<boolean> {
  const { rateLimit } = await import("@/lib/server/rate-limit.server");
  return rateLimit({
    scope: "donation_checkout",
    subjectId: rateKey,
    max: 10,
    windowMinutes: 10,
  });
}

/** Tworzy sesję darowizny i rejestruje ją jako wpłatę oczekującą. */
export async function createDonationSession(
  input: DonationSessionInput,
): Promise<DonationSessionResult> {
  // Najemca NAJPIERW: od niego zależy, czyje ustawienia (zakres, waluta,
  // kwoty sugerowane, tryb zbiórki) obowiązują tę wpłatę.
  const [{ resolveTenantIdForHost }, { currentTenantHost }, { supabaseAdmin }] = await Promise.all([
    import("@/lib/server/tenant.server"),
    import("@/lib/http/requestHost"),
    import("@/integrations/supabase/client.server"),
  ]);
  const tenantId = await resolveTenantIdForHost(await currentTenantHost());
  if (!tenantId) return { ok: false, error: "tenant_unresolved" };

  const config = await loadDonationsConfig(tenantId);
  if (!usesInternalDonations(config)) return { ok: false, error: "donations_disabled" };
  if (input.recurring && !config.allowRecurring) return { ok: false, error: "recurring_disabled" };

  const amount = checkDonationAmount(config, input.amountCents);
  if (!amount.ok) return { ok: false, error: amount.error };
  const amountCents = amount.amountCents;

  if (!(await allowDonationAttempt(input.rateKey))) return { ok: false, error: "rate_limited" };

  const message = config.allowMessage ? (input.message?.trim().slice(0, 500) ?? null) : null;
  const donorEmail = input.donorEmail?.trim().toLowerCase().slice(0, 320) || null;

  const { data: donation, error: insertError } = await supabaseAdmin
    .from("donations")
    .insert({
      tenant_id: tenantId,
      user_id: input.userId ?? null,
      amount_cents: amountCents,
      currency: config.currency,
      donor_email: donorEmail,
      message,
      provider: "stripe",
      provider_session_id: `pending:${crypto.randomUUID()}`,
      // Deklaracja trybu zapada TU, nie przy księgowaniu: panel i eksporty
      // widzą darowiznę cykliczną, nawet jeśli pierwsza faktura nigdy nie
      // dojdzie (porzucony checkout, odrzucona karta).
      recurring: input.recurring,
      // Środowisko sesji JAWNIE. Bez tego kolumna brała DEFAULT 'live', więc
      // wpłata kartą testową oznaczała „produkcyjny" wiersz jako opłacony
      // (statystyki publiczne, status wspierającego) - audyt SUB-10.
      environment: input.environment,
      status: "pending",
    })
    .select("id")
    .single();
  if (insertError || !donation) {
    console.error("[donations] pending row insert failed", insertError?.message);
    return { ok: false, error: "donation_record_failed" };
  }

  try {
    const stripe = await getStripeClient(input.environment);
    const locale = normalizeCheckoutLocale(input.locale);
    const donationCopy = DONATION_CHECKOUT_COPY[locale][input.recurring ? "recurring" : "once"];
    const metadata: Record<string, string> = {
      purpose: "donation",
      donationId: donation.id,
      // STEMPEL TENANTA. Klucz operatora jest jeden na środowisko, więc lista
      // sesji (`checkout.sessions.list`) jest wspólna dla całej instalacji.
      // Uzgodnienie rejestru (`donationsAdmin.server`) importuje wyłącznie
      // sesje z pasującym stemplem - bez niego przynależność wpłaty byłaby
      // domysłem z tego, czyj administrator akurat kliknął „uzgodnij".
      tenantId,
      ...(input.userId ? { userId: input.userId } : {}),
      // Zgoda analityczna darczyńcy z ciasteczka i GPC TEGO żądania - bez niej
      // webhook nie kopiuje wpłaty do GA4.
      ...ga4PurchaseConsentForRequest(),
    };

    const params: SessionCreateParams = {
      mode: input.recurring ? "subscription" : "payment",
      ui_mode: "embedded_page",
      locale,
      return_url: input.returnUrl,
      ...(donorEmail ? { customer_email: donorEmail } : {}),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: config.currency.toLowerCase(),
            unit_amount: amountCents,
            ...(input.recurring ? { recurring: { interval: "month" as const } } : {}),
            product_data: {
              name: donationCopy.name,
              description: donationCopy.description,
            },
          },
        },
      ],
      metadata,
      ...(input.recurring
        ? { subscription_data: { metadata } }
        : { payment_intent_data: { description: donationCopy.name, metadata } }),
    };

    const session = await stripe.checkout.sessions.create(params);
    if (!session.client_secret) throw new Error("session_missing_client_secret");

    await supabaseAdmin
      .from("donations")
      .update({ provider_session_id: session.id })
      .eq("id", donation.id);

    return { ok: true, clientSecret: session.client_secret, donationId: donation.id };
  } catch (e) {
    // Sesja nie powstała - kasujemy osierocony wiersz, żeby statystyki nie
    // zbierały pustych „oczekujących" wpłat.
    await supabaseAdmin.from("donations").delete().eq("id", donation.id);
    console.error("[donations] session create failed", e);
    return { ok: false, error: getStripeErrorMessage(e) };
  }
}

export interface DonationSettlement {
  /** Środowisko ZDARZENIA operatora - wiersz z innego środowiska nie jest księgowany. */
  environment: StripeEnv;
  donationId?: string | null;
  sessionId?: string | null;
  /**
   * Identyfikator intencji płatności (`pi_...`) - klucz, po którym przychodzi
   * zwrot i spór. Sesja checkout (`cs_...`) NIE jest intencją: zapisana tutaj
   * sprawiała, że zwrot nigdy nie trafiał w darowiznę (audyt SUB-09).
   */
  intentId?: string | null;
  amountCents?: number | null;
  currency?: string | null;
  donorEmail?: string | null;
  /** Moment zapłaty u operatora (ISO). Brak = teraz. */
  paidAt?: string | null;
}

/** Kolumna, po której odnajdujemy wiersz darowizny przy księgowaniu. */
type SettlementMatch = {
  column: "id" | "provider_session_id";
  value: string;
  environment: StripeEnv;
};

/** Intencja płatności Stripe - jedyny kształt wolny w `provider_intent_id` wpłaty jednorazowej. */
function isPaymentIntentRef(value: string | null | undefined): value is string {
  return typeof value === "string" && value.startsWith("pi_");
}

/**
 * Nakłada łatkę księgującą i mówi, czy realnie ruszyła jakiś wiersz.
 *
 * Trzy reguły domenowe zaszyte w filtrach:
 *   1. `status <> 'refunded'` - spóźnione ponowienie webhooka nie wskrzesza
 *      zwróconej darowizny (pieniądze wróciły do darczyńcy, a trigger
 *      `tg_donations_grant_supporter` cofnął już nadanie „supporter"),
 *   2. `paid_at` ustawiamy WYŁĄCZNIE, gdy jest puste - data księgowania to
 *      pierwsza zapłata, nie moment ostatniego ponowienia dostawcy,
 *   3. `environment` = środowisko zdarzenia - sesja opłacona kartą testową
 *      nie zamyka wiersza produkcyjnego (ta sama reguła P0 co
 *      `oneTimeFulfilment.server` dla zamówień).
 */
async function applyDonationSettlement(
  match: SettlementMatch,
  patch: DonationUpdate,
  paidAtIso: string,
): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const first = await supabaseAdmin
    .from("donations")
    .update({ ...patch, paid_at: paidAtIso })
    .eq(match.column, match.value)
    .eq("environment", match.environment)
    .neq("status", "refunded")
    .is("paid_at", null)
    .select("id");
  if (first.error) throw new Error(`donation settle failed: ${first.error.message}`);
  if (first.data.length > 0) return true;

  // Wiersz ma już datę zapłaty (ponowienie webhooka) albo jest zwrócony -
  // druga próba bez `paid_at` rozstrzyga, który z tych przypadków zaszedł.
  const retry = await supabaseAdmin
    .from("donations")
    .update(patch)
    .eq(match.column, match.value)
    .eq("environment", match.environment)
    .neq("status", "refunded")
    .select("id");
  if (retry.error) throw new Error(`donation settle failed: ${retry.error.message}`);
  return retry.data.length > 0;
}

/**
 * Księguje opłaconą darowiznę JEDNORAZOWĄ (webhook, uzgodnienie). Idempotentne:
 * wiersz jest odnajdywany po `donationId` z metadanych albo po identyfikatorze
 * sesji, a status ustawiany na `paid` niezależnie od liczby ponowień dostawcy.
 * Zwraca `false`, gdy nie było czego zaksięgować (także: wiersz z innego
 * środowiska) - wywołujący raportuje wtedy „skipped" zamiast udawać sukces.
 *
 * Wpłaty cyklicznej TU NIE MA: każdą jej ratę, także pierwszą, księguje
 * faktura (`recordRecurringDonationPayment`).
 */
export async function settleDonation(settlement: DonationSettlement): Promise<boolean> {
  const patch: DonationUpdate = {
    status: "paid",
    ...(isPaymentIntentRef(settlement.intentId) ? { provider_intent_id: settlement.intentId } : {}),
    ...(settlement.amountCents ? { amount_cents: settlement.amountCents } : {}),
    ...(settlement.currency ? { currency: settlement.currency.toUpperCase() } : {}),
    ...(settlement.donorEmail ? { donor_email: settlement.donorEmail.toLowerCase() } : {}),
  };
  const paidAtIso = settlement.paidAt ?? new Date().toISOString();
  const environment = settlement.environment;

  if (settlement.donationId) {
    return applyDonationSettlement(
      { column: "id", value: settlement.donationId, environment },
      patch,
      paidAtIso,
    );
  }

  if (settlement.sessionId) {
    return applyDonationSettlement(
      { column: "provider_session_id", value: settlement.sessionId, environment },
      patch,
      paidAtIso,
    );
  }

  console.warn("[donations] settlement without donationId/sessionId - skipped");
  return false;
}

// ---------------------------------------------------------------------------
// Darowizny cykliczne (Stripe subscription z `metadata.purpose = "donation"`).
//
// JEDNO ŹRÓDŁO WPŁAT: FAKTURA. Pierwsza opłacona faktura subskrypcji
// (`billing_reason = subscription_create`) domyka wiersz utworzony przy
// checkoucie, a każde kolejne odnowienie zakłada NOWY wiersz - dzięki temu
// statystyki i eksporty księgowe widzą każdą realną wpłatę dokładnie raz.
// `checkout.session.completed` w trybie subskrypcji NIE jest wpłatą, tylko
// wiąże subskrypcję z wierszem (`linkDonationSubscription`). Wcześniej sesja
// księgowała pierwszą ratę kluczem `cs_...`, a faktura tej samej raty zakładała
// drugi wiersz kluczem `in_...` - różne klucze, unikat nie łapał duplikatu,
// a pierwsza wpłata liczyła się podwójnie (audyt SUB-09).
//
// Idempotencja stoi na fakturze: unikat `(provider, environment,
// provider_invoice_id)` (20261013090000), a pomocniczo unikalny
// `provider_session_id` (`renewal:<invoiceId>`) i `(provider,
// provider_intent_id)`. `invoice.paid` i `invoice.payment_succeeded` opisują
// tę samą fakturę - drugie z nich trafia w unikat i kończy się `skipped`.
// ---------------------------------------------------------------------------

export interface RecurringDonationPayment {
  /** Środowisko ZDARZENIA - kotwica i nowy wiersz wyłącznie z tego środowiska. */
  environment: StripeEnv;
  /** `metadata.donationId` z subskrypcji - kotwica pierwszej wpłaty. */
  donationId?: string | null;
  subscriptionId: string;
  /** Identyfikator FAKTURY (`in_...`) - klucz idempotencji raty. */
  invoiceId: string;
  intentId?: string | null;
  amountCents?: number | null;
  currency?: string | null;
  donorEmail?: string | null;
  /** Moment zapłaty faktury u operatora (ISO). Brak = teraz. */
  paidAt?: string | null;
}

export type RecurringDonationOutcome = "settled" | "renewed" | "skipped";

interface DonationAnchor {
  id: string;
  tenant_id: string;
  user_id: string | null;
  amount_cents: number;
  currency: string;
  donor_email: string | null;
  message: string | null;
  status: string;
}

async function findDonationAnchor(
  payment: RecurringDonationPayment,
): Promise<DonationAnchor | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const columns = "id, tenant_id, user_id, amount_cents, currency, donor_email, message, status";

  // Odmowa odczytu RZUCA. Jako „brak kotwicy" kończyła ratę `skipped`,
  // webhook - sukcesem, a odnowienia nie domyka nic innego: wpłata
  // przepadała z rejestru po jednej chwilowej awarii bazy.
  if (payment.donationId) {
    const { data, error } = await supabaseAdmin
      .from("donations")
      .select(columns)
      .eq("id", payment.donationId)
      .eq("environment", payment.environment)
      .maybeSingle();
    if (error) throw new Error(`donation anchor lookup failed: ${error.message}`);
    if (data) return data as DonationAnchor;
  }

  const { data, error } = await supabaseAdmin
    .from("donations")
    .select(columns)
    .eq("provider_subscription_id", payment.subscriptionId)
    .eq("environment", payment.environment)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`donation anchor lookup failed: ${error.message}`);
  return data as DonationAnchor | null;
}

/** Księguje ratę darowizny cyklicznej z FAKTURY: pierwszą aktualizuje, kolejne dopisuje. */
export async function recordRecurringDonationPayment(
  payment: RecurringDonationPayment,
): Promise<RecurringDonationOutcome> {
  // Bezpiecznik kontraktu: sesja checkout nie jest ratą. Wołający, który poda
  // tu `cs_...`, odtworzyłby podwójne księgowanie pierwszej wpłaty.
  if (payment.invoiceId.startsWith("cs_")) {
    console.warn("[donations] checkout session is not a recurring payment", payment.invoiceId);
    return "skipped";
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const anchor = await findDonationAnchor(payment);
  if (!anchor) {
    console.warn("[donations] recurring payment without anchor row", payment.subscriptionId);
    return "skipped";
  }

  const currency = payment.currency ? payment.currency.toUpperCase() : anchor.currency;
  const amountCents =
    payment.amountCents && payment.amountCents > 0 ? payment.amountCents : anchor.amount_cents;
  const donorEmail = payment.donorEmail?.toLowerCase() ?? anchor.donor_email;
  const paidAt = payment.paidAt ?? new Date().toISOString();

  if (anchor.status === "pending") {
    const { data, error } = await supabaseAdmin
      .from("donations")
      .update({
        status: "paid",
        recurring: true,
        paid_at: paidAt,
        provider_subscription_id: payment.subscriptionId,
        provider_invoice_id: payment.invoiceId,
        provider_intent_id: payment.intentId ?? payment.invoiceId,
        amount_cents: amountCents,
        currency,
        donor_email: donorEmail,
      })
      .eq("id", anchor.id)
      .eq("environment", payment.environment)
      .eq("status", "pending")
      .select("id");
    if (error) throw new Error(`donation recurring settle failed: ${error.message}`);
    // Zero wierszy = kotwica przestała być `pending` między odczytem a zapisem
    // (równolegle dostarczony webhook). Wpada niżej: jeśli to była TA SAMA
    // faktura, unikat faktury odbije wstawienie; jeśli inna - to odnowienie.
    if (data.length > 0) return "settled";
  }

  const { error } = await supabaseAdmin.from("donations").insert({
    tenant_id: anchor.tenant_id,
    user_id: anchor.user_id,
    amount_cents: amountCents,
    currency,
    donor_email: donorEmail,
    message: anchor.message,
    provider: "stripe",
    provider_session_id: `renewal:${payment.invoiceId}`,
    provider_invoice_id: payment.invoiceId,
    provider_intent_id: payment.intentId ?? payment.invoiceId,
    provider_subscription_id: payment.subscriptionId,
    environment: payment.environment,
    recurring: true,
    status: "paid",
    paid_at: paidAt,
  });

  // 23505 = ta faktura jest już zaksięgowana: ponowione dostarczenie albo
  // bliźniacze zdarzenie (`invoice.paid` + `invoice.payment_succeeded`).
  if (error && error.code !== "23505") {
    throw new Error(`donation renewal insert failed: ${error.message}`);
  }
  return error ? "skipped" : "renewed";
}

export interface DonationSubscriptionRef {
  subscriptionId: string;
  donationId?: string | null;
  /** Środowisko ZDARZENIA - wiązanie i zamknięcie wyłącznie w tym środowisku. */
  environment: StripeEnv;
}

/** Błąd zapisu leci wyjątkiem: webhook zapisze `failed`, operator ponowi. */
function assertWritten(error: { message: string } | null, what: string): void {
  if (error) throw new Error(`donation subscription ${what} failed: ${error.message}`);
}

/**
 * Wiąże subskrypcję operatora z wierszem darowizny - BEZ księgowania wpłaty.
 * Woła to `checkout.session.completed` w trybie subskrypcji (sesja nie jest
 * ratą - ratę księguje faktura) i każde nieterminalne zdarzenie subskrypcji.
 */
export async function linkDonationSubscription(input: DonationSubscriptionRef): Promise<void> {
  if (!input.donationId) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const pending = await supabaseAdmin
    .from("donations")
    .update({ provider_subscription_id: input.subscriptionId, recurring: true })
    .eq("id", input.donationId)
    .eq("environment", input.environment)
    .eq("status", "pending");
  assertWritten(pending.error, "link");
  const unlinked = await supabaseAdmin
    .from("donations")
    .update({ provider_subscription_id: input.subscriptionId, recurring: true })
    .eq("id", input.donationId)
    .eq("environment", input.environment)
    .is("provider_subscription_id", null);
  assertWritten(unlinked.error, "link");
}

/**
 * Odbicie statusu subskrypcji darowizny. Wpłat już zaksięgowanych nie ruszamy -
 * anulowanie dotyczy wyłącznie wiersza, który nigdy nie został opłacony.
 */
export async function syncDonationSubscription(
  input: DonationSubscriptionRef & { status: string },
): Promise<void> {
  const terminal = input.status === "canceled" || input.status === "incomplete_expired";
  if (!terminal) {
    await linkDonationSubscription(input);
    return;
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (input.donationId) {
    const { error } = await supabaseAdmin
      .from("donations")
      .update({
        provider_subscription_id: input.subscriptionId,
        recurring: true,
        status: "canceled",
      })
      .eq("id", input.donationId)
      .eq("environment", input.environment)
      .eq("status", "pending");
    assertWritten(error, "cancel");
    return;
  }

  const { error } = await supabaseAdmin
    .from("donations")
    .update({ status: "canceled" })
    .eq("provider_subscription_id", input.subscriptionId)
    .eq("environment", input.environment)
    .eq("status", "pending");
  assertWritten(error, "cancel");
}
