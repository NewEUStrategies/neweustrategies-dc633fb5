-- pgTAP: rejestr monetyzacji i zamówienia biletowe liczone z całej tabeli
-- (migracja 20261225103600).
--
-- CO PRZYPINA:
--   * kafle liczą wszystkie wiersze, nie wczytaną stronę (> 200 wpłat);
--   * wpłacone = paid/refunded minus zwroty, waluty osobno od największej,
--     bez piaskownicy i operatora `mock`;
--   * strony składają się na komplet bez powtórzeń przy równych datach;
--   * środowisko nadania dziedziczone po darowiźnie także poza stroną;
--   * bilety: statystyka jednego środowiska, liczba biletów z metadanych;
--   * najemca z sesji, redaktor 42501, anon bez EXECUTE, złe wejście 22023.
--
-- Uruchamianie: PGTAP_DIR=... PGTAP_PORT=... bash scripts/pgtap-local/run.sh test monetization_ledger_totals
BEGIN;
SELECT plan(19);

ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name) VALUES
  ('1ed90000-0000-4000-8000-0000000000a0', 'rejestr-a', 'Rejestr A'),
  ('1ed90000-0000-4000-8000-0000000000b0', 'rejestr-b', 'Rejestr B');
INSERT INTO auth.users (id, email) VALUES
  ('1ed90000-0000-4000-8000-00000000a001', 'admin-a@rejestr.test'),
  ('1ed90000-0000-4000-8000-00000000a002', 'redaktor-a@rejestr.test'),
  ('1ed90000-0000-4000-8000-00000000b001', 'admin-b@rejestr.test');
INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('1ed90000-0000-4000-8000-00000000a001', 'admin-a@rejestr.test', 'Admin A', '1ed90000-0000-4000-8000-0000000000a0'),
  ('1ed90000-0000-4000-8000-00000000a002', 'redaktor-a@rejestr.test', 'Redaktor A', '1ed90000-0000-4000-8000-0000000000a0'),
  ('1ed90000-0000-4000-8000-00000000b001', 'admin-b@rejestr.test', 'Admin B', '1ed90000-0000-4000-8000-0000000000b0');
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('1ed90000-0000-4000-8000-00000000a001', 'admin', '1ed90000-0000-4000-8000-0000000000a0'),
  ('1ed90000-0000-4000-8000-00000000a002', 'editor', '1ed90000-0000-4000-8000-0000000000a0'),
  ('1ed90000-0000-4000-8000-00000000b001', 'admin', '1ed90000-0000-4000-8000-0000000000b0');

-- 250 wpłat po 10 zł z tą samą datą (20 z częściowym zwrotem 4 zł), 1 zwrócona
-- w całości, 2 EUR, 1 oczekująca, 5 z piaskownicy, 1 mock.
INSERT INTO public.donations (id, tenant_id, amount_cents, refunded_amount_cents, currency, provider,
  provider_session_id, status, environment, paid_at, created_at)
SELECT ('1ed90000-0000-4000-8000-1' || lpad(n::text, 11, '0'))::uuid, '1ed90000-0000-4000-8000-0000000000a0',
       1000, CASE WHEN n <= 20 THEN 400 WHEN n = 251 THEN 1000 ELSE 0 END,
       CASE WHEN n IN (252, 253) THEN 'EUR' ELSE 'PLN' END, CASE WHEN n = 260 THEN 'mock' ELSE 'stripe' END,
       'rejestr-' || n, CASE WHEN n = 251 THEN 'refunded' WHEN n = 254 THEN 'pending' ELSE 'paid' END,
       CASE WHEN n BETWEEN 255 AND 259 THEN 'sandbox' ELSE 'live' END,
       CASE WHEN n <> 254 THEN date_trunc('day', now()) END, date_trunc('day', now())
  FROM generate_series(1, 260) n;
-- Nadania: ręczne, z darowizny live, z darowizny testowej, wygasłe.
INSERT INTO public.membership_grants (tenant_id, user_id, tier_key, source, source_donation_id, starts_at, expires_at, created_at)
SELECT '1ed90000-0000-4000-8000-0000000000a0', x.u::uuid, t.key, x.src, x.d::uuid, now() - interval '9 days', x.e, now() - interval '9 days'
  FROM (VALUES
    ('1ed90000-0000-4000-8000-00000000a001', 'manual',   NULL, NULL::timestamptz),
    ('1ed90000-0000-4000-8000-00000000a001', 'donation', '1ed90000-0000-4000-8000-100000000001', NULL),
    ('1ed90000-0000-4000-8000-00000000a002', 'donation', '1ed90000-0000-4000-8000-100000000255', NULL),
    ('1ed90000-0000-4000-8000-00000000a002', 'manual',   NULL, now() - interval '1 day')
  ) AS x(u, src, d, e)
 CROSS JOIN LATERAL (SELECT key FROM public.membership_tiers
                      WHERE tenant_id = '1ed90000-0000-4000-8000-0000000000a0' ORDER BY rank LIMIT 1) t;

SELECT set_config('request.jwt.claim.role', 'service_role', true);
INSERT INTO public.payment_orders (tenant_id, user_id, kind, status, amount_cents, refunded_amount_cents, currency,
  provider, environment, paid_at, metadata)
