// Wszystkie zamówienia płatnicze tenanta dla panelu admina - logika odczytu.
//
// Świadomie przez `context.supabase` (RLS admina), nie przez rolę serwisową:
// panel nie może zobaczyć więcej, niż baza przyzna zalogowanemu adminowi.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tables } from "@/integrations/supabase/types";

export type PaymentOrderStatusFilter =
  "all" | "pending" | "processing" | "paid" | "failed" | "refunded" | "canceled";

/**
 * Środowisko operatora, do którego zawężamy listę. Kolumna `payment_orders
 * .environment` jest NOT NULL i trzyma OBA środowiska w jednej tabeli, więc bez
 * tego filtra panel sklejał zakupy piaskownicowe z prawdziwymi: liczniki
 * podsumowania sumowały jedne i drugie, a `limit` (panel prosi o 200) był
 * nakładany PRZED jakimkolwiek zawężeniem, więc seria zamówień testowych
 * potrafiła wypchnąć prawdziwe zamówienie klienta poza okno.
 *
 * `undefined` znaczy „nie zawężaj" - zostaje dla wywołań, które świadomie chcą
 * obrazu obu środowisk. Panel administratora podaje środowisko ZAWSZE.
 */
export type PaymentOrderEnvironmentFilter = "sandbox" | "live";

export interface PaymentOrderRow {
  id: string;
  createdAt: string;
  paidAt: string | null;
  status: string;
  kind: string;
  provider: string;
  environment: string | null;
  /** Brak = sesja u operatora nigdy nie została powiązana z zamówieniem. */
  sessionId: string | null;
  amountCents: number;
  /** Zwrócona część - przy zwrocie częściowym status zostaje `paid`. */
  refundedCents: number;
  currency: string;
  planId: string | null;
  /**
   * Nazwa planu w OBU językach - warstwa danych nie zna języka interfejsu
   * administratora, a panel jest dwujęzyczny. Wybór robi UI regułą `planName`
   * z `lib/billing/types`, tą samą, którą wybiera nazwy planów dla klienta.
   */
  planNamePl: string | null;
  planNameEn: string | null;
  buyerId: string | null;
  buyerEmail: string | null;
}

/** Liczniki z CAŁEJ tabeli po filtrze, nie z wczytanej strony. */
export interface PaymentOrdersSummary {
  /** Zamówienia pasujące do filtra - podstawa stronicowania. */
  total: number;
  /**
   * Zamówienia „wiszące": pending/processing bez identyfikatora sesji. Liczone
   * w całym środowisku niezależnie od filtra statusu - to alarm o przerwanej
   * kasie, nie opis bieżącej listy.
   */
  stuck: number;
}

/**
 * Wiersz zamówienia - kolumny WYPROWADZONE z wygenerowanych typów, nie
 * przepisane ręcznie.
 *
 * Ręczna kopia rozjechała się z bazą w dwie strony naraz:
 *  - `provider` i `environment` deklarowała jako `| null` przy kolumnach NOT NULL,
 *    więc kod nosił martwe gałęzie „a jeśli null";
 *  - `status` i `kind` jako `string`, choć w bazie są ENUMAMI - porównanie
 *    z literałem, którego w enumie nie ma (`"canceled"` vs `"cancelled"`),
 *    kompilowało się i po cichu nie trafiało nigdy.
 * `as unknown as OrderRecord[]` kasowało obie różnice. Przy 760 migracjach
 * forward-only to jest jedyna rzecz, która stoi między zmianą kolumny
 * a cichym `undefined` w rozliczeniach.
 */
type OrderRecord = Pick<
  Tables<"payment_orders">,
  | "id"
  | "created_at"
  | "paid_at"
  | "status"
  | "kind"
  | "provider"
  | "environment"
  | "provider_session_id"
  | "amount_cents"
  | "refunded_amount_cents"
  | "currency"
  | "plan_id"
  | "user_id"
  | "receipt_email"
