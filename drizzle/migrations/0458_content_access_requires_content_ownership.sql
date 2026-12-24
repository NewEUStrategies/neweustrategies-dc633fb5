-- migrations-mirror: supabase/migrations/20261224100400_content_access_requires_content_ownership.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Regułę dostępu (paywall) autor ustawia tylko własnemu wpisowi, a nikt nie ustawia jej
-- treści innego najemcy (przegląd ról 2026-12-24).
--
-- Defekt 1. "content_access staff manage" (20260601051732) była FOR ALL dla admin, editor
-- i author bez pytania, czyja jest treść. Autor zdejmował paywall z dowolnego wpisu, strony
-- i pliku w najemcy albo zamykał cudzą treść.
-- Defekt 2. Reguła jest jedna na treść (UNIQUE entity_type, entity_id), a has_content_access()
-- szuka jej po samym identyfikatorze. Warunek tenant_id = mój najemca dotyczył tylko WIERSZA
-- REGUŁY, więc redakcja najemcy B zakładała regułę opublikowanemu wpisowi najemcy A, zamykała
-- go czytelnikom i blokowała A założenie własnej reguły.
--
-- Naprawa. can_set_content_access(typ, id) rozstrzyga, komu wolno ustawić regułę treści:
--   * administrator i redaktor - każdej treści, która nie należy do innego najemcy (reguła po
--     skasowanej treści zostaje edytowalna, bo lista wyjątków licznika pozwala ją wyczyścić);
--   * autor - tylko wpisowi, który może edytować (can_edit_post: posts.author_id = auth.uid()),
--     nigdy stronie ani plikowi.
-- Odczyt redakcyjny w najemcy zostaje bez zmian w osobnej polityce SELECT.
--
-- Bezpieczne do ponownego wykonania: CREATE OR REPLACE i DROP POLICY IF EXISTS.

CREATE OR REPLACE FUNCTION public.can_set_content_access(
  _entity_type public.access_entity_type, _entity_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN public.is_admin_or_editor() THEN NOT EXISTS (
      SELECT 1 FROM public.posts p
       WHERE _entity_type = 'post' AND p.id = _entity_id
         AND p.tenant_id IS DISTINCT FROM public.current_tenant_id()
      UNION ALL
      SELECT 1 FROM public.pages g
       WHERE _entity_type = 'page' AND g.id = _entity_id
         AND g.tenant_id IS DISTINCT FROM public.current_tenant_id()
      UNION ALL
      SELECT 1 FROM public.media m
       WHERE _entity_type = 'media' AND m.id = _entity_id
         AND m.tenant_id IS DISTINCT FROM public.current_tenant_id()
    )
    ELSE _entity_type = 'post' AND public.can_edit_post(_entity_id)
  END
$$;

REVOKE ALL ON FUNCTION public.can_set_content_access(public.access_entity_type, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_set_content_access(public.access_entity_type, uuid)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.can_set_content_access(public.access_entity_type, uuid) IS
  'Czy zalogowany może ustawić regułę dostępu tej treści: admin i redaktor - treści spoza innych '
  'najemców, autor - tylko własnemu wpisowi (can_edit_post).';

DROP POLICY IF EXISTS "content_access staff manage" ON public.content_access;

DROP POLICY IF EXISTS "content_access staff read tenant" ON public.content_access;
CREATE POLICY "content_access staff read tenant"
  ON public.content_access FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (SELECT public.is_staff())
  );

DROP POLICY IF EXISTS "content_access content editor insert" ON public.content_access;
CREATE POLICY "content_access content editor insert"
  ON public.content_access FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_set_content_access(entity_type, entity_id)
  );

-- USING bez pytania o najemcę treści: redakcja musi móc cofnąć własną regułę, także błędną.
DROP POLICY IF EXISTS "content_access content editor update" ON public.content_access;
CREATE POLICY "content_access content editor update"
  ON public.content_access FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.is_admin_or_editor())
      OR public.can_set_content_access(entity_type, entity_id)
    )
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_set_content_access(entity_type, entity_id)
  );

DROP POLICY IF EXISTS "content_access content editor delete" ON public.content_access;
CREATE POLICY "content_access content editor delete"
  ON public.content_access FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.is_admin_or_editor())
      OR public.can_set_content_access(entity_type, entity_id)
    )
  );
