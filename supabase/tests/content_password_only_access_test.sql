-- pgTAP: treść na HASŁO otwiera wyłącznie hasło
-- (migracja 20261130230000_content_password_only_access.sql, skan bezpieczeństwa 2026-11-30).
--
-- Defekt. has_content_access wracała wcześnie tylko dla 'public' i 'members';
-- tryb 'password' spadał do gałęzi 'paid'. Reguła przełączona z 'paid' na
-- 'password' zachowuje stare plan_ids i min_tier_rank (panel ich nie czyści),
-- więc subskrybent planu, kupujący, konto z rangą warstwy i posiadacz
-- premium_content dostawali treść na hasło BEZ hasła przez get_entity_content
-- (SSR, nawigacja SPA, MCP get_post, /api/public/post-tts).
--
-- Fikstura celowo zostawia na regułach 'password' "zastałe" plan_ids
-- i min_tier_rank - dokładnie stan po przełączeniu trybu w panelu. Każda
-- tożsamość z sekcji 2 miałaby dostęp, gdyby reguła była 'paid' - sekcja 5
-- dowodzi tego, przełączając TE SAME reguły na 'paid' (kontrola dodatnia: bez
-- niej "false" mógłby wynikać z wadliwej fikstury, a nie z bramki).
--
--   1. kształt funkcji: SECURITY DEFINER, search_path z pg_temp, EXECUTE dla
--      anon/authenticated/service_role i NIE dla PUBLIC; weryfikacja hasła
--      wyłącznie dla service_role;
--   2. password: plan z plan_ids, zakup jednorazowy, ranga >= min_tier_rank,
--      premium_content i anon - has_content_access = false, get_entity_content
--      bez wierszy (wpis I strona);
--   3. limit darmowych artykułów (konto i gość) nie wydaje treści na hasło;
--   4. jedyna ścieżka: verify_content_password_for_tenant (service_role) -
--      dobre hasło oddaje body, złe nie;
--   5. regresja 'paid': te same reguły przełączone na 'paid' otwierają się
--      subskrybentowi, kupującemu, randze i premium_content, nie anonowi
--      i nie kontu bez uprawnień;
--   6. regresja 'members': konto najemcy tak, anon nie.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(30);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed ─────────────────────────────────────────────────────────────────────
-- Najemca testowy jest DOMYŚLNYM: anon bez nagłówka hosta dostaje
-- public_tenant_id() = is_default, konto zalogowane - najemcę z profilu.
UPDATE public.tenants SET is_default = false WHERE is_default;
INSERT INTO public.tenants (id, slug, name, is_default) VALUES
  ('c4a00000-0000-0000-0000-0000000000aa', 'pw-only-tenant', 'Password Only Tenant', true);
-- tenants_seed_membership_tiers (AFTER INSERT) zasiewa warstwy; wywołanie idempotentne.
SELECT public.seed_membership_tiers('c4a00000-0000-0000-0000-0000000000aa');

INSERT INTO auth.users (id, email) VALUES
  ('c4a00000-0000-0000-0000-000000000001', 'sub@pw-only.test'),
  ('c4a00000-0000-0000-0000-000000000002', 'buyer@pw-only.test'),
  ('c4a00000-0000-0000-0000-000000000003', 'pro@pw-only.test'),
  ('c4a00000-0000-0000-0000-000000000004', 'member@pw-only.test'),
  ('c4a00000-0000-0000-0000-000000000005', 'plain@pw-only.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('c4a00000-0000-0000-0000-000000000001', 'sub@pw-only.test', 'Sub',
   'c4a00000-0000-0000-0000-0000000000aa'),
  ('c4a00000-0000-0000-0000-000000000002', 'buyer@pw-only.test', 'Buyer',
   'c4a00000-0000-0000-0000-0000000000aa'),
  ('c4a00000-0000-0000-0000-000000000003', 'pro@pw-only.test', 'Pro',
   'c4a00000-0000-0000-0000-0000000000aa'),
  ('c4a00000-0000-0000-0000-000000000004', 'member@pw-only.test', 'Member',
   'c4a00000-0000-0000-0000-0000000000aa'),
  ('c4a00000-0000-0000-0000-000000000005', 'plain@pw-only.test', 'Plain',
   'c4a00000-0000-0000-0000-0000000000aa');

