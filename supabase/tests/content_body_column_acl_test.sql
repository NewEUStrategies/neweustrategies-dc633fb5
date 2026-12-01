-- pgTAP: treść wpisów i stron czytelna wyłącznie bramkowanymi funkcjami
-- (migracja 20261130230100_content_body_column_acl.sql, skan bezpieczeństwa 2026-11-30).
--
-- Defekt. 20260709101942 i 20260709151903 nadały z powrotem TABELARYCZNY
-- SELECT na posts/pages (anon, authenticated), przykrywając kolumnowy ACL
-- z 20260702200000. Uprawnienie tabelaryczne spełnia kontrolę dostępu dla
-- KAŻDEJ kolumny, więc pod polityką RLS „Public reads published posts/pages"
-- anon czytał wprost przez PostgREST content_pl/content_en/builder_data/
-- blocks_data opublikowanej treści płatnej, członkowskiej i na hasło, a do
-- tego search_vector (tsvector treści z pozycjami słów) i kolumny
-- rozliczalności treści sponsorowanej.
--
--   1. ACL: brak tabelarycznego SELECT dla anon/authenticated; brak SELECT na
--      każdej kolumnie treści, search_vector i kolumnach rozliczalności;
--      kolumny prezentacyjne nadal czytelne; INSERT/UPDATE/DELETE dla
--      authenticated bez zmian (pilnuje ich RLS); service_role bez zmian;
--   2. zachowanie: SELECT kolumny treści (i `select=*`) pod anon/authenticated
--      kończy się 42501, a lista wpisów z kolumn prezentacyjnych działa;
--   3. czytelnik: get_entity_content nadal oddaje body wpisu publicznego;
--   4. redakcja: get_entity_bodies_for_edit (NOWA) - kształt i granty; członek
--      redakcji dostaje treść SWOJEGO najemcy (także szkic i treść na hasło),
--      strona bez blocks_data, cudzy najemca odfiltrowany; konto bez roli
--      redakcyjnej i rola z innego najemcy -> 42501; anon bez EXECUTE;
--      > 1000 id i typ 'media' -> 22023; pusta tablica i NULL -> 0 wierszy;
--      get_post_for_edit nadal oddaje pełny wiersz redakcji.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(30);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── 1. ACL (1-6) ─────────────────────────────────────────────────────────────
SELECT is_empty(
  $$ SELECT r.role || ' ' || t.tbl
       FROM unnest(ARRAY['anon', 'authenticated']) AS r(role),
            unnest(ARRAY['public.posts', 'public.pages']) AS t(tbl)
      WHERE has_table_privilege(r.role, t.tbl, 'SELECT') $$,
  'anon i authenticated nie mają TABELARYCZNEGO SELECT na posts/pages (spełniałby ACL każdej kolumny)'
);

-- Lista wprost, nie z migracji: asercja ma się wyłożyć, gdy ktoś nada którąś
-- z tych kolumn z powrotem (np. tabelarycznym GRANT SELECT).
SELECT is_empty(
  $$ SELECT r.role || ' ' || c.tbl || '.' || c.col
       FROM unnest(ARRAY['anon', 'authenticated']) AS r(role),
            (VALUES ('public.posts', 'content_pl'), ('public.posts', 'content_en'),
                    ('public.posts', 'builder_data'), ('public.posts', 'blocks_data'),
                    ('public.posts', 'search_vector'),
                    ('public.posts', 'sponsored_order_ref'), ('public.posts', 'sponsored_marked_by'),
                    ('public.posts', 'sponsored_marked_at'),
                    ('public.pages', 'content_pl'), ('public.pages', 'content_en'),
                    ('public.pages', 'builder_data'), ('public.pages', 'search_vector')) AS c(tbl, col)
      WHERE has_column_privilege(r.role, c.tbl, c.col, 'SELECT') $$,
  'kolumny treści, search_vector i rozliczalności sponsorowanej bez SELECT dla anon/authenticated'
);

