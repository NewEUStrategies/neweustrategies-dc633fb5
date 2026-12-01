-- pgTAP: kandydaci linków wewnętrznych z FTS treści tylko dla redakcji
-- (migracja 20261130230500_internal_link_candidates.sql).
--
-- Kontekst. 20261130230100 odebrała klientowi SELECT na posts.search_vector
-- (tsvector treści), a suggestInternalLinks filtrował po tej kolumnie sesją
-- użytkownika - po migracji podpowiedzi linków w edytorze dostawałyby 42501.
-- FTS liczy teraz suggest_internal_link_post_ids (SECURITY DEFINER):
--
--   1. kształt i granty: definer, pg_temp w search_path, EXECUTE dla
--      authenticated/service_role, bez anon i PUBLIC;
--   2. redakcja (author) dostaje id opublikowanych wpisów SWOJEGO najemcy,
--      których treść pasuje do któregokolwiek tokenu (OR), także wpisu na
--      hasło (redakcja i tak go widzi); bez szkiców i bez cudzego najemcy;
--   3. tokeny: operatory tsquery w tokenie nie mają znaczenia (plainto_tsquery),
--      pusta lista i same znaki niebędące słowami -> 0 wierszy; liczy się
--      najwyżej 12 pierwszych tokenów; limit przycięty do 1..100;
--   4. konto bez roli redakcyjnej, rola tylko w innym najemcy i sesja bez
--      `sub` -> 42501; klient nadal nie filtruje po search_vector (42501).
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(16);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── 1. Kształt i granty (1-3) ────────────────────────────────────────────────
SELECT ok(
  (SELECT p.prosecdef AND array_to_string(p.proconfig, ',') ~ 'pg_temp'
     FROM pg_proc p
    WHERE p.oid = 'public.suggest_internal_link_post_ids(text[], integer)'::regprocedure),
  'suggest_internal_link_post_ids: SECURITY DEFINER z pg_temp w search_path'
);

SELECT ok(
  has_function_privilege('authenticated', 'public.suggest_internal_link_post_ids(text[], integer)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.suggest_internal_link_post_ids(text[], integer)', 'EXECUTE'),
  'EXECUTE dla authenticated i service_role'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.suggest_internal_link_post_ids(text[], integer)', 'EXECUTE')
  AND NOT EXISTS (
    SELECT 1
      FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     WHERE p.oid = 'public.suggest_internal_link_post_ids(text[], integer)'::regprocedure
       AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'),
  'anon i PUBLIC bez EXECUTE'
);

-- ── Seed: dwóch najemców, redakcja w A ───────────────────────────────────────
UPDATE public.tenants SET is_default = false WHERE is_default;
INSERT INTO public.tenants (id, slug, name, is_default) VALUES
  ('c1000000-0000-0000-0000-0000000000aa', 'link-cand-a', 'Link candidates A', true),
  ('c1000000-0000-0000-0000-0000000000bb', 'link-cand-b', 'Link candidates B', false);

INSERT INTO auth.users (id, email) VALUES
  ('c1000000-0000-0000-0000-000000000001', 'author-a@link-cand.test'),
  ('c1000000-0000-0000-0000-000000000002', 'reader-a@link-cand.test'),
  ('c1000000-0000-0000-0000-000000000003', 'author-b-only@link-cand.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('c1000000-0000-0000-0000-000000000001', 'author-a@link-cand.test', 'Author A',
   'c1000000-0000-0000-0000-0000000000aa'),
  ('c1000000-0000-0000-0000-000000000002', 'reader-a@link-cand.test', 'Reader A',
   'c1000000-0000-0000-0000-0000000000aa'),
  ('c1000000-0000-0000-0000-000000000003', 'author-b-only@link-cand.test', 'Author B only',
   'c1000000-0000-0000-0000-0000000000aa');

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('c1000000-0000-0000-0000-000000000001', 'author', 'c1000000-0000-0000-0000-0000000000aa'),
  ('c1000000-0000-0000-0000-000000000003', 'author', 'c1000000-0000-0000-0000-0000000000bb');

INSERT INTO public.pages (id, tenant_id, slug, status, title_pl) VALUES
  ('c1000000-0000-0000-0000-0000000000d0', 'c1000000-0000-0000-0000-0000000000aa',
   'link-cand-home', 'published', 'Strona A'),
  ('c1000000-0000-0000-0000-0000000000d9', 'c1000000-0000-0000-0000-0000000000bb',
   'link-cand-home-b', 'published', 'Strona B');

-- Słowa kluczowe występują WYŁĄCZNIE w treści (nie w tytule ani zajawce).
INSERT INTO public.posts (id, slug, status, tenant_id, parent_page_id, title_pl, excerpt_pl,
                          content_pl, published_at) VALUES
  ('c1000000-0000-0000-0000-0000000000e1', 'link-cand-public', 'published',
   'c1000000-0000-0000-0000-0000000000aa', 'c1000000-0000-0000-0000-0000000000d0',
   'Publiczny', 'Zajawka', '<p>Rozdzial o kwarcytowemu porozumieniu</p>', now() - interval '1 day'),
  ('c1000000-0000-0000-0000-0000000000e2', 'link-cand-password', 'published',
   'c1000000-0000-0000-0000-0000000000aa', 'c1000000-0000-0000-0000-0000000000d0',
   'Na hasło', 'Zajawka', '<p>Notatka o bursztynowemu traktatowi</p>', now() - interval '1 day'),
  ('c1000000-0000-0000-0000-0000000000e3', 'link-cand-draft', 'draft',
   'c1000000-0000-0000-0000-0000000000aa', 'c1000000-0000-0000-0000-0000000000d0',
   'Szkic', 'Zajawka', '<p>Szkic o kwarcytowemu porozumieniu</p>', NULL),
  ('c1000000-0000-0000-0000-0000000000e9', 'link-cand-other-tenant', 'published',
   'c1000000-0000-0000-0000-0000000000bb', 'c1000000-0000-0000-0000-0000000000d9',
   'Cudzy', 'Zajawka', '<p>Cudzy tekst o kwarcytowemu porozumieniu</p>', now() - interval '1 day');

INSERT INTO public.content_access (entity_type, entity_id, tenant_id, mode) VALUES
  ('post', 'c1000000-0000-0000-0000-0000000000e2', 'c1000000-0000-0000-0000-0000000000aa', 'password');

-- ── 2-3. Redakcja w swoim najemcy (4-10) ────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"c1000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT results_eq(
  $$ SELECT post_id FROM public.suggest_internal_link_post_ids(ARRAY['kwarcytowemu']) ORDER BY 1 $$,
  $$ VALUES ('c1000000-0000-0000-0000-0000000000e1'::uuid) $$,
  'redakcja: opublikowany wpis swojego najemcy pasujący treścią; bez szkicu i bez cudzego najemcy'
);

