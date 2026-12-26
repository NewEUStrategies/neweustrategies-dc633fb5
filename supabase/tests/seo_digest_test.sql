-- pgTAP: cotygodniowe podsumowanie SEO (migracja 20261226150000).

BEGIN;
SELECT plan(18);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name) VALUES
  ('d1111111-1111-4111-8111-111111111111', 'digest-a', 'Digest A'),
  ('d2222222-2222-4222-8222-222222222222', 'digest-b', 'Digest B');
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('d1aaaaaa-0000-4000-8000-000000000001', 'digest-editor@example.com', now()),
  ('d1aaaaaa-0000-4000-8000-000000000002', 'digest-reader@example.com', now()),
  ('d1aaaaaa-0000-4000-8000-000000000003', 'digest-unconfirmed@example.com', NULL),
  ('d1aaaaaa-0000-4000-8000-000000000004', 'digest-former@example.com', now()),
  ('d1aaaaaa-0000-4000-8000-000000000005', 'digest-moved@example.com', now());
INSERT INTO public.profiles (id, tenant_id, email, display_name) VALUES
  ('d1aaaaaa-0000-4000-8000-000000000001', 'd1111111-1111-4111-8111-111111111111', 'digest-editor@example.com', 'Ada'),
  ('d1aaaaaa-0000-4000-8000-000000000002', 'd1111111-1111-4111-8111-111111111111', 'digest-reader@example.com', 'Bo'),
  ('d1aaaaaa-0000-4000-8000-000000000003', 'd1111111-1111-4111-8111-111111111111', 'digest-unconfirmed@example.com', 'Cyd'),
  ('d1aaaaaa-0000-4000-8000-000000000004', 'd1111111-1111-4111-8111-111111111111', 'digest-former@example.com', 'Dee'),
  ('d1aaaaaa-0000-4000-8000-000000000005', 'd2222222-2222-4222-8222-222222222222', 'digest-moved@example.com', 'Eli');
INSERT INTO public.user_roles (user_id, tenant_id, role) VALUES
  ('d1aaaaaa-0000-4000-8000-000000000001', 'd1111111-1111-4111-8111-111111111111', 'editor'),
  ('d1aaaaaa-0000-4000-8000-000000000003', 'd1111111-1111-4111-8111-111111111111', 'editor'),
  ('d1aaaaaa-0000-4000-8000-000000000005', 'd1111111-1111-4111-8111-111111111111', 'editor');

INSERT INTO public.pages (id, tenant_id, slug, title_pl, status) VALUES
  ('d1bbbbbb-0000-4000-8000-0000000000a1', 'd1111111-1111-4111-8111-111111111111', 'digest-drop', 'Spadek', 'published'),
  ('d1bbbbbb-0000-4000-8000-0000000000a2', 'd1111111-1111-4111-8111-111111111111', 'digest-engine', 'Reguły', 'published'),
  ('d1bbbbbb-0000-4000-8000-0000000000a3', 'd1111111-1111-4111-8111-111111111111', 'digest-old', 'Bez zmian', 'published'),
  ('d2bbbbbb-0000-4000-8000-0000000000b1', 'd2222222-2222-4222-8222-222222222222', 'digest-other', 'Obca', 'published');

-- ── Zapis i wypis ───────────────────────────────────────────────────────────

SELECT is(has_table_privilege('anon', 'public.seo_digest_subscriptions', 'SELECT'), false,
  'gość nie widzi zapisów');
SELECT is(has_column_privilege('authenticated', 'public.seo_digest_subscriptions', 'user_id', 'INSERT'),
  false, 'przeglądarka nie wskazuje, kogo zapisać');
SELECT is(has_table_privilege('authenticated', 'public.seo_digest_subscriptions', 'UPDATE'), false,
  'przeglądarka nie przestawia tygodnia wysyłki');
SELECT is(has_function_privilege('authenticated', 'public.claim_seo_digests(integer)', 'EXECUTE'), false,
  'wysyłkę zajmuje tylko serwer');
SELECT is(has_function_privilege('authenticated', 'public.content_scores_since(uuid, date)', 'EXECUTE'),
  false, 'oceny dowolnego obszaru roboczego czyta tylko serwer');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"d1aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT lives_ok($$ INSERT INTO public.seo_digest_subscriptions (lang) VALUES ('pl') $$,
  'personel zapisuje się sam');
SELECT results_eq(
  $$ SELECT user_id, tenant_id, last_week FROM public.seo_digest_subscriptions $$,
  $$ VALUES ('d1aaaaaa-0000-4000-8000-000000000001'::uuid, 'd1111111-1111-4111-8111-111111111111'::uuid,
             date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw')::date) $$,
  'osobę, obszar roboczy i bieżący tydzień ustala baza'
);
SET LOCAL request.jwt.claims = '{"sub":"d1aaaaaa-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT throws_ok($$ INSERT INTO public.seo_digest_subscriptions (lang) VALUES ('pl') $$, '42501', NULL,
  'czytelnik bez roli nie może się zapisać');