SELECT is_empty(
  $$ SELECT r.role || ' public.posts.' || c.col
       FROM unnest(ARRAY['anon', 'authenticated']) AS r(role),
            unnest(ARRAY['id', 'slug', 'tenant_id', 'status', 'title_pl', 'title_en', 'excerpt_pl',
                         'excerpt_en', 'cover_image_url', 'published_at', 'parent_page_id', 'author_id',
                         'post_format', 'is_sponsored', 'sponsored_kind',
                         'sponsored_advertiser_name']) AS c(col)
      WHERE NOT has_column_privilege(r.role, 'public.posts', c.col, 'SELECT') $$,
  'kolumny prezentacyjne wpisów nadal czytelne dla anon/authenticated (karty, listy, oznaczenie sponsoringu)'
);

SELECT is_empty(
  $$ SELECT r.role || ' public.pages.' || c.col
       FROM unnest(ARRAY['anon', 'authenticated']) AS r(role),
            unnest(ARRAY['id', 'slug', 'tenant_id', 'status', 'title_pl', 'title_en', 'excerpt_pl',
                         'cover_image_url', 'published_at', 'parent_id', 'template_type']) AS c(col)
      WHERE NOT has_column_privilege(r.role, 'public.pages', c.col, 'SELECT') $$,
  'kolumny prezentacyjne stron nadal czytelne dla anon/authenticated'
);

SELECT is_empty(
  $$ SELECT t.tbl || ' ' || p.priv
       FROM unnest(ARRAY['public.posts', 'public.pages']) AS t(tbl),
            unnest(ARRAY['INSERT', 'UPDATE', 'DELETE']) AS p(priv)
      WHERE NOT has_table_privilege('authenticated', t.tbl, p.priv) $$,
  'authenticated zachowuje INSERT/UPDATE/DELETE na posts/pages (zapisy pilnuje RLS)'
);

-- Funkcje serwera (supabaseAdmin) czytają treść z najemcą przypiętym na serwerze.
SELECT is_empty(
  $$ SELECT c.tbl || '.' || c.col
       FROM (VALUES ('public.posts', 'content_pl'), ('public.posts', 'blocks_data'),
                    ('public.posts', 'sponsored_order_ref'),
                    ('public.pages', 'content_pl'), ('public.pages', 'builder_data')) AS c(tbl, col)
      WHERE NOT has_column_privilege('service_role', c.tbl, c.col, 'SELECT') $$,
  'service_role bez zmian: czyta kolumny treści i rozliczalności posts/pages'
);

-- ── Seed: dwóch najemców, redakcja w A, szkic, hasło, strona ─────────────────
UPDATE public.tenants SET is_default = false WHERE is_default;
INSERT INTO public.tenants (id, slug, name, is_default) VALUES
  ('cb000000-0000-0000-0000-0000000000aa', 'body-acl-a', 'Body ACL A', true),
  ('cb000000-0000-0000-0000-0000000000bb', 'body-acl-b', 'Body ACL B', false);

INSERT INTO auth.users (id, email) VALUES
  ('cb000000-0000-0000-0000-000000000001', 'author-a@body-acl.test'),
  ('cb000000-0000-0000-0000-000000000002', 'reader-a@body-acl.test'),
  ('cb000000-0000-0000-0000-000000000003', 'author-b-only@body-acl.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('cb000000-0000-0000-0000-000000000001', 'author-a@body-acl.test', 'Author A',
   'cb000000-0000-0000-0000-0000000000aa'),
  ('cb000000-0000-0000-0000-000000000002', 'reader-a@body-acl.test', 'Reader A',
   'cb000000-0000-0000-0000-0000000000aa'),
  -- Profil w A, rola redakcyjna wyłącznie w B: is_staff() liczy rolę
  -- w najemcy z profilu, więc ta rola nic tu nie otwiera.
  ('cb000000-0000-0000-0000-000000000003', 'author-b-only@body-acl.test', 'Author B only',
   'cb000000-0000-0000-0000-0000000000aa');

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('cb000000-0000-0000-0000-000000000001', 'author', 'cb000000-0000-0000-0000-0000000000aa'),
  ('cb000000-0000-0000-0000-000000000003', 'author', 'cb000000-0000-0000-0000-0000000000bb');

