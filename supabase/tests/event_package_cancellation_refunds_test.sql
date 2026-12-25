-- pgTAP: oplacone pakiety grupowe przy usuwaniu i odwolaniu wydarzenia
-- (20261225102000_event_package_orders_cancellation_refunds.sql).
--
-- CO SPRAWDZA (kazdy punkt oblewa na ciele sprzed migracji):
--   1. Oplacony pakiet blokuje usuniecie wydarzenia; nieoplacony nie blokuje.
--   2. Odwolanie zaklada jedno zlecenie needs_review z kwota pakietu i jeden dzwonek; pakiet
--      nieoplacony i pakiet za 0 zl zlecenia nie maja; po koncu wydarzenia - powod „bez decyzji".
--   3. Bez podwojnego zwrotu: miejsce pakietu bez wlasnej wplaty nie dostaje drugiego zlecenia,
--      miejsce z zaksiegowana wlasna wplata i zwykle zgloszenie - dostaja.
--   4. Dziennik pokazuje pakiet (nabywca, nazwa, miejsca), a decyzje rozliczaja zamowienie.
--   5. Zlecenie idzie za statusem pakietu i za przywroceniem wydarzenia.
BEGIN;
SELECT plan(22);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('e4600000-0000-0000-0000-0000000000aa', 'pcr-a', 'PCR A', 'pcr-a.example'),
  ('e4600000-0000-0000-0000-0000000000bb', 'pcr-b', 'PCR B', 'pcr-b.example');
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('e4600000-0000-0000-0000-0000000000a1', 'pcr-admin@example.org', now()),
  ('e4600000-0000-0000-0000-0000000000b1', 'pcr-obcy@example.org', now());
INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('e4600000-0000-0000-0000-0000000000a1', 'pcr-admin@example.org', 'Admin', 'e4600000-0000-0000-0000-0000000000aa'),
  ('e4600000-0000-0000-0000-0000000000b1', 'pcr-obcy@example.org', 'Obcy', 'e4600000-0000-0000-0000-0000000000bb');
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('e4600000-0000-0000-0000-0000000000a1', 'admin', 'e4600000-0000-0000-0000-0000000000aa'),
  ('e4600000-0000-0000-0000-0000000000b1', 'admin', 'e4600000-0000-0000-0000-0000000000bb');

-- 01 odwolanie, 02 odwolanie po koncu, 03 usuniecie z oplaconym pakietem, 04 usuniecie
-- z nieoplaconym, 05 tylko decyzja „nie zwracaj".
INSERT INTO public.events (id, tenant_id, slug, title_pl, title_en, starts_at, ends_at, status, registration_mode)
SELECT ('e4610000-0000-0000-0000-0000000000' || n)::uuid, 'e4600000-0000-0000-0000-0000000000aa', 'pcr-e' || n,
       'Kongres ' || n, 'Congress ' || n,
       CASE WHEN n = '02' THEN now() - interval '3 days' ELSE now() + interval '20 days' END,
       CASE WHEN n = '02' THEN now() - interval '2 days' ELSE now() + interval '21 days' END,
       'published', 'form'
  FROM unnest(ARRAY['01', '02', '03', '04', '05']) AS n;
INSERT INTO public.event_ticket_types (id, tenant_id, event_id, key, name_pl, name_en, price_cents, currency)
SELECT ('e4620000-0000-0000-0000-0000000000' || n)::uuid, 'e4600000-0000-0000-0000-0000000000aa',
       ('e4610000-0000-0000-0000-0000000000' || n)::uuid, 'pcr_' || n, 'Wstep', 'Admission', 10000, 'PLN'
  FROM unnest(ARRAY['01', '02', '03', '04', '05']) AS n;
INSERT INTO public.event_ticket_packages (id, tenant_id, event_id, ticket_type_id, key, name_pl, name_en, seats, price_cents)
SELECT ('e4630000-0000-0000-0000-0000000000' || n)::uuid, 'e4600000-0000-0000-0000-0000000000aa',
       ('e4610000-0000-0000-0000-0000000000' || n)::uuid, ('e4620000-0000-0000-0000-0000000000' || n)::uuid,
       'pcr_p' || n, 'Pakiet firmowy', 'Company package', 5, 40000
  FROM unnest(ARRAY['01', '02', '03', '04', '05']) AS n;

