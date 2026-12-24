-- pgTAP: kto może dopisać wersję do historii wpisu i strony
-- (migracja 20261224111000).
--
-- Polityka „revisions tenant insert" sprawdzała tylko najemcę i autora wiersza,
-- więc konto czytelnika wstawiało przez REST wersję z podstawioną treścią,
-- a redakcja mogła ją przywrócić. Test pilnuje, że:
--   1. czytelnik i konto bez roli redakcyjnej nie dopiszą niczego,
--   2. autor dopisze wersję tylko WŁASNEJ treści, redakcja - każdej w swoim
--      obszarze, a nikt - treści obcego obszaru ani nieistniejącej,
--   3. nikt nie poda cudzego `author_id` ani własnego `created_at`.

BEGIN;
SELECT plan(14);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed (jako właściciel; RLS pomijane) ────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('a7111111-1111-4111-8111-111111111111', 'rev-guard-a', 'Rev Guard A'),
  ('a7222222-2222-4222-8222-222222222222', 'rev-guard-b', 'Rev Guard B');

INSERT INTO auth.users (id, email) VALUES
  ('a7000000-0000-4000-8000-0000000000e1', 'editor@rev-guard.test'),
  ('a7000000-0000-4000-8000-0000000000f1', 'author@rev-guard.test'),
  ('a7000000-0000-4000-8000-0000000000f2', 'author2@rev-guard.test'),
  ('a7000000-0000-4000-8000-0000000000c1', 'reader@rev-guard.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('a7000000-0000-4000-8000-0000000000e1', 'editor@rev-guard.test', 'Editor',
   'a7111111-1111-4111-8111-111111111111'),
  ('a7000000-0000-4000-8000-0000000000f1', 'author@rev-guard.test', 'Author',
   'a7111111-1111-4111-8111-111111111111'),
  ('a7000000-0000-4000-8000-0000000000f2', 'author2@rev-guard.test', 'Author 2',
   'a7111111-1111-4111-8111-111111111111'),
  ('a7000000-0000-4000-8000-0000000000c1', 'reader@rev-guard.test', 'Reader',
   'a7111111-1111-4111-8111-111111111111');

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('a7000000-0000-4000-8000-0000000000e1', 'editor', 'a7111111-1111-4111-8111-111111111111'),
  ('a7000000-0000-4000-8000-0000000000f1', 'author', 'a7111111-1111-4111-8111-111111111111'),
  ('a7000000-0000-4000-8000-0000000000f2', 'author', 'a7111111-1111-4111-8111-111111111111'),
  ('a7000000-0000-4000-8000-0000000000c1', 'user', 'a7111111-1111-4111-8111-111111111111');

INSERT INTO public.pages (id, tenant_id, slug, title_pl, author_id) VALUES
  ('a7aaaaaa-0000-4000-8000-0000000000a1', 'a7111111-1111-4111-8111-111111111111',
   'rev-guard-page', 'Strona autora', 'a7000000-0000-4000-8000-0000000000f1'),
  ('a7bbbbbb-0000-4000-8000-0000000000b1', 'a7222222-2222-4222-8222-222222222222',
   'rev-guard-page-b', 'Strona B', NULL);

INSERT INTO public.posts (id, slug, author_id, status, tenant_id, parent_page_id, title_pl) VALUES
  ('a7aaaaaa-0000-4000-8000-0000000000a2', 'rev-guard-post',
   'a7000000-0000-4000-8000-0000000000f1', 'published',
   'a7111111-1111-4111-8111-111111111111', 'a7aaaaaa-0000-4000-8000-0000000000a1', 'Wpis autora'),
  ('a7bbbbbb-0000-4000-8000-0000000000b2', 'rev-guard-post-b',
   'a7000000-0000-4000-8000-0000000000e1', 'published',
   'a7222222-2222-4222-8222-222222222222', 'a7bbbbbb-0000-4000-8000-0000000000b1', 'Wpis B');

-- ── Kształt ─────────────────────────────────────────────────────────────────
SELECT policies_are('public', 'content_revisions',
  ARRAY['revisions tenant read', 'revisions tenant insert', 'revisions admin delete'],
  'tabela wersji ma dokładnie jedną politykę wstawiania');

SET LOCAL ROLE authenticated;

-- ── Czytelnik ───────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a7000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true) IS NOT NULL;

SELECT throws_ok($$
  INSERT INTO public.content_revisions (tenant_id, entity_type, entity_id, author_id, snapshot)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'post', 'a7aaaaaa-0000-4000-8000-0000000000a2',
          'a7000000-0000-4000-8000-0000000000c1', '{"title_pl":"fałszywa"}') $$,
  '42501', NULL, 'czytelnik NIE dopisze wersji wpisu');
