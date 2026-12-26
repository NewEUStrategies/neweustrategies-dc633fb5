-- migrations-mirror: supabase/migrations/20261225113000_content_measurements.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Pomiar treści w czasie: historia ocen, dziennik zmian i skutki czytania.
--
-- PO CO. Ocena w edytorze mówi, jak treść wygląda dzisiaj. Trzy pytania zostają
-- bez odpowiedzi, dopóki niczego nie zapisujemy: czy wysoka ocena przekłada się
-- na ruch w TYM serwisie, czy konkretna poprawka coś dała i czy po przeczytaniu
-- ktoś zapisał się na newsletter.
--
-- CO POWSTAJE
--   * `content_scores`       - ocena treści, najwyżej jedna na dobę i język,
--   * `content_changes`      - co i którego dnia zmieniło się w OPUBLIKOWANEJ
--                              treści; pisze wyzwalacz, więc nie umknie żadna
--                              droga zapisu,
--   * `content_score_overview(...)` - najnowsza i poprzednia ocena każdej treści,
--   * `admin_content_outcomes(...)` - wizyty, czas czytania, powroty i konwersje.
--
-- DLACZEGO NIE `content_revisions`. Rewizji zostaje 50, a autozapis tworzy
-- nową co pięć minut - jedno popołudnie redakcji usuwa ślad po zmianie sprzed
-- miesiąca, a ruch z Google porównuje się w tygodniach.

-- ── Oceny ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.content_scores (
  tenant_id          uuid        NOT NULL DEFAULT public.current_tenant_id()
                                 REFERENCES public.tenants(id) ON DELETE CASCADE,
  entity_type        text        NOT NULL CHECK (entity_type IN ('post', 'page')),
  entity_id          uuid        NOT NULL,
  lang               text        NOT NULL CHECK (lang IN ('pl', 'en')),
  scored_on          date        NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  scored_at          timestamptz NOT NULL DEFAULT now(),
  -- NULL = sprawdzono, ale w tym języku nie ma treści do oceny.
  score              smallint    CHECK (score BETWEEN 0 AND 100),
  seo                smallint    CHECK (seo BETWEEN 0 AND 100),
  aeo                smallint    CHECK (aeo BETWEEN 0 AND 100),
  geo                smallint    CHECK (geo BETWEEN 0 AND 100),
  readability        smallint    CHECK (readability BETWEEN 0 AND 100),
  trust              smallint    CHECK (trust BETWEEN 0 AND 100),
  open_checks        smallint    NOT NULL CHECK (open_checks BETWEEN 0 AND 500),
  engine_version     smallint    NOT NULL CHECK (engine_version > 0),
  -- `updated_at` treści, którą oceniono - po nim widać, że ocena się zestarzała.
  content_updated_at timestamptz NOT NULL,
  PRIMARY KEY (entity_type, entity_id, lang, scored_on)
);

COMMENT ON TABLE public.content_scores IS
  'Historia ocen treści z analizy SEO/AEO/GEO: jedna na treść, język i dobę. Czyta personel obszaru '
  'roboczego, zapisuje osoba uprawniona do edycji treści. Pomiar pomocniczy, nie treść publiczna.';

CREATE INDEX IF NOT EXISTS content_scores_tenant_idx ON public.content_scores (tenant_id);

ALTER TABLE public.content_scores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.content_scores FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.content_scores TO authenticated;
GRANT ALL ON public.content_scores TO service_role;

DROP POLICY IF EXISTS "content scores staff read" ON public.content_scores;
CREATE POLICY "content scores staff read" ON public.content_scores
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()) AND (SELECT public.is_staff()));

DROP POLICY IF EXISTS "content scores content editor insert" ON public.content_scores;
CREATE POLICY "content scores content editor insert" ON public.content_scores
  FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  );

DROP POLICY IF EXISTS "content scores content editor update" ON public.content_scores;
CREATE POLICY "content scores content editor update" ON public.content_scores
  FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  );

-- Dzień i godzinę oceny ustala baza. Bez tego przeglądarka mogłaby dopisać
-- ocenę wstecz i zafałszować porównanie z ruchem.
CREATE OR REPLACE FUNCTION public.stamp_content_scores()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.scored_at := now();
  NEW.scored_on := (now() AT TIME ZONE 'UTC')::date;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.stamp_content_scores() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS content_scores_stamp ON public.content_scores;
CREATE TRIGGER content_scores_stamp
  BEFORE INSERT OR UPDATE ON public.content_scores
  FOR EACH ROW EXECUTE FUNCTION public.stamp_content_scores();

