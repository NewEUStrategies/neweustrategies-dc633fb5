-- pgTAP: „Ruch na stronie" bez własnej domeny wśród źródeł i bez dziur w szeregu
-- (20261224110400).
--
--   1. Domena najemcy, jej wariant www, alias i adres z portem nie są źródłem
--      ruchu; obcy portal i domena INNEGO najemcy - są.
--   2. `series` ma każdy dzień okna, a dni bez zdarzeń mają zera; suma sesji się
--      nie zmienia, a dni liczone są w strefie z `p_offset_minutes`.
--   3. Okno zaczęte przed zmianą czasu nie dokłada pustego dnia z przodu.
--   4. Okres bez zdarzeń zostaje pustą tablicą, a kubełki godzinowe i tygodniowe
--      też są ciągłe.
--   5. Uprawnienia i bramka roli przeżyły podmianę ciała.

BEGIN;
SELECT plan(16);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name, domain, aliases) VALUES
  ('a4111111-1111-4111-8111-111111111104', 'tenant-tr-a', 'Tenant TR A', 'tr-a.example',
   ARRAY['stary.tr-a.example']),
  ('a4222222-2222-4222-8222-222222222204', 'tenant-tr-b', 'Tenant TR B', 'tr-b.example',
   ARRAY[]::text[]);

INSERT INTO auth.users (id, email) VALUES
  ('a4300000-0000-4000-8000-00000000000a', 'admin-a@tr.test'),
  ('a4300000-0000-4000-8000-00000000000b', 'member-a@tr.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('a4300000-0000-4000-8000-00000000000a', 'admin-a@tr.test', 'Admin TR A',
   'a4111111-1111-4111-8111-111111111104'),
  ('a4300000-0000-4000-8000-00000000000b', 'member-a@tr.test', 'Member TR A',
   'a4111111-1111-4111-8111-111111111104');

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('a4300000-0000-4000-8000-00000000000a', 'admin', 'a4111111-1111-4111-8111-111111111104');

-- Najemca A: 2 marca (cztery sesje z własnych adresów, dwie z portalu), potem
-- cisza do 5 marca 23:30 UTC - w strefie +60 to już 6 marca.
INSERT INTO public.analytics_events
  (tenant_id, event_type, event_name, path, referrer, session_id, anon_id, created_at) VALUES
  ('a4111111-1111-4111-8111-111111111104', 'page_view', 'w', '/a', 'https://tr-a.example/x', 's1', 'v1', '2026-03-02 09:00+00'),
  ('a4111111-1111-4111-8111-111111111104', 'page_view', 'w', '/a', 'https://www.tr-a.example/', 's2', 'v2', '2026-03-02 10:00+00'),
  ('a4111111-1111-4111-8111-111111111104', 'page_view', 'w', '/a', 'http://stary.tr-a.example/y', 's3', 'v3', '2026-03-02 10:00+00'),
  ('a4111111-1111-4111-8111-111111111104', 'page_view', 'w', '/a', 'https://TR-A.example:8443/z', 's4', 'v4', '2026-03-02 10:00+00'),
  ('a4111111-1111-4111-8111-111111111104', 'page_view', 'w', '/a', 'https://portal.example/1', 's5', 'v5', '2026-03-02 11:00+00'),
  ('a4111111-1111-4111-8111-111111111104', 'page_view', 'w', '/a', 'https://portal.example/2', 's6', 'v6', '2026-03-02 11:00+00'),
  ('a4111111-1111-4111-8111-111111111104', 'page_view', 'w', '/a', 'https://tr-b.example/', 's7', 'v7', '2026-03-05 23:30+00'),
  -- Pierwsza godzina miesiąca czasu letniego: 1 października 00:30 w Warszawie.
  ('a4111111-1111-4111-8111-111111111104', 'page_view', 'w', '/a', NULL, 's8', 'v8', '2026-09-30 22:30+00'),
  ('a4222222-2222-4222-8222-222222222204', 'page_view', 'w', '/b', 'https://obcy.example/', 'b1', 'b1', '2026-03-03 11:00+00');

CREATE FUNCTION pg_temp.traffic(
  p_since timestamptz, p_until timestamptz, p_bucket text, p_offset integer
) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.admin_dashboard_traffic(
    p_since, p_until, p_since - interval '7 days', p_since, p_bucket, p_offset, 12);
$$;

