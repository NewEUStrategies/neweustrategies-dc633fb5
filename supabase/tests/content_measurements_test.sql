-- pgTAP: pomiar treści w czasie (migracja 20261225113000).
--
-- Pilnuje, że oceny i dziennik zmian widzi tylko personel swojego obszaru, że
-- oceny nie da się dopisać wstecz, że dziennik zapisuje dokładnie to, co widzi
-- Google, i że konwersje liczą się w tej samej wizycie oraz tylko u siebie.

BEGIN;
SELECT plan(31);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed (jako właściciel; RLS pomijane) ────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('a9111111-1111-4111-8111-111111111111', 'measure-a', 'Measure A'),
  ('a9222222-2222-4222-8222-222222222222', 'measure-b', 'Measure B');

INSERT INTO auth.users (id, email) VALUES
  ('a9000000-0000-4000-8000-0000000000a1', 'admin@measure.test'),
  ('a9000000-0000-4000-8000-0000000000f1', 'author@measure.test'),
  ('a9000000-0000-4000-8000-0000000000f2', 'author2@measure.test'),
  ('a9000000-0000-4000-8000-0000000000c1', 'reader@measure.test'),
  ('a9000000-0000-4000-8000-0000000000b1', 'admin-b@measure.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id)
SELECT u.id, u.email, u.email,
       CASE WHEN u.email = 'admin-b@measure.test' THEN 'a9222222-2222-4222-8222-222222222222'
            ELSE 'a9111111-1111-4111-8111-111111111111' END::uuid
  FROM auth.users u WHERE u.email LIKE '%@measure.test';

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('a9000000-0000-4000-8000-0000000000a1', 'admin', 'a9111111-1111-4111-8111-111111111111'),
  ('a9000000-0000-4000-8000-0000000000f1', 'author', 'a9111111-1111-4111-8111-111111111111'),
  ('a9000000-0000-4000-8000-0000000000f2', 'author', 'a9111111-1111-4111-8111-111111111111'),
  ('a9000000-0000-4000-8000-0000000000c1', 'user', 'a9111111-1111-4111-8111-111111111111'),
  ('a9000000-0000-4000-8000-0000000000b1', 'admin', 'a9222222-2222-4222-8222-222222222222');

INSERT INTO public.pages (id, tenant_id, slug, title_pl, status) VALUES
  ('a9aaaaaa-0000-4000-8000-0000000000a1', 'a9111111-1111-4111-8111-111111111111',
   'measure-blog', 'Analizy', 'published');

INSERT INTO public.posts (id, slug, author_id, status, tenant_id, parent_page_id, title_pl, blocks_data)
VALUES
  ('a9aaaaaa-0000-4000-8000-0000000000a2', 'measure-post', 'a9000000-0000-4000-8000-0000000000f1',
   'draft', 'a9111111-1111-4111-8111-111111111111', 'a9aaaaaa-0000-4000-8000-0000000000a1',
   'Szkic', '{"pl":{"blocks":[]},"en":{"blocks":[]}}'),
  ('a9aaaaaa-0000-4000-8000-0000000000a3', 'measure-other', 'a9000000-0000-4000-8000-0000000000f1',
   'published', 'a9111111-1111-4111-8111-111111111111', 'a9aaaaaa-0000-4000-8000-0000000000a1',
   'Inny wpis', NULL);

-- ── Kształt i uprawnienia ───────────────────────────────────────────────────
SELECT policies_are('public', 'content_scores',
  ARRAY['content scores staff read', 'content scores content editor insert',
        'content scores content editor update'],
  'oceny: odczyt, dopisanie i poprawka z tego samego dnia');
SELECT policies_are('public', 'content_changes', ARRAY['content changes staff read'],
  'dziennik zmian: tylko odczyt');
SELECT ok(NOT has_table_privilege('anon', 'public.content_scores', 'SELECT')
      AND NOT has_table_privilege('anon', 'public.content_changes', 'SELECT'),
  'gość nie czyta pomiarów');
SELECT ok(NOT has_table_privilege('authenticated', 'public.content_changes', 'INSERT'),
  'dziennika nie dopisze żaden użytkownik');
SELECT ok(NOT has_function_privilege('anon', 'public.content_score_overview(integer)', 'EXECUTE')
      AND NOT has_function_privilege('anon',
            'public.admin_content_outcomes(text[], uuid, integer)', 'EXECUTE'),
  'gość nie woła funkcji pomiaru');

-- ── Dziennik zmian ──────────────────────────────────────────────────────────
CREATE FUNCTION pg_temp.fields() RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(field, ',' ORDER BY field), '') FROM public.content_changes
   WHERE entity_id = 'a9aaaaaa-0000-4000-8000-0000000000a2'
