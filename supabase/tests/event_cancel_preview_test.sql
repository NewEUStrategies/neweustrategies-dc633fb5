-- pgTAP: podglad odwolania wydarzenia (20261224102100_event_cancel_preview.sql).
--
-- CO SPRAWDZA:
--   1. Liczby i kwoty osobno dla waluty: wspolna wplata grupy raz, zaksiegowany przelew i pakiet
--      do decyzji, wplata dzielona z obecnym bez kwoty, miejsce z pakietu bez drugiego liczenia.
--   2. ZGODNOSC: prawdziwe odwolanie zaklada dokladnie te zlecenia, ktore zapowiedzial podglad.
--   3. Po koncu wydarzenia nic nie wraca automatycznie; wydarzenie bez wplat - same zera.
--   4. Dostep: redaktor i obcy najemca odpadaja.
BEGIN;
SELECT plan(9);

ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('e4700000-0000-0000-0000-0000000000aa', 'ecp-a', 'ECP A', 'ecp-a.example'),
  ('e4700000-0000-0000-0000-0000000000bb', 'ecp-b', 'ECP B', 'ecp-b.example');
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('e4700000-0000-0000-0000-0000000000a1', 'ecp-admin@example.org', now()),
  ('e4700000-0000-0000-0000-0000000000a2', 'ecp-redaktor@example.org', now()),
  ('e4700000-0000-0000-0000-0000000000b1', 'ecp-obcy@example.org', now());
INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('e4700000-0000-0000-0000-0000000000a1', 'ecp-admin@example.org', 'Admin', 'e4700000-0000-0000-0000-0000000000aa'),
  ('e4700000-0000-0000-0000-0000000000a2', 'ecp-redaktor@example.org', 'Redaktor', 'e4700000-0000-0000-0000-0000000000aa'),
  ('e4700000-0000-0000-0000-0000000000b1', 'ecp-obcy@example.org', 'Obcy', 'e4700000-0000-0000-0000-0000000000bb');
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('e4700000-0000-0000-0000-0000000000a1', 'admin', 'e4700000-0000-0000-0000-0000000000aa'),
  ('e4700000-0000-0000-0000-0000000000a2', 'editor', 'e4700000-0000-0000-0000-0000000000aa'),
  ('e4700000-0000-0000-0000-0000000000b1', 'admin', 'e4700000-0000-0000-0000-0000000000bb');

INSERT INTO public.events (id, tenant_id, slug, title_pl, title_en, starts_at, ends_at, status, registration_mode) VALUES
  ('e4710000-0000-0000-0000-000000000001', 'e4700000-0000-0000-0000-0000000000aa', 'ecp-1', 'Kongres', 'Congress', now() + interval '20 days', NULL, 'published', 'form'),
  ('e4710000-0000-0000-0000-000000000002', 'e4700000-0000-0000-0000-0000000000aa', 'ecp-2', 'Po koncu', 'Ended', now() - interval '3 days', now() - interval '2 days', 'published', 'form'),
  ('e4710000-0000-0000-0000-000000000003', 'e4700000-0000-0000-0000-0000000000aa', 'ecp-3', 'Bez wplat', 'Free', now() + interval '20 days', NULL, 'published', 'form');
INSERT INTO public.event_ticket_types (id, tenant_id, event_id, key, name_pl, name_en, price_cents, currency)
SELECT ('e4720000-0000-0000-0000-00000000000' || n)::uuid, 'e4700000-0000-0000-0000-0000000000aa',
       ('e4710000-0000-0000-0000-00000000000' || n)::uuid, 'ecp_' || n, 'Wstep', 'Admission', 10000, 'PLN'
  FROM generate_series(1, 3) n;

SELECT set_config('request.jwt.claim.role', 'service_role', true);
INSERT INTO public.payment_orders (id, tenant_id, user_id, kind, status, amount_cents, currency, provider,
                                   environment, provider_payment_intent_id, paid_at, metadata)
SELECT ('e4750000-0000-0000-0000-00000000000' || o.n)::uuid, 'e4700000-0000-0000-0000-0000000000aa',
       'e4700000-0000-0000-0000-0000000000a1', 'one_time', 'paid', o.cents, o.cur, 'stripe', 'sandbox',
       'pi_ecp_' || o.n, now(), '{}'::jsonb
  FROM (VALUES (1, 20000, 'PLN'), (2, 5000, 'EUR'), (3, 30000, 'PLN'), (4, 7000, 'PLN')) AS o(n, cents, cur);