SELECT is((SELECT count(*)::int FROM public.seo_digest_subscriptions), 0, 'cudzy zapis jest niewidoczny');
DELETE FROM public.seo_digest_subscriptions;
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.seo_digest_subscriptions), 1, 'cudzego zapisu nie da się usunąć');

-- ── Wysyłka ─────────────────────────────────────────────────────────────────

SELECT is((SELECT count(*)::int FROM public.claim_seo_digests()), 0,
  'zapis w środku tygodnia czeka do poniedziałku');

INSERT INTO public.seo_digest_subscriptions (user_id, tenant_id, lang) VALUES
  ('d1aaaaaa-0000-4000-8000-000000000003', 'd1111111-1111-4111-8111-111111111111', 'pl'),
  ('d1aaaaaa-0000-4000-8000-000000000004', 'd1111111-1111-4111-8111-111111111111', 'pl'),
  ('d1aaaaaa-0000-4000-8000-000000000005', 'd1111111-1111-4111-8111-111111111111', 'pl');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"d1aaaaaa-0000-4000-8000-000000000005","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.seo_digest_subscriptions), 0,
  'po przejściu do innego obszaru zapis z poprzedniego jest niewidoczny');
RESET ROLE;
UPDATE public.seo_digest_subscriptions SET last_week = last_week - 14;
SELECT results_eq(
  $$ SELECT user_id, lang, email, display_name FROM public.claim_seo_digests() $$,
  $$ VALUES ('d1aaaaaa-0000-4000-8000-000000000001'::uuid, 'pl', 'digest-editor@example.com', 'Ada') $$,
  'dostaje tylko personel tego obszaru z potwierdzonym adresem'
);
SELECT is((SELECT count(*)::int FROM public.claim_seo_digests()), 0, 'w tym samym tygodniu nie ma drugiej wysyłki');

-- ── Oceny ───────────────────────────────────────────────────────────────────

-- Dzień oceny ustala wyzwalacz, więc starsze dni wpisujemy przy wyłączonych wyzwalaczach.
ALTER TABLE public.content_scores DISABLE TRIGGER USER;
INSERT INTO public.content_scores
  (tenant_id, entity_type, entity_id, lang, scored_on, score, open_checks, engine_version, content_updated_at)
VALUES
  ('d1111111-1111-4111-8111-111111111111', 'page', 'd1bbbbbb-0000-4000-8000-0000000000a1', 'pl', '2026-01-02', 90, 1, 1, now()),
  ('d1111111-1111-4111-8111-111111111111', 'page', 'd1bbbbbb-0000-4000-8000-0000000000a1', 'pl', '2026-01-10', 82, 1, 1, now()),
  ('d1111111-1111-4111-8111-111111111111', 'page', 'd1bbbbbb-0000-4000-8000-0000000000a1', 'pl', '2026-01-20', 60, 1, 1, now()),
  ('d1111111-1111-4111-8111-111111111111', 'page', 'd1bbbbbb-0000-4000-8000-0000000000a2', 'pl', '2026-01-10', 90, 1, 1, now()),
  ('d1111111-1111-4111-8111-111111111111', 'page', 'd1bbbbbb-0000-4000-8000-0000000000a2', 'pl', '2026-01-20', 50, 1, 2, now()),
  ('d1111111-1111-4111-8111-111111111111', 'page', 'd1bbbbbb-0000-4000-8000-0000000000a3', 'pl', '2026-01-10', 40, 1, 1, now()),
  ('d2222222-2222-4222-8222-222222222222', 'page', 'd2bbbbbb-0000-4000-8000-0000000000b1', 'pl', '2026-01-20', 10, 1, 1, now());
ALTER TABLE public.content_scores ENABLE TRIGGER USER;

SELECT results_eq(
  $$ SELECT entity_id, score, previous FROM public.content_scores_since(
       'd1111111-1111-4111-8111-111111111111', '2026-01-14') ORDER BY entity_id $$,
  $$ VALUES ('d1bbbbbb-0000-4000-8000-0000000000a1'::uuid, 60::smallint, 82::smallint),
            ('d1bbbbbb-0000-4000-8000-0000000000a2'::uuid, 50::smallint, NULL::smallint) $$,
  'ocena z tego tygodnia i ostatnia wcześniejsza tej samej wersji silnika; bez cudzych i bez niezmienionych'
);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"d1aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT lives_ok($$ DELETE FROM public.seo_digest_subscriptions $$, 'wypis nie wymaga niczyjej zgody');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.seo_digest_subscriptions
            WHERE user_id = 'd1aaaaaa-0000-4000-8000-000000000001'), 0, 'po wypisie nie ma wiersza');
DELETE FROM auth.users WHERE id = 'd1aaaaaa-0000-4000-8000-000000000004';
SELECT is((SELECT count(*)::int FROM public.seo_digest_subscriptions
            WHERE user_id = 'd1aaaaaa-0000-4000-8000-000000000004'), 0, 'zapis znika razem z kontem');

SELECT * FROM finish();
ROLLBACK;