$$;

UPDATE public.posts SET title_pl = 'Szkic 2' WHERE id = 'a9aaaaaa-0000-4000-8000-0000000000a2';
SELECT is(pg_temp.fields(), '', 'zmiany szkicu Google nie widzi, więc dziennik milczy');
UPDATE public.posts SET status = 'published', title_pl = 'Tytuł'
 WHERE id = 'a9aaaaaa-0000-4000-8000-0000000000a2';
SELECT is(pg_temp.fields(), 'published', 'publikacja to jedno zdarzenie');

DELETE FROM public.content_changes;
UPDATE public.posts SET title_pl = 'Tytuł', content_pl = content_pl
 WHERE id = 'a9aaaaaa-0000-4000-8000-0000000000a2';
SELECT is(pg_temp.fields(), '', 'zapis bez zmiany treści niczego nie dopisuje');
UPDATE public.posts SET seo_title_pl = 'Nowy tytuł',
       blocks_data = '{"pl":{"blocks":[{"id":"1"}]},"en":{"blocks":[]}}'
 WHERE id = 'a9aaaaaa-0000-4000-8000-0000000000a2';
SELECT is(pg_temp.fields(), 'content_pl,title_pl',
  'zmiana polskich bloków nie jest zmianą wersji angielskiej');
UPDATE public.posts SET seo_title_pl = 'Jeszcze inny', slug = 'measure-post-2'
 WHERE id = 'a9aaaaaa-0000-4000-8000-0000000000a2';
SELECT is(pg_temp.fields(), 'content_pl,title_pl,url', 'druga zmiana tego dnia się nie powtarza');
SELECT is((SELECT DISTINCT changed_on FROM public.content_changes),
  (now() AT TIME ZONE 'America/Los_Angeles')::date, 'dzień jak w Search Console');
UPDATE public.pages SET builder_data = '{"root":[]}'
 WHERE id = 'a9aaaaaa-0000-4000-8000-0000000000a1';
SELECT is((SELECT string_agg(field, ',' ORDER BY field) FROM public.content_changes
            WHERE entity_type = 'page'), 'content_en,content_pl',
  'dokument kreatora niesie oba języki');

-- ── Oceny ───────────────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true) IS NOT NULL;

SELECT lives_ok($$
  INSERT INTO public.content_scores
    (entity_type, entity_id, lang, score, seo, open_checks, engine_version, content_updated_at, scored_on)
  SELECT 'post', id, 'pl', 61, 70, 9, 1, updated_at, '2020-01-01'
    FROM public.posts WHERE id = 'a9aaaaaa-0000-4000-8000-0000000000a2' $$,
  'autor zapisuje ocenę własnego wpisu');
SELECT is((SELECT scored_on FROM public.content_scores), (now() AT TIME ZONE 'UTC')::date,
  'dnia oceny nie da się podać z zewnątrz');
