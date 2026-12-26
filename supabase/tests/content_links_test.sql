-- pgTAP: mapa linków i kolejka czytania treści (migracja 20261226110000).

BEGIN;
SELECT plan(14);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name) VALUES
  ('c1111111-1111-4111-8111-111111111111', 'links-a', 'Links A'),
  ('c2222222-2222-4222-8222-222222222222', 'links-b', 'Links B');
INSERT INTO auth.users (id, email) VALUES
  ('c1aaaaaa-0000-4000-8000-000000000001', 'links-editor@example.com'),
  ('c1aaaaaa-0000-4000-8000-000000000002', 'links-reader@example.com');
INSERT INTO public.profiles (id, tenant_id, email) VALUES
  ('c1aaaaaa-0000-4000-8000-000000000001', 'c1111111-1111-4111-8111-111111111111', 'links-editor@example.com'),
  ('c1aaaaaa-0000-4000-8000-000000000002', 'c1111111-1111-4111-8111-111111111111', 'links-reader@example.com');
INSERT INTO public.user_roles (user_id, tenant_id, role) VALUES
  ('c1aaaaaa-0000-4000-8000-000000000001', 'c1111111-1111-4111-8111-111111111111', 'editor');

INSERT INTO public.pages (id, tenant_id, slug, title_pl, status) VALUES
  ('c1bbbbbb-0000-4000-8000-0000000000a1', 'c1111111-1111-4111-8111-111111111111', 'links-blog', 'Analizy', 'published'),
  ('c1bbbbbb-0000-4000-8000-0000000000a2', 'c1111111-1111-4111-8111-111111111111', 'links-draft', 'Szkic', 'draft'),
  ('c2bbbbbb-0000-4000-8000-0000000000b1', 'c2222222-2222-4222-8222-222222222222', 'links-other', 'Obca', 'published');
INSERT INTO public.posts (id, tenant_id, parent_page_id, slug, title_pl, status) VALUES
  ('c1cccccc-0000-4000-8000-0000000000a1', 'c1111111-1111-4111-8111-111111111111',
   'c1bbbbbb-0000-4000-8000-0000000000a1', 'links-post', 'Wpis', 'published');

-- ── Kolejka ─────────────────────────────────────────────────────────────────

SELECT results_eq(
  $$ SELECT entity_type, entity_id, total FROM public.content_scan_due(
       1, 'c1111111-1111-4111-8111-111111111111') ORDER BY entity_type $$,
  $$ VALUES ('page', 'c1bbbbbb-0000-4000-8000-0000000000a1'::uuid, 2::bigint),
            ('post', 'c1cccccc-0000-4000-8000-0000000000a1'::uuid, 2::bigint) $$,
  'czekają opublikowane treści najemcy; szkic i cudza strona nie'
);
SELECT is(
  (SELECT count(*)::int FROM public.content_scan_due(1, 'c1111111-1111-4111-8111-111111111111', 1)),
  1, 'porcja jest ograniczona'
);

INSERT INTO public.content_scans (tenant_id, entity_type, entity_id, engine_version, content_updated_at)
SELECT p.tenant_id, 'post', p.id, 1, p.updated_at FROM public.posts p
 WHERE p.id = 'c1cccccc-0000-4000-8000-0000000000a1';
SELECT is(
  (SELECT count(*)::int FROM public.content_scan_due(1, 'c1111111-1111-4111-8111-111111111111')
    WHERE entity_type = 'post'),
  0, 'przeczytana treść wychodzi z kolejki'
);
SELECT is(
  (SELECT count(*)::int FROM public.content_scan_due(2, 'c1111111-1111-4111-8111-111111111111')
    WHERE entity_type = 'post'),
  1, 'nowa wersja silnika przywraca ją do kolejki'
);
UPDATE public.content_scans SET content_updated_at = content_updated_at - interval '1 second'
 WHERE entity_id = 'c1cccccc-0000-4000-8000-0000000000a1';
SELECT is(
  (SELECT count(*)::int FROM public.content_scan_due(1, 'c1111111-1111-4111-8111-111111111111')
    WHERE entity_type = 'post'),
  1, 'nowsza wersja treści przywraca ją do kolejki'
);
UPDATE public.content_scans
   SET content_updated_at = content_updated_at + interval '1 second', scanned_at = now() - interval '1 minute'
 WHERE entity_id = 'c1cccccc-0000-4000-8000-0000000000a1';
INSERT INTO public.content_seo_targets (tenant_id, entity_type, entity_id, keyphrase_pl)
VALUES ('c1111111-1111-4111-8111-111111111111', 'post', 'c1cccccc-0000-4000-8000-0000000000a1', 'NATO');
SELECT is(
  (SELECT count(*)::int FROM public.content_scan_due(1, 'c1111111-1111-4111-8111-111111111111')
    WHERE entity_type = 'post'),
  1, 'zmiana celów przywraca ją do kolejki'
);
SELECT is(
  (SELECT pillar FROM public.content_seo_targets WHERE entity_id = 'c1cccccc-0000-4000-8000-0000000000a1'),
  false, 'treść nie jest filarowa, dopóki redakcja jej nie oznaczy'
);

-- ── Dostęp ──────────────────────────────────────────────────────────────────

INSERT INTO public.content_links (tenant_id, source_type, source_id, lang, target_path, anchor) VALUES
  ('c1111111-1111-4111-8111-111111111111', 'post', 'c1cccccc-0000-4000-8000-0000000000a1', 'pl', '/links-blog', 'analizy'),
  ('c2222222-2222-4222-8222-222222222222', 'page', 'c2bbbbbb-0000-4000-8000-0000000000b1', 'pl', '/links-other', 'obca');

SELECT is(has_function_privilege('authenticated', 'public.content_scan_due(integer, uuid, integer)', 'EXECUTE'),
  false, 'kolejkę czyta tylko serwer');
SELECT is(has_table_privilege('anon', 'public.content_links', 'SELECT'), false, 'gość nie czyta mapy linków');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"c1aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT target_path FROM public.content_links $$, $$ VALUES ('/links-blog'::text) $$,
  'redaktor widzi linki tylko swojego obszaru'
);
SELECT throws_ok(
  $$ DELETE FROM public.content_links $$, '42501', NULL, 'redaktor nie zmienia mapy linków'
);
SELECT throws_ok(
  $$ UPDATE public.content_scans SET engine_version = 9 $$, '42501', NULL, 'ani stanu czytania'
);
SET LOCAL request.jwt.claims = '{"sub":"c1aaaaaa-0000-4000-8000-000000000002","role":"authenticated"}';
SELECT is_empty($$ SELECT 1 FROM public.content_links $$, 'czytelnik nie widzi mapy linków');
RESET ROLE;

-- ── Sprzątanie ──────────────────────────────────────────────────────────────

DELETE FROM public.posts WHERE id = 'c1cccccc-0000-4000-8000-0000000000a1';
SELECT is(
  (SELECT count(*)::int FROM public.content_links WHERE source_id = 'c1cccccc-0000-4000-8000-0000000000a1')
  + (SELECT count(*)::int FROM public.content_scans WHERE entity_id = 'c1cccccc-0000-4000-8000-0000000000a1'),
  0, 'usunięta treść zabiera swoje linki i stan czytania'
);

SELECT * FROM finish();
ROLLBACK;