-- ── Zmiany ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.content_changes (
  tenant_id   uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('post', 'page')),
  entity_id   uuid NOT NULL,
  -- Doba w strefie, w której Google liczy ruch - inaczej zmiana i wykres
  -- rozjeżdżałyby się o dzień.
  changed_on  date NOT NULL,
  field       text NOT NULL CHECK (field IN (
                'title_pl', 'title_en', 'description_pl', 'description_en',
                'content_pl', 'content_en', 'url', 'published', 'unpublished')),
  PRIMARY KEY (entity_type, entity_id, changed_on, field)
);

COMMENT ON TABLE public.content_changes IS
  'Dziennik zmian opublikowanych treści: dzień (czas Pacyfiku, jak w Search Console) i zmieniona część. '
  'Pisze wyłącznie wyzwalacz, czyta personel obszaru roboczego.';

CREATE INDEX IF NOT EXISTS content_changes_tenant_idx ON public.content_changes (tenant_id);

ALTER TABLE public.content_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.content_changes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.content_changes TO authenticated;
GRANT ALL ON public.content_changes TO service_role;

DROP POLICY IF EXISTS "content changes staff read" ON public.content_changes;
CREATE POLICY "content changes staff read" ON public.content_changes
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()) AND (SELECT public.is_staff()));

-- Jedna funkcja dla obu tabel: kolumny, których strona nie ma (`blocks_data`,
-- `parent_page_id`), dają w jsonb NULL po obu stronach, czyli „bez zmian".
-- Szkice odsiewa warunek WHEN wyzwalacza - autozapis szkicu nic nie kosztuje.
CREATE OR REPLACE FUNCTION public.log_content_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  o jsonb := to_jsonb(OLD);
  n jsonb := to_jsonb(NEW);
  v_fields text[] := '{}';
BEGIN
  IF NEW.status = 'published' AND OLD.status IS DISTINCT FROM NEW.status THEN
    v_fields := ARRAY['published'];
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    v_fields := ARRAY['unpublished'];
  ELSE
    v_fields := array_remove(ARRAY[
      CASE WHEN o->'title_pl' IS DISTINCT FROM n->'title_pl'
             OR o->'seo_title_pl' IS DISTINCT FROM n->'seo_title_pl' THEN 'title_pl' END,
      CASE WHEN o->'title_en' IS DISTINCT FROM n->'title_en'
             OR o->'seo_title_en' IS DISTINCT FROM n->'seo_title_en' THEN 'title_en' END,
      CASE WHEN o->'excerpt_pl' IS DISTINCT FROM n->'excerpt_pl'
             OR o->'seo_description_pl' IS DISTINCT FROM n->'seo_description_pl'
           THEN 'description_pl' END,
      CASE WHEN o->'excerpt_en' IS DISTINCT FROM n->'excerpt_en'
             OR o->'seo_description_en' IS DISTINCT FROM n->'seo_description_en'
           THEN 'description_en' END,
      -- Dokument kreatora trzyma oba języki razem, bloki - osobno.
      CASE WHEN o->'content_pl' IS DISTINCT FROM n->'content_pl'
             OR o->'takeaways_pl' IS DISTINCT FROM n->'takeaways_pl'
             OR o->'blocks_data'->'pl' IS DISTINCT FROM n->'blocks_data'->'pl'
             OR o->'builder_data' IS DISTINCT FROM n->'builder_data' THEN 'content_pl' END,
      CASE WHEN o->'content_en' IS DISTINCT FROM n->'content_en'
             OR o->'takeaways_en' IS DISTINCT FROM n->'takeaways_en'
             OR o->'blocks_data'->'en' IS DISTINCT FROM n->'blocks_data'->'en'
             OR o->'builder_data' IS DISTINCT FROM n->'builder_data' THEN 'content_en' END,
      CASE WHEN o->'slug' IS DISTINCT FROM n->'slug'
             OR o->'parent_id' IS DISTINCT FROM n->'parent_id'
             OR o->'parent_page_id' IS DISTINCT FROM n->'parent_page_id' THEN 'url' END
    ], NULL);
  END IF;

  INSERT INTO public.content_changes (tenant_id, entity_type, entity_id, changed_on, field)
  SELECT NEW.tenant_id, TG_ARGV[0], NEW.id, (now() AT TIME ZONE 'America/Los_Angeles')::date, f
    FROM unnest(v_fields) AS f
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.log_content_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS posts_log_content_change ON public.posts;
CREATE TRIGGER posts_log_content_change
  AFTER UPDATE OF status, title_pl, title_en, seo_title_pl, seo_title_en, excerpt_pl, excerpt_en,
    seo_description_pl, seo_description_en, content_pl, content_en, takeaways_pl, takeaways_en,
    blocks_data, builder_data, slug, parent_page_id
  ON public.posts
  FOR EACH ROW WHEN (OLD.status = 'published' OR NEW.status = 'published')
  EXECUTE FUNCTION public.log_content_change('post');