>;

/** Nazwy planu do kolumny „pozycja" - też wyprowadzone z typów generowanych. */
type PlanNameRecord = Pick<Tables<"access_plans">, "id" | "name_pl" | "name_en">;

const SELECT =
  "id, created_at, paid_at, status, kind, provider, environment, provider_session_id, amount_cents, refunded_amount_cents, currency, plan_id, user_id, receipt_email";

export async function loadPaymentOrders(
  supabase: SupabaseClient,
  options: {
    status: PaymentOrderStatusFilter;
    limit: number;
    offset?: number;
    environment?: PaymentOrderEnvironmentFilter;
  },
): Promise<{ rows: PaymentOrderRow[]; summary: PaymentOrdersSummary }> {
  const offset = options.offset ?? 0;
  let query = supabase
    .from("payment_orders")
    .select(SELECT, { count: "exact" })
    .order("created_at", { ascending: false })
    // Klucz rozstrzyga remisy daty - bez niego strony gubią i powtarzają wiersze.
    .order("id")
    .range(offset, offset + options.limit - 1);
  if (options.status !== "all") query = query.eq("status", options.status);
  // Zawężenie po środowisku idzie DO BAZY, a nie do pamięci: strona musi
  // powstać z wierszy już odsianych, inaczej zapełniają ją zamówienia
  // z piaskownicy, zanim ktokolwiek je odfiltruje.
  if (options.environment) query = query.eq("environment", options.environment);

  let stuckQuery = supabase
    .from("payment_orders")
    .select("id", { count: "exact", head: true })
    .in("status", ["pending", "processing"])
    .is("provider_session_id", null);
  if (options.environment) stuckQuery = stuckQuery.eq("environment", options.environment);

  const [{ data, error, count }, stuck] = await Promise.all([query, stuckQuery]);
  if (error) throw error;
  if (stuck.error) throw stuck.error;
  const records = data as OrderRecord[];

  const planIds = [...new Set(records.map((r) => r.plan_id).filter((v): v is string => !!v))];
  const planNames = new Map<string, { pl: string; en: string }>();
  if (planIds.length > 0) {
    // Kolumny WYPROWADZONE z wygenerowanych typów, dokładnie jak `OrderRecord`
    // wyżej. Poprzednia wersja pytała o kolumnę `name`, której w `access_plans`
    // NIE MA (są `name_pl` i `name_en`), a błąd zapytania był odrzucany bez
    // sprawdzenia - mapa zostawała pusta i nazwa planu NIGDY nie docierała do
    // panelu. `Pick<Tables<...>>` zamienia taki rozjazd w błąd kompilacji.
    const { data: plans, error: plansError } = await supabase
      .from("access_plans")
      .select("id, name_pl, name_en")
      .in("id", planIds);
    // Błąd odczytu planów NIE może cicho zniknąć: zamówienia i tak pokażemy,
    // ale operator musi wiedzieć, że kolumna „pozycja" jest niekompletna.
    if (plansError) throw plansError;
    for (const plan of plans as PlanNameRecord[]) {
      planNames.set(plan.id, { pl: plan.name_pl, en: plan.name_en });
    }
  }

  const rows: PaymentOrderRow[] = records.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    paidAt: r.paid_at,
    status: r.status,
    kind: r.kind,
    provider: r.provider,
    environment: r.environment,
    sessionId: r.provider_session_id,
    amountCents: r.amount_cents,
    refundedCents: r.refunded_amount_cents,
    currency: r.currency,
    planId: r.plan_id,
    planNamePl: r.plan_id ? (planNames.get(r.plan_id)?.pl ?? null) : null,
    planNameEn: r.plan_id ? (planNames.get(r.plan_id)?.en ?? null) : null,
    buyerId: r.user_id,
    buyerEmail: r.receipt_email,
  }));

  return {
    rows,
    summary: { total: count ?? offset + rows.length, stuck: stuck.count ?? 0 },
  };
}
