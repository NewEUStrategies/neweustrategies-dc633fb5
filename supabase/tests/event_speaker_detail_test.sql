-- pgTAP: karta prelegenta. Migracje 20261012123000 (rzut) i 20261222170400 (kontakt).
--
-- Prelegent wlacza „Pokaz e-mail uczestnikom" i „Pokaz telefon uczestnikom", a te funkcje moze
-- wolac kazdy, takze bez logowania. Kontakt ma wiec dostac tylko uczestnik TEGO wydarzenia
-- (potwierdzone zgloszenie albo zapis jednym kliknieciem), bez blokady z prelegentem. Biogram i profile spolecznosciowe sa publiczne.
BEGIN;
SELECT plan(34);

SELECT ok(has_function_privilege('anon', 'public.event_speaker_detail(uuid,uuid,boolean)', 'EXECUTE'), 'published speaker details are callable by visitors');
SELECT ok(pg_get_functiondef('public.event_speaker_detail(uuid,uuid,boolean)'::regprocedure) LIKE '%sp.tenant_id = v_tenant%', 'speaker lookup is tenant scoped');

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('5bd0a000-0000-0000-0000-0000000000aa', 'spd-a', 'SPD A', 'spd-a.example'),
  ('5bd0a000-0000-0000-0000-0000000000bb', 'spd-b', 'SPD B', 'spd-b.example');