DROP TRIGGER IF EXISTS pages_log_content_change ON public.pages;
CREATE TRIGGER pages_log_content_change
  AFTER UPDATE OF status, title_pl, title_en, seo_title_pl, seo_title_en, excerpt_pl, excerpt_en,
    seo_description_pl, seo_description_en, content_pl, content_en, takeaways_pl, takeaways_en,
    builder_data, slug, parent_id
  ON public.pages
  FOR EACH ROW WHEN (OLD.status = 'published' OR NEW.status = 'published')
  EXECUTE FUNCTION public.log_content_change('page');

-- Usunięta treść zabiera cele, oceny i dziennik. Wyzwalacze
-- `posts_drop_seo_targets` i `pages_drop_seo_targets` już tę funkcję wołają.
CREATE OR REPLACE FUNCTION public.drop_content_seo_targets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.content_seo_targets
   WHERE entity_type = TG_ARGV[0] AND entity_id = OLD.id;
  DELETE FROM public.content_scores
   WHERE entity_type = TG_ARGV[0] AND entity_id = OLD.id;
  DELETE FROM public.content_changes
   WHERE entity_type = TG_ARGV[0] AND entity_id = OLD.id;
  RETURN OLD;
END
$$;

REVOKE ALL ON FUNCTION public.drop_content_seo_targets() FROM PUBLIC, anon, authenticated;

-- ── Przegląd ocen ───────────────────────────────────────────────────────────
-- SECURITY INVOKER: zakres ustalają polityki tabel. Jeden dokument JSON zamiast
-- wierszy, bo API oddaje najwyżej 1000 wierszy, a treści w dwóch językach bywa
-- więcej.
CREATE OR REPLACE FUNCTION public.content_score_overview(p_engine_version integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH ranked AS (
    SELECT s.*,
           row_number() OVER w AS nth,
           lead(s.score) OVER w AS previous_score
      FROM public.content_scores s
     WHERE s.tenant_id = public.current_tenant_id()
    WINDOW w AS (PARTITION BY s.entity_type, s.entity_id, s.lang ORDER BY s.scored_on DESC)
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'entity_type', r.entity_type, 'entity_id', r.entity_id, 'lang', r.lang,
           'score', r.score, 'previous_score', r.previous_score,
           'seo', r.seo, 'aeo', r.aeo, 'geo', r.geo, 'readability', r.readability, 'trust', r.trust,
           'open_checks', r.open_checks, 'scored_at', r.scored_at,
           'stale', r.engine_version <> p_engine_version
                    OR r.content_updated_at < c.updated_at
                    OR coalesce(t.updated_at > r.scored_at, false)
         )), '[]'::jsonb)
    FROM ranked r
    JOIN (
      SELECT 'post' AS entity_type, p.id, p.updated_at FROM public.posts p WHERE p.deleted_at IS NULL
      UNION ALL
      SELECT 'page', g.id, g.updated_at FROM public.pages g WHERE g.deleted_at IS NULL
    ) c ON c.entity_type = r.entity_type AND c.id = r.entity_id
    LEFT JOIN public.content_seo_targets t
           ON t.entity_type = r.entity_type AND t.entity_id = r.entity_id
   WHERE r.nth = 1
$$;

COMMENT ON FUNCTION public.content_score_overview(integer) IS
  'Najnowsza i poprzednia ocena każdej treści obszaru roboczego. `stale` = ocena starszej wersji treści, '
  'celów albo silnika niż p_engine_version.';

REVOKE ALL ON FUNCTION public.content_score_overview(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.content_score_overview(integer) TO authenticated, service_role;

-- ── Skutki czytania ─────────────────────────────────────────────────────────
-- Konwersja należy do treści, jeżeli zaszła w TEJ SAMEJ wizycie po jej
-- otwarciu. To wkład, nie zasługa: jedna wizyta z trzema tekstami liczy się
-- przy każdym z nich. Dane pochodzą wyłącznie od osób, które zgodziły się na
-- analitykę, więc liczby porównuje się w czasie, a nie z logami serwera.
CREATE OR REPLACE FUNCTION public.admin_content_outcomes(
  p_paths text[],
  p_post_id uuid DEFAULT NULL,
  p_days integer DEFAULT 28
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant uuid := public.assert_admin_tenant();
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 28), 7), 84);
  v_now timestamptz := now();
  v_mid timestamptz := v_now - make_interval(days => v_days);
  v_from timestamptz := v_mid - make_interval(days => v_days);
  v_out jsonb;
