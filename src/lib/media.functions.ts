// Server functions for media management. All ops require auth (RLS as the user)
// and write an audit_log entry. Path prefix is enforced server-side - clients
// cannot lie about tenant_id.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireStaff } from "@/integrations/supabase/require-staff";
import { recordAudit } from "./server/audit.server";
import { rateLimit } from "./server/rate-limit.server";
import { resolveUserTenantId } from "./server/userTenant.server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  // image/svg+xml celowo NIE jest dozwolony: bucket `media` jest publiczny i
  // serwuje bajty bezposrednio, a SVG moze wykonac osadzony <script> (stored
  // XSS). Upload idzie browser->storage z pominieciem sanityzacji, wiec jedyna
  // pewna obrona jest zablokowanie typu przy rejestracji.
  "image/avif",
  // Animowany PNG (tła widgetów buildera).
  "image/apng",
  "application/pdf",
  // Audio (podcast episodes are uploaded through the media library).
  // Includes the alternative MIME spellings browsers actually emit for
  // wav/flac uploads (audio/x-wav, audio/wave).
  "audio/mpeg",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/flac",
  "audio/webm",
  "audio/ogg",
  // Wideo w tle sekcji/widgetów (ImageSlot buildera rejestruje uploady
  // w bibliotece; siatka mediów rozpoznaje mime video/*).
  "video/mp4",
  "video/webm",
]);
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB (images / PDF)
const MAX_AUDIO_BYTES = 300 * 1024 * 1024; // 300 MB (podcast episodes)
const MAX_VIDEO_BYTES = 200 * 1024 * 1024; // 200 MB (tła wideo)

/** Per-type size ceiling: audio/video files are far larger than images. */
function maxBytesFor(mime: string): number {
  if (mime.startsWith("audio/")) return MAX_AUDIO_BYTES;
  if (mime.startsWith("video/")) return MAX_VIDEO_BYTES;
  return MAX_BYTES;
}

const RegisterUploadSchema = z.object({
  storagePath: z.string().min(1).max(512),
  filename: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(127),
  // Hard ceiling here is the audio cap; the per-type check in the handler
  // enforces the stricter 10 MB limit for non-audio files.
  sizeBytes: z.number().int().min(0).max(MAX_AUDIO_BYTES),
  publicUrl: z.string().url().max(2048),
  altText: z.string().max(500).optional(),
});

/**
 * Registers a freshly-uploaded file in the `media` table.
 * The actual upload to storage is done by the browser (so we don't push
 * large bodies through the worker) - but ALL validation happens here:
 * tenant prefix, MIME allowlist, size cap, rate limit, audit.
 */
