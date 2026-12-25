// Lista kont dla /admin/users: strona wierszy, liczniki i plany z bazy
// (`admin_users_directory`, migracja 20261225101000). Szukanie, filtry
// i liczniki obejmują CAŁEGO najemcę, a nie wczytany wycinek.
//
// OKNO WDROŻENIA. Migracja wchodzi osobno od kodu. Dopóki bazy nie zna funkcji
// (`isMigrationPending`), ten sam wynik liczy `buildUsersDirectory` z pełnej
// listy kont - wolniej, ale z tą samą semantyką. Każdy inny błąd jest błędem.
import { keepPreviousData, queryOptions, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { billingKeys } from "@/lib/billing/keys";
import { isMigrationPending } from "@/lib/supabase/migrationPending";
import { readAllAdminUsers } from "./allUsers";
import type { AdminRole } from "./users-query";

/** Od najwyższych uprawnień - w tej kolejności idą też grupy i sortowanie roli. */
export const ROLE_ORDER = ["super_admin", "admin", "editor", "author", "user"] as const;
export const SUB_STATUSES = ["active", "pending", "refunded", "canceled"] as const;
export type SubStatus = (typeof SUB_STATUSES)[number];
export type DirectoryGroupBy = "none" | "role" | "sub_plan" | "sub_status";
export type DirectorySort = "display_name" | "email" | "role" | "created_at";
/** Klucz grupy i filtra osób bez roli, bez planu albo bez subskrypcji. */
export const DIRECTORY_NONE = "none";

export interface UsersDirectoryParams {
  search: string;
  /** `null` = bez filtra, `"none"` = osoby bez tej cechy. */
  role: AdminRole | "none" | null;
  /** Identyfikator planu, nie nazwa: dwa plany mogą nazywać się tak samo. */
  plan: string | null;
  subStatus: SubStatus | "none" | null;
  groupBy: DirectoryGroupBy;
  sort: DirectorySort;
  descending: boolean;
  page: number;
  pageSize: number;
}

const planSchema = z.object({
  id: z.string(),
  name_pl: z.string().nullable(),
  name_en: z.string().nullable(),
});
const directorySchema = z.object({
  total: z.number(),
  all_total: z.number(),
  groups: z.array(z.object({ key: z.string(), count: z.number() })),
  plans: z.array(planSchema),
  rows: z.array(
    z.object({
      id: z.string(),
      display_name: z.string().nullable(),
      email: z.string().nullable(),
      avatar_url: z.string().nullable(),
      slug: z.string().nullable(),
      created_at: z.string(),
      roles: z.array(z.enum(ROLE_ORDER)),
      group_key: z.string(),
      subscription: z
        .object({
          plan_id: z.string(),
          name_pl: z.string().nullable(),
          name_en: z.string().nullable(),
          status: z.enum(SUB_STATUSES),
        })
        .nullable(),
    }),
  ),
});

export type DirectoryPlan = z.infer<typeof planSchema>;
export type UsersDirectory = z.infer<typeof directorySchema> & {
  /** Podział, którego dotyczą `group_key` i `groups` - nie bieżący wybór ekranu. */
  groupBy: DirectoryGroupBy;
  /** Ścieżka zastępcza bez odczytu subskrypcji: „-" znaczyłoby „nie ma żadnej". */
  subscriptionsFailed?: boolean;
};
export type DirectoryUser = UsersDirectory["rows"][number];

export function primaryRole(roles: readonly AdminRole[]): AdminRole {
  return ROLE_ORDER.find((role) => roles.includes(role)) ?? "user";
}

/** Wiersz `user_subscriptions` z osadzoną relacją do-jednego `access_plans`. */
export interface SubscriptionRow {
  user_id: string;
  plan_id: string;
  status: SubStatus;
  access_plans: { name_pl: string | null; name_en: string | null } | null;
}

type ListedUser = Omit<DirectoryUser, "group_key" | "subscription" | "roles"> & {
  roles: readonly AdminRole[] | null;
};

const STATUS_PRIORITY: readonly SubStatus[] = ["active", "pending", "canceled", "refunded"];

/**
 * To samo, co liczy `admin_users_directory`, z pełnych list. `subscriptions`
 * od najnowszej - przy równym stanie wygrywa pierwsza.
 */
export function buildUsersDirectory(
  users: readonly ListedUser[],
  subscriptions: readonly SubscriptionRow[],
  params: UsersDirectoryParams,
): UsersDirectory {
  const subs = new Map<string, NonNullable<DirectoryUser["subscription"]>>();
  for (const row of subscriptions) {
    const current = subs.get(row.user_id);
    const rank = STATUS_PRIORITY.indexOf(row.status);
    if (current && STATUS_PRIORITY.indexOf(current.status) <= rank) continue;
    subs.set(row.user_id, {
      plan_id: row.plan_id,
      name_pl: row.access_plans?.name_pl ?? null,
      name_en: row.access_plans?.name_en ?? null,
      status: row.status,
    });
  }
  const plans = Array.from(
    new Map(
      Array.from(subs.values(), ({ plan_id, name_pl, name_en }) => [
        plan_id,
        { id: plan_id, name_pl, name_en },
      ]),
    ).values(),
  ).sort((a, b) => (a.name_pl ?? "").localeCompare(b.name_pl ?? "", "pl"));

  const groupOrder: readonly string[] =
    params.groupBy === "role"
      ? ROLE_ORDER
      : params.groupBy === "sub_plan"
        ? [...plans.map((plan) => plan.id), DIRECTORY_NONE]
        : params.groupBy === "sub_status"
          ? [...SUB_STATUSES, DIRECTORY_NONE]
          : ["all"];
  const groupKeyOf = (roles: readonly AdminRole[], sub: DirectoryUser["subscription"]): string => {
    if (params.groupBy === "role") return primaryRole(roles);
    if (params.groupBy === "sub_plan") return sub?.plan_id ?? DIRECTORY_NONE;
    if (params.groupBy === "sub_status") return sub?.status ?? DIRECTORY_NONE;
    return "all";
  };

  const needle = params.search.trim().toLowerCase();
  const hits: DirectoryUser[] = [];
  for (const user of users) {
    const roles = [...(user.roles ?? [])];
    const subscription = subs.get(user.id) ?? null;
    if (needle) {
      const hay = `${user.display_name ?? ""} ${user.email ?? ""} ${user.slug ?? ""}`;
      if (!hay.toLowerCase().includes(needle)) continue;
    }
    if (params.role === "none" && roles.length > 0) continue;
    if (params.role !== null && params.role !== "none" && !roles.includes(params.role)) continue;
    if (params.plan !== null && (subscription?.plan_id ?? DIRECTORY_NONE) !== params.plan) continue;
    if (params.subStatus !== null && (subscription?.status ?? DIRECTORY_NONE) !== params.subStatus)
      continue;
    hits.push({
      id: user.id,
      display_name: user.display_name,
      email: user.email,
      avatar_url: user.avatar_url,
      slug: user.slug,
      created_at: user.created_at,
      roles,
      group_key: groupKeyOf(roles, subscription),
      subscription,
    });
  }

  const direction = params.descending ? -1 : 1;
  const compare = (a: DirectoryUser, b: DirectoryUser): number => {
    if (params.sort === "role") {
      return ROLE_ORDER.indexOf(primaryRole(a.roles)) - ROLE_ORDER.indexOf(primaryRole(b.roles));
    }
    if (params.sort === "created_at") return Date.parse(a.created_at) - Date.parse(b.created_at);
    const key = params.sort;
    return (a[key] ?? "").toLowerCase().localeCompare((b[key] ?? "").toLowerCase(), "pl");
  };
  hits.sort(
    (a, b) =>
      groupOrder.indexOf(a.group_key) - groupOrder.indexOf(b.group_key) ||
      direction * compare(a, b) ||
      (a.id < b.id ? -1 : 1),
  );

  const counts = new Map<string, number>();
  for (const hit of hits) counts.set(hit.group_key, (counts.get(hit.group_key) ?? 0) + 1);
  const from = (params.page - 1) * params.pageSize;
  return {
    total: hits.length,
    all_total: users.length,
    groupBy: params.groupBy,
    groups: Array.from(counts, ([key, count]) => ({ key, count })),
    plans,
    rows: hits.slice(from, from + params.pageSize),
  };
}

type UntypedRpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function readWithoutDirectory(
  tenantId: string,
  params: UsersDirectoryParams,
): Promise<UsersDirectory> {
  const users = await readAllAdminUsers(supabase);
  const { data, error } = await supabase
    .from("user_subscriptions")
    .select("user_id, plan_id, status, access_plans!inner(name_pl, name_en)")
    .eq("tenant_id", tenantId)
    .order("started_at", { ascending: false })
    // `access_plans!inner` jest relacją do-jednego, a wygenerowane typy tego
    // nie niosą - kształt deklarujemy raz.
    .returns<SubscriptionRow[]>();
  // Brak subskrypcji nie zabiera listy osób, ale ekran mówi, że ich nie zna.
  if (error) return { ...buildUsersDirectory(users, [], params), subscriptionsFailed: true };
  return buildUsersDirectory(users, data ?? [], params);
}

export async function fetchUsersDirectory(
  tenantId: string,
  params: UsersDirectoryParams,
): Promise<UsersDirectory> {
  // Funkcja jest nowsza niż wygenerowane typy Supabase.
  const { data, error } = await (supabase.rpc as unknown as UntypedRpc)("admin_users_directory", {
    p_search: params.search.trim() || null,
    p_role: params.role,
    p_plan: params.plan,
    p_sub_status: params.subStatus,
    p_group_by: params.groupBy,
    p_sort: params.sort,
    p_descending: params.descending,
    p_limit: params.pageSize,
    p_offset: (params.page - 1) * params.pageSize,
  });
  if (error) {
    if (isMigrationPending(error)) return readWithoutDirectory(tenantId, params);
    throw error;
  }
  return { ...directorySchema.parse(data), groupBy: params.groupBy };
}

/**
 * Klucz pod `allUserSubscriptions()`: wiersz niesie plan i stan subskrypcji,
 * więc zdarzenia rozliczeń (`eventInvalidationMap`) odświeżają listę na żywo.
 */
export const usersDirectoryQueryOptions = (tenantId: string, params: UsersDirectoryParams) =>
  queryOptions({
    queryKey: [...billingKeys.admin.allUserSubscriptions(), "directory", tenantId, params] as const,
    queryFn: () => fetchUsersDirectory(tenantId, params),
    // Zmiana strony albo filtra nie miga pustą tabelą.
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

/** Po zmianie roli, zaproszeniu, imporcie i usunięciu konta: obie listy kont. */
export function invalidateAdminUsers(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: ["admin", "all-users"] });
  void client.invalidateQueries({ queryKey: billingKeys.admin.allUserSubscriptions() });
}