BEGIN
  IF COALESCE(cardinality(p_paths), 0) NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'p_paths: 1-4 ścieżki' USING ERRCODE = '22023';
  END IF;

  WITH periods(name, starts, ends) AS (
    VALUES ('current', v_mid, v_now), ('previous', v_from, v_mid)
  ),
  visits AS (
    SELECT p.name, e.session_id, min(e.created_at) AS opened_at
      FROM periods p
      JOIN public.analytics_events e
        ON e.tenant_id = v_tenant
       AND e.event_name = 'page_view'
       AND e.created_at >= p.starts AND e.created_at < p.ends
       AND e.session_id IS NOT NULL
       AND COALESCE(NULLIF(rtrim(split_part(split_part(e.path, '?', 1), '#', 1), '/'), ''), '/')
           = ANY (p_paths)
     GROUP BY p.name, e.session_id
  ),
  conversions AS (
    SELECT v.name,
           count(DISTINCT v.session_id) FILTER (WHERE e.event_name = 'newsletter_signup') AS newsletter,
           count(DISTINCT v.session_id) FILTER (WHERE e.event_name = 'form_submit') AS forms,
           count(DISTINCT v.session_id) FILTER (WHERE e.event_name = 'checkout_submit') AS checkouts
      FROM visits v
      JOIN public.analytics_events e
        ON e.session_id = v.session_id
       AND e.tenant_id = v_tenant
       AND e.created_at >= v.opened_at
       AND e.created_at < v.opened_at + interval '1 day'
       AND e.event_name IN ('newsletter_signup', 'form_submit', 'checkout_submit')
     GROUP BY v.name
  ),
  reads AS (
    SELECT p.name, w.viewer_hash, w.viewed_at, w.dwell_ms
      FROM periods p
      JOIN public.post_views w
        ON w.post_id = p_post_id AND w.tenant_id = v_tenant
       AND w.viewed_at >= p.starts AND w.viewed_at < p.ends
  ),
  first_reads AS (
    SELECT r.name, r.viewer_hash, min(r.viewed_at) AS first_at
      FROM reads r
     GROUP BY r.name, r.viewer_hash
  ),
  -- Powrót = ta sama osoba otworzyła dowolny wpis innego dnia. Złączenie
  -- zbiorów, a nie zapytanie na czytelnika: `post_views` nie ma indeksu po
  -- samym `viewer_hash`.
  readers AS (
    SELECT f.name, f.viewer_hash,
           EXISTS (
             SELECT 1 FROM public.post_views later
              WHERE later.viewer_hash = f.viewer_hash
                AND later.tenant_id = v_tenant
                AND later.viewed_at >= v_from
                AND later.viewed_at >= date_trunc('day', f.first_at) + interval '1 day'
                AND later.viewed_at < f.first_at + interval '28 days'
           ) AS came_back
      FROM first_reads f
  )
  SELECT jsonb_object_agg(p.name, jsonb_build_object(
           'visits', (SELECT count(*) FROM visits v WHERE v.name = p.name),
           'newsletter', COALESCE(c.newsletter, 0),
           'forms', COALESCE(c.forms, 0),
           'checkouts', COALESCE(c.checkouts, 0),
           'readers', (SELECT count(*) FROM readers r WHERE r.name = p.name),
           'returning', (SELECT count(*) FROM readers r WHERE r.name = p.name AND r.came_back),
           'timed', (SELECT count(r.dwell_ms) FROM reads r WHERE r.name = p.name),
           'median_dwell_ms', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY r.dwell_ms)
                                 FROM reads r WHERE r.name = p.name)
         ))
    INTO v_out
    FROM periods p LEFT JOIN conversions c ON c.name = p.name;
  RETURN v_out;
END;
$$;

COMMENT ON FUNCTION public.admin_content_outcomes(text[], uuid, integer) IS
  'Skutki czytania jednej treści w p_days dniach i w tylu poprzednich: wizyty, konwersje w tej samej wizycie, '
  'czytelnicy, powroty, mediana aktywnego czytania. Bramka assert_admin_tenant(), najemca z sesji.';

REVOKE ALL ON FUNCTION public.admin_content_outcomes(text[], uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_content_outcomes(text[], uuid, integer) TO authenticated, service_role;
