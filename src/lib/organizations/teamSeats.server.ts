// Most między subskrypcją planu Zespół (rozliczaną ZA MIEJSCE) a organizacją
// członkowską. Wywoływane wyłącznie z zaufanego serwera (webhook operatora),
// dlatego korzysta z klienta serwisowego i funkcji definera
// `org_apply_subscription_seats`, która sama dopasowuje miejsca do limitu.
//
// Reguła: liczba opłaconych miejsc jest jedynym źródłem prawdy o limicie,
// a stan subskrypcji (aktywna / wstrzymana / anulowana) steruje tym, czy
// organizacja w ogóle nadaje uprawnienia.
import {
  accessActiveAt,
  isDelinquentSubscriptionStatus,
  isEntitledSubscriptionStatus,
  isNonPaymentCancellation,
  paymentGraceEnd,
} from "@/lib/billing/accessPeriod";
import { catalogEntryByPriceId } from "@/lib/billing/catalog";

export interface SeatsSyncResult {
  linked: boolean;
  orgId?: string;
  seatsLimit?: number;
  active?: number;
  suspended?: number;
}

function readSyncResult(value: unknown): SeatsSyncResult {
  if (!value || typeof value !== "object") return { linked: false };
  const row = value as Record<string, unknown>;
  if (row.linked !== true) return { linked: false };
  return {
    linked: true,
    orgId: typeof row.org_id === "string" ? row.org_id : undefined,
    seatsLimit: typeof row.seats_limit === "number" ? row.seats_limit : undefined,
    active: typeof row.active === "number" ? row.active : undefined,
    suspended: typeof row.suspended === "number" ? row.suspended : undefined,
  };
}

/** Czy dana cena to plan rozliczany za miejsce (Zespół). */
export function isPerSeatPrice(priceId: string | null | undefined): boolean {
  return catalogEntryByPriceId(priceId)?.perSeat === true;
}

/**
 * Liczba opłaconych miejsc -> limit organizacji + dopasowanie uprawnień.
 * Bezpieczne dla subskrypcji bez organizacji (zwraca `linked: false`).
 */
export async function applySubscriptionSeats(input: {
  subscriptionId: string;
  quantity: number;
  priceId: string | null;
}): Promise<SeatsSyncResult> {
  if (!isPerSeatPrice(input.priceId)) return { linked: false };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("org_apply_subscription_seats", {
    p_subscription_id: input.subscriptionId,
    p_quantity: Math.max(1, Math.min(500, Math.trunc(input.quantity || 1))),
  });
  if (error) {
    console.error("[orgs] seats sync failed", input.subscriptionId, error.message);
    return { linked: false };
  }
  const result = readSyncResult(data);
  // Zmniejszenie liczby opłaconych miejsc = ktoś wchodzi w karencję - musi
  // dostać maila z datą i informacją, co dalej.
  if (result.linked && result.orgId) {
    await notifySeatAccessChanges({ orgId: result.orgId, reconcile: data }).catch(() => undefined);
  }
  return result;
}

/**
 * Czy subskrypcja w danym stanie nadaje zespołowi uprawnienia - TA SAMA
 * reguła karencji co dla uprawnienia indywidualnego (`accessPeriod.ts`):
 * `active` / `trialing` zawsze; zaległość (`past_due` / `unpaid`) oraz
 * anulowanie ZA BRAK PŁATNOŚCI (`payment_failed` / `payment_disputed`, koniec
 * tego samego cyklu windykacji) - wyłącznie do końca karencji; reszta (pauza,
 * rezygnacja, `incomplete*`) - nie.
 *
 * Wcześniej zespół tracił dostęp w chwili pierwszej nieudanej próby, a osoba
 * z planem indywidualnym miała go do końca (nieopłaconego) okresu - jedna
 * płatność, dwie reguły (audyt SUB-03). To samo działo się na końcu
 * windykacji: `deleted(payment_failed)` w trakcie karencji zawieszał zespół
 * od razu, choć osoba indywidualna (i mail do właściciela) miała dostęp do
 * końca karencji. Stan karencji bez podanej daty zostaje zawieszony: brak
 * danych nie może otwierać dostępu.
 */
