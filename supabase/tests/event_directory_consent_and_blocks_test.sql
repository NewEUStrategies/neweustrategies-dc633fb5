-- pgTAP: imienne listy wydarzenia (uczestnicy, katalog gieldy) i zaproszenia na
-- spotkanie szanuja widocznosc konta i blokade. Migracje 20261222170000,
-- 20261222170100, 20261222170200.
--
-- Macierz przypadkow stoi w scripts/events-harness/runtime_test.d/62_*. Tu jest to,
-- czego atrapy harnessu nie pokaza: prawdziwe role (`authenticated`), RLS i granty,
-- prawdziwa `user_blocks` z jej drugim wyzwalaczem oraz zapis widocznosci konta ta
-- sama droga, ktora idzie przycisk na stronie wydarzenia (UPDATE wlasnego profilu).
BEGIN;
SELECT plan(27);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('dcb0a000-0000-0000-0000-0000000000aa', 'dcb-a', 'DCB A', 'dcb-a.example');

-- 1 Ada (pyta), 2 Bruno (blokuje), 3 Celina (konto ukryte), 9 organizator.
INSERT INTO auth.users (id, email, email_confirmed_at)
SELECT ('dcb0a000-0000-0000-0000-00000000000' || n)::uuid, 'dcb' || n || '@example.org', now()
  FROM unnest(ARRAY[1, 2, 3, 9]) n;
INSERT INTO public.profiles (id, email, display_name, tenant_id, discoverable)
SELECT ('dcb0a000-0000-0000-0000-00000000000' || n)::uuid, 'dcb' || n || '@example.org',
       'Osoba ' || n, 'dcb0a000-0000-0000-0000-0000000000aa', n IN (1, 2)
  FROM unnest(ARRAY[1, 2, 3, 9]) n;
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('dcb0a000-0000-0000-0000-000000000009', 'admin', 'dcb0a000-0000-0000-0000-0000000000aa');

INSERT INTO public.events
  (id, tenant_id, slug, title_pl, title_en, starts_at, status, registration_mode, timezone)
VALUES ('dcb0e000-0000-0000-0000-000000000001', 'dcb0a000-0000-0000-0000-0000000000aa', 'dcb-event',
        'Kongres', 'Congress', now() + interval '3 days', 'published', 'rsvp', 'UTC');
UPDATE public.event_groups SET can_meet = true
 WHERE event_id = 'dcb0e000-0000-0000-0000-000000000001' AND is_default;
INSERT INTO public.event_meeting_settings
  (tenant_id, event_id, is_enabled, slot_minutes, break_minutes, day_start_time, day_end_time,
   meeting_days, timezone)
VALUES ('dcb0a000-0000-0000-0000-0000000000aa', 'dcb0e000-0000-0000-0000-000000000001', true, 30, 0,
        '09:00', '17:00', ARRAY[(current_date + 3)]::date[], 'UTC');

INSERT INTO public.event_people
  (id, tenant_id, user_id, email, phone, first_name, last_name, email_visible, phone_visible)
SELECT ('dcb08000-0000-0000-0000-00000000000' || n)::uuid, 'dcb0a000-0000-0000-0000-0000000000aa',
       ('dcb0a000-0000-0000-0000-00000000000' || n)::uuid, 'dcb' || n || '@example.org',
       '+4850000000' || n, 'Imie' || n, 'Nazwisko' || n, true, true
  FROM generate_series(1, 3) n;
INSERT INTO public.event_registrations (id, tenant_id, event_id, person_id, status, registration_mode)
SELECT ('dcb09000-0000-0000-0000-00000000000' || n)::uuid, 'dcb0a000-0000-0000-0000-0000000000aa',
       'dcb0e000-0000-0000-0000-000000000001', ('dcb08000-0000-0000-0000-00000000000' || n)::uuid,
       'approved', 'rsvp'
  FROM generate_series(1, 3) n;
INSERT INTO public.event_meeting_availability
  (tenant_id, event_id, registration_id, starts_at, ends_at, is_open)
SELECT r.tenant_id, r.event_id, r.id, ((current_date + 3) + time '09:00') AT TIME ZONE 'UTC',
       ((current_date + 3) + time '17:00') AT TIME ZONE 'UTC', true
  FROM public.event_registrations r WHERE r.event_id = 'dcb0e000-0000-0000-0000-000000000001';

-- Bruno i Celina wystepuja w programie: identyfikator zgloszenia prelegenta jest dla uczestnika
-- widoczny tylko wtedy, gdy widzi on te osobe na liscie.
INSERT INTO public.speaker_profiles (id, tenant_id, person_id, is_public)
SELECT ('dcb0f000-0000-0000-0000-00000000000' || n)::uuid, 'dcb0a000-0000-0000-0000-0000000000aa',
       ('dcb08000-0000-0000-0000-00000000000' || n)::uuid, true
  FROM generate_series(2, 3) n;
INSERT INTO public.event_sessions
  (id, tenant_id, event_id, title_pl, title_en, starts_at, ends_at, status)
