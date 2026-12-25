// Cienka obudowa server fn rejestru monetyzacji. Logika w `ledger.server.ts`.
// Bramka: zalogowany (middleware) + rola `admin` (`assertAdmin`) - rejestr
// niesie kwoty i adresy darczyńców, więc sam `authenticated` nie wystarcza.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MonetizationLedgerPage } from "@/lib/admin/monetization/ledger.server";
import { MONETIZATION_SECTIONS } from "@/lib/admin/monetization/model";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";

const ledgerSchema = z.object({
  environment: z.enum(["all", "live", "sandbox"]).default("live"),
  section: z.enum(MONETIZATION_SECTIONS).default("donations"),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(200).default(50),
});

export const listMonetizationLedger = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => ledgerSchema.parse(input))
  .handler(async ({ data, context }): Promise<MonetizationLedgerPage> => {
    const { assertAdmin } = await import("@/lib/billing/diagnostics.server");
    // Bramka sprawdza rolę i zgodność hosta z obszarem administratora; zakres
    // danych wyznacza potem baza z TEJ SAMEJ sesji (`context.supabase`).
    await assertAdmin(context.supabase, context.userId);
    const { loadMonetizationLedger } = await import("@/lib/admin/monetization/ledger.server");
    return loadMonetizationLedger({
      client: context.supabase as unknown as RpcCallable,
      ...data,
    });
  });