INSERT INTO public.pages (id, tenant_id, slug, status, title_pl, content_pl, content_en, builder_data) VALUES
  ('cb000000-0000-0000-0000-0000000000d0', 'cb000000-0000-0000-0000-0000000000aa',
   'body-acl-home', 'published', 'Strona A', '<p>Treść strony A</p>', '<p>Page A body</p>',
   '{"blocks":[]}'::jsonb),
  ('cb000000-0000-0000-0000-0000000000d9', 'cb000000-0000-0000-0000-0000000000bb',
   'body-acl-home-b', 'published', 'Strona B', '<p>Treść strony B</p>', NULL, NULL);

INSERT INTO public.posts (id, slug, status, tenant_id, parent_page_id, title_pl, excerpt_pl,
                          content_pl, content_en, blocks_data, published_at) VALUES
  ('cb000000-0000-0000-0000-0000000000e1', 'body-acl-public', 'published',
   'cb000000-0000-0000-0000-0000000000aa', 'cb000000-0000-0000-0000-0000000000d0',
   'Publiczny', 'Zajawka publiczna', '<p>Treść publiczna</p>', '<p>Public body</p>',
   '{"v":1}'::jsonb, now() - interval '1 day'),
  ('cb000000-0000-0000-0000-0000000000e2', 'body-acl-password', 'published',
   'cb000000-0000-0000-0000-0000000000aa', 'cb000000-0000-0000-0000-0000000000d0',
   'Na hasło', 'Zajawka na hasło', '<p>Treść na hasło</p>', NULL,
   NULL, now() - interval '1 day'),
  ('cb000000-0000-0000-0000-0000000000e3', 'body-acl-draft', 'draft',
   'cb000000-0000-0000-0000-0000000000aa', 'cb000000-0000-0000-0000-0000000000d0',
   'Szkic', NULL, '<p>Treść szkicu</p>', NULL,
   NULL, NULL),
  ('cb000000-0000-0000-0000-0000000000e9', 'body-acl-b', 'published',
   'cb000000-0000-0000-0000-0000000000bb', 'cb000000-0000-0000-0000-0000000000d9',
   'Wpis B', NULL, '<p>Treść najemcy B</p>', NULL,
   NULL, now() - interval '1 day');

INSERT INTO public.content_access (tenant_id, entity_type, entity_id, mode, password_hash) VALUES
  ('cb000000-0000-0000-0000-0000000000aa', 'post', 'cb000000-0000-0000-0000-0000000000e2', 'password',
   extensions.crypt('Tajne-2026', extensions.gen_salt('bf')));