-- Plan BEZ warstwy (tier_key NULL): izoluje ścieżkę targetowania planem
-- (plan_ids) od rangi warstwy.
INSERT INTO public.access_plans (id, tenant_id, name_pl, name_en, price_cents, tier_key) VALUES
  ('c4a00000-0000-0000-0000-0000000000c1', 'c4a00000-0000-0000-0000-0000000000aa',
   'Plan', 'Plan', 4900, NULL);
INSERT INTO public.user_subscriptions (tenant_id, user_id, plan_id, status, current_period_end) VALUES
  ('c4a00000-0000-0000-0000-0000000000aa', 'c4a00000-0000-0000-0000-000000000001',
   'c4a00000-0000-0000-0000-0000000000c1', 'active', now() + interval '20 days');
-- Ranga 20 ('pro') i premium_content przy randze 10 ('member') z nadania.
INSERT INTO public.membership_grants (tenant_id, user_id, tier_key) VALUES
  ('c4a00000-0000-0000-0000-0000000000aa', 'c4a00000-0000-0000-0000-000000000003', 'pro'),
  ('c4a00000-0000-0000-0000-0000000000aa', 'c4a00000-0000-0000-0000-000000000004', 'member');

-- Strony: H jest rodzicem wpisów (posts.parent_page_id NOT NULL), C i D to
-- opublikowane strony na hasło.
INSERT INTO public.pages (id, tenant_id, slug, status, title_pl, content_pl) VALUES
  ('c4a00000-0000-0000-0000-0000000000d0', 'c4a00000-0000-0000-0000-0000000000aa',
   'pw-only-home', 'published', 'Home', NULL),
  ('c4a00000-0000-0000-0000-0000000000d3', 'c4a00000-0000-0000-0000-0000000000aa',
   'pw-only-page-rank', 'published', 'Strona C', '<p>Sekret strony C</p>'),
  ('c4a00000-0000-0000-0000-0000000000d4', 'c4a00000-0000-0000-0000-0000000000aa',
   'pw-only-page-legacy', 'published', 'Strona D', '<p>Sekret strony D</p>');

INSERT INTO public.posts (id, slug, status, tenant_id, parent_page_id, title_pl, content_pl, published_at) VALUES
  ('c4a00000-0000-0000-0000-0000000000e1', 'pw-only-post-rank', 'published',
   'c4a00000-0000-0000-0000-0000000000aa', 'c4a00000-0000-0000-0000-0000000000d0',
   'Wpis A', '<p>Sekret wpisu A</p>', now() - interval '1 day'),
  ('c4a00000-0000-0000-0000-0000000000e2', 'pw-only-post-legacy', 'published',
   'c4a00000-0000-0000-0000-0000000000aa', 'c4a00000-0000-0000-0000-0000000000d0',
   'Wpis B', '<p>Sekret wpisu B</p>', now() - interval '1 day'),
  ('c4a00000-0000-0000-0000-0000000000e5', 'pw-only-post-members', 'published',
   'c4a00000-0000-0000-0000-0000000000aa', 'c4a00000-0000-0000-0000-0000000000d0',
   'Wpis E', '<p>Dla członków</p>', now() - interval '1 day');

-- A i C: plan z plan_ids + próg rangi 20 (ścieżki planu, zakupu i rangi).
-- B i D: min_tier_rank 0 - tu w trybie 'paid' decydowałoby premium_content.
-- metering_policy 'metered' na A wymusza udział w limicie niezależnie od
-- przełączników trybów - limit i tak nie może wydać treści na hasło.
-- pgcrypto stoi w `extensions` (CI i stub.sql runnera lokalnego).
INSERT INTO public.content_access
  (tenant_id, entity_type, entity_id, mode, plan_ids, min_tier_rank, metering_policy, password_hash) VALUES
  ('c4a00000-0000-0000-0000-0000000000aa', 'post', 'c4a00000-0000-0000-0000-0000000000e1', 'password',
   '{c4a00000-0000-0000-0000-0000000000c1}', 20, 'metered',
   extensions.crypt('Tajne-2026', extensions.gen_salt('bf'))),
  ('c4a00000-0000-0000-0000-0000000000aa', 'post', 'c4a00000-0000-0000-0000-0000000000e2', 'password',
   '{c4a00000-0000-0000-0000-0000000000c1}', 0, 'inherit',
   extensions.crypt('Tajne-2026', extensions.gen_salt('bf'))),
  ('c4a00000-0000-0000-0000-0000000000aa', 'page', 'c4a00000-0000-0000-0000-0000000000d3', 'password',
   '{c4a00000-0000-0000-0000-0000000000c1}', 20, 'inherit',
   extensions.crypt('Tajne-2026', extensions.gen_salt('bf'))),
  ('c4a00000-0000-0000-0000-0000000000aa', 'page', 'c4a00000-0000-0000-0000-0000000000d4', 'password',
   '{}', 0, 'inherit',
   extensions.crypt('Tajne-2026', extensions.gen_salt('bf'))),
  ('c4a00000-0000-0000-0000-0000000000aa', 'post', 'c4a00000-0000-0000-0000-0000000000e5', 'members',
   '{}', 0, 'inherit', NULL);