-- 1 Prelegentka z kontem i obydwoma przelacznikami. Widzowie: 2 potwierdzony, 3 obecny,
-- 4 czeka na decyzje, 5 nieoplacony, 6 anulowany, 7 uczestnik INNEGO wydarzenia,
-- 8 zalogowany bez zapisu, 9 administrator najemcy A (bez zapisu). Zapisani jednym kliknieciem:
-- 10 „bede", 11 „zainteresowany", 12 lista oczekujacych, 13 rezygnacja, 14 „bede" na INNYM wydarzeniu.
INSERT INTO auth.users (id, email, email_confirmed_at)
SELECT ('5bd0a000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'spd' || n || '@example.org', now()
  FROM generate_series(1, 14) n;
INSERT INTO public.profiles (id, email, display_name, tenant_id, discoverable)
SELECT ('5bd0a000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'spd' || n || '@example.org',
       'Osoba ' || n, '5bd0a000-0000-0000-0000-0000000000aa', true
  FROM generate_series(1, 14) n;
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('5bd0a000-0000-0000-0000-000000000009', 'admin', '5bd0a000-0000-0000-0000-0000000000aa');

-- 1 wydarzenie z prelegentka, 2 inne wydarzenie, 3 szkic z ta sama prelegentka.
INSERT INTO public.events
  (id, tenant_id, slug, title_pl, title_en, starts_at, status, registration_mode, timezone)
SELECT ('5bd0e000-0000-0000-0000-00000000000' || n)::uuid, '5bd0a000-0000-0000-0000-0000000000aa',
       'spd-event-' || n, 'Kongres ' || n, 'Congress ' || n, now() + interval '3 days',
       CASE n WHEN 3 THEN 'draft' ELSE 'published' END, 'rsvp', 'UTC'
  FROM generate_series(1, 3) n;

INSERT INTO public.event_people
  (id, tenant_id, user_id, email, phone, first_name, last_name, email_visible, phone_visible,
   bio_pl, social_links)
SELECT ('5bd08000-0000-0000-0000-00000000000' || n)::uuid, '5bd0a000-0000-0000-0000-0000000000aa',
       ('5bd0a000-0000-0000-0000-00000000000' || n)::uuid, 'spd' || n || '@example.org',
       '+4850000000' || n, 'Imie' || n, 'Nazwisko' || n, n = 1, n = 1,
       CASE n WHEN 1 THEN 'Biogram' END,
       CASE n WHEN 1 THEN '{"linkedin":"https://linkedin.com/in/spd"}' ELSE '{}' END::jsonb
  FROM generate_series(1, 7) n;
INSERT INTO public.event_registrations
  (id, tenant_id, event_id, person_id, status, payment_status, registration_mode, attended_at,
   cancelled_at)
SELECT ('5bd09000-0000-0000-0000-00000000000' || v.n)::uuid, '5bd0a000-0000-0000-0000-0000000000aa',
       ('5bd0e000-0000-0000-0000-00000000000' || v.ev)::uuid,
       ('5bd08000-0000-0000-0000-00000000000' || v.n)::uuid, v.st, v.pay, 'rsvp',
       CASE v.st WHEN 'attended' THEN now() END, CASE v.st WHEN 'cancelled' THEN now() END
  FROM (VALUES (2, 1, 'approved', 'not_required'), (3, 1, 'attended', 'paid'),
               (4, 1, 'pending', 'not_required'), (5, 1, 'approved', 'unpaid'),
               (6, 1, 'cancelled', 'not_required'), (7, 2, 'approved', 'not_required'))
       v(n, ev, st, pay);

-- 10 ma anulowane zgloszenie na INNE wydarzenie: nie moze ono odebrac kontaktu na wydarzeniu 1.
INSERT INTO public.event_people (id, tenant_id, user_id, email, first_name, last_name) VALUES
  ('5bd08000-0000-0000-0000-000000000010', '5bd0a000-0000-0000-0000-0000000000aa',
   '5bd0a000-0000-0000-0000-000000000010', 'spd10@example.org', 'Imie10', 'Nazwisko10');
INSERT INTO public.event_registrations
  (tenant_id, event_id, person_id, status, payment_status, registration_mode, cancelled_at) VALUES
  ('5bd0a000-0000-0000-0000-0000000000aa', '5bd0e000-0000-0000-0000-000000000002',
   '5bd08000-0000-0000-0000-000000000010', 'cancelled', 'not_required', 'rsvp', now());

-- 5 i 6 maja takze pozostaly zapis „bede": zgloszenie nieoplacone i anulowane musi go przewazyc.
INSERT INTO public.event_rsvps (tenant_id, event_id, user_id, status, waitlisted_at)
SELECT '5bd0a000-0000-0000-0000-0000000000aa', ('5bd0e000-0000-0000-0000-00000000000' || v.ev)::uuid,
       ('5bd0a000-0000-0000-0000-' || lpad(v.n::text, 12, '0'))::uuid, v.st,
       CASE v.st WHEN 'waitlist' THEN now() END
  FROM (VALUES (5, 1, 'going'), (6, 1, 'going'), (10, 1, 'going'), (11, 1, 'interested'),
               (12, 1, 'waitlist'), (13, 1, 'cancelled'), (14, 2, 'going')) v(n, ev, st);

INSERT INTO public.speaker_profiles (id, tenant_id, person_id, is_public) VALUES
  ('5bd0f000-0000-0000-0000-000000000001', '5bd0a000-0000-0000-0000-0000000000aa',
   '5bd08000-0000-0000-0000-000000000001', true);
INSERT INTO public.event_speaker_entries (tenant_id, event_id, speaker_profile_id)
SELECT '5bd0a000-0000-0000-0000-0000000000aa', ('5bd0e000-0000-0000-0000-00000000000' || n)::uuid,
       '5bd0f000-0000-0000-0000-000000000001'
  FROM unnest(ARRAY[1, 3]) n;

-- NULL to niezalogowany. Host wskazuje najemce tak, jak na publicznej stronie.
CREATE FUNCTION pg_temp.jako(_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', CASE WHEN _n IS NULL THEN '{"role":"anon"}' ELSE
           json_build_object('sub', '5bd0a000-0000-0000-0000-' || lpad(_n::text, 12, '0'),
                             'role', 'authenticated')::text END, true),
         set_config('request.jwt.claim.sub',
           CASE WHEN _n IS NULL THEN '' ELSE '5bd0a000-0000-0000-0000-' || lpad(_n::text, 12, '0') END,
           true)
$$;
CREATE FUNCTION pg_temp.karta(_event integer, _preview boolean DEFAULT false) RETURNS jsonb
LANGUAGE sql AS $$
  SELECT public.event_speaker_detail(('5bd0e000-0000-0000-0000-00000000000' || _event)::uuid,
                                     '5bd0f000-0000-0000-0000-000000000001', _preview)
$$;
-- '[e-mail, telefon]' z karty; brak karty daje NULL, wiec nie udaje ukrytego kontaktu.
CREATE FUNCTION pg_temp.kontakt(_event integer, _preview boolean DEFAULT false) RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_array(k->'email', k->'phone') FROM pg_temp.karta(_event, _preview) k
   WHERE k IS NOT NULL
$$;
SELECT set_config('request.headers', '{"x-tenant-host":"spd-a.example"}', true);

-- ── Niezalogowany ───────────────────────────────────────────────────────────────
SELECT pg_temp.jako(NULL);
SET LOCAL ROLE anon;
SELECT is(pg_temp.kontakt(1), '[null, null]', 'anonim: ani e-maila, ani telefonu prelegentki');
SELECT is(pg_temp.karta(1)->>'bio_pl', 'Biogram', 'anonim: biogram zostaje publiczny');
SELECT is(pg_temp.karta(1)->'social_links'->>'linkedin', 'https://linkedin.com/in/spd',
  'anonim: profil spolecznosciowy zostaje publiczny');
SELECT ok(pg_temp.karta(1) ?& ARRAY['email', 'phone'],
  'anonim: ksztalt odpowiedzi bez zmian, pola sa null, a nie znikaja');

-- ── Zalogowany ──────────────────────────────────────────────────────────────────
RESET ROLE;
SELECT pg_temp.jako(2);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.kontakt(1), '["spd1@example.org", "+48500000001"]',
  'potwierdzony uczestnik dostaje e-mail i telefon');
SELECT is(pg_temp.karta(3), NULL, 'szkic wydarzenia nie oddaje karty takze zalogowanemu');
SELECT pg_temp.jako(3);
SELECT is(pg_temp.kontakt(1), '["spd1@example.org", "+48500000001"]',
  'osoba z odnotowana obecnoscia i oplaconym biletem dostaje kontakt');
SELECT pg_temp.jako(4);
SELECT is(pg_temp.kontakt(1), '[null, null]', 'zgloszenie czekajace na decyzje: bez kontaktu');
SELECT pg_temp.jako(5);
SELECT is(pg_temp.kontakt(1), '[null, null]', 'zgloszenie nieoplacone: bez kontaktu, mimo pozostalego zapisu');
SELECT pg_temp.jako(6);
SELECT is(pg_temp.kontakt(1), '[null, null]', 'zgloszenie anulowane: bez kontaktu, mimo pozostalego zapisu');
SELECT pg_temp.jako(7);
SELECT is(pg_temp.kontakt(1), '[null, null]', 'uczestnik innego wydarzenia: bez kontaktu');
SELECT is(pg_temp.karta(2), NULL,
  'uczestnik nie siegnie po prelegentke spoza swojego wydarzenia, podajac wlasne wydarzenie');
SELECT pg_temp.jako(8);
SELECT is(pg_temp.kontakt(1), '[null, null]', 'zalogowany bez zapisu: bez kontaktu');
SELECT pg_temp.jako(9);
SELECT is(pg_temp.kontakt(1), '[null, null]',
  'administrator bez zapisu na publicznej stronie: bez kontaktu, jak kazdy');
SELECT is(pg_temp.kontakt(1, NULL), '[null, null]', 'pusty tryb podgladu nie otwiera kontaktu');

-- ── Zapis jednym kliknieciem (domyslny tryb wydarzenia, bez zgloszenia) ─────────
SELECT pg_temp.jako(10);
SELECT is(pg_temp.kontakt(1), '["spd1@example.org", "+48500000001"]',
  'zapis jednym kliknieciem daje kontakt, mimo anulowanego zgloszenia na inne wydarzenie');
SELECT pg_temp.jako(11);
SELECT is(pg_temp.kontakt(1), '[null, null]', '„zainteresowany" to nie zapis: bez kontaktu');
SELECT pg_temp.jako(12);
SELECT is(pg_temp.kontakt(1), '[null, null]', 'lista oczekujacych: bez kontaktu');
SELECT pg_temp.jako(13);
SELECT is(pg_temp.kontakt(1), '[null, null]', 'rezygnacja z zapisu odbiera kontakt');
SELECT pg_temp.jako(14);
SELECT is(pg_temp.kontakt(1), '[null, null]', 'zapis na inne wydarzenie: bez kontaktu');
SELECT pg_temp.jako(9);

-- ── Podglad w studiu ────────────────────────────────────────────────────────────
SELECT is(pg_temp.kontakt(3, true), '["spd1@example.org", "+48500000001"]',
  'podglad administratora pokazuje karte tak, jak zobaczy ja uczestnik, takze na szkicu');
SELECT pg_temp.jako(2);
SELECT throws_ok($$SELECT pg_temp.karta(1, true)$$, 'forbidden: admin role required',
  'uczestnik nie wejdzie w podglad studia');
RESET ROLE;
SELECT pg_temp.jako(NULL);
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT pg_temp.karta(1, true)$$, 'forbidden: authentication required',
  'niezalogowany nie wejdzie w podglad studia');

