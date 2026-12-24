// Cienki wrapper serwerowy (patrz tss-serverfn-split: żadnych pomocników obok
// deklaracji) nad odczytem zamówień biletowych dla panelu admina.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireStepUp } from "@/integrations/supabase/require-staff";
import {
  loadTicketOrderHistory,
  loadTicketOrders,
  type TicketOrderHistoryEntry,
  type TicketOrderRow,
} from "@/lib/billing/ticketOrders.server";

export const listTicketOrders = createServerFn({ method: "GET" })
  .middleware([requireStepUp])
  .validator((input: unknown) =>
    z
      .object({
        environment: z.enum(["live", "sandbox"]).optional(),
        limit: z.number().int().min(1).max(500).optional(),
        offset: z.number().int().min(0).optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<TicketOrderRow[]> =>
    loadTicketOrders(context.supabase, {
      environment: data.environment ?? "live",
      limit: data.limit ?? 50,
      offset: data.offset ?? 0,
    }),
  );

export const getTicketOrderHistory = createServerFn({ method: "GET" })
  .middleware([requireStepUp])
  .validator((input: unknown) => z.object({ orderId: z.guid() }).parse(input))
  .handler(async ({ data, context }): Promise<TicketOrderHistoryEntry[]> =>
    loadTicketOrderHistory(context.supabase, data.orderId),
  );