export function subscriptionGrantsTeamAccess(
  status: string,
  accessUntil: string | null | undefined,
  now: Date = new Date(),
  cancellationReason?: string | null,
): boolean {
  if (isEntitledSubscriptionStatus(status)) return true;
  const graceState =
    isDelinquentSubscriptionStatus(status) ||
    (status === "canceled" && isNonPaymentCancellation(cancellationReason));
  if (!graceState || !accessUntil) return false;
  return accessActiveAt(accessUntil, now);
}

/**
 * Stan subskrypcji -> stan organizacji. Wstrzymanie/anulowanie odbiera
 * uprawnienia CAŁEMU zespołowi (mo.status decyduje w current_membership_tier),
 * a wznowienie je przywraca - bez ruszania listy miejsc. Zaległość w karencji
 * zostawia zespół aktywny; po karencji gasi go webhook albo dobowy przebieg
 * `suspendTeamsPastPaymentGrace` (operator po ostatniej próbie potrafi już nie
 * wysłać żadnego zdarzenia).
 */
export async function applySubscriptionOrgState(input: {
  subscriptionId: string;
  status: string;
  priceId: string | null;
  /**
   * Koniec karencji przy zaległości albo anulowaniu za brak płatności
   * (`accessPeriodFromEvent().accessUntil`).
   */
  accessUntil?: string | null;
  /** `cancellation_details.reason` operatora - tylko przy `canceled`. */
  cancellationReason?: string | null;
}): Promise<{ changed: boolean }> {
  if (!isPerSeatPrice(input.priceId)) return { changed: false };
  const entitled = subscriptionGrantsTeamAccess(
    input.status,
    input.accessUntil,
    new Date(),
    input.cancellationReason,
  );

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("member_organizations")
    .update({ status: entitled ? "active" : "suspended", updated_at: new Date().toISOString() })
    .eq("provider_subscription_id", input.subscriptionId)
    .select("id");
  if (error) {
    console.error("[orgs] org state sync failed", input.subscriptionId, error.message);
    return { changed: false };
  }
  return { changed: (data ?? []).length > 0 };
}

/**
 * Dobowe domknięcie karencji płatności planu Zespół.
 *
 * Uprawnienie indywidualne gaśnie samo (data końca karencji w
 * `user_subscriptions.current_period_end`), a organizacja ma tylko
 * `status`. Operator po ostatniej nieudanej próbie potrafi zostawić
 * subskrypcję w `past_due` bez kolejnego zdarzenia (ustawienie „leave
 * past-due"), więc bez tego przebiegu zespół zachowywał dostęp po karencji
 * aż do następnego webhooka. To samo dotyczy anulowania za brak płatności:
 * webhook zostawia zespół aktywny do końca karencji, a po niej nie przyjdzie
 * już żadne zdarzenie. Wiersz `canceled` rozpoznajemy po kotwicy karencji
 * (`first_payment_failed_at`, zapisywanej także przy samym anulowaniu) -
 * rezygnacja klienta jej nie ma i zawiesza zespół od razu w webhooku, więc
 * przebieg jej nie dotyka. Bezpieczne przy wielokrotnym uruchomieniu:
 * zawiesza wyłącznie organizacje aktywne, a zapłata (`subscription.updated`
 * -> `active`) przywraca je tą samą ścieżką co zawsze. Nigdy nie rzuca.
 */