export const registerMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((input: unknown) => RegisterUploadSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Resolve tenant from profiles (authoritative; never trust client).
    const { data: profile, error: profileErr } = await supabase
      .from("profiles")
      .select("tenant_id")
      .eq("id", userId)
      .maybeSingle();
    if (profileErr || !profile?.tenant_id) throw new Error("No tenant for current user");
    const tenantId = profile.tenant_id;

    // Path must start with `<tenantId>/` (matches storage RLS).
    const firstSeg = data.storagePath.split("/")[0];
    if (!UUID_RE.test(firstSeg) || firstSeg.toLowerCase() !== tenantId.toLowerCase()) {
      throw new Error("Storage path tenant prefix mismatch");
    }
    if (data.storagePath.includes("..")) throw new Error("Invalid storage path");

    // MIME allowlist.
    if (!ALLOWED_MIME.has(data.mimeType)) {
      throw new Error(`Disallowed mime type: ${data.mimeType}`);
    }
    // Per-type size ceiling (Zod already capped at the audio max; enforce the
    // stricter image/PDF limit here).
    if (data.sizeBytes > maxBytesFor(data.mimeType)) {
      throw new Error(`File too large for ${data.mimeType}`);
    }

    // Rate limit: 60 uploads / minute / user.
    const ok = await rateLimit({ scope: "media.upload", subjectId: userId, max: 60 });
    if (!ok) throw new Error("Too many uploads, slow down");

    // Insert via authenticated client - RLS double-checks tenant scope.
    const { data: row, error } = await supabase
      .from("media")
      .insert({
        tenant_id: tenantId,
        uploader_id: userId,
        storage_path: data.storagePath,
        public_url: data.publicUrl,
        filename: data.filename,
        mime_type: data.mimeType,
        size_bytes: data.sizeBytes,
        alt_text: data.altText ?? null,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    await recordAudit(supabase, {
      tenantId,
      action: "media.upload",
      entityType: "media",
      entityId: row.id,
      metadata: { filename: data.filename, mime: data.mimeType, size: data.sizeBytes },
    });

    return { id: row.id };
  });

const DeleteSchema = z.object({ mediaId: z.guid() });

export const deleteMedia = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((input: unknown) => DeleteSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // GRANICA NAJEMCY PRZED KLIENTEM SERWISOWYM. Polityka publicznego odczytu
    // `media` pokazuje każdemu wiersze publicznego najemcy, więc sam odczyt
    // klientem użytkownika NIE dowodzi własności - a obiekt w storage kasuje
    // niżej `supabaseAdmin` z pominięciem RLS. Najemcę bierzemy z profilu
    // wołającego (nigdy z wejścia) i zawężamy nim odczyt oraz kasowanie.
    const tenantId = await requireTenantId(supabase, userId);

    // Read via user client - RLS makes sure the user is allowed to see this row.
    const { data: row, error } = await supabase
      .from("media")
      .select("id, tenant_id, storage_path")
      .eq("id", data.mediaId)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Media not found or access denied");
    if (!isTenantStoragePath(row.storage_path, tenantId)) {
      throw new Error("Media not found or access denied");
    }

    // NAJPIERW wiersz klientem użytkownika: polityka kasowania (admin, redaktor
    // albo wgrywający) rozstrzyga, czy wolno. Odczyt wyżej dowodzi tylko
    // widoczności - autor widzi całą bibliotekę, ale kasować może swoje pliki.
    const deleted = await deleteAuthorizedMediaRows(supabase, tenantId, [row]);
    if (!deleted.length) throw new Error("Media not found or access denied");
    await removeMediaObjects("delete", deleted);

    await recordAudit(supabase, {
      tenantId: row.tenant_id,
      action: "media.delete",
      entityType: "media",
      entityId: row.id,
      metadata: { storage_path: row.storage_path },
    });

    return { ok: true };
  });

// ---------- Media usage lookup ----------
// Finds posts/pages that reference a given media item (by id, public URL, or
// storage path). Scans cover_image_url, excerpts, content (HTML), builder_data,
// blocks_data and layout_overrides.
//
// The body columns (content_pl/en, builder_data, blocks_data) are REVOKED
// from the authenticated role (20260702200000 - the C1 hardening), so the
// scan runs via the service role, explicitly pinned to the caller's tenant
// resolved from profiles - same doctrine as posts-migrate. The media row
// lookups stay on the user client (RLS proves the caller may see them).
//
// Skan idzie w BAZIE (`media_usage_scan`, migracja 20261003090000): wcześniej
// handler ściągał do workera pełne treści WSZYSTKICH wpisów i stron tenanta,
// żeby zrobić `includes` w JavaScripcie - koszt liniowy z archiwum, płacony
// przy każdym otwarciu podglądu pliku. Teraz wraca wyłącznie lista trafień,
// przycięta do `MEDIA_USAGE_LIMIT`.
const UsageSchema = z.object({ mediaId: z.guid() });

/** Górna granica trafień zwracanych do podglądu pliku. */
export const MEDIA_USAGE_LIMIT = 200;
/** Górna granica duplikatów (ta sama nazwa pliku) dokładanych do igieł skanu. */
export const MEDIA_USAGE_SIBLINGS = 50;

/**
 * Stable, language-neutral usage areas. The UI translates them (PL/EN in
 * MediaPreviewDialog) - the server must not bake one language into data.
 */
export type MediaUsageArea =
  "cover" | "og" | "audio" | "logo" | "excerpt" | "content" | "builder" | "blocks" | "layout";

const USAGE_AREAS: ReadonlySet<string> = new Set<MediaUsageArea>([
  "cover",
  "og",
  "audio",
  "logo",
  "excerpt",
  "content",
  "builder",
  "blocks",
  "layout",
]);

function isUsageArea(value: string): value is MediaUsageArea {
  return USAGE_AREAS.has(value);
}

export type MediaUsageItem = {
  kind: "post" | "page";
  id: string;
  slug: string;
  title: string;
  where: MediaUsageArea[];
};

