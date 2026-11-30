// Panel: zarządzanie liczbą miejsc planu Zespół (rozliczanego za miejsce).
//
// Autorytet ma BAZA: `org_set_seats_limit` (SECURITY DEFINER) sprawdza, czy
// wołający jest administratorem tenanta albo właścicielem organizacji, i sama
// dopasowuje uprawnienia miejsc do limitu. Dlatego RPC wołamy klientem
// UŻYTKOWNIKA (context.supabase), nigdy serwisowym.
//
// Serwerowe są te funkcje z jednego powodu: przy organizacji spiętej z płatną
// subskrypcją trzeba NAJPIERW zmienić liczbę opłaconych miejsc u operatora
// (klucze bramki są serwerowe), a dopiero potem limit w bazie - inaczej panel
// twierdziłby, że klient ma miejsca, za które nikt nie zapłacił.
//
// ZMNIEJSZENIE U OPERATORA JEST ZAPLANOWANE, NIE NATYCHMIASTOWE. Operator
// nalicza opłacone miejsca do końca okresu, a nową liczbę dopiero od
// następnego (`effect: "scheduled"`). Limit w bazie zmienia wtedy webhook na
// starcie nowego okresu (`applySubscriptionSeats` z nową ilością pozycji -
// razem z karencją i mailami), a nie ta funkcja. Dawniej limit spadał tu od
// razu: osoby ponad nowy limit wchodziły w karencję i dostawały maile
// w okresie opłaconym za pełną liczbę miejsc, najbliższe zdarzenie
// subskrypcji (np. dołączenie harmonogramu) przywracało stary limit, a
// odnowienie odcinało ich ponownie - dostęp skakał, maile sobie przeczyły.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isPaymentOutcomeCode } from "@/lib/billing/planSwitch";
import {
  MAX_GRACE_DAYS,
  MAX_REMINDER_DAY,
  MAX_REMINDER_SLOTS,
  MAX_TEAM_SEATS,
  MIN_GRACE_DAYS,
  MIN_REMINDER_DAY,
  MIN_TEAM_SEATS,
  normalizeReminderDays,
  teamSeatLimitRejected,
  type SeatsSource,
} from "@/lib/organizations/teamSeats";

const seatsSchema = z.object({
  org_id: z.guid(),
  seats: z.number().int().min(MIN_TEAM_SEATS).max(MAX_TEAM_SEATS),
});

const linkSchema = z.object({
  org_id: z.guid(),
  subscription_id: z
    .string()
    .trim()
    .max(120)
    .regex(/^sub_[A-Za-z0-9]+$/, "subscription_id")
    .nullable(),
});

export interface SeatsLimitResult {
  /** Limit w bazie zmieniony teraz (i miejsca przeliczone). */
  effect: "applied";
  seatsLimit: number;
  active: number;
  suspended: number;
  source: SeatsSource;
  grace: number;
  /** Czy liczbę miejsc zmieniono także u operatora płatności. */
  providerSynced: boolean;
}

/**
 * Zmniejszenie zaplanowane u operatora od nowego okresu. Limit w bazie i
 * miejsca zostają bez zmian - przeliczy je webhook w dniu `effectiveAt`.
 */
export interface ScheduledSeatsResult {
  effect: "scheduled";
  /** Limit obowiązujący do końca opłaconego okresu (bez zmian). */
  seatsLimit: number;
  /** Liczba miejsc od nowego okresu. */
  scheduledSeats: number;
  /** Początek nowego okresu (ISO); `null`, gdy operator go nie podał. */
  effectiveAt: string | null;
  source: "subscription";
  providerSynced: true;
}

function readReconcile(value: unknown): {
  seatsLimit: number;
  active: number;
  grace: number;
  suspended: number;
} {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    seatsLimit: typeof row.seats_limit === "number" ? row.seats_limit : 0,
    active: typeof row.active === "number" ? row.active : 0,
    grace: typeof row.grace === "number" ? row.grace : 0,
    suspended: typeof row.suspended === "number" ? row.suspended : 0,
  };
}

/**
 * Zmiana liczby miejsc: u operatora (jeśli plan jest płatny za miejsce),
 * potem limit + zawieszenie/przywrócenie miejsc ponad limit. Zmniejszenie,
 * które operator zaplanował od nowego okresu, NIE rusza limitu ani miejsc
 * (wynik `effect: "scheduled"` z datą wejścia) - patrz nagłówek pliku.
 */