export async function suspendTeamsPastPaymentGrace(
  now: Date = new Date(),
): Promise<{ suspended: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: orgs, error: orgsError } = await supabaseAdmin
    .from("member_organizations")
    .select("id, provider_subscription_id")
    .eq("status", "active")
    .not("provider_subscription_id", "is", null);
  if (orgsError) {
    console.error("[orgs] payment grace sweep: orgs lookup failed", orgsError.message);
    return { suspended: 0 };
  }
  const linked = [
    ...new Set(
      (orgs ?? [])
        .map((org) => org.provider_subscription_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  ];
  if (linked.length === 0) return { suspended: 0 };

  const { data: subs, error: subsError } = await supabaseAdmin
    .from("subscriptions")
    .select(
      "provider_subscription_id, price_id, status, current_period_start, current_period_end, first_payment_failed_at",
    )
    .in("provider_subscription_id", linked)
    .in("status", ["past_due", "unpaid", "canceled"]);
  if (subsError) {
    console.error("[orgs] payment grace sweep: subscriptions lookup failed", subsError.message);
    return { suspended: 0 };
  }

  const expired = (subs ?? [])
    .filter((sub) => {
      if (!isPerSeatPrice(sub.price_id)) return false;
      // Anulowanie bez kotwicy karencji to rezygnacja (zespół zawieszony już
      // w webhooku) albo stan, którego nie umiemy przypisać - nie ruszamy.
      if (sub.status === "canceled" && !sub.first_payment_failed_at) return false;
      const graceEnd = paymentGraceEnd({
        firstPaymentFailedAt: sub.first_payment_failed_at,
        periodStart: sub.current_period_start,
        periodEnd: sub.current_period_end,
        now,
      });
      return !accessActiveAt(graceEnd, now);
    })
    .map((sub) => sub.provider_subscription_id);
  if (expired.length === 0) return { suspended: 0 };

  const { data: updated, error } = await supabaseAdmin
    .from("member_organizations")
    .update({ status: "suspended", updated_at: now.toISOString() })
    .in("provider_subscription_id", expired)
    .eq("status", "active")
    .select("id");
  if (error) {
    console.error("[orgs] payment grace sweep: suspend failed", error.message);
    return { suspended: 0 };
  }
  return { suspended: (updated ?? []).length };
}

// ---------------------------------------------------------------------------
// Karencja po zmniejszeniu liczby miejsc
//
// Zmniejszenie limitu nie odbiera dostępu natychmiast: baza przenosi miejsca
// ponad limit do stanu `grace` z datą końca, a dopiero po tym terminie gasi
// uprawnienia. Poniższe funkcje zamieniają wynik przeliczenia na powiadomienia
// e-mail - osoba dowiaduje się, do kiedy ma dostęp i co może zrobić dalej.
// Wysyłka jest fail-soft: błąd maila nigdy nie może wywrócić webhooka ani
// zapisu limitu.

export interface SeatNotice {
  seatId: string;
  email: string;
  graceUntil?: string | null;
}

/** Lista miejsc, które właśnie weszły w karencję (z wyniku RPC). */
export function readEnteredGrace(value: unknown): SeatNotice[] {
  return readNoticeList(value, "entered_grace");
}

/** Lista miejsc, które właśnie straciły dostęp (z wyniku RPC). */
export function readLostAccess(value: unknown): SeatNotice[] {
  return readNoticeList(value, "lost_access");
}

function readNoticeList(value: unknown, key: string): SeatNotice[] {
  if (!value || typeof value !== "object") return [];
  const raw = (value as Record<string, unknown>)[key];
  if (!Array.isArray(raw)) return [];
  const out: SeatNotice[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const email = typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
    const seatId = typeof row.seat_id === "string" ? row.seat_id : "";
    if (!email || !seatId) continue;
    out.push({
      seatId,
      email,
      graceUntil: typeof row.grace_until === "string" ? row.grace_until : null,
    });
  }
  return out;
}

/**
 * Język odbiorcy z zapisu do newslettera - domyślnie polski.
 *
 * Zapis jest unikalny na (tenant_id, lower(email)), więc ten sam adres może
 * mieć subskrypcję u kilku najemców. Klient serwisowy widzi je wszystkie: bez
 * zawężenia `maybeSingle()` dostawał kilka wierszy i po cichu wracał do
 * polskiego, a przy jednym wierszu - brał język z newslettera CUDZEJ
 * organizacji. Najemca miejsca rozstrzyga, który zapis jest właściwy.
 */
async function recipientLang(email: string, tenantId: string | null): Promise<"pl" | "en"> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let query = supabaseAdmin.from("newsletter_subscribers").select("language").eq("email", email);
  if (tenantId) query = query.eq("tenant_id", tenantId);
  const { data } = await query.maybeSingle();
  return data?.language === "en" ? "en" : "pl";
}

/**
 * Powiadomienia o skutkach zmiany limitu miejsc.
 * `entered_grace` -> mail z datą końca dostępu, `lost_access` -> mail o końcu.
 */
