-- pgTAP: własny profil autora zakłada tylko konto z rolą redakcyjną w najemcy
-- (migracja 20261130230300_author_profile_insert_role_gate.sql, skan bezpieczeństwa 2026-11-30).
--
-- Defekt. Polityka INSERT "Owners can insert own author profile" sprawdzała
-- tylko user_id = auth.uid() i tenant_id = current_tenant_id(). Sam wiersz
-- author_profiles daje status eksperta (is_expert_user), który omija bramki
-- czatu z ekspertami - każdy zalogowany członek nadawał go sobie jednym zapisem.
--
--   1. kształt polityki: INSERT dla authenticated, WITH CHECK wymaga has_role
--      (author/editor/admin/super_admin) i nadal wiąże tenanta;
--   2. konto bez roli: INSERT własnego wiersza -> 42501, wiersz nie powstaje;
--   3. rola author / editor w najemcy domowym: INSERT przechodzi;
--   4. rola wyłącznie w INNYM najemcy: 42501 (dla wiersza w najemcy domowym
--      i w najemcy roli - has_role liczy rolę w najemcy z profilu);
--   5. właściciel istniejącego wiersza bez roli: zwykły UPDATE przechodzi,
--      upsert (INSERT ... ON CONFLICT DO UPDATE) -> 42501, bo PostgreSQL
--      sprawdza WITH CHECK polityki INSERT na proponowanym wierszu także wtedy,
--      gdy wygrywa gałąź UPDATE (stąd klient robi najpierw UPDATE);
--   6. administrator najemcy nadal zakłada profil innemu kontu (polityka
--      "Admins can manage tenant author profiles").
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(16);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── 1. Kształt polityki (1-2) ────────────────────────────────────────────────
SELECT is(
  (SELECT cmd || ' ' || array_to_string(roles, ',') FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'author_profiles'
      AND policyname = 'Owners can insert own author profile'),
  'INSERT authenticated',
  'polityka INSERT właściciela istnieje i dotyczy wyłącznie authenticated'
);

SELECT ok(
  (SELECT with_check ~ 'has_role'
      AND with_check ~ '''author''::app_role'
      AND with_check ~ '''editor''::app_role'
      AND with_check ~ '''admin''::app_role'
      AND with_check ~ '''super_admin''::app_role'
      AND with_check ~ 'current_tenant_id'
      AND with_check ~ 'auth\.uid'
     FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'author_profiles'
      AND policyname = 'Owners can insert own author profile'),
  'WITH CHECK wymaga roli redakcyjnej (has_role author/editor/admin/super_admin) i nadal wiąże właściciela i tenanta'
);

-- ── Seed ─────────────────────────────────────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('a9000000-0000-0000-0000-0000000000aa', 'ap-role-gate-a', 'Author Role Gate A'),
  ('a9000000-0000-0000-0000-0000000000bb', 'ap-role-gate-b', 'Author Role Gate B');

