-- migrations-mirror: supabase/migrations/20261225100300_post_relations_require_post_ownership.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Autor zmienia powiązania i relację na żywo tylko WŁASNEGO wpisu (przegląd ról 2026-12-24).
--
-- Defekt. Sam wpis autor zmienia tylko wtedy, gdy jest jego autorem (polityka UPDATE na
-- posts, "Authors update tenant posts"), ale tabele zależne sprawdzały samą rolę. Autor
-- przez REST podmieniał współautorów, kategorie, tagi, programy, regiony i cykl cudzego
-- wpisu, dopisywał mu publiczną historię zmian oraz dopisywał, zmieniał i kasował wpisy
-- cudzej relacji na żywo na stronie publicznej.
--
-- Naprawa. can_edit_post(post_id) powtarza warunek polityki UPDATE na posts: najemca
-- z sesji oraz admin, redaktor albo autor będący posts.author_id. Tę samą regułę stosuje
-- serwer: updatePost i setPostAuthors zapisują najpierw posts, więc o prawie rozstrzyga
-- właśnie tamta polityka. Współautor z post_authors nie dostaje prawa edycji ani tam, ani tu.
--
-- Polityki "... staff manage" były FOR ALL, więc dawały redakcji także ODCZYT
-- powiązań szkiców. Odczyt zostaje w osobnej polityce, bez zmiany zasięgu; zapis jest
-- rozbity na polecenia, żeby can_edit_post() nie liczyło się przy każdym SELECT.
-- post_categories, post_tags, post_programs i post_regions nie mają grantu UPDATE.
--
-- Bezpieczne do ponownego wykonania: CREATE OR REPLACE i DROP POLICY IF EXISTS.

CREATE OR REPLACE FUNCTION public.can_edit_post(_post_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.posts p
     WHERE p.id = _post_id
       AND p.tenant_id = public.current_tenant_id()
       AND (
         public.has_role(auth.uid(), 'admin'::public.app_role)
         OR public.has_role(auth.uid(), 'editor'::public.app_role)
         OR (public.has_role(auth.uid(), 'author'::public.app_role) AND p.author_id = auth.uid())
       )
  )
$$;

REVOKE ALL ON FUNCTION public.can_edit_post(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_post(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.can_edit_post(uuid) IS
  'Czy zalogowany może edytować wpis - lustro polityki UPDATE "Authors update tenant posts" na posts '
  '(najemca z sesji; admin, redaktor albo autor = posts.author_id). Zmieniając jedno, zmień drugie.';

-- ── post_authors ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "post_authors staff manage tenant" ON public.post_authors;

DROP POLICY IF EXISTS "post_authors staff read tenant" ON public.post_authors;
CREATE POLICY "post_authors staff read tenant"
  ON public.post_authors FOR SELECT TO authenticated
  USING (
    (SELECT public.is_staff())
    AND EXISTS (
      SELECT 1 FROM public.posts p
       WHERE p.id = post_authors.post_id
         AND p.tenant_id = (SELECT public.current_tenant_id())
    )
  );

DROP POLICY IF EXISTS "post_authors post editor insert" ON public.post_authors;
CREATE POLICY "post_authors post editor insert"
  ON public.post_authors FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_post(post_id));

DROP POLICY IF EXISTS "post_authors post editor update" ON public.post_authors;
CREATE POLICY "post_authors post editor update"
  ON public.post_authors FOR UPDATE TO authenticated
  USING (public.can_edit_post(post_id))
  WITH CHECK (public.can_edit_post(post_id));

DROP POLICY IF EXISTS "post_authors post editor delete" ON public.post_authors;
CREATE POLICY "post_authors post editor delete"
  ON public.post_authors FOR DELETE TO authenticated
  USING (public.can_edit_post(post_id));

-- ── post_categories ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "post_categories staff manage tenant" ON public.post_categories;

DROP POLICY IF EXISTS "post_categories staff read tenant" ON public.post_categories;
CREATE POLICY "post_categories staff read tenant"
  ON public.post_categories FOR SELECT TO authenticated
  USING (
    (SELECT public.is_staff())
    AND EXISTS (
      SELECT 1 FROM public.posts p
       WHERE p.id = post_categories.post_id
         AND p.tenant_id = (SELECT public.current_tenant_id())
    )
  );

DROP POLICY IF EXISTS "post_categories post editor insert" ON public.post_categories;
CREATE POLICY "post_categories post editor insert"
  ON public.post_categories FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_post(post_id));

DROP POLICY IF EXISTS "post_categories post editor delete" ON public.post_categories;
CREATE POLICY "post_categories post editor delete"
  ON public.post_categories FOR DELETE TO authenticated
  USING (public.can_edit_post(post_id));

-- ── post_tags ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "post_tags staff manage tenant" ON public.post_tags;

DROP POLICY IF EXISTS "post_tags staff read tenant" ON public.post_tags;
CREATE POLICY "post_tags staff read tenant"
  ON public.post_tags FOR SELECT TO authenticated
  USING (
    (SELECT public.is_staff())
    AND EXISTS (
      SELECT 1 FROM public.posts p
       WHERE p.id = post_tags.post_id
         AND p.tenant_id = (SELECT public.current_tenant_id())
    )
  );