export const setTeamSeatLimit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => seatsSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    const { data: org, error: orgError } = await supabase
      .from("member_organizations")
      .select("id, tier_key, seats_limit, seats_source, provider_subscription_id")
      .eq("id", data.org_id)
      .maybeSingle();
    if (orgError || !org) {
      return { ok: false as const, error: "orgs: not allowed" };
    }
    // Zespół: najwyżej 20 miejsc (cennik v6.2, decyzja właściciela
    // 2026-10-20). Odmowa PRZED operatorem - inaczej klient dopłaciłby za
    // miejsca, które baza i tak odrzuci (`orgs: team seats max`, ten sam
    // komunikat co wyzwalacz 20261020160300).
    if (
      teamSeatLimitRejected(
        { tierKey: org.tier_key, seatsLimit: data.seats },
        { tierKey: org.tier_key, seatsLimit: org.seats_limit },
      )
    ) {
      return { ok: false as const, error: "orgs: team seats max" };
    }

    let providerSynced = false;
    if (org.provider_subscription_id) {
      const { data: sub } = await supabase
        .from("subscriptions")
        .select("price_id, quantity, environment, status")
        .eq("provider_subscription_id", org.provider_subscription_id)
        .maybeSingle();
      if (!sub) {
        return { ok: false as const, error: "orgs: subscription not visible" };
      }
      const { updateSubscriptionQuantity } =
        await import("@/lib/billing/subscriptionProvider.server");
      const res = await updateSubscriptionQuantity(
        sub.environment === "live" ? "live" : "sandbox",
        org.provider_subscription_id,
        {
          priceExternalId: sub.price_id,
          quantity: data.seats,
          previousQuantity: sub.quantity ?? 1,
        },
      );
      if (!res.ok) {
        // Odmowa dopłaty za dołożone miejsca (karta, 3DS): miejsc nie
        // przybywa, a panel dostaje stronę faktury operatora - bez niej
        // administrator widział ogólne „operator odrzucił zmianę" i nie miał
        // czego przekazać płatnikowi, który może zmianę dokończyć.
        const paymentOutcome = isPaymentOutcomeCode(res.error) ? res.error : null;
        return {
          ok: false as const,
          error: `provider: ${res.error}`.slice(0, 160),
          ...(paymentOutcome
            ? { paymentOutcome, hostedInvoiceUrl: res.hostedInvoiceUrl ?? null }
            : {}),
        };
      }
      if (res.effect === "scheduled") {
        // Operator nalicza do końca okresu dotychczasową liczbę miejsc - limit
        // i uprawnienia zespołu zostają. Nową ilość przyniesie
        // `customer.subscription.updated` na starcie okresu
        // (`applySubscriptionSeats`: limit, karencja i maile w jednym miejscu).
        return {
          ok: true as const,
          effect: "scheduled" as const,
          seatsLimit: org.seats_limit,
          scheduledSeats: res.quantity,
          effectiveAt: res.effectiveAt ?? null,
          source: "subscription" as const,
          providerSynced: true as const,
        } satisfies { ok: true } & ScheduledSeatsResult;
      }
      // Lustro `subscriptions.quantity` uzupełnia webhook operatora
      // (`customer.subscription.updated`, `webhookDispatch.server.ts`). Zapis
      // stąd szedł klientem użytkownika, który nie ma UPDATE na
      // `subscriptions` - nigdy się nie wykonał, a błąd był połykany
      // (znalezisko kontraktu TS <-> SQL).
      providerSynced = true;
    }

    const source: SeatsSource = org.provider_subscription_id ? "subscription" : "manual";
    const { data: result, error } = await supabase.rpc("org_set_seats_limit", {
      p_org: data.org_id,
      p_limit: data.seats,
      p_source: source,
    });
    if (error) {
      return { ok: false as const, error: error.message.slice(0, 160) };
    }

    // Karencja i powiadomienia: osoby ponad limit dostają mail z datą końca
    // dostępu, zanim faktycznie go stracą.
    const { notifySeatAccessChanges } = await import("@/lib/organizations/teamSeats.server");
    await notifySeatAccessChanges({ orgId: data.org_id, reconcile: result }).catch(() => undefined);

    const summary = readReconcile(result);
    return {
      ok: true as const,
      effect: "applied" as const,
      ...summary,
      source,
      providerSynced,
    } satisfies { ok: true } & SeatsLimitResult;
  });

/**
 * Spięcie organizacji z płatną subskrypcją zespołową (albo rozpięcie).
 * Po spięciu limit miejsc pochodzi z liczby opłaconych miejsc, a każde
 * zdarzenie operatora aktualizuje go automatycznie.
 */
export const linkTeamSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => linkSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) {
      return { ok: false as const, error: "orgs: not allowed" };
    }

    if (!data.subscription_id) {
      const { error } = await supabase
        .from("member_organizations")
        .update({ provider_subscription_id: null, seats_source: "manual" })
        .eq("id", data.org_id);
      if (error) return { ok: false as const, error: error.message.slice(0, 160) };
      return { ok: true as const, linked: false, seatsLimit: null };
    }

    const { data: sub } = await supabase
      .from("subscriptions")
      .select("quantity, price_id")
      .eq("provider_subscription_id", data.subscription_id)
      .maybeSingle();
    if (!sub) {
      return { ok: false as const, error: "orgs: subscription not found" };
    }

    const { error } = await supabase
      .from("member_organizations")
      .update({
        provider_subscription_id: data.subscription_id,
        seats_source: "subscription",
      })
      .eq("id", data.org_id);
    if (error) return { ok: false as const, error: error.message.slice(0, 160) };

    const { data: result, error: rpcError } = await supabase.rpc("org_set_seats_limit", {
      p_org: data.org_id,
      p_limit: Math.max(MIN_TEAM_SEATS, Math.min(MAX_TEAM_SEATS, sub.quantity ?? 1)),
      p_source: "subscription",
    });
    if (rpcError) return { ok: false as const, error: rpcError.message.slice(0, 160) };

    return { ok: true as const, linked: true, ...readReconcile(result) };
  });

