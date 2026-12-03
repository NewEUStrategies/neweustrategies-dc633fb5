-- migrations-mirror: supabase/migrations/20261202070000_record_post_view_published_only.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Odsłony tylko dla publicznie widocznych wpisów (skan bezpieczeństwa 2026-12-01).
--
-- `record_post_view` (SECURITY DEFINER, EXECUTE dla PUBLIC) zapisywała odsłonę
-- dla dowolnego identyfikatora wpisu - także szkicu, wpisu usuniętego albo
-- należącego do innego najemcy. Anonim znający identyfikator mógł więc nabijać
-- licznik treści, której nie widzi.
-- Warunek jest zgodny z polityką "Public reads published posts": wpis musi być
-- opublikowany, nieusunięty i należeć do najemcy bieżącego publicznego hosta.
-- Sygnatura, uprawnienia i okno 5 minut bez zmian. Idempotentne.
CREATE OR REPLACE FUNCTION public.record_post_view(_post_id uuid, _viewer_hash text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid;
  v_recent boolean;
BEGIN
  IF _post_id IS NULL OR _viewer_hash IS NULL OR length(_viewer_hash) < 8 THEN
    RETURN;
  END IF;

  SELECT tenant_id INTO v_tenant
    FROM public.posts
   WHERE id = _post_id
     AND status = 'published'
     AND deleted_at IS NULL
     AND tenant_id = public.public_tenant_id();
  IF v_tenant IS NULL THEN RETURN; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.post_views
     WHERE post_id = _post_id
       AND viewer_hash = _viewer_hash
       AND viewed_at > now() - interval '5 minutes'
  ) INTO v_recent;

  IF v_recent THEN RETURN; END IF;

  INSERT INTO public.post_views (post_id, tenant_id, viewer_hash, user_id)
  VALUES (_post_id, v_tenant, _viewer_hash, auth.uid());
END;
$function$;

-- Uprawnienia jawnie, w stanie dotychczasowym: licznik wołają goście i zalogowani.
REVOKE ALL ON FUNCTION public.record_post_view(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_post_view(uuid, text) TO anon, authenticated, service_role;