export async function notifySeatAccessChanges(input: {
  orgId: string;
  reconcile: unknown;
}): Promise<{ graceSent: number; endedSent: number }> {
  const entered = readEnteredGrace(input.reconcile);
  const lost = readLostAccess(input.reconcile);
  if (entered.length === 0 && lost.length === 0) return { graceSent: 0, endedSent: 0 };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Najemca z tego samego wiersza co nazwa - bez dodatkowego zapytania. Mail
  // idzie w imieniu ORGANIZACJI, więc to jej najemca wybiera treść redakcji,
  // listę wykluczeń i ślad w dzienniku. Bez niego `sendTxEmail` zgadywałby
  // najemcę z adresu, a ten dla zaproszonego bez konta albo z kontem u dwóch
  // najemców kończy się najemcą domyślnym - mail organizacji A z treścią
  // cudzej redakcji.
  const { data: org } = await supabaseAdmin
    .from("member_organizations")
    .select("name, tenant_id")
    .eq("id", input.orgId)
    .maybeSingle();
  const orgName = org?.name ?? null;
  const tenantId = org?.tenant_id ?? null;

  const { sendTxEmail, formatDate } = await import("@/lib/email/transactional.server");

  let graceSent = 0;
  let endedSent = 0;

  for (const seat of entered) {
    const lang = await recipientLang(seat.email, tenantId);
    const res = await sendTxEmail({
      type: "team_seat_grace",
      to: seat.email,
      tenantId,
      lang,
      subjectName: orgName,
      details: [
        ...(orgName
          ? [{ label: lang === "pl" ? "Organizacja" : "Organisation", value: orgName }]
          : []),
        ...(seat.graceUntil
          ? [
              {
                label: lang === "pl" ? "Dostęp do" : "Access until",
                value: formatDate(seat.graceUntil, lang),
              },
            ]
          : []),
      ],
      ctaPath: "/profile/subscription",
      bodyVars: {
        planName: orgName,
        accessUntil: seat.graceUntil ? formatDate(seat.graceUntil, lang) : null,
      },
      // Ten sam okres karencji = ten sam mail, nawet przy kilku przeliczeniach.
      idempotencyKey: `team-seat-grace:${seat.seatId}:${seat.graceUntil ?? "none"}`,
    });
    if (res.ok && !res.skipped) graceSent += 1;
  }

  for (const seat of lost) {
    const lang = await recipientLang(seat.email, tenantId);
    const res = await sendTxEmail({
      type: "team_seat_access_ended",
      to: seat.email,
      tenantId,
      lang,
      subjectName: orgName,
      details: orgName
        ? [{ label: lang === "pl" ? "Organizacja" : "Organisation", value: orgName }]
        : [],
      ctaPath: "/pricing",
      bodyVars: { planName: orgName },
      idempotencyKey: `team-seat-ended:${seat.seatId}:${new Date().toISOString().slice(0, 10)}`,
    });
    if (res.ok && !res.skipped) endedSent += 1;
  }

  return { graceSent, endedSent };
}

/**
 * Wygaszenie karencji, która minęła: odbiera dostęp i wysyła mail końcowy.
 * Wołane cyklicznie przez zaplecze - bezpieczne przy wielokrotnym uruchomieniu.
 */
/**
 * Wygaszenie karencji w JEDNYM najemcy - ścieżka ręczna z panelu. Te same
 * warunki i skutki co RPC `org_expire_seat_grace` (cron, wszyscy najemcy), ale
 * z filtrem `tenant_id`. Dwa zapisy zamiast jednego, bo `suspended_at` ma
 * zostać nietknięte tam, gdzie już jest; po pierwszym wiersze nie mają statusu
 * `grace`, więc drugi ich nie złapie ponownie.
 */
