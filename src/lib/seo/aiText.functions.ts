// Podpowiedzi AI dla redaktora: tytuł i opis SEO, zdanie do poprawki, tekst
// alternatywny obrazu. Funkcja NICZEGO nie zapisuje - zwraca propozycje, a do
// treści trafia tylko ta, którą redaktor sam wybierze.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireStaff } from "@/integrations/supabase/require-staff";
import { rateLimit } from "@/lib/server/rate-limit.server";
import { resolveUserTenantId } from "@/lib/server/userTenant.server";
import { REWRITE_CHECKS } from "./contentAnalysis/norms";
import { SEO_ENTITY_TYPES } from "./entitySeo";

/** Tyle znaków tekstu wysyła klient; dłuższy skraca przed wysyłką. */
export const AI_TEXT_MAX_CHARS = 24_000;
export const AI_FRAGMENT_MAX_CHARS = 4_000;

// `@__PURE__`: schemat czyta tylko serwer, więc przeglądarka go nie dostaje.
const Lang = /* @__PURE__ */ (() => z.enum(["pl", "en"]))();

export const AiTextRequestSchema = /* @__PURE__ */ (() =>
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.enum(["title", "description"]),
      lang: Lang,
      title: z.string().max(500),
      /** Brak = serwer czyta zapisaną treść wpisu albo strony (edycja zbiorcza). */
      text: z.string().max(AI_TEXT_MAX_CHARS).optional(),
      /** Zapisana treść: z jej celów serwer bierze frazę główną. */
      entity: z
        .object({ kind: z.enum(["post", "page", ...SEO_ENTITY_TYPES]), id: z.guid() })
        .optional(),
    }),
    z.object({
      kind: z.literal("rewrite"),
      lang: Lang,
      title: z.string().max(500),
      check: z.enum(REWRITE_CHECKS),
      fragment: z.string().min(1).max(AI_FRAGMENT_MAX_CHARS),
      /** Tekst wokół fragmentu, żeby model nie musiał zgadywać, o czym mowa. */
      context: z.string().max(AI_FRAGMENT_MAX_CHARS),
    }),
    z.object({ kind: z.literal("alt"), lang: Lang, src: z.string().min(1).max(2_000) }),
  ]))();
export type AiTextRequest = z.infer<typeof AiTextRequestSchema>;
export type AiSnippetRequest = Extract<AiTextRequest, { kind: "title" | "description" }>;

/**
 * `unavailable` - brak klucza bramki; `busy` - za dużo próśb naraz; `empty` -
 * nie ma z czego pisać albo model nie podał nic użytecznego; `foreign` - obraz
 * spoza biblioteki mediów; `format` - obraz, którego model nie przeczyta.
 */
export type AiTextFailure = "unavailable" | "busy" | "empty" | "foreign" | "format" | "failed";
export type AiTextResult = { ok: true; options: string[] } | { ok: false; reason: AiTextFailure };

/** Techniczny bezpiecznik kosztu i pętli, nie limit redaktora. */
const REQUESTS_PER_MINUTE = 30;

export const suggestText = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((input: unknown) => AiTextRequestSchema.parse(input))
  .handler(async ({ data, context }): Promise<AiTextResult> => {
    const { supabase, userId } = context;
    if (!(await rateLimit({ scope: "seo.ai", subjectId: userId, max: REQUESTS_PER_MINUTE }))) {
      return { ok: false, reason: "busy" };
    }
    const tenantId = await resolveUserTenantId(supabase, userId);
    const [{ supabaseAdmin }, { answerAiText }] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("@/lib/seo/aiText.server"),
    ]);
    return answerAiText(supabaseAdmin, tenantId, data);
  });
