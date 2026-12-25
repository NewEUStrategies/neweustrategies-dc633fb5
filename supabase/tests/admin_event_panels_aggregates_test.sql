-- pgTAP: panele „Stopka" (20261225110200) i „Piksele Ads" (20261225110300)
-- liczone w bazie.
--   1. Okna większe niż limit API (1000 wierszy) wchodzą w całości.
--   2. Zastępstwa metadanych stopki jak w dotychczasowej agregacji.
--   3. Najemca z sesji: zdarzenia obcego najemcy nie wchodzą do liczb.
--   4. Bramka: redaktor i anonim nie dostają zer, tylko odmowę.

BEGIN;
SELECT plan(17);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name) VALUES
  ('a2111111-1111-4111-8111-111111111102', 'tenant-ev-a', 'Tenant EV A'),
  ('a2222222-2222-4222-8222-222222222202', 'tenant-ev-b', 'Tenant EV B');
INSERT INTO auth.users (id, email) VALUES
  ('a2300000-0000-4000-8000-00000000000a', 'admin-a@ev.test'),
  ('a2300000-0000-4000-8000-00000000000b', 'admin-b@ev.test'),
  ('a2300000-0000-4000-8000-00000000000e', 'editor-a@ev.test');
INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('a2300000-0000-4000-8000-00000000000a', 'admin-a@ev.test', 'Admin A', 'a2111111-1111-4111-8111-111111111102'),
  ('a2300000-0000-4000-8000-00000000000b', 'admin-b@ev.test', 'Admin B', 'a2222222-2222-4222-8222-222222222202'),
  ('a2300000-0000-4000-8000-00000000000e', 'editor-a@ev.test', 'Redaktor A', 'a2111111-1111-4111-8111-111111111102');
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('a2300000-0000-4000-8000-00000000000a', 'admin', 'a2111111-1111-4111-8111-111111111102'),
  ('a2300000-0000-4000-8000-00000000000b', 'admin', 'a2222222-2222-4222-8222-222222222202'),
  ('a2300000-0000-4000-8000-00000000000e', 'editor', 'a2111111-1111-4111-8111-111111111102');

INSERT INTO public.analytics_events (tenant_id, event_type, event_name, entity_id, meta, created_at)
SELECT 'a2111111-1111-4111-8111-111111111102'::uuid, 'click', 'footer_link_click', NULL::text,
       jsonb_build_object('href', '/analizy', 'label', 'Analizy ' || i, 'group', 'editorial'),
       timestamptz '2026-03-02 10:00+00' + make_interval(secs => i) FROM generate_series(1, 2000) i
UNION ALL
SELECT 'a2111111-1111-4111-8111-111111111102'::uuid, 'form', 'footer_newsletter_signup', '/newsletter',
       '{"href":42,"label":["x"],"group":""}'::jsonb,
       timestamptz '2026-03-04 10:00+00' + make_interval(secs => i) FROM generate_series(1, 1000) i
UNION ALL
SELECT 'a2111111-1111-4111-8111-111111111102'::uuid, 'ads', 'ad_pixel_visit', NULL,
       '{"platforms":"meta,x"}'::jsonb,
       timestamptz '2026-03-02 10:00+00' + make_interval(secs => i) FROM generate_series(1, 1500) i;

INSERT INTO public.analytics_events (tenant_id, event_type, event_name, entity_id, meta, created_at) VALUES
  ('a2111111-1111-4111-8111-111111111102', 'click', 'footer_legal_click', NULL, '{}', '2026-03-02 23:59:59+00'),
  ('a2111111-1111-4111-8111-111111111102', 'click', 'footer_newsletter_click', NULL, '{"href":"/newsletter"}', '2026-03-03 00:00+00'),
  ('a2111111-1111-4111-8111-111111111102', 'click', 'footer_share_click', NULL, '{"href":"/x"}', '2026-03-03 00:00+00'),
  ('a2111111-1111-4111-8111-111111111102', 'click', 'footer_link_click', NULL, '{"href":"/stare"}', '2026-02-28 23:59:59+00'),
  ('a2111111-1111-4111-8111-111111111102', 'ads', 'ad_pixel_conversion', NULL, '{"platforms":"x","conversion":"form_submit"}', '2026-03-03 10:00+00'),
  ('a2111111-1111-4111-8111-111111111102', 'ads', 'ad_pixel_conversion', NULL, '{"platforms":7}', '2026-03-03 10:00+00'),
  ('a2222222-2222-4222-8222-222222222202', 'click', 'footer_link_click', NULL, '{"href":"/obcy"}', '2026-03-02 10:00+00'),
  ('a2222222-2222-4222-8222-222222222202', 'ads', 'ad_pixel_visit', NULL, '{"platforms":"meta"}', '2026-03-02 10:00+00');

