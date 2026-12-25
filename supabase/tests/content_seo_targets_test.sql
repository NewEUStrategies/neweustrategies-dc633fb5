-- pgTAP: cele redakcyjne treści (migracja 20261225112000).
--
-- Tabela trzyma strategię redakcji (fraza, etap lejka), więc test pilnuje, że:
--   1. gość i czytelnik nie odczytają jej w ogóle, a personel - tylko swój obszar,
--   2. zapis ma dokładnie ta osoba, która może zapisać samą treść,
--   3. kto i kiedy ustala baza, a usunięta treść zwalnia swoją frazę.

BEGIN;
SELECT plan(19);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed (jako właściciel; RLS pomijane) ────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('a8111111-1111-4111-8111-111111111111', 'seo-targets-a', 'SEO Targets A'),
  ('a8222222-2222-4222-8222-222222222222', 'seo-targets-b', 'SEO Targets B');

INSERT INTO auth.users (id, email) VALUES
  ('a8000000-0000-4000-8000-0000000000e1', 'editor@seo-targets.test'),
  ('a8000000-0000-4000-8000-0000000000e2', 'editor-b@seo-targets.test'),
  ('a8000000-0000-4000-8000-0000000000f1', 'author@seo-targets.test'),
  ('a8000000-0000-4000-8000-0000000000f2', 'author2@seo-targets.test'),
  ('a8000000-0000-4000-8000-0000000000c1', 'reader@seo-targets.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('a8000000-0000-4000-8000-0000000000e1', 'editor@seo-targets.test', 'Editor',
   'a8111111-1111-4111-8111-111111111111'),
  ('a8000000-0000-4000-8000-0000000000e2', 'editor-b@seo-targets.test', 'Editor B',
   'a8222222-2222-4222-8222-222222222222'),
  ('a8000000-0000-4000-8000-0000000000f1', 'author@seo-targets.test', 'Author',
   'a8111111-1111-4111-8111-111111111111'),
  ('a8000000-0000-4000-8000-0000000000f2', 'author2@seo-targets.test', 'Author 2',
   'a8111111-1111-4111-8111-111111111111'),
  ('a8000000-0000-4000-8000-0000000000c1', 'reader@seo-targets.test', 'Reader',
   'a8111111-1111-4111-8111-111111111111');

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('a8000000-0000-4000-8000-0000000000e1', 'editor', 'a8111111-1111-4111-8111-111111111111'),
  ('a8000000-0000-4000-8000-0000000000e2', 'editor', 'a8222222-2222-4222-8222-222222222222'),
  ('a8000000-0000-4000-8000-0000000000f1', 'author', 'a8111111-1111-4111-8111-111111111111'),
  ('a8000000-0000-4000-8000-0000000000f2', 'author', 'a8111111-1111-4111-8111-111111111111'),
  ('a8000000-0000-4000-8000-0000000000c1', 'user', 'a8111111-1111-4111-8111-111111111111');

INSERT INTO public.pages (id, tenant_id, slug, title_pl, author_id) VALUES
  ('a8aaaaaa-0000-4000-8000-0000000000a1', 'a8111111-1111-4111-8111-111111111111',
   'seo-targets-page', 'Strona autora', 'a8000000-0000-4000-8000-0000000000f1'),
  ('a8bbbbbb-0000-4000-8000-0000000000b1', 'a8222222-2222-4222-8222-222222222222',
   'seo-targets-page-b', 'Strona B', NULL);

INSERT INTO public.posts (id, slug, author_id, status, tenant_id, parent_page_id, title_pl) VALUES
  ('a8aaaaaa-0000-4000-8000-0000000000a2', 'seo-targets-post',
   'a8000000-0000-4000-8000-0000000000f1', 'published',
   'a8111111-1111-4111-8111-111111111111', 'a8aaaaaa-0000-4000-8000-0000000000a1', 'Wpis autora');

-- ── Kształt ─────────────────────────────────────────────────────────────────
SELECT policies_are('public', 'content_seo_targets',
  ARRAY['seo targets staff read', 'seo targets content editor insert',
        'seo targets content editor update', 'seo targets content editor delete'],
  'cztery polityki, żadnej dla gościa');
SELECT ok(
  NOT has_table_privilege('anon', 'public.content_seo_targets', 'SELECT'),
  'gość nie ma nawet prawa odczytu tabeli');
SELECT ok(
  NOT has_function_privilege('anon', 'public.can_edit_seo_targets(text, uuid)', 'EXECUTE'),
  'gość nie woła funkcji uprawnień');

SET LOCAL ROLE authenticated;

-- ── Autor ───────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a8000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true) IS NOT NULL;

SELECT lives_ok($$
  INSERT INTO public.content_seo_targets (entity_type, entity_id, keyphrase_pl, funnel_stage)
  VALUES ('post', 'a8aaaaaa-0000-4000-8000-0000000000a2', 'bezpieczeństwo energetyczne', 'awareness') $$,
  'autor ustawia cel własnego wpisu bez podawania obszaru');