SELECT lives_ok($$
  INSERT INTO public.content_scores
    (entity_type, entity_id, lang, score, open_checks, engine_version, content_updated_at)
  SELECT 'post', id, 'pl', 74, 5, 1, updated_at
    FROM public.posts WHERE id = 'a9aaaaaa-0000-4000-8000-0000000000a2'
  ON CONFLICT (entity_type, entity_id, lang, scored_on) DO UPDATE
    SET score = excluded.score, open_checks = excluded.open_checks $$,
  'ponowna ocena tego dnia poprawia wiersz');
SELECT is((SELECT count(*)::int || '/' || max(score) FROM public.content_scores), '1/74',
  'jedna ocena na dobę');

RESET ROLE;
INSERT INTO public.content_scores
  (tenant_id, entity_type, entity_id, lang, score, open_checks, engine_version, content_updated_at)
VALUES ('a9111111-1111-4111-8111-111111111111', 'post', 'a9aaaaaa-0000-4000-8000-0000000000a3',
        'pl', 40, 20, 1, now() - interval '1 year');
ALTER TABLE public.content_scores DISABLE TRIGGER content_scores_stamp;
INSERT INTO public.content_scores
  (tenant_id, entity_type, entity_id, lang, score, open_checks, engine_version, content_updated_at, scored_on)
VALUES ('a9111111-1111-4111-8111-111111111111', 'post', 'a9aaaaaa-0000-4000-8000-0000000000a2',
        'pl', 55, 12, 1, now() - interval '40 days', current_date - 40);
SET LOCAL ROLE authenticated;

CREATE FUNCTION pg_temp.overview(p_id uuid, p_engine int DEFAULT 1) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws('/', x->>'score', x->>'previous_score', x->>'stale')
    FROM jsonb_array_elements(public.content_score_overview(p_engine)) x
   WHERE x->>'entity_id' = p_id::text
$$;
SELECT is(pg_temp.overview('a9aaaaaa-0000-4000-8000-0000000000a2'), '74/55/false',
  'przegląd podaje najnowszą ocenę i poprzednią');
SELECT is(pg_temp.overview('a9aaaaaa-0000-4000-8000-0000000000a2', 2), '74/55/true',
  'nowy silnik unieważnia ocenę');
SELECT is(pg_temp.overview('a9aaaaaa-0000-4000-8000-0000000000a3'), '40/true',
  'ocena starszej wersji treści jest nieaktualna');

SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-4000-8000-0000000000f2","role":"authenticated"}', true) IS NOT NULL;
SELECT throws_ok($$
  INSERT INTO public.content_scores
    (entity_type, entity_id, lang, score, open_checks, engine_version, content_updated_at)
  VALUES ('post', 'a9aaaaaa-0000-4000-8000-0000000000a2', 'en', 99, 0, 1, now()) $$,
  '42501', NULL, 'autor nie wystawi oceny cudzemu wpisowi');

SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true) IS NOT NULL;
SELECT is((SELECT count(*)::int FROM public.content_scores)
        + (SELECT count(*)::int FROM public.content_changes), 0, 'czytelnik nie widzi pomiarów');
SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true) IS NOT NULL;
SELECT is(public.content_score_overview(1), '[]'::jsonb, 'obcy obszar ma pusty przegląd');

-- ── Skutki czytania ─────────────────────────────────────────────────────────
RESET ROLE;
INSERT INTO public.analytics_events (tenant_id, event_type, event_name, path, session_id, created_at) VALUES
  -- s1: otwarcie, potem zapis na newsletter i drugie otwarcie z parametrem
  ('a9111111-1111-4111-8111-111111111111', 'page_view', 'page_view', '/analizy/x', 's1', now() - interval '2 days'),
  ('a9111111-1111-4111-8111-111111111111', 'page_view', 'page_view', '/analizy/x/?utm_source=a', 's1', now() - interval '47 hours'),
  ('a9111111-1111-4111-8111-111111111111', 'newsletter_signup', 'newsletter_signup', '/analizy/x', 's1', now() - interval '46 hours'),
  -- s2: formularz PRZED otwarciem - to nie skutek tej treści
  ('a9111111-1111-4111-8111-111111111111', 'conversion', 'form_submit', '/kontakt', 's2', now() - interval '75 hours'),
  ('a9111111-1111-4111-8111-111111111111', 'page_view', 'page_view', '/en/analizy/x', 's2', now() - interval '74 hours'),
  -- s3: inna treść; s4: poprzedni okres; s5: obcy obszar
  ('a9111111-1111-4111-8111-111111111111', 'page_view', 'page_view', '/analizy/xy', 's3', now() - interval '3 days'),
  ('a9111111-1111-4111-8111-111111111111', 'page_view', 'page_view', '/analizy/x', 's4', now() - interval '40 days'),
  ('a9222222-2222-4222-8222-222222222222', 'page_view', 'page_view', '/analizy/x', 's5', now() - interval '2 days');