SELECT results_eq(
  $$ SELECT post_id FROM public.suggest_internal_link_post_ids(ARRAY['kwarcytowemu', 'bursztynowemu']) ORDER BY 1 $$,
  $$ VALUES ('c1000000-0000-0000-0000-0000000000e1'::uuid), ('c1000000-0000-0000-0000-0000000000e2'::uuid) $$,
  'tokeny łączone OR; wpis na hasło widoczny dla redakcji'
);

-- Gdyby `!` działało jako NOT, wpis publiczny (zawiera oba słowa) by odpadł.
-- plainto_tsquery traktuje token jak tekst: słowa łączy AND, operatory ignoruje.
SELECT results_eq(
  $$ SELECT post_id FROM public.suggest_internal_link_post_ids(ARRAY['kwarcytowemu & !porozumieniu']) $$,
  $$ VALUES ('c1000000-0000-0000-0000-0000000000e1'::uuid) $$,
  'operatory tsquery w tokenie nie działają (plainto_tsquery) i nie wywołują błędu składni'
);

SELECT is(
  (SELECT count(*)::int FROM public.suggest_internal_link_post_ids(ARRAY[]::text[])),
  0,
  'pusta lista tokenów -> 0 wierszy'
);

SELECT is(
  (SELECT count(*)::int FROM public.suggest_internal_link_post_ids(ARRAY['!!!', '&|', NULL])),
  0,
  'tokeny bez słów (i NULL) -> 0 wierszy, bez błędu'
);

SELECT is(
  (SELECT count(*)::int FROM public.suggest_internal_link_post_ids(
     ARRAY['aa1', 'aa2', 'aa3', 'aa4', 'aa5', 'aa6', 'aa7', 'aa8', 'aa9', 'aa10', 'aa11', 'aa12', 'bursztynowemu'])),
  0,
  'liczy się najwyżej 12 pierwszych tokenów (13. nie trafia do zapytania)'
);

SELECT is(
  (SELECT count(*)::int FROM public.suggest_internal_link_post_ids(ARRAY['kwarcytowemu', 'bursztynowemu'], 0)),
  1,
  'limit przycięty do co najmniej 1'
);

-- ── 4. Odmowy (11-16) ────────────────────────────────────────────────────────
SELECT throws_ok(
  $$ SELECT * FROM public.posts WHERE search_vector @@ to_tsquery('simple', 'kwarcytowemu') $$,
  '42501', NULL,
  'klient (nawet redakcja) nie filtruje po search_vector - kolumna bez SELECT'
);

SELECT set_config('request.jwt.claims',
  '{"sub":"c1000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
SELECT throws_ok(
  $$ SELECT * FROM public.suggest_internal_link_post_ids(ARRAY['kwarcytowemu']) $$,
  '42501', 'content: forbidden',
  'konto bez roli redakcyjnej -> 42501 (nie pusty wynik)'
);

SELECT set_config('request.jwt.claims',
  '{"sub":"c1000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
SELECT throws_ok(
  $$ SELECT * FROM public.suggest_internal_link_post_ids(ARRAY['kwarcytowemu']) $$,
  '42501', 'content: forbidden',
  'rola redakcyjna tylko w innym najemcy -> 42501'
);

SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', true);
SELECT throws_ok(
  $$ SELECT * FROM public.suggest_internal_link_post_ids(ARRAY['kwarcytowemu']) $$,
  '42501', 'content: forbidden',
  'sesja bez sub -> 42501'
);

RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM public.suggest_internal_link_post_ids(ARRAY['kwarcytowemu']) $$,
  '42501', NULL,
  'anon bez EXECUTE'
);
RESET ROLE;

-- Wpis na hasło nie jest kandydatem dla nikogo spoza redakcji: anon nie ma
-- ani EXECUTE, ani SELECT na search_vector (asercje wyżej), a has_content_access
-- dla hasła zwraca false - kontrola spójności z 20261130230000.
SELECT is(
  public.has_content_access('post', 'c1000000-0000-0000-0000-0000000000e2'),
  false,
  'treść na hasło nadal zamknięta dla has_content_access (spójność z 20261130230000)'
);

SELECT * FROM finish();
ROLLBACK;