-- ── Blokada: zapis klienta (RLS), w obie strony ─────────────────────────────────
RESET ROLE;
SELECT pg_temp.jako(1);
SET LOCAL ROLE authenticated;
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id) VALUES
  ('5bd0a000-0000-0000-0000-000000000001', '5bd0a000-0000-0000-0000-000000000002',
   '5bd0a000-0000-0000-0000-0000000000aa');
SELECT pg_temp.jako(3);
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id) VALUES
  ('5bd0a000-0000-0000-0000-000000000003', '5bd0a000-0000-0000-0000-000000000001',
   '5bd0a000-0000-0000-0000-0000000000aa');
SELECT pg_temp.jako(2);
SELECT is(pg_temp.kontakt(1), '[null, null]', 'osoba zablokowana przez prelegentke: bez kontaktu');
SELECT is(pg_temp.karta(1)->>'bio_pl', 'Biogram', 'blokada nie rusza publicznej czesci karty');
SELECT pg_temp.jako(3);
SELECT is(pg_temp.kontakt(1), '[null, null]', 'osoba, ktora zablokowala prelegentke: bez kontaktu');
RESET ROLE;
DELETE FROM public.user_blocks WHERE blocker_id = '5bd0a000-0000-0000-0000-000000000001';

-- ── Przelaczniki, osoba bez konta, karta ukryta, inny najemca ───────────────────
UPDATE public.event_people SET phone_visible = false
 WHERE id = '5bd08000-0000-0000-0000-000000000001';
