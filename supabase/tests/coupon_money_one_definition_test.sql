-- pgTAP: jedna definicja pieniędzy z kuponów (migracja 20261225103000)
-- i pulpit monetyzacji na tej samej definicji (20261225103100).
--
-- CO PRZYPINA:
--   * „opłacone" = zamówienie live, operator inny niż mock, status paid/refunded,
--     minus zwroty; rezerwacja, płatność nieudana i piaskownica nie są przychodem;
--   * pakiet wydarzenia opłacony przelewem (bez zamówienia u operatora) jest
--     opłacony, a nie „zarezerwowany";
--   * waluty osobno, od największej kwoty; druga organizacja niczego nie widzi;
--   * lista realizacji stronami w stałej kolejności, z licznikiem całości;
--   * kafle listy kuponów liczą całą tabelę (> 1000 wierszy);
--   * pulpit: bez filtra planu/organizacji (NULL) widać całość, waluty osobno,
--     `revenue_cents` to wyłącznie PLN;
--   * role: redaktor nie czyta kwot zamówień (42501), anon bez EXECUTE.
--
-- Uruchamianie: PGTAP_DIR=... PGTAP_PORT=... bash scripts/pgtap-local/run.sh test coupon_money_one_definition
BEGIN;
SELECT plan(22);

ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name) VALUES
  ('c0de0000-0000-4000-8000-0000000000a0', 'kupony-pieniadze-a', 'Kupony A'),
  ('c0de0000-0000-4000-8000-0000000000b0', 'kupony-pieniadze-b', 'Kupony B');
INSERT INTO auth.users (id, email) VALUES
  ('c0de0000-0000-4000-8000-00000000a001', 'admin-a@kupony.test'),
  ('c0de0000-0000-4000-8000-00000000a002', 'redaktor-a@kupony.test'),
  ('c0de0000-0000-4000-8000-00000000b001', 'admin-b@kupony.test');
INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('c0de0000-0000-4000-8000-00000000a001', 'admin-a@kupony.test', 'Admin A', 'c0de0000-0000-4000-8000-0000000000a0'),
  ('c0de0000-0000-4000-8000-00000000a002', 'redaktor-a@kupony.test', 'Redaktor A', 'c0de0000-0000-4000-8000-0000000000a0'),
  ('c0de0000-0000-4000-8000-00000000b001', 'admin-b@kupony.test', 'Admin B', 'c0de0000-0000-4000-8000-0000000000b0');
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('c0de0000-0000-4000-8000-00000000a001', 'admin', 'c0de0000-0000-4000-8000-0000000000a0'),
  ('c0de0000-0000-4000-8000-00000000a002', 'editor', 'c0de0000-0000-4000-8000-0000000000a0'),
  ('c0de0000-0000-4000-8000-00000000b001', 'admin', 'c0de0000-0000-4000-8000-0000000000b0');

-- 1200 kuponów w partii + jeden używany; trzy wygasłe, dwa wyłączone.
INSERT INTO public.b2b_coupons (id, tenant_id, code, discount_kind, discount_percent, active, redemptions_count, valid_until, created_at)
SELECT ('c0de0000-0000-4000-8000-1' || lpad(n::text, 11, '0'))::uuid, 'c0de0000-0000-4000-8000-0000000000a0',
       'PARTIA-' || n, 'percent', 10, n > 2, CASE WHEN n = 1200 THEN 7 ELSE 0 END,
       CASE WHEN n BETWEEN 10 AND 12 THEN now() - interval '1 day' END, now() - interval '10 days'
  FROM generate_series(1, 1200) n;

CREATE FUNCTION pg_temp.zam(p_n integer, p_status text, p_amount integer, p_refund integer DEFAULT 0,
  p_cur text DEFAULT 'PLN', p_env text DEFAULT 'live', p_provider text DEFAULT 'stripe') RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.payment_orders (id, tenant_id, user_id, kind, status, amount_cents, refunded_amount_cents,
    currency, provider, environment, paid_at, created_at)
  VALUES (('c0de0000-0000-4000-8000-2' || lpad(p_n::text, 11, '0'))::uuid, 'c0de0000-0000-4000-8000-0000000000a0',
    'c0de0000-0000-4000-8000-00000000a001', 'one_time', p_status::order_status, p_amount, p_refund, p_cur, p_provider,
    p_env, CASE WHEN p_status IN ('paid', 'refunded') THEN now() - interval '1 day' END, now() - interval '1 day')