CREATE FUNCTION pg_temp.days(p jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(left(s->>'bucket', 10) || '=' || (s->>'sessions'), ' ' ORDER BY s->>'bucket')
    FROM jsonb_array_elements(p->'series') s;
$$;

SELECT set_config('request.jwt.claims',
  '{"sub":"a4300000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

CREATE TEMP TABLE marzec AS
  SELECT pg_temp.traffic('2026-02-28 23:00+00', '2026-03-07 23:00+00', 'day', 60) AS j;

-- ---------------------------------------------------------------------------
-- 1) Źródła ruchu
-- ---------------------------------------------------------------------------
SELECT is((SELECT j->'topReferrers' FROM marzec),
  '[{"host":"portal.example","sessions":2},{"host":"tr-b.example","sessions":1}]'::jsonb,
  'zrodla ruchu to tylko obce hosty, od najwiekszego');
SELECT is((SELECT count(*)::int FROM marzec, jsonb_array_elements(j->'topReferrers') r
            WHERE lower(r->>'host') LIKE '%tr-a.example'), 0,
  'domena, www, alias i adres z portem wlasnego najemcy nie sa zrodlem');

-- ---------------------------------------------------------------------------
-- 2) Szereg dzienny
-- ---------------------------------------------------------------------------
SELECT is((SELECT pg_temp.days(j) FROM marzec),
  '2026-03-01=0 2026-03-02=6 2026-03-03=0 2026-03-04=0 2026-03-05=0 2026-03-06=1 2026-03-07=0',
  'kazdy dzien okna jest w szeregu, a dzien liczy sie w strefie wolajacego');
SELECT is((SELECT j->'series'->2 FROM marzec),
  '{"bucket":"2026-03-03 00:00","page_views":0,"sessions":0,"visitors":0}'::jsonb,
  'dzien bez zdarzen to zera we wszystkich seriach, ksztalt wiersza bez zmian');
SELECT is((SELECT j->'series'->1 FROM marzec),
  '{"bucket":"2026-03-02 00:00","page_views":6,"sessions":6,"visitors":6}'::jsonb,
  'dzien ze zdarzeniami liczy sie jak dotad');
SELECT is((SELECT j->'current'->>'sessions' FROM marzec), '7',
  'kafel sesji bez zmian - filtr zrodel nie rusza sumy ruchu');

-- ---------------------------------------------------------------------------
-- 3) Zmiana czasu wewnatrz okna: przesuniecie zimowe (+60), poczatek w lecie
-- ---------------------------------------------------------------------------
SELECT is(
  pg_temp.days(pg_temp.traffic('2026-09-30 22:00+00', '2026-10-03 22:00+00', 'day', 60)),
  '2026-10-01=1 2026-10-02=0 2026-10-03=0',
  'okno od polnocy czasu letniego nie doklada 30 wrzesnia');

-- ---------------------------------------------------------------------------
-- 4) Pozostale kubelki i okres pusty
-- ---------------------------------------------------------------------------
SELECT is(
  (SELECT string_agg(right(s->>'bucket', 5) || '=' || (s->>'sessions'), ' ' ORDER BY s->>'bucket')
     FROM jsonb_array_elements(
       pg_temp.traffic('2026-03-02 08:00+00', '2026-03-02 12:20+00', 'hour', 0)->'series') s),
  '08:00=0 09:00=1 10:00=3 11:00=2 12:00=0',
  'kubelki godzinowe sa ciagle do biezacej godziny');
SELECT is(
  pg_temp.days(pg_temp.traffic('2026-02-15 23:00+00', '2026-03-15 23:00+00', 'week', 60)),
  '2026-02-16=0 2026-02-23=0 2026-03-02=7 2026-03-09=0',
  'kubelki tygodniowe sa ciagle i zaczynaja sie w poniedzialek');
SELECT is(
  pg_temp.traffic('2026-05-01 00:00+00', '2026-05-08 00:00+00', 'day', 0)->'series',
  '[]'::jsonb, 'okres bez zdarzen zostaje pusty, nie udaje pomiaru');
SELECT is(
  jsonb_array_length(
    pg_temp.traffic('2020-01-01 00:00+00', '2026-05-08 00:00+00', 'day', 0)->'series'),
  2, 'okno ponad 2000 kubelkow oddaje tylko dni ze zdarzeniami');

-- ---------------------------------------------------------------------------
-- 5) Bramka i uprawnienia
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims',
  '{"sub":"a4300000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
SELECT throws_ok(
  $$SELECT pg_temp.traffic('2026-03-01 00:00+00', '2026-03-08 00:00+00', 'day', 0)$$,
  '42501', NULL, 'konto bez roli dostaje odmowe, nie zera');
RESET ROLE;

SELECT ok((SELECT prosecdef FROM pg_proc
            WHERE oid = 'public.admin_dashboard_traffic(timestamptz,timestamptz,timestamptz,timestamptz,text,integer,integer)'::regprocedure),
  'funkcja zostaje SECURITY DEFINER');
SELECT is((SELECT proconfig FROM pg_proc
            WHERE oid = 'public.admin_dashboard_traffic(timestamptz,timestamptz,timestamptz,timestamptz,text,integer,integer)'::regprocedure),
  ARRAY['search_path=public, pg_temp'], 'search_path zostaje przypiety');
SELECT ok(NOT has_function_privilege('anon',
  'public.admin_dashboard_traffic(timestamptz,timestamptz,timestamptz,timestamptz,text,integer,integer)', 'EXECUTE'),
  'anon nie wykona funkcji');
SELECT ok(has_function_privilege('authenticated',
  'public.admin_dashboard_traffic(timestamptz,timestamptz,timestamptz,timestamptz,text,integer,integer)', 'EXECUTE'),
  'zalogowany redaktor ma EXECUTE');

SELECT * FROM finish();
ROLLBACK;