async function expireTenantSeatGrace(tenantId: string): Promise<unknown[] | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const nowIso = new Date().toISOString();
  const due = () =>
    supabaseAdmin
      .from("organization_seats")
      .update({ status: "suspended", suspended_reason: "seats_limit", grace_until: null })
      .eq("tenant_id", tenantId)
      .eq("status", "grace")
      .not("grace_until", "is", null)
      .lte("grace_until", nowIso);

  const kept = await due().not("suspended_at", "is", null).select("id, org_id, invited_email");
  const stamped = await supabaseAdmin
    .from("organization_seats")
    .update({
      status: "suspended",
      suspended_at: nowIso,
      suspended_reason: "seats_limit",
      grace_until: null,
    })
    .eq("tenant_id", tenantId)
    .eq("status", "grace")
    .not("grace_until", "is", null)
    .lte("grace_until", nowIso)
    .is("suspended_at", null)
    .select("id, org_id, invited_email");

  const error = kept.error ?? stamped.error;
  if (error) {
    console.error("[orgs] tenant grace expiry failed", error.message);
    // Częściowy wynik nadal zwracamy: te miejsca baza już wygasiła, więc ich
    // właściciele muszą dostać mail końcowy.
    if ((kept.data ?? []).length === 0 && (stamped.data ?? []).length === 0) return null;
  }
  return [...(kept.data ?? []), ...(stamped.data ?? [])].map((row) => ({
    seat_id: row.id,
    org_id: row.org_id,
    email: row.invited_email,
  }));
}

/**
 * Bez `tenantId` - przebieg crona po wszystkich najemcach. Z `tenantId` -
 * wyłącznie miejsca tego najemcy (akcja ręczna administratora).
 */
export async function expireSeatGrace(
  tenantId?: string,
): Promise<{ expired: number; notified: number }> {
  let rows: unknown[];
  if (tenantId !== undefined) {
    const scoped = await expireTenantSeatGrace(tenantId);
    if (scoped === null) return { expired: 0, notified: 0 };
    rows = scoped;
  } else {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("org_expire_seat_grace");
    if (error) {
      console.error("[orgs] grace expiry failed", error.message);
      return { expired: 0, notified: 0 };
    }
    rows =
      data && typeof data === "object" && Array.isArray((data as Record<string, unknown>).expired)
        ? ((data as Record<string, unknown>).expired as unknown[])
        : [];
  }

  // Grupujemy po organizacji, żeby nazwa firmy w mailu zgadzała się z miejscem.
  const byOrg = new Map<string, unknown[]>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const orgId = (row as Record<string, unknown>).org_id;
    if (typeof orgId !== "string") continue;
    const list = byOrg.get(orgId) ?? [];
    list.push(row);
    byOrg.set(orgId, list);
  }

  let notified = 0;
  for (const [orgId, list] of byOrg) {
    const res = await notifySeatAccessChanges({ orgId, reconcile: { lost_access: list } });
    notified += res.endedSent;
  }
  return { expired: rows.length, notified };
}

// ---------------------------------------------------------------------------
// Harmonogram przypomnień w trakcie karencji
//
// Poza mailem "wchodzisz w karencję" i mailem końcowym wysyłamy jeszcze
// przypomnienia na N dni przed utratą dostępu. Progi są konfigurowalne per
// organizacja (np. 14/7/3/1), a gdy nie ustawiono własnych - obowiązują
// domyślne 7 i 1. Uruchamiane raz na dobę z crona rozliczeniowego; idempotencja
// opiera się na kluczu (miejsce + termin karencji + próg), więc powtórne
// wywołania nie duplikują wysyłki.

export {
  DEFAULT_SEAT_GRACE_REMINDER_DAYS,
  normalizeReminderDays,
} from "@/lib/organizations/teamSeats";

import {
  DEFAULT_SEAT_GRACE_REMINDER_DAYS as DEFAULT_REMINDER_DAYS,
  MAX_REMINDER_DAY,
  effectiveReminderDays,
  normalizeReminderDays as normalizeDays,
} from "@/lib/organizations/teamSeats";

const DAY_MS = 86_400_000;

/** Ile pełnych dni zostało do terminu (zaokrąglone w górę, min. 0). */
function daysUntil(iso: string, now: number): number {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return -1;
  return Math.max(0, Math.ceil((ts - now) / DAY_MS));
}

export interface SeatGraceReminderResult {
  checked: number;
  sent: number;
  /** Progi użyte globalnie (override) lub domyślne, gdy liczą się per organizacja. */
  days: number[];
  /** Czy progi pochodziły z konfiguracji organizacji. */
  perOrg: boolean;
}

/**
 * Przypomnienia dla miejsc w karencji, którym zostało dokładnie N dni.
 * Bez `offsets` progi bierzemy z konfiguracji każdej organizacji
 * (`seats_grace_reminder_days`), z fallbackiem do wartości domyślnych.
 * Fail-soft: pojedynczy błąd wysyłki nie przerywa całej serii.
 */