/**
 * Ręczne przeliczenie miejsc względem limitu - awaryjne domknięcie, gdy dane
 * rozjechały się po imporcie albo ręcznej korekcie w bazie.
 */
export const reconcileTeamSeats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ org_id: z.guid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: org } = await supabase
      .from("member_organizations")
      .select("seats_limit")
      .eq("id", data.org_id)
      .maybeSingle();
    if (!org) return { ok: false as const, error: "orgs: not allowed" };

    const { data: result, error } = await supabase.rpc("org_set_seats_limit", {
      p_org: data.org_id,
      p_limit: org.seats_limit,
      p_source: undefined,
    });
    if (error) return { ok: false as const, error: error.message.slice(0, 160) };
    return { ok: true as const, ...readReconcile(result) };
  });

/**
 * Długość okresu karencji organizacji (0-90 dni). 0 = utrata dostępu od razu
 * po zmniejszeniu limitu. Zmiana od razu przelicza miejsca i wysyła
 * powiadomienia do osób, których dotyczy.
 */
export const setTeamSeatGraceDays = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        org_id: z.guid(),
        days: z.number().int().min(MIN_GRACE_DAYS).max(MAX_GRACE_DAYS),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: result, error } = await context.supabase.rpc("org_set_seats_grace_days", {
      p_org: data.org_id,
      p_days: data.days,
    });
    if (error) return { ok: false as const, error: error.message.slice(0, 160) };

    const { notifySeatAccessChanges } = await import("@/lib/organizations/teamSeats.server");
    await notifySeatAccessChanges({ orgId: data.org_id, reconcile: result }).catch(() => undefined);

    return { ok: true as const, graceDays: data.days, ...readReconcile(result) };
  });

/**
 * Awaryjne domknięcie karencji z panelu: gasi dostęp tam, gdzie termin minął,
 * i wysyła mail końcowy. Normalnie robi to zaplecze cyklicznie.
 */
export const runSeatGraceExpiry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) return { ok: false as const, error: "orgs: not allowed" };

    // ZAKRES = NAJEMCA WOŁAJĄCEGO. `has_role` potwierdza rolę tylko w jego
    // obszarze roboczym, a wygaszanie biegnie spod service_role - bez tego
    // administrator jednego najemcy gasiłby miejsca i wysyłał maile w cudzych
    // organizacjach. Przebieg globalny zostaje wyłącznie w cronie.
    const { assertCallerTenantMatchesHost } = await import("@/lib/server/callerTenant.server");
    const tenantId = await assertCallerTenantMatchesHost(context.supabase, context.userId);

    const { expireSeatGrace } = await import("@/lib/organizations/teamSeats.server");
    return { ok: true as const, ...(await expireSeatGrace(tenantId)) };
  });

/**
 * Progi przypomnień w trakcie karencji dla organizacji (np. 14/7/3/1).
 * Pusta lista = brak przypomnień, zostaje tylko mail o końcu dostępu.
 * Autorytet ma baza (`org_set_seats_grace_reminder_days`), więc RPC wołamy
 * klientem użytkownika.
 */
export const setTeamSeatGraceReminderDays = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        org_id: z.guid(),
        days: z
          .array(z.number().int().min(MIN_REMINDER_DAY).max(MAX_REMINDER_DAY))
          .max(MAX_REMINDER_SLOTS),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const days = normalizeReminderDays(data.days);
    const { error } = await context.supabase.rpc("org_set_seats_grace_reminder_days", {
      p_org: data.org_id,
      p_days: days,
    });
    if (error) return { ok: false as const, error: error.message.slice(0, 160) };
    return { ok: true as const, days };
  });

/**
 * Ręczne wysłanie przypomnień o kończącej się karencji. Bez podanych progów
 * używamy konfiguracji każdej organizacji. Normalnie robi to cykliczne
 * zaplecze - tu jako akcja awaryjna.
 */
export const runSeatGraceReminders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        days: z
          .array(z.number().int().min(MIN_REMINDER_DAY).max(MAX_REMINDER_DAY))
          .max(MAX_REMINDER_SLOTS)
          .optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) return { ok: false as const, error: "orgs: not allowed" };

    // Zakres = najemca wołającego (jak w `runSeatGraceExpiry`): przypomnienia
    // idą wyłącznie do miejsc w jego organizacjach.
    const { assertCallerTenantMatchesHost } = await import("@/lib/server/callerTenant.server");
    const tenantId = await assertCallerTenantMatchesHost(context.supabase, context.userId);

    const { sendSeatGraceReminders } = await import("@/lib/organizations/teamSeats.server");
    const result = await sendSeatGraceReminders(data.days ?? null, tenantId);
    return { ok: true as const, ...result };
  });