SELECT pg_temp.jako(2);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.kontakt(1), '["spd1@example.org", null]',
  'kazdy przelacznik dziala osobno: wylaczony telefon nie wychodzi');
SELECT pg_temp.jako(9);
SELECT is(pg_temp.kontakt(1, true), '["spd1@example.org", null]',
  'podglad administratora tez nie pokazuje wylaczonego telefonu');
SELECT pg_temp.jako(2);
RESET ROLE;
UPDATE public.event_people SET phone_visible = true, email_visible = false, user_id = NULL
 WHERE id = '5bd08000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.kontakt(1), '[null, "+48500000001"]',
  'prelegent bez konta: brak konta nie psuje warunku blokady, wylaczony e-mail nie wychodzi');
SELECT pg_temp.jako(9);
SELECT is(pg_temp.kontakt(1, true), '[null, "+48500000001"]',
  'podglad administratora tez nie pokazuje wylaczonego e-maila');
RESET ROLE;
SELECT pg_temp.jako(NULL);
SELECT set_config('request.headers', '{"x-tenant-host":"spd-b.example"}', true);
SET LOCAL ROLE anon;
SELECT is(pg_temp.karta(1), NULL, 'strona innego najemcy nie oddaje karty');
RESET ROLE;
SELECT set_config('request.headers', '{"x-tenant-host":"spd-a.example"}', true);
SELECT pg_temp.jako(2);
UPDATE public.speaker_profiles SET is_public = false
 WHERE id = '5bd0f000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.karta(1), NULL, 'niepubliczna karta prelegenta nie wychodzi');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
