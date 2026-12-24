-- pgTAP: skan użyć pliku obejmuje obraz OG, audio i logo organizacji
-- (migracja 20261224111100). Bez niej plik użyty tylko w tych kolumnach miał
-- zero trafień i panel pokazywał go jako nieużywany.

BEGIN;
SELECT plan(8);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name) VALUES
  ('e5111111-1111-1111-1111-111111111111', 'media-cols-a', 'Media Cols A'),
  ('e5222222-2222-2222-2222-222222222222', 'media-cols-b', 'Media Cols B');
INSERT INTO auth.users (id, email) VALUES
  ('e5000000-0000-0000-0000-0000000000a1', 'editor-a@media-cols.test');
INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('e5000000-0000-0000-0000-0000000000a1', 'editor-a@media-cols.test', 'Editor A',
   'e5111111-1111-1111-1111-111111111111');

INSERT INTO public.pages (id, tenant_id, slug, title_pl, seo_og_image_url) VALUES
  ('e5aaaaaa-0000-0000-0000-00000000000a', 'e5111111-1111-1111-1111-111111111111',
   'cols-page', 'Strona', 'https://x/media/e5a/og.png'),
  ('e5bbbbbb-0000-0000-0000-00000000000b', 'e5222222-2222-2222-2222-222222222222',
   'cols-page-b', 'Obca', 'https://x/media/e5a/og.png');

INSERT INTO public.posts (id, slug, author_id, status, tenant_id, parent_page_id, title_pl,
                          seo_og_image_url, audio_url_pl, audio_url_en, organization_logo_url) VALUES
  ('e5000000-0000-0000-0000-0000000000c1', 'cols-post', 'e5000000-0000-0000-0000-0000000000a1',
   'draft', 'e5111111-1111-1111-1111-111111111111', 'e5aaaaaa-0000-0000-0000-00000000000a', 'Wpis',
   'https://x/media/e5a/og.png', 'https://x/media/e5a/pl.mp3', 'https://x/media/e5a/en.mp3',
   'https://x/media/e5a/logo.png');

SELECT ok(NOT has_function_privilege('anon', 'public.media_usage_scan(uuid,text[],integer)', 'EXECUTE'),
  'anon nadal nie wywoła skanu');
SELECT ok(NOT has_function_privilege('authenticated', 'public.media_usage_scan(uuid,text[],integer)', 'EXECUTE'),
  'authenticated nadal nie wywoła skanu');

SET LOCAL ROLE service_role;

SELECT results_eq(
  $$ SELECT kind, slug, areas FROM public.media_usage_scan(
       'e5111111-1111-1111-1111-111111111111', ARRAY['e5a/og.png']) $$,
  $$ VALUES ('post'::text, 'cols-post'::text, ARRAY['og']::text[]),
            ('page', 'cols-page', ARRAY['og']::text[]) $$,
  'obraz OG wpisu i strony - bez strony obcego najemcy');
SELECT results_eq(
  $$ SELECT slug, areas FROM public.media_usage_scan(
       'e5111111-1111-1111-1111-111111111111', ARRAY['e5a/pl.mp3']) $$,
  $$ VALUES ('cols-post'::text, ARRAY['audio']::text[]) $$, 'polskie nagranie');
SELECT results_eq(
  $$ SELECT slug, areas FROM public.media_usage_scan(
       'e5111111-1111-1111-1111-111111111111', ARRAY['e5a/en.mp3']) $$,
  $$ VALUES ('cols-post'::text, ARRAY['audio']::text[]) $$, 'angielskie nagranie');
SELECT results_eq(
  $$ SELECT slug, areas FROM public.media_usage_scan(
       'e5111111-1111-1111-1111-111111111111', ARRAY['e5a/logo.png']) $$,
  $$ VALUES ('cols-post'::text, ARRAY['logo']::text[]) $$, 'logo organizacji');
SELECT is((SELECT count(*)::int FROM public.media_usage_scan(
  'e5111111-1111-1111-1111-111111111111', ARRAY['e5a/inny.png'])), 0, 'plik nieużywany ma zero trafień');
SELECT is((SELECT count(*)::int FROM public.media_usage_scan(
  'e5111111-1111-1111-1111-111111111111', ARRAY['', NULL]::text[])), 0, 'puste igły niczego nie dopasowują');

SELECT * FROM finish();
ROLLBACK;
