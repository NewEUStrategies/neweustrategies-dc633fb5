// Czytanie treści przez serwer i mapa linków dla redakcji.
//
// Tabele mapy zapisuje klucz serwisowy (treść wpisów jest dla klientów
// odcięta), dlatego zakres ustala PROFIL wołającego, nigdy ładunek.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireStaff } from "@/integrations/supabase/require-staff";

/** Porcja i czas jednego wywołania; ekran woła, dopóki kolejka się nie skończy. */
const SCAN_BATCH = 15;
const SCAN_BUDGET_MS = 8_000;

async function callerScope(userId: string) {
  const [{ supabaseAdmin }, { resolveUserTenantId }] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("@/lib/server/userTenant.server"),
  ]);
  return { admin: supabaseAdmin, tenantId: await resolveUserTenantId(supabaseAdmin, userId) };
}

export const scanContentNow = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .handler(async ({ context }) => {
    const { admin, tenantId } = await callerScope(context.userId);
    const { runContentScan } = await import("@/lib/server/contentScan.server");
    return runContentScan(admin, {
      tenantId,
      limit: SCAN_BATCH,
      deadlineAt: Date.now() + SCAN_BUDGET_MS,
    });
  });

export const getLinkReport = createServerFn({ method: "GET" })
  .middleware([requireStaff])
  .handler(async ({ context }) => {
    const { admin, tenantId } = await callerScope(context.userId);
    const { readLinkReport } = await import("@/lib/server/linkReport.server");
    return readLinkReport(admin, tenantId);
  });

const EntityLinksInput = z.object({
  kind: z.enum(["post", "page"]),
  id: z.guid(),
  /** Bieżąca ścieżka treści - punkt odniesienia dla linków względnych. */
  path: z.string().max(600),
  lang: z.enum(["pl", "en"]),
  hrefs: z.array(z.string().max(2_000)).max(2_000),
  texts: z.array(z.string().max(100_000)).max(10_000),
});

export const getContentLinks = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((input: unknown) => EntityLinksInput.parse(input))
  .handler(async ({ data, context }) => {
    const { admin, tenantId } = await callerScope(context.userId);
    const { readContentLinks } = await import("@/lib/server/linkReport.server");
    const { kind, id, ...text } = data;
    return readContentLinks(admin, tenantId, { key: `${kind}/${id}`, ...text });
  });