SELECT throws_ok($$
  INSERT INTO public.content_revisions (tenant_id, entity_type, entity_id, author_id, snapshot)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'page', 'a7aaaaaa-0000-4000-8000-0000000000a1',
          'a7000000-0000-4000-8000-0000000000c1', '{"title_pl":"fałszywa"}') $$,
  '42501', NULL, 'czytelnik NIE dopisze wersji strony');

-- ── Autor ───────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a7000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true) IS NOT NULL;

SELECT lives_ok($$
  INSERT INTO public.content_revisions (tenant_id, entity_type, entity_id, author_id, snapshot)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'post', 'a7aaaaaa-0000-4000-8000-0000000000a2',
          'a7000000-0000-4000-8000-0000000000f1', '{"title_pl":"v1"}') $$,
  'autor dopisuje wersję własnego wpisu');
SELECT lives_ok($$
  INSERT INTO public.content_revisions (tenant_id, entity_type, entity_id, author_id, snapshot)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'page', 'a7aaaaaa-0000-4000-8000-0000000000a1',
          'a7000000-0000-4000-8000-0000000000f1', '{"title_pl":"v1"}') $$,
  'autor dopisuje wersję własnej strony');
SELECT throws_ok($$
  INSERT INTO public.content_revisions
    (tenant_id, entity_type, entity_id, author_id, snapshot, created_at)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'post', 'a7aaaaaa-0000-4000-8000-0000000000a2',
          'a7000000-0000-4000-8000-0000000000f1', '{}', now() + interval '1 year') $$,
  '42501', NULL, 'nikt nie poda daty wersji z przyszłości');
SELECT throws_ok($$
  INSERT INTO public.content_revisions
    (tenant_id, entity_type, entity_id, author_id, snapshot, created_at)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'post', 'a7aaaaaa-0000-4000-8000-0000000000a2',
          'a7000000-0000-4000-8000-0000000000f1', '{}', now() - interval '1 day') $$,
  '42501', NULL, 'ani daty wstecznej');
SELECT throws_ok($$
  INSERT INTO public.content_revisions (tenant_id, entity_type, entity_id, author_id, snapshot)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'post', 'a7aaaaaa-0000-4000-8000-0000000000a2',
          'a7000000-0000-4000-8000-0000000000e1', '{}') $$,
  '42501', NULL, 'nikt nie podpisze wersji cudzym kontem');

SELECT set_config('request.jwt.claims',
  '{"sub":"a7000000-0000-4000-8000-0000000000f2","role":"authenticated"}', true) IS NOT NULL;
SELECT throws_ok($$
  INSERT INTO public.content_revisions (tenant_id, entity_type, entity_id, author_id, snapshot)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'post', 'a7aaaaaa-0000-4000-8000-0000000000a2',
          'a7000000-0000-4000-8000-0000000000f2', '{}') $$,
  '42501', NULL, 'autor NIE dopisze wersji cudzego wpisu');

-- ── Redakcja ────────────────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"a7000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true) IS NOT NULL;

SELECT lives_ok($$
  INSERT INTO public.content_revisions (tenant_id, entity_type, entity_id, author_id, snapshot)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'post', 'a7aaaaaa-0000-4000-8000-0000000000a2',
          'a7000000-0000-4000-8000-0000000000e1', '{"title_pl":"v2"}') $$,
  'redakcja dopisuje wersję cudzego wpisu w swoim obszarze');
SELECT throws_ok($$
  INSERT INTO public.content_revisions (tenant_id, entity_type, entity_id, author_id, snapshot)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'post', 'a7ffffff-0000-4000-8000-0000000000ff',
          'a7000000-0000-4000-8000-0000000000e1', '{}') $$,
  '42501', NULL, 'wersja nieistniejącego wpisu jest odrzucana');
SELECT throws_ok($$
  INSERT INTO public.content_revisions (tenant_id, entity_type, entity_id, author_id, snapshot)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'post', 'a7bbbbbb-0000-4000-8000-0000000000b2',
          'a7000000-0000-4000-8000-0000000000e1', '{}') $$,
  '42501', NULL, 'wersja wpisu obcego obszaru jest odrzucana');
SELECT throws_ok($$
  INSERT INTO public.content_revisions (tenant_id, entity_type, entity_id, author_id, snapshot)
  VALUES ('a7111111-1111-4111-8111-111111111111', 'page', 'a7aaaaaa-0000-4000-8000-0000000000a2',
          'a7000000-0000-4000-8000-0000000000e1', '{}') $$,
  '42501', NULL, 'identyfikator wpisu podany jako strona jest odrzucany');

RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.content_revisions
    WHERE tenant_id = 'a7111111-1111-4111-8111-111111111111'),
  3, 'w historii zostały trzy uprawnione wersje');

SELECT * FROM finish();
ROLLBACK;