-- Zamowienia: 0101 oplacony, 0102 czekajacy, 0103 oplacony za 0 zl; reszta wydarzen po jednym.
INSERT INTO public.event_package_orders
  (id, tenant_id, event_id, package_id, buyer_email, buyer_name, seats_total, status, amount_cents, currency, paid_at)
SELECT ('e4640000-0000-0000-0000-00000000' || o.id)::uuid, 'e4600000-0000-0000-0000-0000000000aa',
       ('e4610000-0000-0000-0000-0000000000' || o.e)::uuid, ('e4630000-0000-0000-0000-0000000000' || o.e)::uuid,
       'zakupy@firma.example', o.buyer, 5, o.status, o.amount, o.currency,
       CASE WHEN o.status = 'paid' THEN now() END
  FROM (VALUES ('0101', '01', 'Firma SA', 'paid', 40000, 'PLN'),
               ('0102', '01', 'Firma SA', 'pending', 40000, 'PLN'),
               ('0103', '01', 'Firma SA', 'paid', 0, 'PLN'),
               ('0201', '02', '', 'paid', 30000, 'EUR'),
               ('0301', '03', 'Firma SA', 'paid', 40000, 'PLN'),
               ('0401', '04', 'Firma SA', 'pending', 40000, 'PLN'),
               ('0501', '05', 'Firma SA', 'paid', 40000, 'PLN')) AS o(id, e, buyer, status, amount, currency);

INSERT INTO public.event_people (id, tenant_id, email, first_name, last_name)
SELECT ('e4650000-0000-0000-0000-00000000000' || n)::uuid, 'e4600000-0000-0000-0000-0000000000aa',
       'pcr-' || n || '@example.org', 'Osoba', 'Numer ' || n
  FROM generate_series(1, 4) n;
-- 1 delegat z zaproszenia, 2 na miejscu pakietu recznie „oplacony", 3 na miejscu pakietu
-- z wlasna zaksiegowana wplata, 4 bez pakietu, przelew przyjety recznie.
INSERT INTO public.event_registrations
  (id, tenant_id, event_id, person_id, ticket_type_id, status, registration_mode, payment_status, paid_at,
   source, paid_amount_cents, paid_amount_currency, paid_amount_recorded_at)
SELECT ('e4660000-0000-0000-0000-00000000000' || r.n)::uuid, 'e4600000-0000-0000-0000-0000000000aa',
       'e4610000-0000-0000-0000-000000000001', ('e4650000-0000-0000-0000-00000000000' || r.n)::uuid,
       'e4620000-0000-0000-0000-000000000001', 'approved', 'form', r.pay, CASE WHEN r.pay = 'paid' THEN now() END,
       r.src, r.own, CASE WHEN r.own IS NOT NULL THEN 'PLN' END, CASE WHEN r.own IS NOT NULL THEN now() END
  FROM (VALUES (1, 'not_required', 'package_invitation', NULL::integer),
               (2, 'paid', 'organizer', NULL),
               (3, 'paid', 'organizer', 12300),
               (4, 'paid', 'organizer', NULL)) AS r(n, pay, src, own);
INSERT INTO public.event_package_seats (tenant_id, event_id, package_order_id, registration_id, assigned_at)
SELECT 'e4600000-0000-0000-0000-0000000000aa', 'e4610000-0000-0000-0000-000000000001',
       'e4640000-0000-0000-0000-000000000101',
       CASE WHEN n <= 3 THEN ('e4660000-0000-0000-0000-00000000000' || n)::uuid END,
       CASE WHEN n <= 3 THEN now() END
  FROM generate_series(1, 5) n;