export async function sendSeatGraceReminders(
  offsets?: readonly number[] | null,
  /** Akcja ręczna administratora: tylko miejsca tego najemcy. Cron nie podaje. */
  tenantId?: string,
): Promise<SeatGraceReminderResult> {
  const override = offsets && offsets.length > 0 ? normalizeDays(offsets) : null;
  const perOrg = override === null;
  const days = override ?? [...DEFAULT_REMINDER_DAYS];
  const empty = { checked: 0, sent: 0, days, perOrg };
  if (!perOrg && days.length === 0) return empty;

  const now = Date.now();
  const maxDay = perOrg ? MAX_REMINDER_DAY : days[0];
  const horizon = new Date(now + (maxDay + 1) * DAY_MS).toISOString();

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // `tenant_id` miejsca (NOT NULL, nadawany z organizacji) jedzie tym samym
  // zapytaniem - przypomnienie wybiera treść redakcji i listę wykluczeń
  // najemcy organizacji, nawet gdy odczyt nazw organizacji niżej się nie uda.
  let dueSeats = supabaseAdmin
    .from("organization_seats")
    .select("id, org_id, tenant_id, invited_email, grace_until")
    .eq("status", "grace")
    .not("grace_until", "is", null)
    .gt("grace_until", new Date(now).toISOString())
    .lte("grace_until", horizon);
  if (tenantId !== undefined) dueSeats = dueSeats.eq("tenant_id", tenantId);
  const { data, error } = await dueSeats;
  if (error) {
    console.error("[orgs] grace reminders query failed", error.message);
    return empty;
  }

  const rows = (data ?? []).filter((row) => typeof row.grace_until === "string");
  if (rows.length === 0) return empty;

  // Nazwa i progi organizacji jednym zapytaniem - mail musi pokazywać właściwą
  // firmę, a harmonogram respektować jej ustawienia.
  const orgIds = [...new Set(rows.map((row) => row.org_id))];
  const { data: orgs } = await supabaseAdmin
    .from("member_organizations")
    .select("id, name, seats_grace_reminder_days")
    .in("id", orgIds);
  const orgNames = new Map<string, string>();
  const orgDays = new Map<string, number[]>();
  for (const org of orgs ?? []) {
    if (org.name) orgNames.set(org.id, org.name);
    orgDays.set(org.id, effectiveReminderDays(org.seats_grace_reminder_days));
  }

  const { sendTxEmail, formatDate } = await import("@/lib/email/transactional.server");

  let sent = 0;
  for (const row of rows) {
    const graceUntil = row.grace_until as string;
    const left = daysUntil(graceUntil, now);
    const rowDays = override ?? orgDays.get(row.org_id) ?? [...DEFAULT_REMINDER_DAYS];
    if (!rowDays.includes(left)) continue;

    const email = (row.invited_email ?? "").trim().toLowerCase();
    if (!email) continue;
    const orgName = orgNames.get(row.org_id) ?? null;

    const tenantId = row.tenant_id ?? null;
    const lang = await recipientLang(email, tenantId);
    const until = formatDate(graceUntil, lang);

    const res = await sendTxEmail({
      type: "team_seat_grace_reminder",
      to: email,
      tenantId,
      lang,
      subjectName: orgName,
      details: [
        ...(orgName
          ? [{ label: lang === "pl" ? "Organizacja" : "Organisation", value: orgName }]
          : []),
        { label: lang === "pl" ? "Dostęp do" : "Access until", value: until },
        {
          label: lang === "pl" ? "Pozostało" : "Time left",
          value:
            lang === "pl"
              ? `${left} ${left === 1 ? "dzień" : "dni"}`
              : `${left} day${left === 1 ? "" : "s"}`,
        },
      ],
      ctaPath: "/profile/subscription",
      bodyVars: { planName: orgName, orgName, accessUntil: until, daysLeft: left },
      idempotencyKey: `team-seat-grace-reminder:${row.id}:${graceUntil}:${left}`,
    }).catch((err: unknown) => {
      console.error("[orgs] grace reminder send failed", row.id, err);
      return { ok: false as const, skipped: false };
    });
    if (res.ok && !res.skipped) sent += 1;
  }

  return { checked: rows.length, sent, days, perOrg };
}