export const getMediaUsage = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((input: unknown) => UsageSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ items: MediaUsageItem[]; truncated: boolean }> => {
    const { supabase, userId } = context;
    // Fail-closed guard: a caller without a tenant must not run this scan
    // (resolveUserTenantId throws). The tenant id also scopes the service-role
    // scan below so this admin read can never surface another tenant's content.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const tenantId = await resolveUserTenantId(supabaseAdmin, userId);

    const { data: media, error: mErr } = await supabase
      .from("media")
      .select("id, public_url, storage_path, filename")
      .eq("id", data.mediaId)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (mErr) throw new Error(mErr.message);
    if (!media) throw new Error("Media not found or access denied");

    // Treat duplicates (same filename, re-uploaded/imported copies) as the same
    // logical asset - otherwise opening a duplicate would falsely show "0 uses".
    const tokens = new Set<string>();
    if (media.public_url) tokens.add(media.public_url);
    if (media.storage_path) tokens.add(media.storage_path);
    tokens.add(media.id);

    if (media.filename) {
      const { data: siblings } = await supabase
        .from("media")
        .select("id, public_url, storage_path")
        .eq("tenant_id", tenantId)
        .eq("filename", media.filename)
        .limit(MEDIA_USAGE_SIBLINGS);
      for (const s of siblings ?? []) {
        if (s.public_url) tokens.add(s.public_url);
        if (s.storage_path) tokens.add(s.storage_path);
        tokens.add(s.id);
      }
    }

    const needles = Array.from(tokens).filter((t) => t && t.length > 0);

    // Jeden wiersz ponad limit mówi, czy lista jest przycięta - bez osobnego
    // zapytania liczącego.
    const { data: rows, error: scanErr } = await supabaseAdmin.rpc("media_usage_scan", {
      _tenant_id: tenantId,
      _needles: needles,
      _limit: MEDIA_USAGE_LIMIT + 1,
    });
    if (scanErr) throw new Error(scanErr.message);

    const hits = rows ?? [];
    const items: MediaUsageItem[] = hits.slice(0, MEDIA_USAGE_LIMIT).map((row) => ({
      kind: row.kind === "page" ? "page" : "post",
      id: row.id,
      slug: row.slug,
      title: row.title,
      where: (row.areas ?? []).filter(isUsageArea),
    }));
    return { items, truncated: hits.length > MEDIA_USAGE_LIMIT };
  });

// ---- Regenerate thumbnails / pre-warm Supabase image transforms ----
import { buildTransformedImageUrl } from "@/lib/cropSizes";
import { brandedMediaUrl } from "@/lib/media/publicUrl";

