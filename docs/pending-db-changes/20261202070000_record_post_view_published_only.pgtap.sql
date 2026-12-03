-- pgTAP: licznik odsłon przyjmuje wyłącznie publicznie widoczne wpisy
-- (migracja 20261202070000_record_post_view_published_only.sql, skan bezpieczeństwa 2026-12-01).
--
-- Defekt. `record_post_view` (SECURITY DEFINER, wołana przez gościa) zapisywała
-- odsłonę dla dowolnego identyfikatora wpisu - także szkicu, wpisu usuniętego
-- albo należącego do innego najemcy.
--
--   1. gość + widoczny wpis: odsłona powstaje, w najemcy wpisu;
--   2. powtórka tego samego czytelnika w oknie 5 minut: bez drugiego wiersza;
--   3. gość + szkic, wpis usunięty albo wpis innego najemcy: brak wiersza;
--   4. wpis wycofany z publikacji przestaje zbierać odsłony;
--   5. gość nadal ma EXECUTE (licznik działa dla niezalogowanych).
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(7);

INSERT INTO public.tenants (id, slug, name) VALUES
  ('d7000000-0000-0000-0000-0000000000aa', 'post-view-gate', 'Post View Gate');

INSERT INTO public.pages (id, tenant_id, slug) VALUES
  ('d7000000-0000-0000-0000-0000000000d0', public.public_tenant_id(), 'pv-home'),
  ('d7000000-0000-0000-0000-0000000000d1', 'd7000000-0000-0000-0000-0000000000aa', 'pv-other-home');

INSERT INTO public.posts (id, slug, status, tenant_id, parent_page_id, title_pl, deleted_at) VALUES
  ('d7000000-0000-0000-0000-0000000000e1', 'pv-published', 'published',
   public.public_tenant_id(), 'd7000000-0000-0000-0000-0000000000d0', 'Opublikowany', NULL),
  ('d7000000-0000-0000-0000-0000000000e2', 'pv-draft', 'draft',
   public.public_tenant_id(), 'd7000000-0000-0000-0000-0000000000d0', 'Szkic', NULL),
  ('d7000000-0000-0000-0000-0000000000e3', 'pv-other-tenant', 'published',
   'd7000000-0000-0000-0000-0000000000aa', 'd7000000-0000-0000-0000-0000000000d1', 'Inny najemca', NULL),
  ('d7000000-0000-0000-0000-0000000000e4', 'pv-deleted', 'published',
   public.public_tenant_id(), 'd7000000-0000-0000-0000-0000000000d0', 'Usunięty', now());

SELECT ok(
  has_function_privilege('anon', 'public.record_post_view(uuid, text)', 'EXECUTE'),
  'gość nadal może zgłosić odsłonę'
);

SET LOCAL ROLE anon;
SELECT public.record_post_view('d7000000-0000-0000-0000-0000000000e1', 'viewer-hash-0000001');
SELECT public.record_post_view('d7000000-0000-0000-0000-0000000000e1', 'viewer-hash-0000001');
SELECT public.record_post_view('d7000000-0000-0000-0000-0000000000e2', 'viewer-hash-0000001');
SELECT public.record_post_view('d7000000-0000-0000-0000-0000000000e3', 'viewer-hash-0000001');
SELECT public.record_post_view('d7000000-0000-0000-0000-0000000000e4', 'viewer-hash-0000001');
RESET ROLE;

SELECT is(
  (SELECT count(*)::int FROM public.post_views
    WHERE post_id = 'd7000000-0000-0000-0000-0000000000e1'),
  1,
  'widoczny wpis: jedna odsłona, powtórka w oknie 5 minut pominięta'
);

SELECT is(
  (SELECT tenant_id FROM public.post_views
    WHERE post_id = 'd7000000-0000-0000-0000-0000000000e1'),
  public.public_tenant_id(),
  'odsłona zapisana w najemcy wpisu'
);

SELECT is(
  (SELECT count(*)::int FROM public.post_views
    WHERE post_id = 'd7000000-0000-0000-0000-0000000000e2'),
  0,
  'szkic: gość nie zapisuje odsłony'
);

SELECT is(
  (SELECT count(*)::int FROM public.post_views
    WHERE post_id = 'd7000000-0000-0000-0000-0000000000e3'),
  0,
  'wpis innego najemcy: gość nie zapisuje odsłony'
);

SELECT is(
  (SELECT count(*)::int FROM public.post_views
    WHERE post_id = 'd7000000-0000-0000-0000-0000000000e4'),
  0,
  'wpis usunięty: gość nie zapisuje odsłony'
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

SELECT * FROM finish();
ROLLBACK;