INSERT INTO auth.users (id, email) VALUES
  ('a9000000-0000-0000-0000-000000000001', 'member@ap-role.test'),
  ('a9000000-0000-0000-0000-000000000002', 'author@ap-role.test'),
  ('a9000000-0000-0000-0000-000000000003', 'editor@ap-role.test'),
  ('a9000000-0000-0000-0000-000000000004', 'role-in-b@ap-role.test'),
  ('a9000000-0000-0000-0000-000000000005', 'legacy-owner@ap-role.test'),
  ('a9000000-0000-0000-0000-000000000006', 'admin@ap-role.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id)
SELECT u.id, u.email, split_part(u.email, '@', 1), 'a9000000-0000-0000-0000-0000000000aa'
  FROM auth.users u
 WHERE u.email LIKE '%@ap-role.test';

-- Role są ważne W NAJEMCY (has_role porównuje z current_tenant_id()).
-- Konto ...04 ma profil w A, a rolę author wyłącznie w B.
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('a9000000-0000-0000-0000-000000000002', 'author', 'a9000000-0000-0000-0000-0000000000aa'),
  ('a9000000-0000-0000-0000-000000000003', 'editor', 'a9000000-0000-0000-0000-0000000000aa'),
  ('a9000000-0000-0000-0000-000000000004', 'author', 'a9000000-0000-0000-0000-0000000000bb'),
  ('a9000000-0000-0000-0000-000000000006', 'admin',  'a9000000-0000-0000-0000-0000000000aa');

-- Właściciel bez roli z wierszem założonym wcześniej (zaproszenie, provisioning
-- albo stan sprzed poprawki) - wiersz NIEpubliczny, żeby polityki odczytu
-- publicznego niczego nie przykrywały.
INSERT INTO public.author_profiles (user_id, tenant_id, job_title, is_public) VALUES
  ('a9000000-0000-0000-0000-000000000005', 'a9000000-0000-0000-0000-0000000000aa', 'Analityk', false);

SET LOCAL ROLE authenticated;

-- ── 2. Konto bez roli (3-4) ──────────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
SELECT throws_ok(
  $$ INSERT INTO public.author_profiles (user_id, tenant_id, job_title, is_public)
     VALUES ('a9000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-0000000000aa', 'Ekspert', false) $$,
  '42501', NULL,
  'konto bez roli redakcyjnej nie zakłada sobie profilu autora (status eksperta)'
);
SELECT throws_ok(
  $$ INSERT INTO public.author_profiles (user_id, job_title, is_public)
     VALUES ('a9000000-0000-0000-0000-000000000001', 'Ekspert', false) $$,
  '42501', NULL,
  'konto bez roli: także z tenant_id uzupełnianym przez wyzwalacz'
);

-- ── 3. Rola redakcyjna w najemcy domowym (5-6) ──────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
SELECT lives_ok(
  $$ INSERT INTO public.author_profiles (user_id, tenant_id, job_title, is_public)
     VALUES ('a9000000-0000-0000-0000-000000000002', 'a9000000-0000-0000-0000-0000000000aa', 'Autor', false) $$,
  'rola author w najemcy domowym: profil autora powstaje'
);

SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
SELECT lives_ok(
  $$ INSERT INTO public.author_profiles (user_id, tenant_id, job_title, is_public)
     VALUES ('a9000000-0000-0000-0000-000000000003', 'a9000000-0000-0000-0000-0000000000aa', 'Redaktor', false) $$,
  'rola editor w najemcy domowym: profil autora powstaje'
);

-- ── 4. Rola wyłącznie w innym najemcy (7-8) ─────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-000000000004","role":"authenticated"}', true);
SELECT throws_ok(
  $$ INSERT INTO public.author_profiles (user_id, tenant_id, job_title, is_public)
     VALUES ('a9000000-0000-0000-0000-000000000004', 'a9000000-0000-0000-0000-0000000000aa', 'Gość', false) $$,
  '42501', NULL,
  'rola author tylko w najemcy B: brak profilu w najemcy domowym A'
);
SELECT throws_ok(
  $$ INSERT INTO public.author_profiles (user_id, tenant_id, job_title, is_public)
     VALUES ('a9000000-0000-0000-0000-000000000004', 'a9000000-0000-0000-0000-0000000000bb', 'Gość', false) $$,
  '42501', NULL,
  'rola author tylko w najemcy B: wiersz w B też odrzucony (najemca z profilu, nie z ładunku)'
);

-- ── 5. Właściciel istniejącego wiersza bez roli (9-12) ───────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-000000000005","role":"authenticated"}', true);
SELECT lives_ok(
  $$ UPDATE public.author_profiles SET job_title = 'Starszy analityk'
      WHERE user_id = 'a9000000-0000-0000-0000-000000000005' $$,
  'właściciel bez roli: zwykły UPDATE własnego wiersza przechodzi (polityka UPDATE bez zmian)'
);
SELECT throws_ok(
  $$ INSERT INTO public.author_profiles (user_id, tenant_id, job_title, is_public)
     VALUES ('a9000000-0000-0000-0000-000000000005', 'a9000000-0000-0000-0000-0000000000aa', 'Upsert', false)
     ON CONFLICT (user_id) DO UPDATE SET job_title = EXCLUDED.job_title $$,
  '42501', NULL,
  'właściciel bez roli: upsert odrzucony - WITH CHECK polityki INSERT działa także na gałęzi DO UPDATE'
);
RESET ROLE;
SELECT is(
  (SELECT job_title FROM public.author_profiles WHERE user_id = 'a9000000-0000-0000-0000-000000000005'),
  'Starszy analityk',
  'właściciel bez roli: wiersz ma wartość z UPDATE, odrzucony upsert niczego nie zmienił'
);
SET LOCAL ROLE authenticated;

-- Kontrola dodatnia upsertu: z rolą ta sama ścieżka przechodzi.
SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
SELECT lives_ok(
  $$ INSERT INTO public.author_profiles (user_id, tenant_id, job_title, is_public)
     VALUES ('a9000000-0000-0000-0000-000000000002', 'a9000000-0000-0000-0000-0000000000aa', 'Starszy autor', false)
     ON CONFLICT (user_id) DO UPDATE SET job_title = EXCLUDED.job_title $$,
  'rola author: upsert własnego wiersza przechodzi'
);

-- ── 6. Administrator najemcy (13-14) ─────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-000000000006","role":"authenticated"}', true);
SELECT lives_ok(
  $$ INSERT INTO public.author_profiles (user_id, tenant_id, job_title, is_public)
     VALUES ('a9000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-0000000000aa', 'Ekspert', false) $$,
  'administrator najemcy zakłada profil autora innemu kontu (polityka administratora)'
);
SELECT throws_ok(
  $$ INSERT INTO public.author_profiles (user_id, tenant_id, job_title, is_public)
     VALUES ('a9000000-0000-0000-0000-000000000004', 'a9000000-0000-0000-0000-0000000000bb', 'Obcy', false) $$,
  '42501', NULL,
  'administrator najemcy A nie zakłada profilu w najemcy B'
);
RESET ROLE;

-- ── Stan końcowy (15-16) ─────────────────────────────────────────────────────
SELECT results_eq(
  $$ SELECT user_id::text, job_title FROM public.author_profiles
      WHERE user_id::text LIKE 'a9000000-0000-0000-0000-00000000000%' ORDER BY user_id $$,
  $$ VALUES ('a9000000-0000-0000-0000-000000000001'::text, 'Ekspert'::text),
            ('a9000000-0000-0000-0000-000000000002', 'Starszy autor'),
            ('a9000000-0000-0000-0000-000000000003', 'Redaktor'),
            ('a9000000-0000-0000-0000-000000000005', 'Starszy analityk') $$,
  'wiersze powstały wyłącznie ścieżkami uprawnionymi (rola redakcyjna, administrator, wcześniejszy wiersz)'
);
SELECT is(
  (SELECT count(*)::int FROM public.author_profiles WHERE user_id = 'a9000000-0000-0000-0000-000000000004'),
  0,
  'rola z innego najemcy nie zostawiła wiersza'
);

SELECT * FROM finish();
ROLLBACK;
