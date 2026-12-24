-- ============================================================================
-- pgTAP: ukryte zdjęcie profilowe na publicznych listach osób
-- (20261223230700_hidden_photo_public_lists.sql, 20261223230800_hidden_photo_event_lists.sql).
--
-- Jedna osoba jest prelegentem wydarzenia, prowadzi sesję, należy do zespołu
-- programu i wystawia terminy spotkań. Gość widzi jej zdjęcie na każdej z tych
-- list, dopóki go nie ukryje. Zdjęcie karty eksperta, dodane osobno jako
-- publiczne, zostaje.
-- ============================================================================
BEGIN;
SELECT plan(3);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain)
VALUES ('cf000000-0000-0000-0000-0000000000a0', 'Listy', 'listy', 'listy.example');
INSERT INTO auth.users (id, email) VALUES ('cf000000-0000-0000-0000-000000000001', 'listy-1@test.local');
INSERT INTO public.profiles (id, tenant_id, display_name, slug, discoverable, avatar_url)
VALUES ('cf000000-0000-0000-0000-000000000001', 'cf000000-0000-0000-0000-0000000000a0', 'Anna Prelegentka', 'listy-anna', true, 'https://media.example/profil.webp');
INSERT INTO public.speaker_profiles (id, tenant_id, user_id, is_public)
VALUES ('cf000000-0000-0000-0000-0000000000f1', 'cf000000-0000-0000-0000-0000000000a0', 'cf000000-0000-0000-0000-000000000001', true);
INSERT INTO public.events (id, tenant_id, slug, title_pl, title_en, starts_at, status, registration_mode, timezone)
VALUES ('cf000000-0000-0000-0000-0000000000e1', 'cf000000-0000-0000-0000-0000000000a0', 'listy-kongres', 'Kongres', 'Congress', now() + interval '3 days', 'published', 'rsvp', 'UTC');
INSERT INTO public.event_speakers (event_id, user_id)
VALUES ('cf000000-0000-0000-0000-0000000000e1', 'cf000000-0000-0000-0000-000000000001');
INSERT INTO public.event_sessions (id, tenant_id, event_id, title_pl, title_en, starts_at, ends_at, status)
VALUES ('cf000000-0000-0000-0000-0000000000d1', 'cf000000-0000-0000-0000-0000000000a0', 'cf000000-0000-0000-0000-0000000000e1', 'Sesja', 'Session',
        now() + interval '3 days', now() + interval '3 days 1 hour', 'published');
INSERT INTO public.event_session_speakers (tenant_id, event_id, session_id, speaker_profile_id)
VALUES ('cf000000-0000-0000-0000-0000000000a0', 'cf000000-0000-0000-0000-0000000000e1', 'cf000000-0000-0000-0000-0000000000d1', 'cf000000-0000-0000-0000-0000000000f1');
INSERT INTO public.programs (id, tenant_id, slug, name_pl, name_en, status)
VALUES ('cf000000-0000-0000-0000-0000000000c1', 'cf000000-0000-0000-0000-0000000000a0', 'listy-program', 'Program', 'Programme', 'published');
INSERT INTO public.research_program_members (program_id, profile_id)
VALUES ('cf000000-0000-0000-0000-0000000000c1', 'cf000000-0000-0000-0000-000000000001');
INSERT INTO public.meeting_slots (tenant_id, host_user_id, starts_at, ends_at, is_public)
VALUES ('cf000000-0000-0000-0000-0000000000a0', 'cf000000-0000-0000-0000-000000000001', now() + interval '1 day', now() + interval '1 day 1 hour', true);

-- Listy, na których gość dostaje jakiekolwiek zdjęcie tej osoby.
CREATE FUNCTION pg_temp.photos() RETURNS text LANGUAGE plpgsql SET role = 'anon' AS $$
DECLARE v_call text; v_hit boolean; v_out text := '';
BEGIN
  PERFORM set_config('request.headers', '{"x-tenant-host":"listy.example"}', true);
  FOREACH v_call IN ARRAY ARRAY[
    'get_public_speakers()', 'event_speakers_public(''{"slug":"listy-kongres"}'')', 'event_agenda(''listy-kongres'')',
    'get_program_members(ARRAY[''cf000000-0000-0000-0000-0000000000c1'']::uuid[])', 'get_public_meeting_slots()'] LOOP
    EXECUTE format('SELECT bool_or(to_jsonb(r)::text LIKE ''%%media.example%%'') FROM public.%s r', v_call) INTO v_hit;
    IF v_hit THEN v_out := v_out || split_part(v_call, '(', 1) || ' '; END IF;
  END LOOP;
  RETURN btrim(v_out);
END $$;

SELECT is(pg_temp.photos(), 'get_public_speakers event_speakers_public event_agenda get_program_members get_public_meeting_slots',
  'widoczne zdjęcie jest na każdej publicznej liście');
UPDATE public.profiles SET hide_avatar = true WHERE id = 'cf000000-0000-0000-0000-000000000001';
SELECT is(pg_temp.photos(), '', 'ukrytego nie ma na żadnej');
INSERT INTO public.author_profiles (user_id, tenant_id, is_public, avatar_url)
VALUES ('cf000000-0000-0000-0000-000000000001', 'cf000000-0000-0000-0000-0000000000a0', true, 'https://media.example/karta.webp');
SELECT is(pg_temp.photos(), 'get_public_speakers event_speakers_public', 'zdjęcie karty eksperta, dodane osobno, zostaje');

SELECT * FROM finish();
ROLLBACK;