-- Zakup jednorazowy WPISU i STRONY na hasło (dotąd otwierał je bez hasła).
INSERT INTO public.user_purchases (user_id, tenant_id, entity_type, entity_id, amount_cents, currency, status) VALUES
  ('c4a00000-0000-0000-0000-000000000002', 'c4a00000-0000-0000-0000-0000000000aa',
   'post', 'c4a00000-0000-0000-0000-0000000000e1', 1900, 'PLN', 'active'),
  ('c4a00000-0000-0000-0000-000000000002', 'c4a00000-0000-0000-0000-0000000000aa',
   'page', 'c4a00000-0000-0000-0000-0000000000d3', 1900, 'PLN', 'active');

-- Limit darmowych artykułów włączony i hojny dla kont i gości.
INSERT INTO public.metering_settings
  (tenant_id, enabled, member_monthly_limit, anon_monthly_limit, meter_paid, meter_members, show_counter)
VALUES
  ('c4a00000-0000-0000-0000-0000000000aa', true, 5, 5, true, true, true);

-- ── 1. Kształt funkcji (1-4) ─────────────────────────────────────────────────
SELECT ok(
  (SELECT p.prosecdef
      AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c
                   WHERE c LIKE 'search_path=%' AND c ~ '\mpg_temp\M')
     FROM pg_proc p
    WHERE p.oid = 'public.has_content_access(public.access_entity_type, uuid)'::regprocedure),
  'has_content_access: SECURITY DEFINER z pg_temp w search_path'
);

SELECT ok(
  has_function_privilege('anon', 'public.has_content_access(public.access_entity_type, uuid)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.has_content_access(public.access_entity_type, uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.has_content_access(public.access_entity_type, uuid)', 'EXECUTE'),
  'has_content_access: EXECUTE dla anon, authenticated i service_role'
);

-- PUBLIC nie jest rolą, o którą da się zapytać has_function_privilege - stąd
-- aclexplode (proacl NULL = ACL domyślny, który daje PUBLIC EXECUTE).
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM pg_proc p,
           LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     WHERE p.oid = 'public.has_content_access(public.access_entity_type, uuid)'::regprocedure
       AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'),
  'has_content_access: brak EXECUTE dla PUBLIC (grant jawny, bez założeń o stanie)'
);

SELECT ok(
  has_function_privilege('service_role',
    'public.verify_content_password_for_tenant(uuid, public.access_entity_type, uuid, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon',
    'public.verify_content_password_for_tenant(uuid, public.access_entity_type, uuid, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated',
    'public.verify_content_password_for_tenant(uuid, public.access_entity_type, uuid, text, text)', 'EXECUTE'),
  'verify_content_password_for_tenant: wyłącznie service_role (klient nie ma skrótu z pominięciem serwera)'
);

-- ── 2. Hasło nie ma zamienników (5-14) ───────────────────────────────────────
SET LOCAL ROLE authenticated;

-- Subskrypcja planu wskazanego w plan_ids.
SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000001","role":"authenticated"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e1'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d3')],
  ARRAY[false, false],
  'password: subskrypcja planu z plan_ids nie zastępuje hasła (wpis, strona)'
);
SELECT is(
  ARRAY[(SELECT count(*)::int FROM public.get_entity_content('post', 'c4a00000-0000-0000-0000-0000000000e1')),
        (SELECT count(*)::int FROM public.get_entity_content('page', 'c4a00000-0000-0000-0000-0000000000d3'))],
  ARRAY[0, 0],
  'password: get_entity_content nie oddaje body subskrybentowi (wpis, strona)'
);