-- ── 2. Zachowanie pod rolą klienta (7-11) ───────────────────────────────────
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT throws_ok(
  $$ SELECT content_pl FROM public.posts WHERE slug = 'body-acl-password' $$,
  '42501', NULL,
  'anon: SELECT content_pl z posts kończy się 42501 (PostgREST ?select=content_pl)'
);
SELECT throws_ok(
  $$ SELECT * FROM public.pages WHERE slug = 'body-acl-home' $$,
  '42501', NULL,
  'anon: SELECT * z pages kończy się 42501 (PostgREST ?select=*)'
);
SELECT results_eq(
  $$ SELECT slug, title_pl, excerpt_pl FROM public.posts
      WHERE tenant_id = 'cb000000-0000-0000-0000-0000000000aa' ORDER BY slug $$,
  $$ VALUES ('body-acl-password'::text, 'Na hasło'::text, 'Zajawka na hasło'::text),
            ('body-acl-public', 'Publiczny', 'Zajawka publiczna') $$,
  'anon: lista opublikowanych wpisów z kolumn prezentacyjnych działa (RLS bez zmian)'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"cb000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
SELECT throws_ok(
  $$ SELECT builder_data FROM public.pages WHERE slug = 'body-acl-home' $$,
  '42501', NULL,
  'authenticated (także redakcja): SELECT builder_data z pages kończy się 42501 - treść tylko przez RPC'
);
SELECT throws_ok(
  $$ SELECT search_vector FROM public.posts WHERE slug = 'body-acl-public' $$,
  '42501', NULL,
  'authenticated: search_vector (odtwarzalny tekst treści) niedostępny wprost'
);
RESET ROLE;

-- ── 3. Czytelnik: bramkowana ścieżka nadal działa (12-13) ────────────────────
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT results_eq(
  $$ SELECT content_pl, content_en FROM public.get_entity_content('post', 'cb000000-0000-0000-0000-0000000000e1') $$,
  $$ VALUES ('<p>Treść publiczna</p>'::text, '<p>Public body</p>'::text) $$,
  'anon: get_entity_content oddaje body wpisu publicznego'
);
SELECT is(
  (SELECT count(*)::int FROM public.get_entity_content('post', 'cb000000-0000-0000-0000-0000000000e2')),
  0,
  'anon: get_entity_content nie oddaje body wpisu na hasło'
);
RESET ROLE;

-- ── 4. get_entity_bodies_for_edit (14-30) ────────────────────────────────────
SELECT ok(
  (SELECT p.prosecdef
      AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c
                   WHERE c LIKE 'search_path=%' AND c ~ '\mpg_temp\M')
     FROM pg_proc p
    WHERE p.oid = 'public.get_entity_bodies_for_edit(public.access_entity_type, uuid[])'::regprocedure),
  'get_entity_bodies_for_edit: SECURITY DEFINER z pg_temp w search_path'
);
SELECT ok(
  has_function_privilege('authenticated',
    'public.get_entity_bodies_for_edit(public.access_entity_type, uuid[])', 'EXECUTE')
  AND has_function_privilege('service_role',
    'public.get_entity_bodies_for_edit(public.access_entity_type, uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('anon',
    'public.get_entity_bodies_for_edit(public.access_entity_type, uuid[])', 'EXECUTE')
  AND NOT EXISTS (
    SELECT 1 FROM pg_proc p,
           LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     WHERE p.oid = 'public.get_entity_bodies_for_edit(public.access_entity_type, uuid[])'::regprocedure
       AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'),
  'get_entity_bodies_for_edit: EXECUTE dla authenticated i service_role, nie dla anon ani PUBLIC'
);

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM public.get_entity_bodies_for_edit('post', ARRAY['cb000000-0000-0000-0000-0000000000e1']::uuid[]) $$,
  '42501', NULL,
  'anon: wywołanie get_entity_bodies_for_edit odrzucone (brak EXECUTE)'
);
RESET ROLE;

-- Członek redakcji najemcy A.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"cb000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