CREATE FUNCTION pg_temp.as_admin() RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.headers', '{"x-tenant-host":"pcr-a.example"}', true),
         set_config('request.jwt.claims', '{"sub":"e4600000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
$$;
CREATE FUNCTION pg_temp.pkg_job(_order text) RETURNS SETOF public.event_registration_refund_jobs
LANGUAGE sql SECURITY DEFINER AS $$
  SELECT j.* FROM public.event_registration_refund_jobs j
   WHERE j.package_order_id = ('e4640000-0000-0000-0000-00000000' || _order)::uuid
$$;
CREATE FUNCTION pg_temp.bells(_event text) RETURNS integer LANGUAGE sql SECURITY DEFINER AS $$
  SELECT count(*)::int FROM public.notifications n
   WHERE n.user_id = 'e4600000-0000-0000-0000-0000000000a1' AND n.kind = 'billing'
     AND n.href = '/admin/events/e4610000-0000-0000-0000-0000000000' || _event || '/registration/list'
$$;

-- ═════ 1. USUNIECIE ═════
SELECT pg_temp.as_admin();
SET LOCAL ROLE authenticated;
SELECT throws_like(
  $$DELETE FROM public.events WHERE id = 'e4610000-0000-0000-0000-000000000003'$$,
  'event_has_payments%', '1 KRYTERIUM: oplacony pakiet blokuje usuniecie wydarzenia');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.event_package_orders WHERE id = 'e4640000-0000-0000-0000-000000000301'),
  1, '1: oplacone zamowienie pakietu nadal istnieje');
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$DELETE FROM public.events WHERE id = 'e4610000-0000-0000-0000-000000000004'$$,
  '1: wydarzenie z nieoplaconym zamowieniem pakietu mozna usunac');

-- ═════ 2-3. ODWOLANIE ═════
SELECT is(public.admin_event_set_status('e4610000-0000-0000-0000-000000000001', 'cancelled'), 'cancelled',
  '2: organizator odwoluje wydarzenie z oplaconym pakietem');
RESET ROLE;
SELECT results_eq(
  $$SELECT state, origin, review_reason, amount_cents, currency, registration_id, payment_order_id, requested_by
      FROM pg_temp.pkg_job('0101')$$,
  $$VALUES ('needs_review', 'organizer_cancelled', 'manual_payment', 40000, 'PLN', NULL::uuid, NULL::uuid,
            'e4600000-0000-0000-0000-0000000000a1'::uuid)$$,
  '2 KRYTERIUM: jedno zlecenie do recznego sprawdzenia z kwota pakietu');
SELECT is((SELECT count(*)::int FROM pg_temp.pkg_job('0102')) + (SELECT count(*)::int FROM pg_temp.pkg_job('0103')),
  0, '2: pakiet nieoplacony i pakiet za 0 zl nie maja czego zwracac');
SELECT is(pg_temp.bells('01'), 1, '2: jeden zbiorczy dzwonek na odwolanie');
SELECT ok((SELECT n.body_pl LIKE '%Opłacone pakiety grupowe do ręcznego zwrotu: 1.%'
             FROM public.notifications n
            WHERE n.user_id = 'e4600000-0000-0000-0000-0000000000a1' AND n.kind = 'billing'
              AND n.href LIKE '%e4610000-0000-0000-0000-000000000001%'),
  '2: dzwonek mowi o pakiecie do recznego zwrotu');
SELECT results_eq(
  $$SELECT right(j.registration_id::text, 1), j.review_reason FROM public.event_registration_refund_jobs j
     WHERE j.event_id = 'e4610000-0000-0000-0000-000000000001' AND j.registration_id IS NOT NULL ORDER BY 1$$,
  $$VALUES ('3', 'manual_payment'), ('4', 'manual_payment')$$,
  '3 KRYTERIUM: miejsce pakietu bez wlasnej wplaty nie ma drugiego zlecenia; wlasna wplata i zwykly przelew maja');
SELECT is((SELECT r.status FROM public.event_registrations r WHERE r.id = 'e4660000-0000-0000-0000-000000000002'),
  'cancelled', '3: samo zgloszenie na miejscu pakietu jest zamkniete jak inne oplacone');

UPDATE public.events SET status = 'cancelled' WHERE id = 'e4610000-0000-0000-0000-000000000002';
SELECT results_eq($$SELECT state, review_reason, currency FROM pg_temp.pkg_job('0201')$$,
  $$VALUES ('needs_review', 'closed_without_refund_decision', 'EUR')$$,
  '2: odwolanie po koncu wydarzenia pyta o decyzje, nie zaklada zwrotu');

