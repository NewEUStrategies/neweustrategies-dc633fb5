// Odczyt nadań warstwy poza planem - JEDNO `queryOptions` dla listy w sekcji
// Nadania i licznika „Aktywne nadania" w nagłówku panelu Członkostwa.
//
// Osobny, mały moduł (a nie eksport z organizmu `GrantsSection`): dzięki temu
// organizm eksportuje wyłącznie komponent (szybkie odświeżanie w trybie
// deweloperskim), a lekki `membershipQueries.ts`, który importuje też chunk
// Cennika, nie wciąga warstwy nadań i katalogu członków.
//
// STANY LICZY BAZA (`admin_membership_grants_page`), tymi samymi warunkami co
// bramka warstwy: nadanie wygasłe albo zaplanowane nie jest aktywne. Dawna
// lista ucinała historię do 500 wierszy, a licznik brał wszystko, co niecofnięte.
import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { AdminGrantRow } from "@/lib/admin/membership-admin";
import type { GrantStatus } from "@/lib/admin/monetization/model";
import { billingKeys } from "@/lib/billing/keys";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";

export const GRANTS_PAGE_SIZE = 50;

export interface MembershipGrantPageRow extends AdminGrantRow {
  status: GrantStatus;
}

export interface MembershipGrantsPage {
  /** Z całej tabeli najemcy, nie z wczytanej strony. */
  counts: Record<GrantStatus, number>;
  total: number;
  rows: MembershipGrantPageRow[];
}

/** Jedna strona nadań w jednym stanie, od najnowszych. */
export function adminMembershipGrantsQueryOptions(
  status: GrantStatus,
  page = 1,
  pageSize: number = GRANTS_PAGE_SIZE,
) {
  return queryOptions({
    queryKey: [...billingKeys.admin.membershipGrants(), status, page, pageSize],
    queryFn: async (): Promise<MembershipGrantsPage> => {
      const { data, error } = await (supabase as unknown as RpcCallable).rpc(
        "admin_membership_grants_page",
        { p_status: status, p_limit: pageSize, p_offset: (page - 1) * pageSize },
      );
      if (error) throw error;
      if (!data) throw new Error("Empty membership grants response");
      return data as MembershipGrantsPage;
    },
  });
}
