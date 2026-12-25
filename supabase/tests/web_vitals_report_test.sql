-- pgTAP: raport Core Web Vitals liczony w bazie (20261225110100).
--   1. p75 z CAŁEGO okna: 1000 najnowszych dobrych próbek nie ukrywa 2000 złych.
--   2. Nearest rank jak `percentile()` w aggregate.ts, ocena zapisana wygrywa
--      z progiem, a jej brak liczy się z `p_thresholds`.
--   3. Nieznana metryka i wartości nieskończone odpadają z raportu, ale zostają
--      w `window_total`.
--   4. Ścieżki, trend dzienny w UTC, granice okna domknięte, najemcy rozdzieleni.
--   5. EXECUTE wyłącznie dla service_role.

BEGIN;
SELECT plan(14);

INSERT INTO public.tenants (id, slug, name) VALUES
  ('a1111111-1111-4111-8111-111111111101', 'tenant-wv-a', 'Tenant WV A'),
  ('a1222222-2222-4222-8222-222222222201', 'tenant-wv-b', 'Tenant WV B');

INSERT INTO public.web_vitals (tenant_id, metric, value, rating, path, created_at)
SELECT 'a1111111-1111-4111-8111-111111111101'::uuid, 'LCP', 6000, 'poor', '/wolna',
       timestamptz '2026-03-01 10:00+00' + make_interval(secs => i) FROM generate_series(1, 2000) i
UNION ALL
SELECT 'a1111111-1111-4111-8111-111111111101'::uuid, 'LCP', 1000, 'good', '/szybka',
       timestamptz '2026-03-03 10:00+00' + make_interval(secs => i) FROM generate_series(1, 1000) i;

INSERT INTO public.web_vitals (tenant_id, metric, value, rating, path, created_at) VALUES
  -- Cztery próbki CLS: nearest rank p75 = trzecia, p50 = druga.
  ('a1111111-1111-4111-8111-111111111101', 'CLS', 0.05, NULL,   '/szybka', '2026-03-02 23:59:59.999+00'),
  ('a1111111-1111-4111-8111-111111111101', 'CLS', 0.1,  '',     '  ',      '2026-03-02 10:00+00'),
  ('a1111111-1111-4111-8111-111111111101', 'CLS', 0.2,  NULL,   NULL,      '2026-03-02 10:00+00'),
  ('a1111111-1111-4111-8111-111111111101', 'CLS', 0.3,  'good', '/szybka', '2026-03-02 10:00+00'),
  ('a1111111-1111-4111-8111-111111111101', 'XYZ', 1,    'good', '/szybka', '2026-03-02 10:00+00'),
  ('a1111111-1111-4111-8111-111111111101', 'LCP', 'NaN'::float8, NULL, '/szybka', '2026-03-02 10:00+00'),
  ('a1111111-1111-4111-8111-111111111101', 'LCP', 'Infinity'::float8, NULL, '/szybka', '2026-03-02 10:00+00'),
  -- Granice okna: obie domknięte, milisekunda dalej wypada.
  ('a1111111-1111-4111-8111-111111111101', 'TTFB', 100, 'good', '/szybka', '2026-03-01 00:00+00'),
  ('a1111111-1111-4111-8111-111111111101', 'TTFB', 300, 'good', '/szybka', '2026-03-04 00:00+00'),
  ('a1111111-1111-4111-8111-111111111101', 'TTFB', 900, 'poor', '/szybka', '2026-02-28 23:59:59.999+00'),
  ('a1111111-1111-4111-8111-111111111101', 'TTFB', 900, 'poor', '/szybka', '2026-03-04 00:00:00.001+00'),
  ('a1222222-2222-4222-8222-222222222201', 'LCP', 10, 'good', '/obca', '2026-03-02 10:00+00');

SET LOCAL ROLE service_role;
CREATE TEMP TABLE r AS
  SELECT public.web_vitals_report(
    'a1111111-1111-4111-8111-111111111101', '2026-03-01 00:00+00', '2026-03-04 00:00+00',
    '{"LCP":[2500,4000],"CLS":[0.1,0.25],"TTFB":[800,1800]}'::jsonb) AS j;