VALUES ('dcb05000-0000-0000-0000-000000000001', 'dcb0a000-0000-0000-0000-0000000000aa',
        'dcb0e000-0000-0000-0000-000000000001', 'Panel', 'Panel', now() + interval '3 days',
        now() + interval '3 days 1 hour', 'published');
INSERT INTO public.event_session_speakers (tenant_id, event_id, session_id, speaker_profile_id)
SELECT 'dcb0a000-0000-0000-0000-0000000000aa', 'dcb0e000-0000-0000-0000-000000000001',
       'dcb05000-0000-0000-0000-000000000001', ('dcb0f000-0000-0000-0000-00000000000' || n)::uuid
  FROM generate_series(2, 3) n;

-- Zaproszenie Ady do sieci kontaktow Bruna: drugi wyzwalacz `user_blocks` ma nadal dzialac.
INSERT INTO public.user_connections (requester_id, addressee_id, tenant_id, status)
VALUES ('dcb0a000-0000-0000-0000-000000000001', 'dcb0a000-0000-0000-0000-000000000002',
        'dcb0a000-0000-0000-0000-0000000000aa', 'pending');

CREATE FUNCTION pg_temp.as_user(_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
           'sub', 'dcb0a000-0000-0000-0000-00000000000' || _n, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', 'dcb0a000-0000-0000-0000-00000000000' || _n, true);
$$;
CREATE FUNCTION pg_temp.names(_res jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(right(x->>'registration_id', 1), ',' ORDER BY x->>'registration_id'), '')
    FROM jsonb_array_elements(_res->'rows') x
$$;
-- Prelegenci, przy ktorych pytajacy dostaje identyfikator zgloszenia, np. '2,3'.
CREATE FUNCTION pg_temp.speakers() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(right(i.id, 1), ',' ORDER BY i.id), '')
    FROM jsonb_array_elements(
           public.event_attendee_sessions('{"event_slug":"dcb-event"}')->'speakers') x,
         LATERAL jsonb_array_elements_text(x->'registration_ids') i(id)
$$;
CREATE FUNCTION pg_temp.slot(_n integer) RETURNS timestamptz LANGUAGE sql AS $$
  SELECT ((current_date + 3) + time '09:00') AT TIME ZONE 'UTC' + make_interval(mins => 30 * _n)
$$;
CREATE TEMP TABLE q (k text PRIMARY KEY, j jsonb) ON COMMIT DROP;
GRANT ALL ON q TO authenticated;

-- ── Widocznosc konta ─────────────────────────────────────────────────────────────
SELECT pg_temp.as_user(1);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.names(public.event_meeting_directory('{"event_slug":"dcb-event"}')), '2',
  'gielda: Ada widzi Bruna, a nie Celine z ukrytym kontem');
SELECT is(pg_temp.names(public.event_attendees('{"event_slug":"dcb-event"}')), '1,2',
  'uczestnicy: ten sam zbior osob plus sama Ada');

SELECT pg_temp.as_user(3);
SELECT is(
  (SELECT jsonb_build_array(d->'my_discoverable', d->'my_listed', d->'directory_opt_out')
     FROM public.event_meeting_directory('{"event_slug":"dcb-event"}') d),
  '[false, false, false]'::jsonb,
  'gielda: Celina dowiaduje sie, ze jej konto jest ukryte');
SELECT lives_ok(
  $$UPDATE public.profiles SET discoverable = true WHERE id = 'dcb0a000-0000-0000-0000-000000000003'$$,
  'Celina wlacza widocznosc sama - tym samym zapisem, co przycisk na stronie wydarzenia');
SELECT is(
  (SELECT (d->>'my_listed')::boolean FROM public.event_meeting_directory('{"event_slug":"dcb-event"}') d),
  true, 'gielda: po wlaczeniu Celina stoi na liscie');

SELECT pg_temp.as_user(1);
SELECT is(pg_temp.names(public.event_meeting_directory('{"event_slug":"dcb-event"}')), '2,3',
  'gielda: Ada widzi juz Celine');
SELECT is(pg_temp.speakers(), '2,3',
  'program: Ada dostaje identyfikatory zgloszen prelegentow, ktorych widzi na liscie');

-- ── Blokada ──────────────────────────────────────────────────────────────────────
SELECT lives_ok(
  $$INSERT INTO q SELECT 'inv', public.event_meeting_invite(jsonb_build_object(
      'event_slug', 'dcb-event', 'counterpart_registration_id', 'dcb09000-0000-0000-0000-000000000002',
      'starts_at', pg_temp.slot(0)))$$,
  'zaproszenie: Ada zaprasza Bruna');

SELECT pg_temp.as_user(2);
SELECT lives_ok(
  $$INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id) VALUES
      ('dcb0a000-0000-0000-0000-000000000002', 'dcb0a000-0000-0000-0000-000000000001',
       'dcb0a000-0000-0000-0000-0000000000aa')$$,
  'blokada: Bruno blokuje Ade zwyklym zapisem klienta (RLS), wyzwalacz jej nie wywraca');