SELECT set_config('request.jwt.claim.role', '', true);

INSERT INTO public.event_people (id, tenant_id, email, first_name, last_name)
SELECT ('e4730000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'e4700000-0000-0000-0000-0000000000aa',
       'ecp-' || n || '@example.org', 'Osoba', n::text
  FROM generate_series(1, 11) n;
INSERT INTO public.event_registrations
  (id, tenant_id, event_id, person_id, ticket_type_id, status, registration_mode, payment_status, paid_at,
   payment_order_id, group_lead_registration_id, paid_amount_cents, paid_amount_currency, paid_amount_recorded_at, attended_at)
SELECT ('e4740000-0000-0000-0000-0000000000' || lpad(r.n::text, 2, '0'))::uuid, 'e4700000-0000-0000-0000-0000000000aa',
       ('e4710000-0000-0000-0000-00000000000' || r.e)::uuid,
       ('e4730000-0000-0000-0000-0000000000' || lpad(r.n::text, 2, '0'))::uuid,
       ('e4720000-0000-0000-0000-00000000000' || r.e)::uuid, r.st, 'form', r.pay,
       CASE WHEN r.pay = 'paid' THEN now() END,
       CASE WHEN r.o IS NOT NULL THEN ('e4750000-0000-0000-0000-00000000000' || r.o)::uuid END,
       CASE WHEN r.lead IS NOT NULL THEN ('e4740000-0000-0000-0000-0000000000' || lpad(r.lead::text, 2, '0'))::uuid END,
       r.own, CASE WHEN r.own IS NOT NULL THEN 'PLN' END, CASE WHEN r.own IS NOT NULL THEN now() END,
       CASE WHEN r.st = 'attended' THEN now() END
  FROM (VALUES
    (1, 1, 'approved', 'paid', 1, NULL::int, NULL::int),   -- prowadzacy grupy, zamowienie 200 zl
    (2, 1, 'approved', 'paid', 1, 1, NULL),                -- gosc z tego samego zamowienia
    (3, 1, 'approved', 'paid', 2, NULL, NULL),             -- 50 EUR
    (4, 1, 'approved', 'paid', 3, NULL, NULL),             -- wplata dzielona z obecnym (5)
    (5, 1, 'attended', 'paid', 3, NULL, NULL),
    (6, 1, 'approved', 'paid', NULL, NULL, 12300),         -- przelew zaksiegowany
    (7, 1, 'waitlist', 'paid', NULL, NULL, NULL),          -- przelew bez kwoty
    (8, 1, 'approved', 'paid', NULL, NULL, NULL),          -- miejsce z pakietu
    (9, 1, 'pending', 'unpaid', NULL, NULL, NULL),
    (10, 2, 'approved', 'paid', 4, NULL, NULL),            -- po koncu wydarzenia
    (11, 3, 'approved', 'not_required', NULL, NULL, NULL)
  ) AS r(n, e, st, pay, o, lead, own);

INSERT INTO public.event_ticket_packages (id, tenant_id, event_id, ticket_type_id, key, name_pl, name_en, seats, price_cents)
VALUES ('e4760000-0000-0000-0000-000000000001', 'e4700000-0000-0000-0000-0000000000aa', 'e4710000-0000-0000-0000-000000000001',
        'e4720000-0000-0000-0000-000000000001', 'ecp_p', 'Pakiet', 'Package', 5, 40000);
INSERT INTO public.event_package_orders (id, tenant_id, event_id, package_id, buyer_email, seats_total, status, amount_cents, paid_at)
VALUES ('e4770000-0000-0000-0000-000000000001', 'e4700000-0000-0000-0000-0000000000aa', 'e4710000-0000-0000-0000-000000000001',
        'e4760000-0000-0000-0000-000000000001', 'zakupy@firma.example', 5, 'paid', 40000, now()),
       ('e4770000-0000-0000-0000-000000000002', 'e4700000-0000-0000-0000-0000000000aa', 'e4710000-0000-0000-0000-000000000001',
        'e4760000-0000-0000-0000-000000000001', 'zakupy@firma.example', 5, 'pending', 40000, NULL);
INSERT INTO public.event_package_seats (tenant_id, event_id, package_order_id, registration_id, assigned_at)
VALUES ('e4700000-0000-0000-0000-0000000000aa', 'e4710000-0000-0000-0000-000000000001',
        'e4770000-0000-0000-0000-000000000001', 'e4740000-0000-0000-0000-000000000008', now());

CREATE FUNCTION pg_temp.as_user(_id text, _host text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.headers', jsonb_build_object('x-tenant-host', _host)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', 'e4700000-0000-0000-0000-0000000000' || _id, 'role', 'authenticated')::text, true);
$$;