-- Aktywny zakup jednorazowy TEJ treści.
SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000002","role":"authenticated"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e1'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d3')],
  ARRAY[false, false],
  'password: aktywny zakup jednorazowy nie zastępuje hasła (wpis, strona)'
);
SELECT is(
  ARRAY[(SELECT count(*)::int FROM public.get_entity_content('post', 'c4a00000-0000-0000-0000-0000000000e1')),
        (SELECT count(*)::int FROM public.get_entity_content('page', 'c4a00000-0000-0000-0000-0000000000d3'))],
  ARRAY[0, 0],
  'password: get_entity_content nie oddaje body kupującemu (wpis, strona)'
);

-- Ranga warstwy 20 >= min_tier_rank 20.
SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000003","role":"authenticated"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e1'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d3')],
  ARRAY[false, false],
  'password: ranga >= min_tier_rank nie zastępuje hasła (wpis, strona)'
);
SELECT is(
  ARRAY[(SELECT count(*)::int FROM public.get_entity_content('post', 'c4a00000-0000-0000-0000-0000000000e1')),
        (SELECT count(*)::int FROM public.get_entity_content('page', 'c4a00000-0000-0000-0000-0000000000d3'))],
  ARRAY[0, 0],
  'password: get_entity_content nie oddaje body randze (wpis, strona)'
);

-- premium_content warstwy przy min_tier_rank 0 (site licence).
SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000004","role":"authenticated"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e2'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d4')],
  ARRAY[false, false],
  'password: premium_content warstwy nie zastępuje hasła (wpis, strona)'
);
SELECT is(
  ARRAY[(SELECT count(*)::int FROM public.get_entity_content('post', 'c4a00000-0000-0000-0000-0000000000e2')),
        (SELECT count(*)::int FROM public.get_entity_content('page', 'c4a00000-0000-0000-0000-0000000000d4'))],
  ARRAY[0, 0],
  'password: get_entity_content nie oddaje body posiadaczowi premium_content (wpis, strona)'
);
RESET ROLE;

-- Anon.
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e1'),
        public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e2'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d3'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d4')],
  ARRAY[false, false, false, false],
  'password: anon bez dostępu do żadnej treści na hasło'
);
SELECT is(
  ARRAY[(SELECT count(*)::int FROM public.get_entity_content('post', 'c4a00000-0000-0000-0000-0000000000e1')),
        (SELECT count(*)::int FROM public.get_entity_content('page', 'c4a00000-0000-0000-0000-0000000000d3'))],
  ARRAY[0, 0],
  'password: anon nie dostaje body (wpis, strona)'
);
RESET ROLE;

-- ── 3. Limit darmowych artykułów nie wydaje treści na hasło (15-17) ──────────
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000001","role":"authenticated"}', true);
-- Gałąź "uprawniony" w _metered_view_consume woła has_content_access - po
-- poprawce i tak stoi za wcześniejszym wyjściem dla trybu 'password'.
SELECT results_eq(
  $$ SELECT granted, consumed, content_pl IS NULL AND content_en IS NULL
       FROM public.consume_metered_view('post', 'c4a00000-0000-0000-0000-0000000000e1') $$,
  $$ VALUES (false, false, true) $$,
  'password: consume_metered_view nie oddaje body subskrybentowi planu'
);

-- Konto bez uprawnień z wolnym limitem (0/5) i polityką 'metered'.
SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000005","role":"authenticated"}', true);
SELECT results_eq(
  $$ SELECT granted, consumed, content_pl IS NULL AND content_en IS NULL
       FROM public.consume_metered_view('post', 'c4a00000-0000-0000-0000-0000000000e1') $$,
  $$ VALUES (false, false, true) $$,
  'password: wolny limit konta nie oddaje body treści na hasło'
);
RESET ROLE;

-- Gość (tożsamość od serwera: service_role).
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT results_eq(
  $$ SELECT granted, consumed, content_pl IS NULL AND content_en IS NULL
       FROM public.consume_metered_view_visitor('c4a00000-0000-0000-0000-0000000000aa', 'post',
         'c4a00000-0000-0000-0000-0000000000e1', 'c4a00000-0000-0000-0000-0000000000ee',
         'ip:' || substr(md5('pw-only-access'), 1, 32)) $$,
  $$ VALUES (false, false, true) $$,
  'password: wolny limit gościa nie oddaje body treści na hasło'
);

