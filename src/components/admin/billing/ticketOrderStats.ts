// Statystyka zamówień biletowych z CAŁEJ tabeli środowiska
// (`admin_ticket_order_stats`) - liczona z wczytanej strony kłamała, gdy
// zamówień było więcej niż mieściła lista.
import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";
import type { StripeEnv } from "@/lib/stripe";

export interface TicketOrderStats {
  total: number;
  paid: number;
  pending: number;
  /** Bilety z zamówień opłaconych. */
  tickets: number;
  /** Kwoty po zwrotach, od największej; każda waluta osobno. */
  revenue: { currency: string; net_minor: number; refunds_minor: number }[];
}

export function ticketOrderStatsQueryOptions(environment: StripeEnv) {
  return queryOptions({
    queryKey: ["admin", "ticket-orders", "stats", environment],
    queryFn: async (): Promise<TicketOrderStats> => {
      const { data, error } = await (supabase as unknown as RpcCallable).rpc(
        "admin_ticket_order_stats",
        { p_environment: environment },
      );
      if (error) throw error;
      if (!data) throw new Error("Empty ticket order stats response");
      return data as TicketOrderStats;
    },
    staleTime: 30_000,
  });
}