-- ═════ 4. DZIENNIK I DECYZJE ═════
SELECT pg_temp.as_admin();
SET LOCAL ROLE authenticated;
SELECT ok((SELECT x->>'person_name' = 'Firma SA' AND x->>'package_name_pl' = 'Pakiet firmowy'
                  AND (x->>'package_seats_total')::int = 5 AND (x->>'package_seats_settled')::int = 0
                  AND x->'registration_id' = 'null'::jsonb
             FROM jsonb_array_elements(public.admin_event_refund_jobs('e4610000-0000-0000-0000-000000000001')) x
            WHERE x->>'package_order_id' = 'e4640000-0000-0000-0000-000000000101'),
  '4 KRYTERIUM: dziennik pokazuje zlecenie pakietu z nabywca i pakietem');
SELECT is((SELECT x->>'person_name'
             FROM jsonb_array_elements(public.admin_event_refund_jobs('e4610000-0000-0000-0000-000000000002')) x),
  'zakupy@firma.example', '4: nabywca bez nazwy jest podpisany adresem');
SELECT throws_like(
  $$SELECT public.admin_event_refund_job_decide(jsonb_build_object('action', 'refund',
      'job_id', (SELECT id FROM pg_temp.pkg_job('0101'))))$$,
  'refund_manual_payment%', '4: pakietu nie da sie oddac przez operatora platnosci');
SELECT is(public.admin_event_refund_job_decide(jsonb_build_object('action', 'mark_refunded',
      'job_id', (SELECT id FROM pg_temp.pkg_job('0101'))))->>'state', 'completed',
  '4: oznaczenie zwrotu konczy zlecenie');
RESET ROLE;
SELECT is((SELECT o.status FROM public.event_package_orders o WHERE o.id = 'e4640000-0000-0000-0000-000000000101'),
  'refunded', '4 KRYTERIUM: zamowienie pakietu jest zwrocone');
SELECT is((SELECT count(*)::int FROM public.domain_events d
            WHERE d.aggregate_type = 'event_package_order' AND d.aggregate_id = 'e4640000-0000-0000-0000-000000000101'
              AND d.event_type = 'event.registration.refund_requested.v1'),
  2, '4: zalozenie zlecenia i decyzja ida na szyne zdarzen');

-- Obcy organizator nie widzi i nie decyduje.
SELECT set_config('request.headers', '{"x-tenant-host":"pcr-b.example"}', true),
       set_config('request.jwt.claims', '{"sub":"e4600000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_like(
  $$SELECT public.admin_event_refund_job_decide(jsonb_build_object('action', 'dismiss', 'note', 'proba',
      'job_id', (SELECT id FROM pg_temp.pkg_job('0201'))))$$,
  'not_found%', '4: decyzja z innego najemcy jest odrzucana');
RESET ROLE;

-- ═════ 5. ZLECENIE IDZIE ZA PAKIETEM I WYDARZENIEM ═════
SELECT pg_temp.as_admin();
SET LOCAL ROLE authenticated;
SELECT public.admin_event_package_order_set_status(
  '{"id":"e4640000-0000-0000-0000-000000000102","status":"paid"}'::jsonb);
RESET ROLE;
SELECT is((SELECT state FROM pg_temp.pkg_job('0102')), 'needs_review',
  '5 KRYTERIUM: pakiet oplacony po odwolaniu dostaje zlecenie');
SET LOCAL ROLE authenticated;
SELECT public.admin_event_package_order_set_status(
  '{"id":"e4640000-0000-0000-0000-000000000102","status":"refunded"}'::jsonb);
RESET ROLE;
SELECT is((SELECT state FROM pg_temp.pkg_job('0102')), 'completed',
  '5: zwrot zapisany na liscie pakietow konczy zlecenie');

UPDATE public.events SET status = 'cancelled' WHERE id = 'e4610000-0000-0000-0000-000000000005';
UPDATE public.events SET status = 'published' WHERE id = 'e4610000-0000-0000-0000-000000000005';
SELECT is((SELECT state FROM pg_temp.pkg_job('0501')), 'cancelled',
  '5: przywrocenie wydarzenia wycofuje zlecenie - pakiet dalej obowiazuje');
UPDATE public.events SET status = 'cancelled' WHERE id = 'e4610000-0000-0000-0000-000000000005';
SELECT is((SELECT state FROM pg_temp.pkg_job('0501')), 'needs_review',
  '5: ponowne odwolanie pyta o ten sam pakiet, bez drugiego wiersza');

SELECT * FROM finish();
ROLLBACK;