/** Origin magazynu plików z env serwera (`SUPABASE_URL`) - `null`, gdy brak. */
function mediaStorageOrigin(): string | null {
  const raw = process.env["SUPABASE_URL"];
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** Publiczny adres obiektu bucketu `media` albo `null` dla ścieżki spoza najemcy. */
function storageObjectUrl(origin: string, path: string | null, tenantId: string): string | null {
  if (!isTenantStoragePath(path, tenantId) || path === null) return null;
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${origin}/storage/v1/object/public/media/${encoded}`;
}

/** Wariant musi trafić w transformację obrazu NASZEGO magazynu - nic poza nim. */
function isStorageRenderUrl(candidate: string, origin: string): boolean {
  try {
    const url = new URL(candidate);
    return (
      url.origin === origin && url.pathname.startsWith("/storage/v1/render/image/public/media/")
    );
  } catch {
    return false;
  }
}

export interface ThumbnailRegenResult {
  media: number;
  sizes: number;
  ok: number;
  failed: number;
  details: Array<{ url: string; size: string; ok: boolean; status?: number }>;
}

/**
 * Pre-warms Supabase Storage image transforms for every active custom
 * crop size against tenant media. Native `sharp` is not available in
 * Workers; instead we HEAD-fetch /render/image/public/... URLs so
 * Supabase materialises and caches each variant.
 */
export const regenerateThumbnails = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) =>
    z
      .object({
        limit: z.number().int().min(1).max(500).default(100),
      })
      .parse(i ?? {}),
  )
  .handler(async ({ data, context }): Promise<ThumbnailRegenResult> => {
    const { supabase, userId } = context;
    const { data: profile } = await supabase
      .from("profiles")
      .select("tenant_id")
      .eq("id", userId)
      .maybeSingle();
    const tenantId = profile?.tenant_id as string | undefined;
    if (!tenantId) throw new Error("No tenant");

    // CEL ŻĄDAŃ WYBIERA SERWER. `public_url` podaje przeglądarka przy rejestracji
    // uploadu, więc rozgrzewka po tym polu wychodziłaby HEAD-em pod dowolny
    // adres. Adres wariantu budujemy wyłącznie z origin magazynu (env serwera)
    // i ścieżki obiektu w katalogu najemcy; wszystko inne pomijamy.
    const storageOrigin = mediaStorageOrigin();
    if (storageOrigin === null) throw new Error("Storage origin not configured");

    const [{ data: media }, { data: sizes }] = await Promise.all([
      supabase
        .from("media")
        .select("storage_path")
        .eq("tenant_id", tenantId)
        .not("storage_path", "is", null)
        .limit(data.limit),
      supabase.from("custom_crop_sizes").select("name, width, height").eq("tenant_id", tenantId),
    ]);

    const mediaRows = (media ?? []) as Array<{ storage_path: string | null }>;
    const sizeRows = (sizes ?? []) as Array<{ name: string; width: number; height: number }>;

    const details: ThumbnailRegenResult["details"] = [];
    let ok = 0;
    let failed = 0;

    for (const m of mediaRows) {
      const src = storageObjectUrl(storageOrigin, m.storage_path, tenantId);
      if (src === null) continue;
      for (const s of sizeRows) {
        const url = buildTransformedImageUrl(src, { width: s.width, height: s.height });
        if (!isStorageRenderUrl(url, storageOrigin)) {
          failed++;
          details.push({ url, size: s.name, ok: false });
          continue;
        }
        try {
          const res = await fetch(url, { method: "HEAD" });
          const success = res.ok;
          if (success) ok++;
          else failed++;
          details.push({ url, size: s.name, ok: success, status: res.status });
        } catch {
          failed++;
          details.push({ url, size: s.name, ok: false });
        }
      }
    }

    return {
      media: mediaRows.length,
      sizes: sizeRows.length,
      ok,
      failed,
      details: details.slice(0, 200),
    };
  });

// ============================================================================
// Folder & file management (iOS Files-style):
// - virtual folders (media_folders)
// - rename/move files (updates media row only; storage_path stays stable)
// - bulk delete / move / duplicate (copy in storage)
// ============================================================================

// \x00-\x1f is intentional: rejects control characters in folder-name segments.
// eslint-disable-next-line no-control-regex
const FOLDER_PATH_RE = /^\/(?:[^/\\<>:"|?*\x00-\x1f]{1,64}\/)*$/u;

/**
 * Bramka ścieżki folderu. Eksportowana WYŁĄCZNIE po to, żeby dało się ją
 * przetestować tabelą granic - to ona decyduje, czy da się wyjść poza katalog
 * tenanta, więc dowód musi być tani i wyczerpujący, a nie przeciskany przez
 * osiem osobnych handlerów server fn.
 * @internal
 */
export function normalizeFolderPath(input: string): string {
  let p = (input || "/").trim();
  if (!p.startsWith("/")) p = "/" + p;
  if (!p.endsWith("/")) p = p + "/";
  p = p.replace(/\/+/g, "/");
  if (!FOLDER_PATH_RE.test(p)) throw new Error("Invalid folder path");
  if (p.includes("/../") || p.includes("/./")) throw new Error("Invalid folder path");
  return p;
}

// Escapuje znaki specjalne LIKE (\ % _) w literalnym prefiksie i dopina wildcard.
// Bez tego folder o nazwie zawierajacej % lub _ dopasowywalby szerszy zbior
// (LIKE-injection); przy deleteMediaFolder(recursive) groziloby to kasowaniem
// lub przenoszeniem cudzych mediow w obrebie tenanta. Domyslny escape LIKE w
// PostgreSQL to backslash, a PostgREST przekazuje wartosc jako parametr.
/** @internal - eksport wyłącznie na potrzeby testu escapowania LIKE. */
export function likePrefix(prefix: string): string {
  return prefix.replace(/[\\%_]/g, (ch) => `\\${ch}`) + "%";
}

/**
 * Czy ścieżka obiektu leży w katalogu najemcy (`<tenantId>/...`, bez `..`).
 * Ten sam prefiks egzekwuje rejestracja uploadu i polityka storage; tu chroni
 * operacje, które idą klientem serwisowym z pominięciem tej polityki.
 * @internal
 */
export function isTenantStoragePath(path: string | null | undefined, tenantId: string): boolean {
  if (typeof path !== "string" || path.length === 0 || path.includes("..")) return false;
  const [first] = path.split("/");
  return first.toLowerCase() === tenantId.toLowerCase() && path.length > first.length + 1;
}

async function requireTenantId(
  supabase: NonNullable<Parameters<typeof recordAudit>[0]>,
  userId: string,
): Promise<string> {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (error || !profile?.tenant_id) throw new Error("No tenant for current user");
  return profile.tenant_id as string;
}

type MediaObjectRef = { id: string; storage_path: string };

/**
 * Kasuje wiersze `media` klientem UŻYTKOWNIKA i zwraca te, które baza
 * faktycznie usunęła. To jedyny dowód uprawnienia do kasowania: sam odczyt
 * dowodzi widoczności, a autor widzi całą bibliotekę serwisu.
 */
async function deleteAuthorizedMediaRows(
  supabase: NonNullable<Parameters<typeof recordAudit>[0]>,
  tenantId: string,
  rows: ReadonlyArray<MediaObjectRef>,
): Promise<MediaObjectRef[]> {
  if (!rows.length) return [];
  const { data, error } = await supabase
    .from("media")
    .delete()
    .eq("tenant_id", tenantId)
    .in(
      "id",
      rows.map((r) => r.id),
    )
    .select("id");
  if (error) throw new Error(error.message);
  const gone = new Set((data ?? []).map((r: { id: string }) => r.id));
  // Ścieżka z odczytu sprzed kasowania (już sprawdzona), nie z odpowiedzi.
  return rows.filter((r) => gone.has(r.id));
}

/** Usuwa ze storage obiekty wierszy już skasowanych; porażka zostawia sierotę. */
async function removeMediaObjects(
  label: string,
  rows: ReadonlyArray<MediaObjectRef>,
): Promise<void> {
  if (!rows.length) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.storage
    .from("media")
    .remove(rows.map((r) => r.storage_path));
  if (error) console.warn(`[media.${label}] storage remove failed:`, error.message);
}

// ---------- Update media (rename / alt / move) ----------
const UpdateMediaSchema = z.object({
  mediaId: z.guid(),
  filename: z.string().min(1).max(255).optional(),
  altText: z.string().max(500).nullable().optional(),
  folderPath: z.string().min(1).max(512).optional(),
});

export const updateMediaMeta = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => UpdateMediaSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const patch: {
      filename?: string;
      alt_text?: string | null;
      folder_path?: string;
    } = {};
    if (data.filename !== undefined) {
      const clean = data.filename.replace(/[/\\]/g, "-").trim();
      if (!clean) throw new Error("Invalid filename");
      patch.filename = clean;
    }
    if (data.altText !== undefined) patch.alt_text = data.altText;
    if (data.folderPath !== undefined) patch.folder_path = normalizeFolderPath(data.folderPath);
    if (!Object.keys(patch).length) return { ok: true };

    const { data: row, error } = await supabase
      .from("media")
      .update(patch)
      .eq("id", data.mediaId)
      .select("id, tenant_id")
      .single();
    if (error) throw new Error(error.message);

    await recordAudit(supabase, {
      tenantId: row.tenant_id,
      action: "media.update",
      entityType: "media",
      entityId: row.id,
      metadata: patch,
    });
    return { ok: true };
  });

// ---------- Bulk move ----------
const BulkMoveSchema = z.object({
  mediaIds: z.array(z.guid()).min(1).max(500),
  folderPath: z.string().min(1).max(512),
});

export const bulkMoveMedia = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => BulkMoveSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const folder = normalizeFolderPath(data.folderPath);
    const { error, data: rows } = await supabase
      .from("media")
      .update({ folder_path: folder })
      .in("id", data.mediaIds)
      .select("id, tenant_id");
    if (error) throw new Error(error.message);
    if (rows?.length) {
      await recordAudit(supabase, {
        tenantId: rows[0].tenant_id,
        action: "media.bulk_move",
        entityType: "media",
        entityId: rows[0].id,
        metadata: { count: rows.length, folder },
      });
    }
    return { ok: true, moved: rows?.length ?? 0 };
  });

// ---------- Bulk delete ----------
const BulkDeleteSchema = z.object({ mediaIds: z.array(z.guid()).min(1).max(500) });

export const bulkDeleteMedia = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => BulkDeleteSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Ta sama granica najemcy co w `deleteMedia`: publiczny odczyt `media`
    // nie dowodzi własności, a storage kasuje klient serwisowy.
    const tenantId = await requireTenantId(supabase, userId);
    const { data: found, error } = await supabase
      .from("media")
      .select("id, tenant_id, storage_path")
      .in("id", data.mediaIds)
      .eq("tenant_id", tenantId);
    if (error) throw new Error(error.message);
    const rows = (found ?? []).filter(
      (r) => r.tenant_id === tenantId && isTenantStoragePath(r.storage_path, tenantId),
    );
    if (!rows.length) return { ok: true, deleted: 0 };
    // Wiersze kasuje klient użytkownika, więc o uprawnieniu decyduje polityka
    // bazy; ze storage znikają WYŁĄCZNIE pliki wierszy faktycznie skasowanych.
    const deleted = await deleteAuthorizedMediaRows(supabase, tenantId, rows);
    if (!deleted.length) return { ok: true, deleted: 0 };
    await removeMediaObjects("bulkDelete", deleted);
    await recordAudit(supabase, {
      tenantId,
      action: "media.bulk_delete",
      entityType: "media",
      entityId: deleted[0].id,
      metadata: { count: deleted.length },
    });
    return { ok: true, deleted: deleted.length };
  });

// ---------- Duplicate (copy-paste) ----------
const DuplicateSchema = z.object({
  mediaIds: z.array(z.guid()).min(1).max(100),
  folderPath: z.string().min(1).max(512),
});

export const duplicateMedia = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => DuplicateSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const folder = normalizeFolderPath(data.folderPath);
    const tenantId = await requireTenantId(supabase, userId);

    const { data: rows, error } = await supabase
      .from("media")
      .select("id, tenant_id, storage_path, filename, mime_type, size_bytes, alt_text")
      .in("id", data.mediaIds)
      .eq("tenant_id", tenantId);
    if (error) throw new Error(error.message);
    const out: Array<{ id: string }> = [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    for (const r of rows ?? []) {
      // Kopię wykonuje klient serwisowy, a `storage_path` wiersza da się
      // przepisać: źródło musi leżeć w katalogu najemcy wołającego, inaczej
      // cudzy plik trafiłby do publicznej biblioteki.
      if (r.tenant_id !== tenantId || !isTenantStoragePath(r.storage_path, tenantId)) continue;
      const ext = (r.storage_path.split(".").pop() ?? "bin")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      const newPath = `${tenantId}/${userId}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${ext}`;
      const { error: cpErr } = await supabaseAdmin.storage
        .from("media")
        .copy(r.storage_path, newPath);
      if (cpErr) {
        console.warn("[media.duplicate] copy failed:", cpErr.message);
        continue;
      }
      const { data: urlData } = supabaseAdmin.storage.from("media").getPublicUrl(newPath);
      const brandedUrl = brandedMediaUrl(urlData.publicUrl);
      const dot = r.filename.lastIndexOf(".");
      const base = dot > 0 ? r.filename.slice(0, dot) : r.filename;
      const suffix = dot > 0 ? r.filename.slice(dot) : "";
      const newName = `${base} - kopia${suffix}`;
      const { data: ins, error: iErr } = await supabase
        .from("media")
        .insert({
          tenant_id: tenantId,
          uploader_id: userId,
          storage_path: newPath,
          public_url: brandedUrl,
          filename: newName,
          mime_type: r.mime_type,
          size_bytes: r.size_bytes,
          alt_text: r.alt_text,
          folder_path: folder,
        })
        .select("id")
        .single();
      if (iErr) {
        console.warn("[media.duplicate] insert failed:", iErr.message);
        continue;
      }
      out.push({ id: ins.id });
    }
    await recordAudit(supabase, {
      tenantId,
      action: "media.duplicate",
      entityType: "media",
      entityId: out[0]?.id ?? "n/a",
      metadata: { count: out.length, folder },
    });
    return { ok: true, ids: out.map((o) => o.id) };
  });

// ---------- Folders ----------
const CreateFolderSchema = z.object({ path: z.string().min(1).max(512) });

export const createMediaFolder = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => CreateFolderSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const path = normalizeFolderPath(data.path);
    if (path === "/") throw new Error("Root folder always exists");
    const tenantId = await requireTenantId(supabase, userId);

    // Ensure parents exist (auto-create ancestor chain).
    const parts = path.slice(1, -1).split("/");
    const chain: string[] = [];
    let acc = "/";
    for (const p of parts) {
      acc = acc + p + "/";
      chain.push(acc);
    }
    const rows = chain.map((p) => ({ tenant_id: tenantId, path: p, created_by: userId }));
    const { error } = await supabase
      .from("media_folders")
      .upsert(rows, { onConflict: "tenant_id,path" });
    if (error) throw new Error(error.message);
    await recordAudit(supabase, {
      tenantId,
      action: "media.folder_create",
      entityType: "media_folder",
      entityId: path,
      metadata: { path },
    });
    return { ok: true, path };
  });

const RenameFolderSchema = z.object({
  oldPath: z.string().min(1).max(512),
  newPath: z.string().min(1).max(512),
});

export const renameMediaFolder = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => RenameFolderSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const oldP = normalizeFolderPath(data.oldPath);
    const newP = normalizeFolderPath(data.newPath);
    if (oldP === "/" || newP === "/") throw new Error("Cannot rename root");
    if (oldP === newP) return { ok: true };
    const tenantId = await requireTenantId(supabase, userId);

    // Update all folders whose path starts with oldP.
    const { data: folders, error: fErr } = await supabase
      .from("media_folders")
      .select("id, path")
      .eq("tenant_id", tenantId)
      .like("path", likePrefix(oldP));
    if (fErr) throw new Error(fErr.message);
    for (const f of folders ?? []) {
      const np = newP + f.path.slice(oldP.length);
      const { error: uErr } = await supabase
        .from("media_folders")
        .update({ path: np })
        .eq("id", f.id);
      if (uErr) throw new Error(uErr.message);
    }
    // Update media rows.
    const { data: items, error: mErr } = await supabase
      .from("media")
      .select("id, folder_path")
      .eq("tenant_id", tenantId)
      .like("folder_path", likePrefix(oldP));
    if (mErr) throw new Error(mErr.message);
    for (const it of items ?? []) {
      const np = newP + it.folder_path.slice(oldP.length);
      await supabase.from("media").update({ folder_path: np }).eq("id", it.id);
    }
    await recordAudit(supabase, {
      tenantId,
      action: "media.folder_rename",
      entityType: "media_folder",
      entityId: newP,
      metadata: { oldPath: oldP, newPath: newP },
    });
    return { ok: true };
  });

const DeleteFolderSchema = z.object({
  path: z.string().min(1).max(512),
  recursive: z.boolean().default(false),
});

export const deleteMediaFolder = createServerFn({ method: "POST" })
  .middleware([requireStaff])
  .validator((i: unknown) => DeleteFolderSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const path = normalizeFolderPath(data.path);
    if (path === "/") throw new Error("Cannot delete root");
    const tenantId = await requireTenantId(supabase, userId);

    const { count: fileCount } = await supabase
      .from("media")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .like("folder_path", likePrefix(path));
    if (!data.recursive && (fileCount ?? 0) > 0) {
      throw new Error("Folder is not empty");
    }
    if (data.recursive && (fileCount ?? 0) > 0) {
      const { data: rows } = await supabase
        .from("media")
        .select("id, storage_path")
        .eq("tenant_id", tenantId)
        .like("folder_path", likePrefix(path));
      const found = rows ?? [];
      // Wiersze kasuje klient użytkownika (polityka: admin, redaktor albo
      // wgrywający). Klient serwisowy omija politykę storage, a `storage_path`
      // mógł zostać przepisany: ze storage znikają WYŁĄCZNIE obiekty wierszy
      // faktycznie skasowanych i tylko z katalogu najemcy.
      const deleted = await deleteAuthorizedMediaRows(supabase, tenantId, found);
      await removeMediaObjects(
        "folderDelete",
        deleted.filter((r) => isTenantStoragePath(r.storage_path, tenantId)),
      );
      if (deleted.length < found.length) {
        throw new Error("Folder contains files you are not allowed to delete");
      }
    }
    const { error } = await supabase
      .from("media_folders")
      .delete()
      .eq("tenant_id", tenantId)
      .like("path", likePrefix(path));
    if (error) throw new Error(error.message);
    await recordAudit(supabase, {
      tenantId,
      action: "media.folder_delete",
      entityType: "media_folder",
      entityId: path,
      metadata: { path, recursive: data.recursive },
    });
    return { ok: true };
  });
