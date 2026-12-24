-- pgTAP: liczniki listy wydarzen i przegladu zaangazowania z obu zrodel zapisu
-- (20261224102200_event_list_counts_registrations.sql). Przed migracja lista liczyla tylko
-- event_rsvps i event_speakers, wiec kazde KRYTERIUM ponizej oblewa.
BEGIN;
SELECT plan(8);

ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('e4800000-0000-0000-0000-0000000000aa', 'elc-a', 'ELC A', 'elc-a.example');
INSERT INTO auth.users (id, email, email_confirmed_at)
SELECT ('e4800000-0000-0000-0000-0000000000a' || n)::uuid, 'elc-' || n || '@example.org', now()
  FROM generate_series(1, 6) n;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
SELECT ('e4800000-0000-0000-0000-0000000000a' || n)::uuid, 'elc-' || n || '@example.org', 'Osoba ' || n,
       'e4800000-0000-0000-0000-0000000000aa'
  FROM generate_series(1, 6) n;
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('e4800000-0000-0000-0000-0000000000a1', 'admin', 'e4800000-0000-0000-0000-0000000000aa');

-- 01 z limitem i zgloszeniami, 02 bez limitu, tylko starsze RSVP.
INSERT INTO public.events (id, tenant_id, slug, title_pl, title_en, starts_at, status, registration_mode, capacity) VALUES
  ('e4810000-0000-0000-0000-000000000001', 'e4800000-0000-0000-0000-0000000000aa', 'elc-1', 'Kongres', 'Congress', now() + interval '20 days', 'published', 'form', 10),
  ('e4810000-0000-0000-0000-000000000002', 'e4800000-0000-0000-0000-0000000000aa', 'elc-2', 'Sniadanie', 'Breakfast', now() + interval '10 days', 'published', 'rsvp', NULL);

-- Osoby 1-2 maja konta a2-a3, reszta zapisala sie formularzem bez konta.
INSERT INTO public.event_people (id, tenant_id, user_id, email, first_name, last_name)
SELECT ('e4830000-0000-0000-0000-00000000000' || n)::uuid, 'e4800000-0000-0000-0000-0000000000aa',
       CASE WHEN n <= 2 THEN ('e4800000-0000-0000-0000-0000000000a' || (n + 1))::uuid END,
       'elc-p' || n || '@example.org', 'Osoba', n::text
  FROM generate_series(1, 8) n;
INSERT INTO public.event_registrations
  (tenant_id, event_id, person_id, status, registration_mode, attended_at, cancelled_at, waitlist_position,
   decided_at, decision_source, decision_note)
SELECT 'e4800000-0000-0000-0000-0000000000aa', 'e4810000-0000-0000-0000-000000000001',
       ('e4830000-0000-0000-0000-00000000000' || r.n)::uuid, r.st, 'form',
       CASE WHEN r.st = 'attended' THEN now() END, CASE WHEN r.st = 'cancelled' THEN now() END,
       CASE WHEN r.st = 'waitlist' THEN r.n END, now(), 'organizer', 'powod'
  FROM (VALUES (1, 'approved'), (2, 'waitlist'), (3, 'attended'), (4, 'no_show'), (5, 'pending'),
               (6, 'cancelled'), (7, 'rejected'), (8, 'waitlist')) AS r(n, st);
INSERT INTO public.event_rsvps (tenant_id, event_id, user_id, status, waitlisted_at)
SELECT 'e4800000-0000-0000-0000-0000000000aa', ('e4810000-0000-0000-0000-00000000000' || r.e)::uuid,
       ('e4800000-0000-0000-0000-0000000000a' || r.u)::uuid, r.st, CASE WHEN r.st = 'waitlist' THEN now() END
  FROM (VALUES (1, 2, 'going'),        -- ta sama osoba co przyjete zgloszenie 1
               (1, 3, 'waitlist'),     -- ta sama osoba co zgloszenie 2 z listy rezerwowej
               (1, 4, 'going'), (1, 5, 'interested'),
               (2, 4, 'going'), (2, 5, 'going')) AS r(e, u, st);

-- Prelegenci: a4 w rejestrze I w starszej tabeli, a5 tylko w starszej, osoba bez konta w rejestrze.
INSERT INTO public.speaker_profiles (id, tenant_id, user_id, person_id) VALUES
  ('e4840000-0000-0000-0000-000000000001', 'e4800000-0000-0000-0000-0000000000aa', 'e4800000-0000-0000-0000-0000000000a4', NULL),
  ('e4840000-0000-0000-0000-000000000002', 'e4800000-0000-0000-0000-0000000000aa', NULL, 'e4830000-0000-0000-0000-000000000003');
INSERT INTO public.event_speaker_entries (tenant_id, event_id, speaker_profile_id) VALUES
  ('e4800000-0000-0000-0000-0000000000aa', 'e4810000-0000-0000-0000-000000000001', 'e4840000-0000-0000-0000-000000000001'),
  ('e4800000-0000-0000-0000-0000000000aa', 'e4810000-0000-0000-0000-000000000001', 'e4840000-0000-0000-0000-000000000002');
INSERT INTO public.event_speakers (event_id, user_id) VALUES
  ('e4810000-0000-0000-0000-000000000001', 'e4800000-0000-0000-0000-0000000000a4'),
  ('e4810000-0000-0000-0000-000000000001', 'e4800000-0000-0000-0000-0000000000a5');

SELECT set_config('request.headers', '{"x-tenant-host":"elc-a.example"}', true);
SELECT set_config('request.jwt.claims', '{"sub":"e4800000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is((SELECT going_count FROM public.admin_events_list() WHERE slug = 'elc-1'), 4,
  'KRYTERIUM: zapisani = potwierdzone + obecne + nieobecne + samo RSVP, konto z obu zrodel raz');
SELECT is((SELECT waitlist_count FROM public.admin_events_list() WHERE slug = 'elc-1'), 2,
  'KRYTERIUM: lista rezerwowa z obu zrodel, konto z obu zrodel raz');
SELECT is((SELECT seats_left FROM public.admin_events_list() WHERE slug = 'elc-1'), 7,
  'KRYTERIUM: wolne miejsca z _event_page_seats_left (10 minus 3 zgloszenia na miejscu)');
SELECT is((SELECT speakers_count FROM public.admin_events_list() WHERE slug = 'elc-1'), 3,
  'KRYTERIUM: prelegenci z rejestru i ze starszej tabeli bez powtorzen');
SELECT results_eq(
  $$SELECT going_count, interested_count, waitlist_count, seats_left, speakers_count, total_count
      FROM public.admin_events_list() WHERE slug = 'elc-2'$$,
  $$VALUES (2, 0, 0, NULL::integer, 0, 2)$$,
  'wydarzenie tylko z RSVP i bez limitu: liczby jak dotad, total_count to cala lista');
SELECT results_eq(
  $$SELECT slug, total_count FROM public.admin_events_list(p_limit => 1, p_offset => 1)$$,
  $$VALUES ('elc-2', 2)$$, 'stronicowanie: total_count liczy cala liste, nie strone');
SELECT is((public.get_engagement_overview()->>'rsvps_upcoming')::int, 6,
  'KRYTERIUM: przeglad zaangazowania liczy zapisy z obu zrodel (4 + 2)');
SELECT is(
  (SELECT jsonb_object_agg(x->>'slug', x->'going') FROM jsonb_array_elements(public.get_engagement_overview()->'top_upcoming_events') x),
  '{"elc-1": 4, "elc-2": 2}'::jsonb, 'KRYTERIUM: najblizsze wydarzenia pokazuja te same liczby co lista');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