SELECT pg_temp.as_user('a1', 'ecp-a.example');
CREATE TEMP TABLE preview AS SELECT public.admin_event_cancel_preview('e4710000-0000-0000-0000-000000000001') AS p;
SELECT results_eq(
  $$SELECT (p->>'paid_registrations')::int, (p->>'paid_packages')::int, (p->>'review_without_amount')::int,
           (p->>'event_ended')::boolean FROM preview$$,
  $$VALUES (7, 1, 2, false)$$,
  '1: oplacone zgloszenia i pakiety; wplata dzielona z obecnym i przelew bez kwoty czekaja bez kwoty');
SELECT is((SELECT p->'refunds' FROM preview),
  '[{"currency":"EUR","automatic_cents":5000,"automatic_count":1,"review_cents":0,"review_count":0},
    {"currency":"PLN","automatic_cents":20000,"automatic_count":1,"review_cents":52300,"review_count":2}]'::jsonb,
  '1 KRYTERIUM: kwoty osobno dla kazdej waluty, wplata grupy policzona raz');

UPDATE public.events SET status = 'cancelled' WHERE id = 'e4710000-0000-0000-0000-000000000001';
SELECT results_eq(
  $$SELECT j.currency, sum(j.amount_cents)::int, count(*)::int FROM public.event_registration_refund_jobs j
     WHERE j.event_id = 'e4710000-0000-0000-0000-000000000001' AND j.state = 'pending' GROUP BY 1 ORDER BY 1$$,
  $$SELECT f->>'currency', (f->>'automatic_cents')::int, (f->>'automatic_count')::int
      FROM preview, jsonb_array_elements(p->'refunds') f ORDER BY 1$$,
  '2 KRYTERIUM: prawdziwe odwolanie zleca dokladnie zapowiedziane zwroty automatyczne');
SELECT is(
  (SELECT count(*)::int FROM public.event_registration_refund_jobs j
    WHERE j.event_id = 'e4710000-0000-0000-0000-000000000001' AND j.state = 'needs_review'),
  (SELECT (p->>'review_without_amount')::int
          + (SELECT sum((f->>'review_count')::int)::int FROM jsonb_array_elements(p->'refunds') f) FROM preview),
  '2 KRYTERIUM: zlecen do decyzji jest tyle, ile zapowiedzial podglad');
SELECT is(
  (SELECT count(*)::int FROM public.event_registrations r
    WHERE r.event_id = 'e4710000-0000-0000-0000-000000000001' AND r.status = 'cancelled'),
  (SELECT (p->>'paid_registrations')::int FROM preview), '2: zamknieto tyle zgloszen, ile zapowiedziano');

SELECT is(public.admin_event_cancel_preview('e4710000-0000-0000-0000-000000000002')->'refunds',
  '[{"currency":"PLN","automatic_cents":0,"automatic_count":0,"review_cents":7000,"review_count":1}]'::jsonb,
  '3: po koncu wydarzenia zwrot czeka na decyzje');
SELECT results_eq(
  $$SELECT (p->>'paid_registrations')::int, (p->>'paid_packages')::int, p->'refunds'
      FROM public.admin_event_cancel_preview('e4710000-0000-0000-0000-000000000003') p$$,
  $$VALUES (0, 0, '[]'::jsonb)$$, '3: wydarzenie bez wplat');

SELECT pg_temp.as_user('a2', 'ecp-a.example');
SELECT throws_like($$SELECT public.admin_event_cancel_preview('e4710000-0000-0000-0000-000000000001')$$,
  'forbidden%', '4: redaktor nie widzi kwot');
SELECT pg_temp.as_user('b1', 'ecp-b.example');
SELECT throws_like($$SELECT public.admin_event_cancel_preview('e4710000-0000-0000-0000-000000000001')$$,
  'not_found%', '4: obcy najemca nie widzi wydarzenia');

SELECT * FROM finish();
ROLLBACK;
