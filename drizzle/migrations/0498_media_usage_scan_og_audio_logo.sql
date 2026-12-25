-- migrations-mirror: supabase/migrations/20261225111100_media_usage_scan_og_audio_logo.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Skan użyć pliku widzi też obraz OG, nagrania audio i logo organizacji.
--
-- `media_usage_scan` sprawdzał okładkę, treść i drzewa bloków, ale nie kolumny
-- `seo_og_image_url`, `audio_url_pl/en` i `organization_logo_url`. Plik użyty
-- wyłącznie tam panel opisywał jako nieużywany, a jego usunięcie psuło wpis.
--
-- Sygnatura, granty i pozostałe obszary bez zmian. Kod sprzed tej zmiany
-- pomija nieznane obszary, więc pokaże wpis bez etykiety miejsca.

CREATE OR REPLACE FUNCTION public.media_usage_scan(
  _tenant_id uuid,
  _needles text[],
  _limit integer DEFAULT 200
)
RETURNS TABLE (kind text, id uuid, slug text, title text, areas text[])
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH needles AS (
    SELECT coalesce(array_agg(DISTINCT n), ARRAY[]::text[]) AS list
      FROM unnest(_needles) AS n
     WHERE n IS NOT NULL
       AND n <> ''
  ),
  hits AS (
    SELECT 'post'::text AS kind,
           p.id,
           p.slug,
           coalesce(nullif(p.title_pl, ''), nullif(p.title_en, ''), p.slug) AS title,
           array_remove(ARRAY[
             CASE WHEN public.media_text_contains_any(p.cover_image_url, nd.list) THEN 'cover' END,
             CASE WHEN public.media_text_contains_any(p.seo_og_image_url, nd.list) THEN 'og' END,
             CASE WHEN public.media_text_contains_any(p.audio_url_pl, nd.list)
                    OR public.media_text_contains_any(p.audio_url_en, nd.list) THEN 'audio' END,
             CASE WHEN public.media_text_contains_any(p.organization_logo_url, nd.list) THEN 'logo' END,
             CASE WHEN public.media_text_contains_any(p.excerpt_pl, nd.list)
                    OR public.media_text_contains_any(p.excerpt_en, nd.list) THEN 'excerpt' END,
             CASE WHEN public.media_text_contains_any(p.content_pl, nd.list)
                    OR public.media_text_contains_any(p.content_en, nd.list) THEN 'content' END,
             CASE WHEN public.media_text_contains_any(p.builder_data::text, nd.list) THEN 'builder' END,
             CASE WHEN public.media_text_contains_any(p.blocks_data::text, nd.list) THEN 'blocks' END,
             CASE WHEN public.media_text_contains_any(p.layout_overrides::text, nd.list) THEN 'layout' END
           ], NULL) AS areas
      FROM public.posts p
      CROSS JOIN needles nd
     WHERE p.tenant_id = _tenant_id
       AND p.deleted_at IS NULL
       AND cardinality(nd.list) > 0
    UNION ALL
    SELECT 'page'::text AS kind,
           g.id,
           g.slug,
           coalesce(nullif(g.title_pl, ''), nullif(g.title_en, ''), g.slug) AS title,
           array_remove(ARRAY[
             CASE WHEN public.media_text_contains_any(g.cover_image_url, nd.list) THEN 'cover' END,
             CASE WHEN public.media_text_contains_any(g.seo_og_image_url, nd.list) THEN 'og' END,
             CASE WHEN public.media_text_contains_any(g.excerpt_pl, nd.list)
                    OR public.media_text_contains_any(g.excerpt_en, nd.list) THEN 'excerpt' END,
             CASE WHEN public.media_text_contains_any(g.content_pl, nd.list)
                    OR public.media_text_contains_any(g.content_en, nd.list) THEN 'content' END,
             CASE WHEN public.media_text_contains_any(g.builder_data::text, nd.list) THEN 'builder' END,
             CASE WHEN public.media_text_contains_any(g.layout_overrides::text, nd.list) THEN 'layout' END
           ], NULL) AS areas
      FROM public.pages g
      CROSS JOIN needles nd
     WHERE g.tenant_id = _tenant_id
       AND g.deleted_at IS NULL
       AND cardinality(nd.list) > 0
  )
  SELECT h.kind, h.id, h.slug, h.title, h.areas
    FROM hits h
   WHERE cardinality(h.areas) > 0
   ORDER BY h.kind = 'page', h.title, h.id
   LIMIT greatest(1, least(coalesce(_limit, 200), 500))
$$;

REVOKE ALL ON FUNCTION public.media_usage_scan(uuid, text[], integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.media_usage_scan(uuid, text[], integer) TO service_role;

COMMENT ON FUNCTION public.media_usage_scan(uuid, text[], integer) IS
  'Posts/pages of _tenant_id whose cover, OG image, audio, organization logo, excerpt, body, builder/blocks tree or layout overrides contain any of _needles. service_role only; the caller pins _tenant_id from the profile.';
