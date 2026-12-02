-- pgTAP: licznik odsłon przyjmuje wyłącznie wpisy OPUBLIKOWANE
-- (migracja 20261202070000_record_post_view_published_only.sql, skan bezpieczeństwa 2026-12-01).
--
-- Defekt. `record_post_view` (SECURITY DEFINER, wołana przez gościa) zapisywała
-- odsłonę dla dowolnego identyfikatora wpisu - także szkicu. Anonim znający
-- identyfikator nabijał licznik treści, której nie widzi.
--
--   1. gość + wpis opublikowany: odsłona powstaje, w najemcy wpisu;
--   2. powtórka tego samego czytelnika w oknie 5 minut: bez drugiego wiersza;
--   3. gość + szkic: brak wiersza;
--   4. wpis wycofany z publikacji przestaje zbierać odsłony;
--   5. gość nadal ma EXECUTE (licznik działa dla niezalogowanych).
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(6);

INSERT INTO public.tenants (id, slug, name) VALUES
  ('d7000000-0000-0000-0000-0000000000aa', 'post-view-gate', 'Post View Gate');

INSERT INTO public.pages (id, tenant_id, slug) VALUES
  ('d7000000-0000-0000-0000-0000000000d0', 'd7000000-0000-0000-0000-0000000000aa', 'pv-home');

INSERT INTO public.posts (id, slug, status, tenant_id, parent_page_id, title_pl) VALUES
  ('d7000000-0000-0000-0000-0000000000e1', 'pv-published', 'published',
   'd7000000-0000-0000-0000-0000000000aa', 'd7000000-0000-0000-0000-0000000000d0', 'Opublikowany'),
  ('d7000000-0000-0000-0000-0000000000e2', 'pv-draft', 'draft',
   'd7000000-0000-0000-0000-0000000000aa', 'd7000000-0000-0000-0000-0000000000d0', 'Szkic');

SELECT ok(
  has_function_privilege('anon', 'public.record_post_view(uuid, text)', 'EXECUTE'),
  'gość nadal może zgłosić odsłonę'
);

SET LOCAL ROLE anon;
SELECT public.record_post_view('d7000000-0000-0000-0000-0000000000e1', 'viewer-hash-0000001');
SELECT public.record_post_view('d7000000-0000-0000-0000-0000000000e1', 'viewer-hash-0000001');
SELECT public.record_post_view('d7000000-0000-0000-0000-0000000000e2', 'viewer-hash-0000001');
RESET ROLE;

SELECT is(
  (SELECT count(*)::int FROM public.post_views
    WHERE post_id = 'd7000000-0000-0000-0000-0000000000e1'),
  1,
  'wpis opublikowany: jedna odsłona, powtórka w oknie 5 minut pominięta'
);

SELECT is(
  (SELECT tenant_id FROM public.post_views
    WHERE post_id = 'd7000000-0000-0000-0000-0000000000e1'),
  'd7000000-0000-0000-0000-0000000000aa'::uuid,
  'odsłona zapisana w najemcy wpisu'
);

SELECT is(
  (SELECT count(*)::int FROM public.post_views
    WHERE post_id = 'd7000000-0000-0000-0000-0000000000e2'),
  0,
  'szkic: gość nie zapisuje odsłony'
);

UPDATE public.posts SET status = 'draft'
 WHERE id = 'd7000000-0000-0000-0000-0000000000e1';

SET LOCAL ROLE anon;
SELECT public.record_post_view('d7000000-0000-0000-0000-0000000000e1', 'viewer-hash-0000002');
RESET ROLE;

SELECT is(
  (SELECT count(*)::int FROM public.post_views
    WHERE post_id = 'd7000000-0000-0000-0000-0000000000e1'),
  1,
  'wpis wycofany z publikacji: nowy czytelnik nie dopisuje odsłony'
);

SELECT ok(
  pg_get_functiondef('public.record_post_view(uuid, text)'::regprocedure) ~ 'status = ''published''',
  'funkcja wymaga statusu published'
);

SELECT * FROM finish();
ROLLBACK;
