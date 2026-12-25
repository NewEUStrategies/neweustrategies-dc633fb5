-- pgTAP: audytorium liczone w bazie (20261225110000).
--   1. Okno większe niż limit API (1000 wierszy) wchodzi w całości.
--   2. Podział i unikalni: zalogowani po `user_id`, anonimowi po `viewer_hash`.
--   3. Top 10 z podziałem na segmenty i stałą kolejnością przy remisie.
--   4. Dni w UTC, granica `p_since` domknięta, najemcy rozdzieleni.
--   5. EXECUTE wyłącznie dla service_role.

BEGIN;
SELECT plan(13);

ALTER TABLE auth.users DISABLE TRIGGER USER;
ALTER TABLE public.post_views DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name) VALUES
  ('a0111111-1111-4111-8111-111111111100', 'tenant-aud-a', 'Tenant AUD A'),
  ('a0222222-2222-4222-8222-222222222200', 'tenant-aud-b', 'Tenant AUD B');
INSERT INTO auth.users (id, email) VALUES
  ('a0300000-0000-4000-8000-000000000001', 'r1@aud.test'),
  ('a0300000-0000-4000-8000-000000000002', 'r2@aud.test');

INSERT INTO public.pages (id, tenant_id, slug) VALUES
  ('a0400000-0000-4000-8000-00000000000a', 'a0111111-1111-4111-8111-111111111100', 'aud-home-a'),
  ('a0400000-0000-4000-8000-00000000000b', 'a0222222-2222-4222-8222-222222222200', 'aud-home-b');
INSERT INTO public.posts (id, slug, title_pl, tenant_id, parent_page_id)
SELECT ('a0500000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'aud-post-' || i, 'Wpis ' || i,
       'a0111111-1111-4111-8111-111111111100', 'a0400000-0000-4000-8000-00000000000a'
  FROM generate_series(1, 12) i;
INSERT INTO public.posts (id, slug, title_pl, tenant_id, parent_page_id) VALUES
  ('a0500000-0000-4000-8000-0000000000bb', 'aud-post-b', 'Wpis B', 'a0222222-2222-4222-8222-222222222200',
   'a0400000-0000-4000-8000-00000000000b');

-- 2400 anonimowych na wpis 1 (800 czytelników), 600 zalogowanych na wpis 2 (2 konta).
INSERT INTO public.post_views (post_id, tenant_id, viewer_hash, user_id, viewed_at)
SELECT 'a0500000-0000-4000-8000-000000000001'::uuid, 'a0111111-1111-4111-8111-111111111100'::uuid,
       'anon-' || (i % 800), NULL::uuid, timestamptz '2026-03-02 12:00+00' + make_interval(secs => i)
  FROM generate_series(1, 2400) i
UNION ALL
SELECT 'a0500000-0000-4000-8000-000000000002', 'a0111111-1111-4111-8111-111111111100',
       'log-' || (i % 3), ('a0300000-0000-4000-8000-00000000000' || (1 + i % 2))::uuid,
       timestamptz '2026-03-04 23:30+00' + make_interval(secs => i)
  FROM generate_series(1, 600) i
UNION ALL
-- Po jednej anonimowej odsłonie wpisów 3-12: remis rozstrzyga świeższa odsłona.
SELECT ('a0500000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
       'a0111111-1111-4111-8111-111111111100', 'solo-' || i, NULL,
       timestamptz '2026-03-03 00:00+00' + make_interval(hours => i)
  FROM generate_series(3, 12) i;

INSERT INTO public.post_views (post_id, tenant_id, viewer_hash, user_id, viewed_at) VALUES
  -- Dokładnie na granicy okna - wchodzi.
  ('a0500000-0000-4000-8000-000000000001', 'a0111111-1111-4111-8111-111111111100', 'brzeg', NULL, '2026-03-01 00:00+00'),
  ('a0500000-0000-4000-8000-000000000001', 'a0111111-1111-4111-8111-111111111100', 'przed', NULL, '2026-02-28 23:59:59+00'),
  ('a0500000-0000-4000-8000-0000000000bb', 'a0222222-2222-4222-8222-222222222200', 'obcy', NULL, '2026-03-02 12:00+00');

SET LOCAL ROLE service_role;
CREATE TEMP TABLE r AS
  SELECT public.post_views_audience_segments(
    'a0111111-1111-4111-8111-111111111100', '2026-03-01 00:00+00') AS j;

SELECT is((SELECT (j->>'views_anon')::int FROM r), 2411, 'anonimowe odslony ponad limit API w calosci');
SELECT is((SELECT (j->>'views_logged')::int FROM r), 600, 'odslony zalogowanych w calosci');
SELECT is((SELECT (j->>'unique_anon')::int FROM r), 811, 'anonimowi unikalni po viewer_hash');
SELECT is((SELECT (j->>'unique_logged')::int FROM r), 2, 'zalogowani unikalni po user_id, nie po hashu');
SELECT is((SELECT j->'top_logged' FROM r),
  '[{"post_id":"a0500000-0000-4000-8000-000000000002","views":600,"uniques":3}]'::jsonb,
  'ranking zalogowanych tylko z ich odslon');
SELECT is((SELECT j->'top_anon'->0 FROM r),
  '{"post_id":"a0500000-0000-4000-8000-000000000001","views":2401,"uniques":801}'::jsonb,
  'najczytelniejszy wpis anonimowych');
SELECT is((SELECT string_agg(right(p->>'post_id', 2), ' ' ORDER BY o)
             FROM r, jsonb_array_elements(j->'top_anon') WITH ORDINALITY AS t(p, o)),
  '01 12 11 10 09 08 07 06 05 04', 'ranking ma 10 pozycji, remis rozstrzyga swiezsza odslona');
SELECT is((SELECT j->'daily' FROM r),
  '[{"day":"2026-03-01","logged":0,"anon":1},
    {"day":"2026-03-02","logged":0,"anon":2400},
    {"day":"2026-03-03","logged":0,"anon":10},
    {"day":"2026-03-04","logged":600,"anon":0}]'::jsonb,
  'rozklad dzienny w UTC, granica okna domknieta');
SELECT is((SELECT (public.post_views_audience_segments(
             'a0222222-2222-4222-8222-222222222200', '2026-03-01 00:00+00'))->>'views_anon'), '1',
  'drugi najemca widzi tylko swoje odslony');
SELECT is(public.post_views_audience_segments('a0222222-2222-4222-8222-222222222200', '2026-06-01 00:00+00'),
  '{"views_logged":0,"views_anon":0,"unique_logged":0,"unique_anon":0,"daily":[],"top_logged":[],"top_anon":[]}'::jsonb,
  'puste okno to zera i puste listy');
RESET ROLE;

SELECT ok(NOT has_function_privilege('anon', 'public.post_views_audience_segments(uuid,timestamptz)', 'EXECUTE'),
  'anon bez EXECUTE');
SELECT ok(NOT has_function_privilege('authenticated', 'public.post_views_audience_segments(uuid,timestamptz)', 'EXECUTE'),
  'authenticated bez EXECUTE - najemca jest parametrem');
SELECT ok(has_function_privilege('service_role', 'public.post_views_audience_segments(uuid,timestamptz)', 'EXECUTE'),
  'service_role ma EXECUTE');

SELECT * FROM finish();
ROLLBACK;
