// Zmiana adresu programu, odcinka i programu podcastu oraz Web Story.
//
// PO CO OSOBNA FUNKCJA. Te cztery panele zapisują wiersz wprost z przeglądarki,
// więc zmiana slugu opublikowanej treści nie zostawiała żadnego 301 - link
// z wyszukiwarki, newslettera albo czytnika RSS oddawał 404. Reguła
// przekierowania musi znać STARY adres, a tego nie wolno brać z przeglądarki
// (pozwoliłby przekierować dowolną ścieżkę). Dlatego serwer sam czyta stary
// slug, zmienia go SESJĄ UŻYTKOWNIKA (te same polityki RLS co reszta zapisu)
// i dopiero po potwierdzonym wierszu dopisuje regułę.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireStaff } from "@/integrations/supabase/require-staff";
import type { Database } from "@/integrations/supabase/types";
import { recordAudit } from "../server/audit.server";
import { rateLimit } from "../server/rate-limit.server";
import { captureAutoRedirect } from "./autoRedirect.server";
import { SLUG_RENAME_KINDS, type SlugRenameKind } from "./slugRename";

const RenameInput = z.object({
  kind: z.enum(SLUG_RENAME_KINDS),
  id: z.guid(),
  slug: z
    .string()
    .min(1)
    .max(1000)
    .regex(/^[a-z0-9_-]+$/),
});

/** Prefiks adresu publicznego i lista, na której treść stoi. */
const PUBLIC_BASE: Record<SlugRenameKind, { prefix: string; index: string }> = {
  program: { prefix: "/programs", index: "/programs" },
  podcast: { prefix: "/podcast", index: "/podcasts" },
  podcast_show: { prefix: "/podcasts", index: "/podcasts" },
  web_story: { prefix: "/web-stories", index: "/web-stories" },
};

interface SlugRow {
  readonly slug: string;
  readonly status: string;
}

type Db = SupabaseClient<Database>;

// Nazwy tabel stoją dosłownie w każdej gałęzi: bramka kontraktu TS-SQL czyta
// literały, a cztery kształty wiersza nie mieszają się w jednej unii.
async function readRow(db: Db, kind: SlugRenameKind, id: string, tenantId: string) {
  switch (kind) {
    case "program":
      return db
        .from("programs")
        .select("slug, status")
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .maybeSingle();
    case "podcast":
      return db
        .from("podcasts")
        .select("slug, status")
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .maybeSingle();
    case "podcast_show":
      return db
        .from("podcast_shows")
        .select("slug, status")
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .maybeSingle();
    case "web_story":
      return db
        .from("web_stories")
        .select("slug, status")
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .maybeSingle();
  }
}

async function writeSlug(db: Db, kind: SlugRenameKind, id: string, tenantId: string, slug: string) {
  switch (kind) {
    case "program":
      return db
        .from("programs")
        .update({ slug })
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .select("id");
    case "podcast":
      return db
        .from("podcasts")
        .update({ slug })
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .select("id");
    case "podcast_show":
      return db
        .from("podcast_shows")
        .update({ slug })
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .select("id");
    case "web_story":
      return db
        .from("web_stories")
        .update({ slug })
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .select("id");
  }
}

export const renameContentSlug = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => RenameInput.parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!(await rateLimit({ scope: "content.slug", subjectId: userId, max: 60 }))) {
      throw new Error("Rate limit exceeded - please slow down");
    }
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("tenant_id")
      .eq("id", userId)
      .maybeSingle();
    if (profileError || !profile?.tenant_id) throw new Error("No tenant for current user");
    const tenantId = profile.tenant_id;

    const { data: before, error: readError } = await readRow(
      supabase,
      data.kind,
      data.id,
      tenantId,
    );
    if (readError) throw new Error(readError.message);
    if (!before) throw new Error("Content not found or access denied");
    const previous: SlugRow = before;
    if (previous.slug === data.slug) return { slug: data.slug, changed: false as const };

    const { data: updated, error } = await writeSlug(
      supabase,
      data.kind,
      data.id,
      tenantId,
      data.slug,
    );
    if (error) throw new Error(error.message);
    if (!updated?.length) {
      throw new Error("Save rejected - you do not have permission to edit this item");
    }

    // Szkic nigdy nie był publiczny, więc nie ma starego linku do uratowania.
    if (previous.status === "published") {
      const { prefix, index } = PUBLIC_BASE[data.kind];
      const oldPath = `${prefix}/${previous.slug}`;
      const newPath = `${prefix}/${data.slug}`;
      await captureAutoRedirect({
        tenantId,
        userId,
        oldPath,
        newPath,
        // Kanał RSS programu i podcastu oraz wersja AMP stoją POD adresem
        // treści - subskrybent starego kanału też musi trafić na nowy.
        wildcard: true,
      });
      await recordAudit(supabase, {
        tenantId,
        action: "redirect.create",
        entityType: data.kind,
        entityId: data.id,
        metadata: { source_path: oldPath, target_path: newPath },
        documentPaths: [oldPath, newPath, index],
      });
    }
    return { slug: data.slug, changed: true as const };
  });
