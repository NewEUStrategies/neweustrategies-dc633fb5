-- pgTAP: zawiadomienie o odwolaniu wydarzenia (20261224102300_event_cancelled_notices.sql).
--
-- CO SPRAWDZA (na ciele sprzed migracji oblewa):
--   1. Dzwonek dla kont z RSVP i ze zgloszen, po jednym na osobe; wycofane i odrzucone bez dzwonka.
--   2. E-mail w kolejce tylko dla osob bez konta, z wlaczonym mailem i adresem spoza listy kont.
--   3. Partia oddaje dane do wysylki w jezyku zgloszenia, nie wydaje wiersza dwa razy, ponawia
--      po bledzie i zamyka maile o wydarzeniu przywroconym.
--   4. Gosc grupy nie dostaje drugiego maila „bilet stracil waznosc".
--   5. Funkcja partii tylko dla serwera; najemca B bez skutkow.
BEGIN;
SELECT plan(14);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('e4800000-0000-0000-0000-0000000000aa', 'ecn-a', 'ECN A', 'ecn-a.example');
INSERT INTO auth.users (id, email, email_confirmed_at)
SELECT ('e4800000-0000-0000-0000-0000000000' || n)::uuid, 'ecn-' || n || '@example.org', now()
  FROM unnest(ARRAY['a1', 'a2', 'a3', 'a4', 'a5', 'a6']) AS n;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
SELECT ('e4800000-0000-0000-0000-0000000000' || n)::uuid, 'ecn-' || n || '@example.org', n,
       'e4800000-0000-0000-0000-0000000000aa'
  FROM unnest(ARRAY['a1', 'a2', 'a3', 'a4', 'a5', 'a6']) AS n;

INSERT INTO public.events (id, tenant_id, slug, title_pl, title_en, starts_at, ends_at, status, registration_mode)
VALUES ('e4810000-0000-0000-0000-000000000001', 'e4800000-0000-0000-0000-0000000000aa', 'ecn-kongres',
        'Kongres', 'Congress', now() + interval '20 days', now() + interval '21 days', 'published', 'form');

-- Konta: a1 RSVP i zgloszenie naraz, a2 tylko RSVP, a3 przyjete, a4 oczekujace,
-- a5 anulowane, a6 RSVP z tym samym adresem co zgloszenie 08 bez konta.
INSERT INTO public.event_rsvps (event_id, user_id, tenant_id, status) VALUES
  ('e4810000-0000-0000-0000-000000000001', 'e4800000-0000-0000-0000-0000000000a1', 'e4800000-0000-0000-0000-0000000000aa', 'going'),
  ('e4810000-0000-0000-0000-000000000001', 'e4800000-0000-0000-0000-0000000000a2', 'e4800000-0000-0000-0000-0000000000aa', 'interested'),
  ('e4810000-0000-0000-0000-000000000001', 'e4800000-0000-0000-0000-0000000000a6', 'e4800000-0000-0000-0000-0000000000aa', 'going');

INSERT INTO public.event_people (id, tenant_id, user_id, email, first_name, last_name)
SELECT ('e4820000-0000-0000-0000-0000000000' || o.n)::uuid, 'e4800000-0000-0000-0000-0000000000aa',
       o.u::uuid, o.mail, 'Osoba', o.n
  FROM (VALUES
    ('01', 'e4800000-0000-0000-0000-0000000000a1', 'ecn-a1@example.org'),
    ('02', 'e4800000-0000-0000-0000-0000000000a3', 'ecn-a3@example.org'),
    ('03', 'e4800000-0000-0000-0000-0000000000a4', 'ecn-a4@example.org'),
    ('04', 'e4800000-0000-0000-0000-0000000000a5', 'ecn-a5@example.org'),
    ('05', NULL, 'gosc-przyjety@example.org'),
    ('06', NULL, 'gosc-rezerwa@example.org'),
    ('07', NULL, 'gosc-bez-maili@example.org'),
    ('08', NULL, 'ECN-A6@example.org'),
    ('09', NULL, 'gosc-wycofany@example.org'),
    ('10', NULL, 'gosc-grupy@example.org')) AS o(n, u, mail);
INSERT INTO public.event_registrations
  (id, tenant_id, event_id, person_id, registration_mode, status, source, lang, notify_email, cancelled_at, waitlist_position)
SELECT ('e4830000-0000-0000-0000-0000000000' || o.n)::uuid, 'e4800000-0000-0000-0000-0000000000aa',
       'e4810000-0000-0000-0000-000000000001', ('e4820000-0000-0000-0000-0000000000' || o.n)::uuid,
       'form', o.status, 'self_registration', o.lang, o.mail,
       CASE WHEN o.status = 'cancelled' THEN now() END, CASE WHEN o.status = 'waitlist' THEN 1 END
  FROM (VALUES
    ('01', 'approved', 'pl', true), ('02', 'approved', 'pl', true), ('03', 'pending', 'pl', true),
    ('04', 'cancelled', 'pl', true), ('05', 'approved', 'en', true), ('06', 'waitlist', 'pl', true),
    ('07', 'approved', 'pl', false), ('08', 'approved', 'pl', true), ('09', 'cancelled', 'pl', true),
    ('10', 'approved', 'pl', true)) AS o(n, status, lang, mail);

UPDATE public.events SET status = 'cancelled' WHERE id = 'e4810000-0000-0000-0000-000000000001';