$$;
CREATE FUNCTION pg_temp.real(p_n integer, p_order integer, p_original integer, p_applied integer,
  p_cur text DEFAULT 'PLN', p_effects boolean DEFAULT true, p_package uuid DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.b2b_coupon_redemptions (id, tenant_id, coupon_id, order_id, package_order_id, applied_cents,
    original_cents, currency, created_at, effects_applied_at)
  VALUES (('c0de0000-0000-4000-8000-3' || lpad(p_n::text, 11, '0'))::uuid, 'c0de0000-0000-4000-8000-0000000000a0',
    'c0de0000-0000-4000-8000-100000001200',
    CASE WHEN p_order IS NOT NULL THEN ('c0de0000-0000-4000-8000-2' || lpad(p_order::text, 11, '0'))::uuid END,
    p_package, p_applied, p_original, p_cur, now() - interval '1 day', CASE WHEN p_effects THEN now() END)
$$;
-- Status opłacony nadaje serwer.
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SELECT pg_temp.zam(1, 'paid', 9000), pg_temp.zam(2, 'paid', 9000, 4000), pg_temp.zam(3, 'refunded', 9000, 9000),
       pg_temp.zam(4, 'pending', 9000), pg_temp.zam(5, 'failed', 9000), pg_temp.zam(6, 'paid', 9000, 0, 'PLN', 'sandbox'),
       pg_temp.zam(7, 'paid', 9000, 0, 'PLN', 'live', 'mock'), pg_temp.zam(8, 'paid', 1800, 0, 'EUR');
SELECT pg_temp.real(1, 1, 10000, 1000), pg_temp.real(2, 2, 10000, 1000), pg_temp.real(3, 3, 10000, 1000),
       pg_temp.real(4, 4, 10000, 1000, 'PLN', false), pg_temp.real(5, 5, 10000, 1000, 'PLN', false),
       pg_temp.real(6, 6, 10000, 1000), pg_temp.real(7, 7, 10000, 1000), pg_temp.real(8, 8, 2000, 200, 'EUR');

-- Pakiet wydarzenia opłacony przelewem: bez zamówienia u operatora.
INSERT INTO public.events (id, tenant_id, slug, title_pl, title_en, starts_at)
VALUES ('c0de0000-0000-4000-8000-0000000000e1', 'c0de0000-0000-4000-8000-0000000000a0', 'kupony-wydarzenie', 'Wydarzenie', 'Event', now() + interval '30 days');
INSERT INTO public.event_ticket_types (id, tenant_id, event_id, key, name_pl, name_en, price_cents, currency)
VALUES ('c0de0000-0000-4000-8000-0000000000e4', 'c0de0000-0000-4000-8000-0000000000a0', 'c0de0000-0000-4000-8000-0000000000e1', 'bilet', 'Bilet', 'Ticket', 10000, 'PLN');
INSERT INTO public.event_ticket_packages (id, tenant_id, event_id, ticket_type_id, key, name_pl, name_en, seats, price_cents, currency)
VALUES ('c0de0000-0000-4000-8000-0000000000e2', 'c0de0000-0000-4000-8000-0000000000a0', 'c0de0000-0000-4000-8000-0000000000e1', 'c0de0000-0000-4000-8000-0000000000e4', 'piec', 'Pakiet', 'Package', 5, 50000, 'PLN');
INSERT INTO public.event_package_orders (id, tenant_id, event_id, package_id, buyer_email, seats_total, status, amount_cents, currency, paid_at)
VALUES ('c0de0000-0000-4000-8000-0000000000e3', 'c0de0000-0000-4000-8000-0000000000a0', 'c0de0000-0000-4000-8000-0000000000e1',
        'c0de0000-0000-4000-8000-0000000000e2', 'firma@kupony.test', 5, 'paid', 45000, 'PLN', now());
SELECT pg_temp.real(9, NULL, 50000, 5000, 'PLN', false, 'c0de0000-0000-4000-8000-0000000000e3');

CREATE FUNCTION pg_temp.jako(p_uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true)
$$;
SELECT pg_temp.jako('c0de0000-0000-4000-8000-00000000a001');

CREATE TEMP TABLE wynik AS SELECT public.admin_coupon_money(now() - interval '2 days', now()) AS j;
SELECT is((SELECT j->>'paid' FROM wynik), '5', 'opłacone: trzy PLN, jedno EUR i pakiet opłacony przelewem');
SELECT is((SELECT j->>'reserved' FROM wynik), '1', 'rezerwacja (zamówienie pending) liczona osobno');
SELECT is((SELECT j->>'void' FROM wynik), '1', 'płatność nieudana nie jest rezerwacją');
SELECT is((SELECT j->>'test' FROM wynik), '2', 'piaskownica i mock osobno');
SELECT is((SELECT j->'currencies'->0->>'currency' FROM wynik), 'PLN', 'pierwsza waluta = największa kwota netto');
SELECT is((SELECT j->'currencies'->0->>'net_minor' FROM wynik), '59000',
  'PLN netto = 9000 + (9000 - 4000) + (9000 - 9000) + pakiet 45000');
SELECT is((SELECT j->'currencies'->0->>'refunds_minor' FROM wynik), '13000', 'zwroty PLN (częściowy i pełny)');
SELECT is((SELECT j->'currencies'->0->>'reserved_minor' FROM wynik), '9000', 'kwota rezerwacji osobno');
SELECT is((SELECT j->'currencies'->1->>'net_minor' FROM wynik), '1800', 'EUR osobno, nigdy w jednej sumie');
SELECT is((SELECT j->>'issued' FROM wynik), '0', 'kupony wydane 10 dni temu są poza oknem');
SELECT is((public.admin_coupon_money(NULL, NULL)->>'issued_converted'), '1', 'konwersja: jeden kupon z opłaconym użyciem');

SELECT is((public.admin_coupon_redemptions(NULL, NULL, 4, 0)->>'total'), '9', 'licznik całości niezależny od strony');
SELECT is((SELECT count(DISTINCT x->>'id')::integer FROM (
    SELECT jsonb_array_elements(public.admin_coupon_redemptions(NULL, NULL, 4, o)->'rows') AS x
      FROM unnest(ARRAY[0, 4, 8]) o) s), 9, 'strony po 4 składają się na komplet bez powtórzeń (ta sama data)');

SELECT is(public.admin_coupon_stats(), '{"total": 1200, "active": 1198, "expired": 3, "redemptions": 7}'::jsonb,
  'kafle listy liczą całą tabelę, nie pierwszy 1000');

-- Pulpit monetyzacji: NULL = wszystko.
CREATE TEMP TABLE pulpit AS SELECT public.monetization_dashboard(now() - interval '2 days', now()) AS j;
SELECT is((SELECT j->'orders'->'revenue' FROM pulpit),
  '[{"cents": 14000, "orders": 3, "currency": "PLN"}, {"cents": 1800, "orders": 1, "currency": "EUR"}]'::jsonb,
  'pulpit: przychód per waluta, live, bez mock, minus zwroty');
SELECT is((SELECT j->'orders'->>'revenue_cents' FROM pulpit), '14000', 'pole dla starego panelu niesie wyłącznie PLN');
SELECT is((SELECT (j->'redemptions'->>'in_range') || '/' || (j->'redemptions'->>'reserved') FROM pulpit), '5/1',
  'pulpit: użycia opłacone i rezerwacje osobno');

-- Drugi najemca niczego nie widzi.
SELECT pg_temp.jako('c0de0000-0000-4000-8000-00000000b001');
SELECT is((public.admin_coupon_money(NULL, NULL)->'currencies'), '[]'::jsonb, 'drugi najemca: brak cudzych kwot');
SELECT is((public.admin_coupon_stats()->>'total'), '0', 'drugi najemca: brak cudzych kuponów');

-- Role.
SELECT pg_temp.jako('c0de0000-0000-4000-8000-00000000a002');
SELECT throws_ok($$SELECT public.admin_coupon_money(NULL, NULL)$$, '42501', NULL, 'redaktor nie czyta kwot zamówień');
SELECT is((public.admin_coupon_redemptions(NULL, NULL, 1, 0)->>'total'), '9', 'redaktor widzi listę realizacji (jak RLS tabeli)');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_coupon_money(timestamptz, timestamptz)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.admin_coupon_redemptions(timestamptz, timestamptz, integer, integer)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.admin_coupon_stats()', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'public._coupon_redemption_money(uuid, timestamptz, timestamptz)', 'EXECUTE'),
  'anon bez EXECUTE, helper z parametrem najemcy niedostępny z klienta');

SELECT * FROM finish();
ROLLBACK;