SELECT is(pg_temp.names(public.event_meeting_directory('{"event_slug":"dcb-event"}')), '3',
  'blokada: Bruno nie widzi Ady');

SELECT pg_temp.as_user(1);
SELECT is(
  (SELECT format('%s/%s/%s', m.status, m.cancelled_side, COALESCE(m.cancel_reason, 'brak'))
     FROM public.event_meetings_mine('{"event_slug":"dcb-event"}') m),
  'cancelled/invitee/brak', 'blokada: Ada widzi zwykle odwolanie, bez slowa o blokadzie');
SELECT is(pg_temp.names(public.event_meeting_directory('{"event_slug":"dcb-event"}')), '3',
  'blokada: Ada nie widzi Bruna w gieldzie');
SELECT is(pg_temp.names(public.event_attendees('{"event_slug":"dcb-event"}')), '1,3',
  'blokada: Ada nie widzi Bruna na liscie uczestnikow');
SELECT is(pg_temp.speakers(), '3',
  'blokada: program nie podaje identyfikatora Bruna, wiec nie przeczy liscie uczestnikow');
SELECT ok(
  public.event_attendees('{"event_slug":"dcb-event"}')::text NOT LIKE '%dcb2@example.org%'
  AND public.event_attendees('{"event_slug":"dcb-event"}')::text LIKE '%dcb3@example.org%',
  'blokada: e-mail udostepniony uczestnikom nie wychodzi do zablokowanej, a cudzy nadal tak');
SELECT throws_ok(
  $$SELECT public.event_meeting_invite(jsonb_build_object(
      'event_slug', 'dcb-event', 'counterpart_registration_id', 'dcb09000-0000-0000-0000-000000000002',
      'starts_at', pg_temp.slot(1)))$$,
  'P0001', 'invitee_unavailable: the invitee has no open availability window for this slot',
  'blokada: ponowne zaproszenie konczy sie zwykla odmowa „brak okna”');
SELECT is(
  (SELECT count(*)::integer FROM public.event_meeting_free_slots(jsonb_build_object(
     'event_slug', 'dcb-event', 'counterpart_registration_id', 'dcb09000-0000-0000-0000-000000000002'))),
  0, 'blokada: brak wolnych terminow, bez bledu');
SELECT is((SELECT count(*)::integer FROM public.user_blocks), 0,
  'blokada: sam wiersz blokady jest dla zablokowanej niewidoczny (RLS)');
SELECT throws_ok(
  $$SELECT public._event_meeting_pair_blocked('dcb0a000-0000-0000-0000-0000000000aa',
      'dcb09000-0000-0000-0000-000000000001', 'dcb09000-0000-0000-0000-000000000002')$$,
  '42501', NULL, 'blokada: klient nie zapyta pomocnika wprost, kto kogo zablokowal');
SELECT throws_ok(
  $$SELECT public._event_registration_listed('dcb0a000-0000-0000-0000-0000000000aa',
      'dcb0e000-0000-0000-0000-000000000001', 'dcb09000-0000-0000-0000-000000000002')$$,
  '42501', NULL, 'widocznosc: klient nie zapyta pomocnika, czy ktos jest na liscie');
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.user_connections
            WHERE requester_id = 'dcb0a000-0000-0000-0000-000000000001'), 0,
  'blokada: dotychczasowy wyzwalacz (siec kontaktow) nadal dziala');

-- ── Organizator i anonim ────────────────────────────────────────────────────────
UPDATE public.event_registrations SET directory_opt_out = true
 WHERE id = 'dcb09000-0000-0000-0000-000000000003';
SELECT pg_temp.as_user(9);
SET LOCAL ROLE authenticated;
SELECT is(
  public.admin_event_meeting_settings_get('dcb0e000-0000-0000-0000-000000000001')->'directory_reach',
  '{"eligible": 3, "listed": 2, "account_hidden": 0, "opted_out": 1, "no_account": 0}'::jsonb,
  'organizator: zasieg listy w liczbach');
SELECT pg_temp.as_user(1);
SELECT throws_like(
  $$SELECT public.admin_event_meeting_settings_get('dcb0e000-0000-0000-0000-000000000001')$$,
  'forbidden%', 'organizator: uczestnik nie odczyta ustawien ani zasiegu');
SELECT is(
  (SELECT x->>'event_status'
     FROM jsonb_array_elements(public.event_my_registrations('{}')->'registrations') x),
  'published', 'moje zgloszenia: wiersz niesie stan wydarzenia');
RESET ROLE;

-- Bez konta najemce wskazuje dopiero host.
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true),
       set_config('request.jwt.claim.sub', '', true),
       set_config('request.headers', '{"x-tenant-host":"dcb-a.example"}', true);
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.event_meeting_directory('{"event_slug":"dcb-event"}')$$,
  '42501', NULL, 'anonim: bez katalogu gieldy');
SELECT throws_ok($$SELECT public.event_attendees('{"event_slug":"dcb-event"}')$$,
  '42501', NULL, 'anonim: bez listy uczestnikow');
SELECT is(pg_temp.speakers(), '', 'anonim: program bez identyfikatorow zgloszen');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