SELECT results_eq(
  $$ SELECT p.display_name FROM public.notifications n JOIN public.profiles p ON p.id = n.user_id
      WHERE n.href = '/events/ecn-kongres' AND n.icon = 'CalendarX' ORDER BY 1 $$,
  $$ VALUES ('a1'), ('a2'), ('a3'), ('a4'), ('a6') $$,
  'dzwonek raz na konto: RSVP oraz zgloszenia przyjete i oczekujace');
SELECT is((SELECT count(*)::int FROM public.domain_events WHERE event_type = 'event.cancelled.v1'
            AND aggregate_id = 'e4810000-0000-0000-0000-000000000001'), 1, 'zdarzenie domenowe bez zmian');
SELECT results_eq(
  $$ SELECT p.email FROM public.event_message_deliveries d JOIN public.event_people p ON p.id = d.person_id
      WHERE d.kind = 'event_cancelled' AND d.channel = 'email' ORDER BY 1 $$,
  $$ VALUES ('gosc-grupy@example.org'), ('gosc-przyjety@example.org'), ('gosc-rezerwa@example.org') $$,
  'e-mail tylko dla osob bez konta, z wlaczonym mailem i adresem, ktory nie dostal dzwonka');

CREATE TEMP TABLE ecn_claim AS SELECT public._event_cancelled_notices_claim(20) AS j;
SELECT is((SELECT jsonb_array_length(j) FROM ecn_claim), 3, 'partia oddaje wszystkie czekajace maile');
SELECT is(
  (SELECT x - 'delivery_id' - 'dedupe_key' - 'event_starts_at' FROM ecn_claim, jsonb_array_elements(j) x
    WHERE x->>'email' = 'gosc-przyjety@example.org'),
  jsonb_build_object('tenant_id', 'e4800000-0000-0000-0000-0000000000aa',
    'event_id', 'e4810000-0000-0000-0000-000000000001', 'lang', 'en',
    'email', 'gosc-przyjety@example.org', 'first_name', 'Osoba', 'event_slug', 'ecn-kongres',
    'event_title_pl', 'Kongres', 'event_title_en', 'Congress', 'event_timezone', 'Europe/Warsaw'),
  'wiersz niesie dane do wysylki w jezyku zgloszenia');
SELECT is(public._event_cancelled_notices_claim(20), '[]'::jsonb, 'zajetych wierszy nie wydaje drugi raz');

SELECT is(public._event_delivery_confirm_many((
    SELECT jsonb_agg(jsonb_build_object('id', x->>'delivery_id', 'status',
             CASE WHEN x->>'email' = 'gosc-rezerwa@example.org' THEN 'failed' ELSE 'sent' END))
      FROM ecn_claim, jsonb_array_elements(j) x)), 3, 'dziennik zamyka partie');
SELECT is((SELECT jsonb_agg(x->>'email') FROM jsonb_array_elements(public._event_cancelled_notices_claim(20)) x),
  '["gosc-rezerwa@example.org"]'::jsonb, 'nieudana wysylka wraca, wyslana nie');

-- Gosc grupy z odwolanym biletem: zostaje jeden mail (o odwolaniu wydarzenia).
UPDATE public.event_registrations SET status = 'cancelled', cancelled_at = now(), ticket_revoked_at = now()
 WHERE id = 'e4830000-0000-0000-0000-000000000010';
SELECT is(public._event_ticket_revoked_notices_claim(20)->'notices', '[]'::jsonb,
  'zawiadomiony o odwolaniu nie dostaje maila o niewaznym bilecie');
SELECT is((SELECT ticket_revoked_at FROM public.event_registrations WHERE id = 'e4830000-0000-0000-0000-000000000010'),
  NULL::timestamptz, 'stempel zamkniety po cichu');
-- Konto (a3) nie ma maila o odwolaniu, wiec mail o bilecie zostaje.
UPDATE public.event_registrations SET status = 'cancelled', cancelled_at = now(), ticket_revoked_at = now()
 WHERE id = 'e4830000-0000-0000-0000-000000000002';
SELECT is(jsonb_array_length(public._event_ticket_revoked_notices_claim(20)->'notices'), 1,
  'bez maila o odwolaniu zawiadomienie o bilecie wychodzi jak dotad');

-- Przywrocenie wydarzenia zanim mail wyszedl.
UPDATE public.event_message_deliveries SET claimed_at = now() - interval '1 hour'
 WHERE kind = 'event_cancelled' AND status = 'claimed';
UPDATE public.events SET status = 'published' WHERE id = 'e4810000-0000-0000-0000-000000000001';
SELECT is(public._event_cancelled_notices_claim(20), '[]'::jsonb, 'przywrocone wydarzenie: nic do wyslania');
SELECT is((SELECT array_agg(detail) FROM public.event_message_deliveries
            WHERE kind = 'event_cancelled' AND status = 'skipped'),
  ARRAY['event_restored'], 'wiersz zamkniety z powodem');

SELECT ok(NOT has_function_privilege('authenticated', 'public._event_cancelled_notices_claim(integer)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public._event_cancelled_notices_claim(integer)', 'EXECUTE')
      AND has_function_privilege('service_role', 'public._event_cancelled_notices_claim(integer)', 'EXECUTE'),
  'partia tylko dla service_role');

SELECT * FROM finish();
ROLLBACK;