SELECT set_config('request.jwt.claims',
  '{"sub":"a2300000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE f AS SELECT public.admin_footer_analytics('2026-03-01 00:00+00') AS j;
CREATE TEMP TABLE p AS SELECT public.admin_ad_pixels_daily('2026-03-01 00:00+00') AS j;

SELECT is((SELECT j->'totals' FROM f),
  '{"total":3002,"link_clicks":2000,"legal_clicks":1,"newsletter_clicks":1,"newsletter_signups":1000}'::jsonb,
  'liczniki stopki z calego okna, tylko cztery zdarzenia i tylko swoj najemca');
SELECT is((SELECT (j->'rows'->0) - 'last_at' FROM f),
  '{"event_name":"footer_link_click","href":"/analizy","label":"Analizy 2000","group":"editorial","clicks":2000}'::jsonb,
  'najczestszy link z etykieta najnowszego zdarzenia');
SELECT is((SELECT (j->'rows'->0->>'last_at')::timestamptz FROM f), '2026-03-02 10:33:20+00'::timestamptz,
  'last_at to najnowsze zdarzenie pary');
SELECT is((SELECT (j->'rows'->1) - 'last_at' FROM f),
  '{"event_name":"footer_newsletter_signup","href":"/newsletter","label":"/newsletter","group":"unknown","clicks":1000}'::jsonb,
  'meta zlego typu jest jak brak: adres z entity_id, grupa unknown');
SELECT is((SELECT r->>'href' FROM f, jsonb_array_elements(j->'rows') r WHERE r->>'event_name' = 'footer_legal_click'),
  '-', 'bez adresu i encji zostaje kreska');
SELECT is((SELECT j->'daily' FROM f),
  '[{"date":"2026-03-02","clicks":2001,"signups":0},
    {"date":"2026-03-03","clicks":1,"signups":0},
    {"date":"2026-03-04","clicks":0,"signups":1000}]'::jsonb,
  'rozklad dzienny w UTC, zapisy osobno od klikniec');
SELECT is((SELECT j FROM p),
  '[{"day":"2026-03-02","event_name":"ad_pixel_visit","platforms":"meta,x","conversion":null,"count":1500},
    {"day":"2026-03-03","event_name":"ad_pixel_conversion","platforms":"x","conversion":"form_submit","count":1},
    {"day":"2026-03-03","event_name":"ad_pixel_conversion","platforms":null,"conversion":null,"count":1}]'::jsonb,
  'piksele: liczniki calego okna po dniu, platformach i rodzaju konwersji');

SELECT is(public.admin_footer_analytics('2026-06-01 00:00+00'),
  '{"totals":{"total":0,"link_clicks":0,"legal_clicks":0,"newsletter_clicks":0,"newsletter_signups":0},
    "rows":[],"daily":[]}'::jsonb, 'puste okno stopki to zera i puste listy');
SELECT is(public.admin_ad_pixels_daily('2026-06-01 00:00+00'), '[]'::jsonb, 'puste okno pikseli to pusta lista');

SELECT set_config('request.jwt.claims',
  '{"sub":"a2300000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
SELECT is((public.admin_footer_analytics('2026-03-01 00:00+00'))->'totals'->'total', '1'::jsonb,
  'admin drugiego najemcy widzi tylko swoja stopke');
SELECT is(jsonb_array_length(public.admin_ad_pixels_daily('2026-03-01 00:00+00')), 1,
  'admin drugiego najemcy widzi tylko swoje piksele');

SELECT set_config('request.jwt.claims',
  '{"sub":"a2300000-0000-4000-8000-00000000000e","role":"authenticated"}', true);
SELECT throws_like($$SELECT public.admin_footer_analytics('2026-03-01 00:00+00')$$, '%forbidden%',
  'redaktor dostaje odmowe na stopce, nie zera');
SELECT throws_like($$SELECT public.admin_ad_pixels_daily('2026-03-01 00:00+00')$$, '%forbidden%',
  'redaktor dostaje odmowe na pikselach, nie zera');
RESET ROLE;

SELECT ok(NOT has_function_privilege('anon', 'public.admin_footer_analytics(timestamptz)', 'EXECUTE'), 'stopka: anon bez EXECUTE');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_ad_pixels_daily(timestamptz)', 'EXECUTE'), 'piksele: anon bez EXECUTE');
SELECT is((SELECT proconfig FROM pg_proc WHERE oid = 'public.admin_footer_analytics(timestamptz)'::regprocedure),
  ARRAY['search_path=public, pg_temp'], 'stopka: search_path przypiety');
SELECT is((SELECT proconfig FROM pg_proc WHERE oid = 'public.admin_ad_pixels_daily(timestamptz)'::regprocedure),
  ARRAY['search_path=public, pg_temp'], 'piksele: search_path przypiety');

SELECT * FROM finish();
ROLLBACK;