DROP POLICY IF EXISTS "post_tags post editor insert" ON public.post_tags;
CREATE POLICY "post_tags post editor insert"
  ON public.post_tags FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_post(post_id));

DROP POLICY IF EXISTS "post_tags post editor delete" ON public.post_tags;
CREATE POLICY "post_tags post editor delete"
  ON public.post_tags FOR DELETE TO authenticated
  USING (public.can_edit_post(post_id));

-- ── post_programs ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "post_programs staff manage tenant" ON public.post_programs;

DROP POLICY IF EXISTS "post_programs staff read tenant" ON public.post_programs;
CREATE POLICY "post_programs staff read tenant"
  ON public.post_programs FOR SELECT TO authenticated
  USING (
    (SELECT public.is_staff())
    AND EXISTS (
      SELECT 1 FROM public.posts p
       WHERE p.id = post_programs.post_id
         AND p.tenant_id = (SELECT public.current_tenant_id())
    )
  );

DROP POLICY IF EXISTS "post_programs post editor insert" ON public.post_programs;
CREATE POLICY "post_programs post editor insert"
  ON public.post_programs FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_post(post_id));

DROP POLICY IF EXISTS "post_programs post editor delete" ON public.post_programs;
CREATE POLICY "post_programs post editor delete"
  ON public.post_programs FOR DELETE TO authenticated
  USING (public.can_edit_post(post_id));

-- ── post_regions ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "post_regions staff manage tenant" ON public.post_regions;

DROP POLICY IF EXISTS "post_regions staff read tenant" ON public.post_regions;
CREATE POLICY "post_regions staff read tenant"
  ON public.post_regions FOR SELECT TO authenticated
  USING (
    (SELECT public.is_staff())
    AND EXISTS (
      SELECT 1 FROM public.posts p
       WHERE p.id = post_regions.post_id
         AND p.tenant_id = (SELECT public.current_tenant_id())
    )
  );

DROP POLICY IF EXISTS "post_regions post editor insert" ON public.post_regions;
CREATE POLICY "post_regions post editor insert"
  ON public.post_regions FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_post(post_id));

DROP POLICY IF EXISTS "post_regions post editor delete" ON public.post_regions;
CREATE POLICY "post_regions post editor delete"
  ON public.post_regions FOR DELETE TO authenticated
  USING (public.can_edit_post(post_id));

-- ── post_series ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "post_series staff manage" ON public.post_series;

DROP POLICY IF EXISTS "post_series staff read tenant" ON public.post_series;
CREATE POLICY "post_series staff read tenant"
  ON public.post_series FOR SELECT TO authenticated
  USING (
    (SELECT public.is_staff())
    AND EXISTS (
      SELECT 1 FROM public.posts p
       WHERE p.id = post_series.post_id
         AND p.tenant_id = (SELECT public.current_tenant_id())
    )
  );

DROP POLICY IF EXISTS "post_series post editor insert" ON public.post_series;
CREATE POLICY "post_series post editor insert"
  ON public.post_series FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_post(post_id));

DROP POLICY IF EXISTS "post_series post editor update" ON public.post_series;
CREATE POLICY "post_series post editor update"
  ON public.post_series FOR UPDATE TO authenticated
  USING (public.can_edit_post(post_id))
  WITH CHECK (public.can_edit_post(post_id));

DROP POLICY IF EXISTS "post_series post editor delete" ON public.post_series;
CREATE POLICY "post_series post editor delete"
  ON public.post_series FOR DELETE TO authenticated
  USING (public.can_edit_post(post_id));

-- ── post_changelog (odczyt redakcji daje istniejąca "changelog staff read") ──
DROP POLICY IF EXISTS "changelog staff manage" ON public.post_changelog;

DROP POLICY IF EXISTS "changelog post editor insert" ON public.post_changelog;
CREATE POLICY "changelog post editor insert"
  ON public.post_changelog FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_post(post_id)
  );

DROP POLICY IF EXISTS "changelog post editor update" ON public.post_changelog;
CREATE POLICY "changelog post editor update"
  ON public.post_changelog FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_post(post_id)
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_post(post_id)
  );

DROP POLICY IF EXISTS "changelog post editor delete" ON public.post_changelog;
CREATE POLICY "changelog post editor delete"
  ON public.post_changelog FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_post(post_id)
  );

-- ── live_blog_entries (nazwy bez zmian, dochodzi własność wpisu) ─────────────
DROP POLICY IF EXISTS "Staff can insert live blog entries" ON public.live_blog_entries;
CREATE POLICY "Staff can insert live blog entries"
  ON public.live_blog_entries FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_post(post_id)
  );

DROP POLICY IF EXISTS "Staff can update live blog entries" ON public.live_blog_entries;
CREATE POLICY "Staff can update live blog entries"
  ON public.live_blog_entries FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_post(post_id)
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_post(post_id)
  );

DROP POLICY IF EXISTS "Staff can delete live blog entries" ON public.live_blog_entries;
CREATE POLICY "Staff can delete live blog entries"
  ON public.live_blog_entries FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_post(post_id)
  );