SELECT '1ed90000-0000-4000-8000-0000000000a0', '1ed90000-0000-4000-8000-00000000a001', 'one_time', x.st::order_status,
       x.amt, x.ref, x.cur, 'stripe', x.env, CASE WHEN x.st <> 'pending' THEN now() END, x.meta::jsonb
  FROM (VALUES
    ('paid',     30000, 0,     'PLN', 'live',    '{"event_id":"e1","quantity":3}'),
    ('paid',     10000, 2500,  'PLN', 'live',    '{"event_id":"e1"}'),
    ('refunded', 10000, 10000, 'PLN', 'live',    '{"event_id":"e1","quantity":"1"}'),
    ('paid',      5000, 0,     'EUR', 'live',    '{"event_id":"e2","quantity":"dwa"}'),
    ('pending',  10000, 0,     'PLN', 'live',    '{"event_id":"e2"}'),
    ('paid',     99900, 0,     'PLN', 'sandbox', '{"event_id":"e2","quantity":9}'),
    ('paid',     77700, 0,     'PLN', 'live',    '{"entity":"post"}')
  ) AS x(st, amt, ref, cur, env, meta);

CREATE FUNCTION pg_temp.jako(p_uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true) $$;
SELECT pg_temp.jako('1ed90000-0000-4000-8000-00000000a001');

CREATE TEMP TABLE r AS SELECT public.admin_monetization_ledger('live', 'donations', 50, 0) AS j;
SELECT is((SELECT jsonb_array_length(j->'rows') FROM r), 50, 'jedna strona');
SELECT is((SELECT j->>'total' FROM r), '255', 'licznik całości w wybranym środowisku');
SELECT is((SELECT j->'summary'->'paid_totals' FROM r),
  '[{"count": 251, "currency": "PLN", "net_minor": 242000, "refunds_minor": 9000}, {"count": 2, "currency": "EUR", "net_minor": 2000, "refunds_minor": 0}]'::jsonb,
  'wpłacone z całej tabeli: minus zwroty, bez mock, waluty osobno');
SELECT is((SELECT j->'summary'->>'pending_count' FROM r), '1', 'oczekujące z całej tabeli');
SELECT is((SELECT count(DISTINCT x->>'id')::integer FROM (
    SELECT jsonb_array_elements(public.admin_monetization_ledger('live', 'donations', 100, o)->'rows') x
      FROM unnest(ARRAY[0, 100, 200]) o) s), 255, 'strony składają się na komplet przy równych datach');
SELECT is((SELECT x->>'refunded_minor' FROM jsonb_array_elements(
    public.admin_monetization_ledger('live', 'donations', 200, 0)->'rows') x
    WHERE x->>'id' = '1ed90000-0000-4000-8000-100000000001'), '400', 'wiersz niesie częściowy zwrot');
SELECT is(public.admin_monetization_ledger('all')->'summary'->'paid_totals'->0->>'net_minor', '242000',
  '„wszystkie”: suma wpłat nadal bez płatności testowych');
SELECT is(public.admin_monetization_ledger('all')->>'total', '260', '„wszystkie”: lista obejmuje piaskownicę');
SELECT is(public.admin_monetization_ledger('sandbox')->'summary'->'paid_totals'->0->>'net_minor', '5000', 'piaskownica osobno');

SELECT is(public.admin_monetization_ledger('live', 'grants')->>'total', '3', 'nadania: testowe po darowiźnie odpada, ręczne zostają');
SELECT is(public.admin_monetization_ledger('live', 'grants')->'summary'->>'active_grants', '2', 'aktywne bez wygasłych');
SELECT is((SELECT count(*)::integer FROM jsonb_array_elements(public.admin_monetization_ledger('all', 'grants')->'rows') x
            WHERE x->>'environment' = 'sandbox'), 1, 'środowisko nadania z darowizny');
SELECT is(public.admin_monetization_ledger('live', 'giftLinks')->>'total', '0', 'linki prezentowe: pusta sekcja to zero, nie błąd');

SELECT is(public.admin_ticket_order_stats('live'),
  '{"paid": 3, "total": 5, "pending": 1, "tickets": 5, "revenue": [{"currency": "PLN", "net_minor": 37500, "refunds_minor": 12500}, {"currency": "EUR", "net_minor": 5000, "refunds_minor": 0}]}'::jsonb,
  'bilety: jedno środowisko, kwoty minus zwroty, nietypowa ilość = 1');
SELECT is(public.admin_ticket_order_stats('sandbox')->>'tickets', '9', 'bilety z piaskownicy osobno');

SELECT throws_ok($$SELECT public.admin_monetization_ledger('live', 'inne')$$, '22023', NULL, 'nieznana sekcja');
SELECT pg_temp.jako('1ed90000-0000-4000-8000-00000000b001');
SELECT is(public.admin_monetization_ledger('all')->>'total', '0', 'drugi najemca nie widzi cudzych wpłat');
SELECT pg_temp.jako('1ed90000-0000-4000-8000-00000000a002');
SELECT throws_ok($$SELECT public.admin_monetization_ledger()$$, '42501', NULL, 'redaktor bez dostępu');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_monetization_ledger(text, text, integer, integer)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.admin_ticket_order_stats(text)', 'EXECUTE'), 'anon bez EXECUTE');

SELECT * FROM finish();
ROLLBACK;