-- ── 4. Jedyna ścieżka: hasło przez serwer (18-20) ────────────────────────────
SELECT results_eq(
  $$ SELECT ok, content_pl, content_en
       FROM public.verify_content_password_for_tenant(
         'c4a00000-0000-0000-0000-0000000000aa', 'post', 'c4a00000-0000-0000-0000-0000000000e1',
         'Tajne-2026', 'ip:' || md5('pw-only-access')) $$,
  $$ VALUES (true, '<p>Sekret wpisu A</p>'::text, NULL::text) $$,
  'password: poprawne hasło oddaje body wpisu (verify_content_password_for_tenant)'
);
SELECT results_eq(
  $$ SELECT ok, content_pl, blocks_data IS NULL
       FROM public.verify_content_password_for_tenant(
         'c4a00000-0000-0000-0000-0000000000aa', 'page', 'c4a00000-0000-0000-0000-0000000000d3',
         'Tajne-2026', 'ip:' || md5('pw-only-access')) $$,
  $$ VALUES (true, '<p>Sekret strony C</p>'::text, true) $$,
  'password: poprawne hasło oddaje body strony (bez blocks_data)'
);
SELECT results_eq(
  $$ SELECT ok, content_pl, content_en, builder_data, blocks_data
       FROM public.verify_content_password_for_tenant(
         'c4a00000-0000-0000-0000-0000000000aa', 'post', 'c4a00000-0000-0000-0000-0000000000e1',
         'zle-haslo', 'ip:' || md5('pw-only-access')) $$,
  $$ VALUES (false, NULL::text, NULL::text, NULL::jsonb, NULL::jsonb) $$,
  'password: złe hasło nie oddaje body'
);
RESET ROLE;

-- ── 5. Regresja 'paid': TE SAME reguły w trybie 'paid' (21-28) ───────────────
-- Kontrola dodatnia fikstury: każda tożsamość z sekcji 2 ma uprawnienie,
-- którego hasło nie uznaje - tryb 'paid' nadal je honoruje.
UPDATE public.content_access SET mode = 'paid'
 WHERE entity_id IN ('c4a00000-0000-0000-0000-0000000000e1', 'c4a00000-0000-0000-0000-0000000000e2',
                     'c4a00000-0000-0000-0000-0000000000d3', 'c4a00000-0000-0000-0000-0000000000d4');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000001","role":"authenticated"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e1'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d3')],
  ARRAY[true, true],
  'regresja paid: subskrybent planu z plan_ids ma dostęp (wpis, strona)'
);
SELECT is(
  ARRAY[(SELECT count(*)::int FROM public.get_entity_content('post', 'c4a00000-0000-0000-0000-0000000000e1')),
        (SELECT count(*)::int FROM public.get_entity_content('page', 'c4a00000-0000-0000-0000-0000000000d3'))],
  ARRAY[1, 1],
  'regresja paid: get_entity_content oddaje body subskrybentowi (wpis, strona)'
);

SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000002","role":"authenticated"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e1'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d3')],
  ARRAY[true, true],
  'regresja paid: zakup jednorazowy otwiera treść (wpis, strona)'
);

SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000003","role":"authenticated"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e1'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d3')],
  ARRAY[true, true],
  'regresja paid: ranga 20 przechodzi min_tier_rank 20 (wpis, strona)'
);

SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000004","role":"authenticated"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e2'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d4')],
  ARRAY[true, true],
  'regresja paid: premium_content otwiera treść bez progu rangi (wpis, strona)'
);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e1'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d3')],
  ARRAY[false, false],
  'regresja paid: ranga 10 nie przechodzi progu 20, premium_content go nie omija'
);

SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000005","role":"authenticated"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e1'),
        public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e2')],
  ARRAY[false, false],
  'regresja paid: konto bez planu, zakupu i warstwy nie ma dostępu'
);
RESET ROLE;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e1'),
        public.has_content_access('page', 'c4a00000-0000-0000-0000-0000000000d3')],
  ARRAY[false, false],
  'regresja paid: anon bez dostępu'
);

-- ── 6. Regresja 'members' (29-30) ────────────────────────────────────────────
SELECT is(
  public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e5'),
  false,
  'regresja members: anon bez dostępu'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"c4a00000-0000-0000-0000-000000000005","role":"authenticated"}', true);
SELECT is(
  ARRAY[public.has_content_access('post', 'c4a00000-0000-0000-0000-0000000000e5')::int,
        (SELECT count(*)::int FROM public.get_entity_content('post', 'c4a00000-0000-0000-0000-0000000000e5'))],
  ARRAY[1, 1],
  'regresja members: konto najemcy treści ma dostęp i dostaje body'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
