-- pgTAP: kokpit /admin i hub przychodu liczą tę samą kwotę (20261225103200),
-- a walutą główną jest ta o największej kwocie (20261225103300).
--
-- CO PRZYPINA:
--   * `admin_dashboard_marketing`: zamówienia i przychód bez piaskownicy
--     i operatora `mock`, minus zwroty - w oknie bieżącym i poprzednim;
--   * darowizny na tych samych warunkach (dawniej bez zwrotów);
--   * przychód kokpitu = `admin_revenue_realized.orders` dla tego samego okna;
--   * listy kwot huba idą malejąco po kwocie, nie alfabetycznie.
--
-- Uruchamianie: PGTAP_DIR=... PGTAP_PORT=... bash scripts/pgtap-local/run.sh test admin_dashboard_live_revenue
BEGIN;
SELECT plan(10);

ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name) VALUES
  ('d45b0000-0000-4000-8000-0000000000a0', 'kokpit-przychod', 'Kokpit przychód');
INSERT INTO auth.users (id, email) VALUES ('d45b0000-0000-4000-8000-00000000a001', 'admin@kokpit.test');
INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('d45b0000-0000-4000-8000-00000000a001', 'admin@kokpit.test', 'Admin', 'd45b0000-0000-4000-8000-0000000000a0');
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('d45b0000-0000-4000-8000-00000000a001', 'admin', 'd45b0000-0000-4000-8000-0000000000a0');

-- Status opłacony nadaje serwer.
SELECT set_config('request.jwt.claim.role', 'service_role', true);
INSERT INTO public.payment_orders (tenant_id, user_id, kind, status, amount_cents, refunded_amount_cents,
  currency, provider, environment, paid_at, created_at)
SELECT 'd45b0000-0000-4000-8000-0000000000a0', 'd45b0000-0000-4000-8000-00000000a001', 'subscription',
       x.st::order_status, x.amt, x.ref, x.cur, x.prov, x.env, now() - x.ago, now() - x.ago
  FROM (VALUES
    ('paid',     4000000, 0,       'PLN', 'stripe', 'live',    interval '2 days'),
    ('refunded',  200000, 200000,  'PLN', 'stripe', 'live',    interval '2 days'),
    ('paid',      150000, 50000,   'PLN', 'stripe', 'live',    interval '2 days'),
    ('paid',       20000, 0,       'EUR', 'stripe', 'live',    interval '2 days'),
    ('paid',     9000000, 0,       'PLN', 'stripe', 'sandbox', interval '2 days'),
    ('paid',     1000000, 0,       'PLN', 'mock',   'live',    interval '2 days'),
    ('paid',       70000, 10000,   'PLN', 'stripe', 'live',    interval '9 days'),
    ('paid',      500000, 0,       'PLN', 'stripe', 'sandbox', interval '9 days')
  ) AS x(st, amt, ref, cur, prov, env, ago);
INSERT INTO public.donations (tenant_id, amount_cents, refunded_amount_cents, currency, provider,
  provider_session_id, status, environment, paid_at)
SELECT 'd45b0000-0000-4000-8000-0000000000a0', x.amt, x.ref, x.cur, x.prov, 'kokpit-' || x.n, x.st, x.env, now() - x.ago
  FROM (VALUES
    (1, 'paid',     10000, 2500, 'PLN', 'stripe', 'live',    interval '2 days'),
    (2, 'refunded',  5000, 5000, 'PLN', 'stripe', 'live',    interval '2 days'),
    (3, 'paid',     90000, 0,    'PLN', 'stripe', 'sandbox', interval '2 days'),
    (4, 'paid',     80000, 0,    'PLN', 'mock',   'live',    interval '2 days'),
    (5, 'paid',      6000, 1000, 'PLN', 'stripe', 'live',    interval '9 days'),
    (6, 'paid',     60000, 0,    'PLN', 'stripe', 'sandbox', interval '9 days')
  ) AS x(n, st, amt, ref, cur, prov, env, ago);

SELECT set_config('request.jwt.claims',
  '{"sub":"d45b0000-0000-4000-8000-00000000a001","role":"authenticated"}', true);
CREATE TEMP TABLE kokpit AS
  SELECT public.admin_dashboard_marketing(now() - interval '7 days', now(), now() - interval '14 days',
                                          now() - interval '7 days') AS j;
CREATE TEMP TABLE hub AS SELECT public.admin_revenue_realized(now() - interval '7 days', now()) AS j;

SELECT is((SELECT j->'current'->>'orders' FROM kokpit), '4', 'zamówienia: live, bez mock');
SELECT is((SELECT j->'current'->'revenue' FROM kokpit),
  '[{"cents": 4100000, "orders": 3, "currency": "PLN"}, {"cents": 20000, "orders": 1, "currency": "EUR"}]'::jsonb,
  'przychód: 41 000 zł netto live (z testowymi byłoby 141 000), EUR osobno');
SELECT is((SELECT j->'previous'->'revenue' FROM kokpit),
  '[{"cents": 60000, "orders": 1, "currency": "PLN"}]'::jsonb, 'okno poprzednie na tych samych warunkach');
SELECT is((SELECT j->'previous'->>'orders' FROM kokpit), '1', 'zamówienia okna poprzedniego bez piaskownicy');
SELECT is((SELECT j->'current'->'donations' FROM kokpit),
  '[{"cents": 7500, "orders": 2, "currency": "PLN"}]'::jsonb, 'darowizny minus zwroty, bez piaskownicy i mock');
SELECT is((SELECT j->'previous'->'donations' FROM kokpit),
  '[{"cents": 5000, "orders": 1, "currency": "PLN"}]'::jsonb, 'darowizny okna poprzedniego minus zwroty');

SELECT is(
  (SELECT jsonb_agg(jsonb_build_object('c', e->>'currency', 'v', (e->>'cents')::bigint) ORDER BY e->>'currency')
     FROM kokpit, jsonb_array_elements(j->'current'->'revenue') e),
  (SELECT jsonb_agg(jsonb_build_object('c', e->>'currency', 'v', (e->>'amount_minor')::bigint) ORDER BY e->>'currency')
     FROM hub, jsonb_array_elements(j->'orders') e),
  'kokpit i hub pokazują tę samą kwotę dla tego samego okna');
SELECT is((SELECT j->'orders'->0->>'currency' FROM hub), 'PLN', 'hub: pierwsza waluta = największa kwota (nie EUR z alfabetu)');
SELECT is((SELECT public.admin_revenue_semantic_snapshot(now() - interval '7 days', now())
                  ->'revenue_realized_orders'->0->>'currency'), 'PLN', 'migawka: przychód z zamówień od największej kwoty');
SELECT ok(NOT has_function_privilege('anon',
  'public.admin_dashboard_marketing(timestamptz, timestamptz, timestamptz, timestamptz, text, integer)', 'EXECUTE'),
  'anon bez EXECUTE');

SELECT * FROM finish();
ROLLBACK;