INSERT INTO public.post_views (tenant_id, post_id, viewer_hash, viewed_at, dwell_ms) VALUES
  ('a9111111-1111-4111-8111-111111111111', 'a9aaaaaa-0000-4000-8000-0000000000a2', 'measure-v1', now() - interval '9 days', 60000),
  ('a9111111-1111-4111-8111-111111111111', 'a9aaaaaa-0000-4000-8000-0000000000a3', 'measure-v1', now() - interval '5 days', 1000),
  ('a9111111-1111-4111-8111-111111111111', 'a9aaaaaa-0000-4000-8000-0000000000a2', 'measure-v2', now() - interval '8 days', 120000),
  ('a9111111-1111-4111-8111-111111111111', 'a9aaaaaa-0000-4000-8000-0000000000a2', 'measure-v3', now() - interval '8 days', NULL);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true) IS NOT NULL;
SELECT throws_ok($$ SELECT public.admin_content_outcomes(ARRAY['/analizy/x']) $$,
  'P0001', 'forbidden: admin role required', 'skutki czytania widzi tylko administrator');

SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true) IS NOT NULL;
CREATE TEMP TABLE outcome AS
  SELECT public.admin_content_outcomes(ARRAY['/analizy/x', '/en/analizy/x'],
           'a9aaaaaa-0000-4000-8000-0000000000a2') AS o;
SELECT is((SELECT o->'current'->>'visits' FROM outcome), '2',
  'dwa otwarcia w jednej wizycie to jedna wizyta; obcy obszar i podobny adres się nie liczą');
SELECT is((SELECT o->'previous'->>'visits' FROM outcome), '1', 'poprzedni okres osobno');
SELECT is((SELECT o->'current'->>'newsletter' FROM outcome), '1', 'zapis po otwarciu jest skutkiem');
SELECT is((SELECT o->'current'->>'forms' FROM outcome), '0', 'formularz sprzed otwarcia nie jest');
SELECT is((SELECT concat_ws('/', o->'current'->>'readers', o->'current'->>'returning') FROM outcome),
  '3/1', 'powrót liczy się także do innego wpisu');
SELECT is((SELECT concat_ws('/', o->'current'->>'timed', o->'current'->>'median_dwell_ms') FROM outcome),
  '2/90000', 'mediana pomija odsłony bez pomiaru czasu');
SELECT throws_ok($$ SELECT public.admin_content_outcomes('{}'::text[]) $$,
  '22023', NULL, 'bez adresu nie ma czego liczyć');

-- ── Sprzątanie po treści ────────────────────────────────────────────────────
RESET ROLE;
DELETE FROM public.posts WHERE id = 'a9aaaaaa-0000-4000-8000-0000000000a2';
SELECT is(
  (SELECT count(*)::int FROM public.content_scores WHERE entity_id = 'a9aaaaaa-0000-4000-8000-0000000000a2')
  + (SELECT count(*)::int FROM public.content_changes WHERE entity_id = 'a9aaaaaa-0000-4000-8000-0000000000a2'),
  0, 'usunięta treść zabiera oceny i dziennik');

SELECT * FROM finish();
ROLLBACK;