SELECT lives_ok($$
  INSERT INTO public.content_seo_targets (entity_type, entity_id, keyphrase_pl)
  VALUES ('page', 'a8aaaaaa-0000-4000-8000-0000000000a1', 'doradztwo energetyczne') $$,
  'autor ustawia cel własnej strony');
SELECT is(
  (SELECT updated_by FROM public.content_seo_targets
    WHERE entity_id = 'a8aaaaaa-0000-4000-8000-0000000000a2'),
  'a8000000-0000-4000-8000-0000000000f1'::uuid, 'baza zapisuje, kto ustawił cel');
SELECT throws_ok($$
  INSERT INTO public.content_seo_targets (entity_type, entity_id)
  VALUES ('page', 'a8bbbbbb-0000-4000-8000-0000000000b1') $$,
  '42501', NULL, 'nikt nie ustawi celu treści obcego obszaru');
SELECT throws_ok($$
  INSERT INTO public.content_seo_targets (entity_type, entity_id)
  VALUES ('post', 'a8ffffff-0000-4000-8000-0000000000ff') $$,
  '42501', NULL, 'ani treści nieistniejącej');

SELECT set_config('request.jwt.claims',
  '{"sub":"a8000000-0000-4000-8000-0000000000f2","role":"authenticated"}', true) IS NOT NULL;
SELECT is((SELECT count(*)::int FROM public.content_seo_targets), 2,
  'drugi autor widzi cele swojego obszaru');
UPDATE public.content_seo_targets SET keyphrase_pl = 'przejęta'
 WHERE entity_id = 'a8aaaaaa-0000-4000-8000-0000000000a2';
SELECT is(
  (SELECT keyphrase_pl FROM public.content_seo_targets
    WHERE entity_id = 'a8aaaaaa-0000-4000-8000-0000000000a2'),
  'bezpieczeństwo energetyczne', 'ale NIE zmieni celu cudzego wpisu');

-- ── Czytelnik i obcy obszar ─────────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a8000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true) IS NOT NULL;
SELECT is((SELECT count(*)::int FROM public.content_seo_targets), 0,
  'czytelnik nie widzi strategii redakcji');
SELECT throws_ok($$
  INSERT INTO public.content_seo_targets (entity_type, entity_id)
  VALUES ('post', 'a8aaaaaa-0000-4000-8000-0000000000a2') $$,
  '42501', NULL, 'czytelnik niczego nie ustawi');

SELECT set_config('request.jwt.claims',
  '{"sub":"a8000000-0000-4000-8000-0000000000e2","role":"authenticated"}', true) IS NOT NULL;
SELECT is((SELECT count(*)::int FROM public.content_seo_targets), 0,
  'redaktor innego obszaru nie widzi tych celów');

-- ── Redaktor ────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a8000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true) IS NOT NULL;
SELECT lives_ok($$
  INSERT INTO public.content_seo_targets AS t (entity_type, entity_id, keyphrase_pl, search_intent)
  VALUES ('post', 'a8aaaaaa-0000-4000-8000-0000000000a2', 'dostawy gazu', 'informational')
  ON CONFLICT (entity_type, entity_id) DO UPDATE
    SET keyphrase_pl = excluded.keyphrase_pl, search_intent = excluded.search_intent $$,
  'redaktor zmienia cel cudzego wpisu w swoim obszarze');
SELECT is(
  (SELECT keyphrase_pl || '/' || updated_by::text FROM public.content_seo_targets
    WHERE entity_id = 'a8aaaaaa-0000-4000-8000-0000000000a2'),
  'dostawy gazu/a8000000-0000-4000-8000-0000000000e1', 'zmiana ma nowego autora');
SELECT throws_ok($$
  UPDATE public.content_seo_targets SET tenant_id = 'a8222222-2222-4222-8222-222222222222'
   WHERE entity_id = 'a8aaaaaa-0000-4000-8000-0000000000a2' $$,
  '42501', NULL, 'celu nie da się przenieść do innego obszaru');
SELECT throws_ok($$
  UPDATE public.content_seo_targets SET funnel_stage = 'kupujący'
   WHERE entity_id = 'a8aaaaaa-0000-4000-8000-0000000000a2' $$,
  '23514', NULL, 'etap lejka ma zamkniętą listę');

-- ── Sprzątanie po treści ────────────────────────────────────────────────────
RESET ROLE;
DELETE FROM public.posts WHERE id = 'a8aaaaaa-0000-4000-8000-0000000000a2';
SELECT is(
  (SELECT count(*)::int FROM public.content_seo_targets
    WHERE entity_type = 'post' AND entity_id = 'a8aaaaaa-0000-4000-8000-0000000000a2'),
  0, 'usunięty wpis zwalnia frazę');
SELECT is(
  (SELECT count(*)::int FROM public.content_seo_targets WHERE entity_type = 'page'),
  1, 'cel strony zostaje');

SELECT * FROM finish();
ROLLBACK;