SELECT results_eq(
  $$ SELECT entity_id, content_pl, content_en, blocks_data
       FROM public.get_entity_bodies_for_edit('post', ARRAY[
         'cb000000-0000-0000-0000-0000000000e1', 'cb000000-0000-0000-0000-0000000000e2',
         'cb000000-0000-0000-0000-0000000000e3']::uuid[])
      ORDER BY entity_id $$,
  $$ VALUES ('cb000000-0000-0000-0000-0000000000e1'::uuid, '<p>Treść publiczna</p>'::text,
             '<p>Public body</p>'::text, '{"v":1}'::jsonb),
            ('cb000000-0000-0000-0000-0000000000e2'::uuid, '<p>Treść na hasło</p>', NULL, NULL),
            ('cb000000-0000-0000-0000-0000000000e3'::uuid, '<p>Treść szkicu</p>', NULL, NULL) $$,
  'redakcja: treść wpisów własnego najemcy - publiczny, na hasło i szkic'
);
SELECT results_eq(
  $$ SELECT entity_id FROM public.get_entity_bodies_for_edit('post', ARRAY[
       'cb000000-0000-0000-0000-0000000000e1', 'cb000000-0000-0000-0000-0000000000e9']::uuid[]) $$,
  $$ VALUES ('cb000000-0000-0000-0000-0000000000e1'::uuid) $$,
  'redakcja: id wpisu innego najemcy odfiltrowane (najemca z profilu, nie z ładunku)'
);
SELECT results_eq(
  $$ SELECT entity_id, content_pl, content_en, builder_data, blocks_data IS NULL
       FROM public.get_entity_bodies_for_edit('page', ARRAY[
         'cb000000-0000-0000-0000-0000000000d0', 'cb000000-0000-0000-0000-0000000000d9']::uuid[]) $$,
  $$ VALUES ('cb000000-0000-0000-0000-0000000000d0'::uuid, '<p>Treść strony A</p>'::text,
             '<p>Page A body</p>'::text, '{"blocks":[]}'::jsonb, true) $$,
  'redakcja: strona własnego najemcy z blocks_data NULL, strona najemcy B odfiltrowana'
);
SELECT is(
  (SELECT count(*)::int FROM public.get_entity_bodies_for_edit('post', ARRAY[]::uuid[])),
  0,
  'redakcja: pusta tablica id -> 0 wierszy'
);
SELECT is(
  (SELECT count(*)::int FROM public.get_entity_bodies_for_edit('post', NULL)),
  0,
  'redakcja: NULL zamiast tablicy -> 0 wierszy'
);
SELECT throws_ok(
  $$ SELECT * FROM public.get_entity_bodies_for_edit('post',
       ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 1001))) $$,
  '22023', 'content: too many ids (max 1000)',
  'redakcja: 1001 id -> 22023'
);
SELECT lives_ok(
  $$ SELECT * FROM public.get_entity_bodies_for_edit('post',
       ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 1000))) $$,
  'redakcja: 1000 id mieści się w limicie'
);
SELECT throws_ok(
  $$ SELECT * FROM public.get_entity_bodies_for_edit('media', ARRAY['cb000000-0000-0000-0000-0000000000e1']::uuid[]) $$,
  '22023', NULL,
  'redakcja: typ media -> 22023'
);
SELECT results_eq(
  $$ SELECT content_pl FROM public.get_post_for_edit('body-acl-password') $$,
  $$ VALUES ('<p>Treść na hasło</p>'::text) $$,
  'redakcja: get_post_for_edit nadal oddaje pełny wiersz (edytor po slugu)'
);

-- Konto najemcy A bez roli redakcyjnej.
SELECT set_config('request.jwt.claims',
  '{"sub":"cb000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
SELECT throws_ok(
  $$ SELECT * FROM public.get_entity_bodies_for_edit('post', ARRAY['cb000000-0000-0000-0000-0000000000e2']::uuid[]) $$,
  '42501', 'content: forbidden',
  'konto bez roli redakcyjnej: 42501 (błąd, nie pusty wynik)'
);
SELECT throws_ok(
  $$ SELECT * FROM public.get_entity_bodies_for_edit('post', ARRAY[]::uuid[]) $$,
  '42501', 'content: forbidden',
  'konto bez roli redakcyjnej: 42501 także przy pustej tablicy (bramka przed walidacją)'
);

-- Rola redakcyjna wyłącznie w innym najemcy niż profil.
SELECT set_config('request.jwt.claims',
  '{"sub":"cb000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
SELECT throws_ok(
  $$ SELECT * FROM public.get_entity_bodies_for_edit('post', ARRAY['cb000000-0000-0000-0000-0000000000e9']::uuid[]) $$,
  '42501', 'content: forbidden',
  'rola author tylko w najemcy B przy profilu w A: 42501'
);

-- Wywołanie bez tożsamości (sesja wygasła, rola authenticated bez sub).
SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', true);
SELECT throws_ok(
  $$ SELECT * FROM public.get_entity_bodies_for_edit('post', ARRAY['cb000000-0000-0000-0000-0000000000e1']::uuid[]) $$,
  '42501', 'content: forbidden',
  'authenticated bez sub: 42501'
);

-- Rola redakcyjna nie otwiera tabeli: szkic redakcja czyta wyłącznie przez RPC.
SELECT set_config('request.jwt.claims',
  '{"sub":"cb000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
SELECT throws_ok(
  $$ SELECT content_pl FROM public.posts WHERE id = 'cb000000-0000-0000-0000-0000000000e3' $$,
  '42501', NULL,
  'redakcja: szkic nadal niedostępny wprost z tabeli (tylko przez RPC)'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