SELECT is((SELECT m FROM r, jsonb_array_elements(j->'metrics') m WHERE m->>'metric' = 'LCP'),
  '{"metric":"LCP","samples":3000,"p75":6000,"p50":6000,"min":1000,"max":6000,
    "good":1000,"needs_improvement":0,"poor":2000}'::jsonb,
  'p75 LCP z calego okna, nie z 1000 najnowszych probek');
SELECT is((SELECT m FROM r, jsonb_array_elements(j->'metrics') m WHERE m->>'metric' = 'CLS'),
  '{"metric":"CLS","samples":4,"p75":0.2,"p50":0.1,"min":0.05,"max":0.3,
    "good":3,"needs_improvement":1,"poor":0}'::jsonb,
  'nearest rank, prog domkniety z dolu, a zapisana ocena wygrywa z progiem');
SELECT is((SELECT m->'samples' FROM r, jsonb_array_elements(j->'metrics') m WHERE m->>'metric' = 'TTFB'),
  '2'::jsonb, 'obie granice okna sa domkniete');
SELECT is((SELECT string_agg(m->>'metric', ',') FROM r, jsonb_array_elements(j->'metrics') m),
  'CLS,LCP,TTFB', 'metryka spoza listy progow nie wchodzi do raportu');
SELECT is((SELECT (j->>'window_total')::int FROM r), 3009,
  'window_total liczy wszystkie probki okna, takze odrzucone');
SELECT is((SELECT string_agg((p->>'path') || '=' || (p->>'total'), ' ' ORDER BY o)
             FROM r, jsonb_array_elements(j->'paths') WITH ORDINALITY AS t(p, o)),
  '/wolna=2000 /szybka=1004 (unknown)=2',
  'sciezki od najczestszej, pusta sciezka jako (unknown)');
SELECT is((SELECT (SELECT m->'p75' FROM jsonb_array_elements(p->'metrics') m WHERE m->>'metric' = 'LCP')
             FROM r, jsonb_array_elements(j->'paths') p WHERE p->>'path' = '/szybka'),
  '1000'::jsonb, 'p75 sciezki liczy sie z jej wlasnych probek');
SELECT is((SELECT string_agg((d->>'day') || ':' || (d->>'metric') || '=' || (d->>'p75'), ' ')
             FROM r, jsonb_array_elements(j->'days') d),
  '2026-03-01:LCP=6000 2026-03-01:TTFB=100 2026-03-02:CLS=0.2 2026-03-03:LCP=1000 2026-03-04:TTFB=300',
  'trend dzienny w UTC z calego okna');
SELECT is((SELECT jsonb_array_length(public.web_vitals_report(
    'a1111111-1111-4111-8111-111111111101', '2026-03-01 00:00+00', '2026-03-04 00:00+00',
    '{"LCP":[2500,4000]}'::jsonb, 1)->'paths')), 1, 'p_top_paths ogranicza liste sciezek');
SELECT is((public.web_vitals_report(
    'a1222222-2222-4222-8222-222222222201', '2026-03-01 00:00+00', '2026-03-04 00:00+00',
    '{"LCP":[2500,4000]}'::jsonb))->'window_total', '1'::jsonb,
  'drugi najemca widzi tylko swoje probki');
SELECT is(public.web_vitals_report(
    'a1222222-2222-4222-8222-222222222201', '2026-06-01 00:00+00', '2026-06-04 00:00+00',
    '{"LCP":[2500,4000]}'::jsonb),
  '{"window_total":0,"metrics":[],"paths":[],"days":[]}'::jsonb, 'puste okno to zera i puste listy');
RESET ROLE;

SELECT ok(NOT has_function_privilege('anon', 'public.web_vitals_report(uuid,timestamptz,timestamptz,jsonb,integer)', 'EXECUTE'),
  'anon bez EXECUTE');
SELECT ok(NOT has_function_privilege('authenticated', 'public.web_vitals_report(uuid,timestamptz,timestamptz,jsonb,integer)', 'EXECUTE'),
  'authenticated bez EXECUTE - najemca jest parametrem');
SELECT ok(has_function_privilege('service_role', 'public.web_vitals_report(uuid,timestamptz,timestamptz,jsonb,integer)', 'EXECUTE'),
  'service_role ma EXECUTE');

SELECT * FROM finish();
ROLLBACK;
