-- ============================================================================
-- 62 IMIENNE LISTY: JEDNA ZGODA, JEDNA BLOKADA
--
-- Migracje `20261222170000` (listy), `20261222170100` (zaproszenia) i
-- `20261222170200` (stan wydarzenia w zgloszeniach, zasieg dla organizatora).
-- Defekt pierwotny: katalog gieldy pokazywal osoby z ukrytym kontem, nazwiska
-- przy Chatham House i zdjecie mimo `hide_avatar`, a zadna powierzchnia
-- wydarzenia nie czytala `user_blocks`. Plik sprawdza:
--   * obie listy pokazuja DOKLADNIE ten sam zbior osob, dla kazdego widza;
--   * blokada dziala w obie strony i znika razem z wierszem blokady;
--   * liczba przy Chatham House nie zalezy od filtrow ani blokad;
--   * identyfikator zgloszenia prelegenta: tylko uczestnik, tylko osoba, ktora
--     ten uczestnik widzi na liscie (inaczej roznica zdradzalaby blokade);
--   * odmowa przy blokadzie i ukryciu jest ZNAK W ZNAK odmowa przy osobie bez
--     okna dostepnosci, w tej samej kolejnosci warunkow, takze przy blednym ladunku;
--   * droge do osoby spoza listy otwiera tylko WAZNE zaproszenie od niej albo
--     przyjete spotkanie, a nie wlasne zaproszenie bez odpowiedzi;
--   * zalozenie blokady zamyka otwarte zaproszenia, a nie rusza przyjetych,
--     wygaslych i cudzych;
--   * organizator widzi zasieg, a uczestnik stan wydarzenia, zrodlo zgloszenia
--     i to, czy zamknelo je odwolanie wydarzenia.
--
-- CZEGO NIE SPRAWDZA: RLS i prawdziwej tabeli `user_blocks` - robi to
-- `supabase/tests/event_directory_consent_and_blocks_test.sql` na pelnym
-- schemacie; komponentow - vitest.
--
-- SPRZATANIE: jedna transakcja zakonczona ROLLBACK-iem.
-- ============================================================================

\echo '== 62 imienne listy: zgoda i blokada =='

BEGIN;

-- ---------------------------------------------------------------------------
-- SEKCJA 1: SCENOGRAFIA
--   1 PYT - widoczny, zadaje pytania i zaprasza
--   2 WID - widoczny
--   3 UKR - konto ukryte (discoverable = false)
--   4 WYP - widoczny, wypisal sie z listy tego wydarzenia
--   5 FOT - widoczny, ukrywa zdjecie
--   6 BLO - widoczny, zablokowal PYT; udostepnia e-mail i telefon
--   7 BEZ - osoba bez konta
--   8 OKN - widoczny, ale BEZ okna dostepnosci (wzorzec neutralnej odmowy)
--   9 CZK - widoczny, zgloszenie czeka na decyzje
-- E1: gielda otwarta. E2: to samo w regule Chatham House. E3: odwolane.
-- Odstepstwa od tej obsady (skan przy wejsciu, druga grupa, konto w innym
-- najemcy, limit zaproszen) stoja w SAVEPOINT-ach, zeby nie zmienialy reszty.
-- ---------------------------------------------------------------------------
INSERT INTO public.tenants (id, name, slug)
VALUES ('62000000-0000-0000-0000-0000000000b0', 'Tenant B (listy)', 'tb-dcb');

CREATE FUNCTION pg_temp.dcb_id(_kind text, _n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('62' || _kind || '00000-0000-0000-0000-' || lpad(_n::text, 12, '0'))::uuid
$$;

INSERT INTO auth.users (id, email)
SELECT pg_temp.dcb_id('a', n), 'dcb.p' || n || '@example.org'
  FROM generate_series(1, 9) n WHERE n <> 7;
INSERT INTO auth.users (id, email) VALUES (pg_temp.dcb_id('a', 99), 'dcb.admin@example.org');
INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.dcb_id('a', 99), 'admin');

INSERT INTO public.profiles (id, tenant_id, first_name, last_name, discoverable, hide_avatar)
SELECT pg_temp.dcb_id('a', n), '11111111-1111-1111-1111-111111111111',
       'Imie' || n, 'Nazwisko' || n, n <> 3, n = 5
  FROM generate_series(1, 9) n WHERE n <> 7;
INSERT INTO public.profiles (id, tenant_id)
VALUES (pg_temp.dcb_id('a', 99), '11111111-1111-1111-1111-111111111111');

INSERT INTO public.events
  (id, tenant_id, slug, title_pl, title_en, starts_at, status, registration_mode,
   registration_flow, chatham_house)
VALUES
  (pg_temp.dcb_id('e', 1), '11111111-1111-1111-1111-111111111111', 'dcb-otwarte',
   'Otwarte', 'Open', now() + interval '3 days', 'published', 'rsvp', 'instant', false),
  (pg_temp.dcb_id('e', 2), '11111111-1111-1111-1111-111111111111', 'dcb-chatham',
   'Zamkniete', 'Closed', now() + interval '3 days', 'published', 'rsvp', 'instant', true),
  (pg_temp.dcb_id('e', 3), '11111111-1111-1111-1111-111111111111', 'dcb-odwolane',
   'Odwolane', 'Cancelled', now() + interval '3 days', 'published', 'rsvp', 'instant', false);

UPDATE public.event_groups g SET can_meet = true
 WHERE g.event_id IN (pg_temp.dcb_id('e', 1), pg_temp.dcb_id('e', 2)) AND g.is_default;

INSERT INTO public.event_meeting_settings
  (tenant_id, event_id, is_enabled, slot_minutes, break_minutes,
   day_start_time, day_end_time, meeting_days, timezone)
SELECT '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', n),
       true, 30, 0, '09:00', '17:00', ARRAY[(current_date + 3)]::date[], 'UTC'
  FROM generate_series(1, 2) n;

INSERT INTO public.event_people
  (id, tenant_id, first_name, last_name, email, phone, source, user_id, photo_url,
   company_text, email_visible, phone_visible)
SELECT pg_temp.dcb_id('8', n), '11111111-1111-1111-1111-111111111111',
       'Imie' || n, 'Nazwisko' || n, 'dcb.p' || n || '@example.org', '+4860000000' || n,
       'organizer', CASE WHEN n = 7 THEN NULL ELSE pg_temp.dcb_id('a', n) END,
       'https://x/' || n || '.png', 'Firma' || n, n = 6, n = 6
  FROM generate_series(1, 9) n;

-- Zgloszenia E1 (rodzaj '9'), E2 (rodzaj 'c') i jedno na E3 (rodzaj 'd').
INSERT INTO public.event_registrations
  (id, tenant_id, event_id, person_id, status, registration_mode, directory_opt_out)
SELECT pg_temp.dcb_id('9', n), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', 1),
       pg_temp.dcb_id('8', n), CASE WHEN n = 9 THEN 'pending' ELSE 'approved' END, 'rsvp', n = 4
  FROM generate_series(1, 9) n;
INSERT INTO public.event_registrations
  (id, tenant_id, event_id, person_id, status, registration_mode, directory_opt_out)
SELECT pg_temp.dcb_id('c', n), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', 2),
       pg_temp.dcb_id('8', n), 'approved', 'rsvp', false
  FROM generate_series(1, 6) n;
INSERT INTO public.event_registrations
  (id, tenant_id, event_id, person_id, status, registration_mode)
VALUES (pg_temp.dcb_id('d', 1), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', 3),
        pg_temp.dcb_id('8', 1), 'pending', 'rsvp');
UPDATE public.events SET status = 'cancelled' WHERE id = pg_temp.dcb_id('e', 3);

-- Okna 09:00-17:00 dla wszystkich poza OKN.
INSERT INTO public.event_meeting_availability
  (tenant_id, event_id, registration_id, starts_at, ends_at, is_open)
SELECT r.tenant_id, r.event_id, r.id,
       ((current_date + 3) + time '09:00') AT TIME ZONE 'UTC',
       ((current_date + 3) + time '17:00') AT TIME ZONE 'UTC', true
  FROM public.event_registrations r
 WHERE r.event_id IN (pg_temp.dcb_id('e', 1), pg_temp.dcb_id('e', 2))
   AND r.id <> pg_temp.dcb_id('9', 8);

INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id)
VALUES (pg_temp.dcb_id('a', 6), pg_temp.dcb_id('a', 1), '11111111-1111-1111-1111-111111111111');

CREATE FUNCTION pg_temp.dcb_slot(_n integer) RETURNS timestamptz LANGUAGE sql AS $$
  SELECT (((current_date + 3) + time '09:00') AT TIME ZONE 'UTC') + make_interval(mins => 30 * _n)
$$;

CREATE FUNCTION pg_temp.dcb_as(_who integer) RETURNS void LANGUAGE sql AS $$
  SELECT pg_temp.act_as(CASE WHEN _who IS NULL THEN NULL ELSE pg_temp.dcb_id('a', _who) END,
                        '11111111-1111-1111-1111-111111111111')
$$;

-- Wywolanie obu list w imieniu osoby `_who`.
CREATE FUNCTION pg_temp.dcb_call(_who integer, _list text, _payload jsonb) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE v_res jsonb;
BEGIN
  PERFORM pg_temp.dcb_as(_who);
  v_res := CASE _list
    WHEN 'gielda' THEN public.event_meeting_directory(_payload)
    WHEN 'uczestnicy' THEN public.event_attendees(_payload)
  END;
  PERFORM pg_temp.act_as();
  RETURN v_res;
END $$;

-- Numery osob z listy, rosnaco, np. '2,5'.
CREATE FUNCTION pg_temp.dcb_who(_res jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(ltrim(right(x->>'registration_id', 12), '0'), ','
                             ORDER BY x->>'registration_id'), '')
    FROM jsonb_array_elements(_res->'rows') x
$$;

-- Pole jednej osoby z listy.
CREATE FUNCTION pg_temp.dcb_field(_res jsonb, _n integer, _key text) RETURNS text LANGUAGE sql AS $$
  SELECT x->>_key FROM jsonb_array_elements(_res->'rows') x
   WHERE x->>'registration_id' = pg_temp.dcb_id('9', _n)::text
$$;

-- Zdanie odmowy zaproszenia; NULL, gdy zaproszenie przeszlo (i zostalo cofniete).
CREATE FUNCTION pg_temp.dcb_refusal(
  _who integer, _to integer, _starts timestamptz, _extra jsonb DEFAULT '{}'
) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE v_err text;
BEGIN
  PERFORM pg_temp.dcb_as(_who);
  BEGIN
    PERFORM public.event_meeting_invite(jsonb_build_object(
      'event_slug', 'dcb-otwarte',
      'counterpart_registration_id', pg_temp.dcb_id('9', _to),
      'starts_at', _starts) || _extra);
    RAISE EXCEPTION 'cofnij';
  EXCEPTION WHEN OTHERS THEN
    v_err := NULLIF(SQLERRM, 'cofnij');
  END;
  PERFORM pg_temp.act_as();
  RETURN v_err;
END $$;

CREATE FUNCTION pg_temp.dcb_free(_who integer, _to integer) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE v_n integer;
BEGIN
  PERFORM pg_temp.dcb_as(_who);
  SELECT count(*)::integer INTO v_n FROM public.event_meeting_free_slots(jsonb_build_object(
    'event_slug', 'dcb-otwarte', 'counterpart_registration_id', pg_temp.dcb_id('9', _to)));
  PERFORM pg_temp.act_as();
  RETURN v_n;
END $$;

-- Wolne terminy z dowolnym ladunkiem: 'n=<liczba>' albo SQLSTATE i zdanie bledu.
CREATE FUNCTION pg_temp.dcb_free_raw(_who integer, _to integer, _extra jsonb) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM pg_temp.dcb_as(_who);
  BEGIN
    SELECT 'n=' || count(*) INTO v_out FROM public.event_meeting_free_slots(jsonb_build_object(
      'event_slug', 'dcb-otwarte', 'counterpart_registration_id', pg_temp.dcb_id('9', _to)) || _extra);
  EXCEPTION WHEN OTHERS THEN
    v_out := SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.act_as();
  RETURN v_out;
END $$;

-- ---------------------------------------------------------------------------
-- SEKCJA 2: KTO STOI NA LISCIE
-- ---------------------------------------------------------------------------
SELECT pg_temp.assert(
  (SELECT string_agg(n::text, ',' ORDER BY n) FROM generate_series(1, 9) n
    WHERE public._event_registration_listed('11111111-1111-1111-1111-111111111111',
      pg_temp.dcb_id('e', 1), pg_temp.dcb_id('9', n))) = '1,2,5,6,8',
  '62/regula: na liscie stoja przyjeci z widocznym kontem i bez wypisania sie (nie: ukryty, wypisany, bez konta, oczekujacy)');
SELECT pg_temp.assert(
  NOT public._event_registration_listed('11111111-1111-1111-1111-111111111111',
    pg_temp.dcb_id('e', 2), pg_temp.dcb_id('c', 2)),
  '62/regula: Chatham House - nikt nie stoi na imiennej liscie');
SELECT pg_temp.assert(
  NOT public._event_registration_listed('62000000-0000-0000-0000-0000000000b0',
    pg_temp.dcb_id('e', 1), pg_temp.dcb_id('9', 2))
  AND NOT public._event_registration_listed('11111111-1111-1111-1111-111111111111',
    pg_temp.dcb_id('e', 2), pg_temp.dcb_id('9', 2)),
  '62/regula/izolacja: obcy najemca ani inne wydarzenie nie potwierdzaja obecnosci');

DO $do$
DECLARE
  v_dir jsonb;
  v_att jsonb;
BEGIN
  v_dir := pg_temp.dcb_call(1, 'gielda', '{"event_slug":"dcb-otwarte"}');
  v_att := pg_temp.dcb_call(1, 'uczestnicy', '{"event_slug":"dcb-otwarte"}');
  PERFORM pg_temp.assert(pg_temp.dcb_who(v_dir) = '2,5,8' AND (v_dir->>'total_count')::int = 3,
    '62/gielda: PYT widzi WID, FOT i OKN - bez ukrytego, wypisanego, osoby bez konta i osoby, ktora go zablokowala');
  PERFORM pg_temp.assert(pg_temp.dcb_who(v_att) = '1,2,5,8' AND (v_att->>'total_count')::int = 4,
    '62/uczestnicy: ta sama lista i liczba plus sam pytajacy');
  PERFORM pg_temp.assert(
    v_att::text NOT LIKE '%dcb.p6@example.org%' AND v_att::text NOT LIKE '%+48600000006%'
    AND v_dir::text NOT LIKE '%Nazwisko6%' AND v_att::text NOT LIKE '%Nazwisko6%',
    '62/blokada: zablokowany nie dostaje nazwiska, e-maila ani telefonu osoby, ktora go zablokowala');
  PERFORM pg_temp.assert(
    (SELECT x->'photo_url' FROM jsonb_array_elements(v_dir->'rows') x
      WHERE x->>'registration_id' = pg_temp.dcb_id('9', 5)::text) = 'null'::jsonb
    AND (SELECT x->>'photo_url' FROM jsonb_array_elements(v_dir->'rows') x
      WHERE x->>'registration_id' = pg_temp.dcb_id('9', 2)::text) = 'https://x/2.png',
    '62/gielda: hide_avatar zdejmuje zdjecie, a innym je zostawia');
  PERFORM pg_temp.assert(
    pg_temp.dcb_field(v_att, 5, 'avatar_url') IS NULL
    AND pg_temp.dcb_field(v_att, 2, 'avatar_url') = 'https://x/2.png',
    '62/uczestnicy: hide_avatar zdejmuje zdjecie takze tutaj, a innym je zostawia');
  PERFORM pg_temp.assert((v_dir->>'my_discoverable')::boolean AND (v_dir->>'my_listed')::boolean
    AND NOT (v_dir->>'directory_opt_out')::boolean,
    '62/gielda: osoba z listy dostaje my_listed = true');

  -- Druga strona blokady.
  v_dir := pg_temp.dcb_call(6, 'gielda', '{"event_slug":"dcb-otwarte"}');
  v_att := pg_temp.dcb_call(6, 'uczestnicy', '{"event_slug":"dcb-otwarte"}');
  PERFORM pg_temp.assert(pg_temp.dcb_who(v_dir) = '2,5,8' AND pg_temp.dcb_who(v_att) = '2,5,6,8',
    '62/blokada: dziala w obie strony - blokujacy tez nie widzi zablokowanego');

  -- Ktos trzeci widzi obie osoby z blokady i kontakt, na ktory BLO sie zgodzil.
  v_dir := pg_temp.dcb_call(2, 'gielda', '{"event_slug":"dcb-otwarte"}');
  v_att := pg_temp.dcb_call(2, 'uczestnicy', '{"event_slug":"dcb-otwarte"}');
  PERFORM pg_temp.assert(pg_temp.dcb_who(v_dir) = '1,5,6,8',
    '62/blokada: dotyczy tylko tej pary, reszta widzi oboje');
  PERFORM pg_temp.assert(
    pg_temp.dcb_field(v_att, 6, 'email') = 'dcb.p6@example.org'
    AND pg_temp.dcb_field(v_att, 6, 'phone') = '+48600000006'
    AND pg_temp.dcb_field(v_att, 5, 'email') IS NULL AND pg_temp.dcb_field(v_att, 5, 'phone') IS NULL,
    '62/uczestnicy: e-mail i telefon wychodza tylko osoby, ktora je udostepnila');

  -- Osoba ukryta i osoba wypisana ogladaja liste, a ekran wie, czemu ich na niej nie ma.
  v_dir := pg_temp.dcb_call(3, 'gielda', '{"event_slug":"dcb-otwarte"}');
  PERFORM pg_temp.assert(pg_temp.dcb_who(v_dir) = '1,2,5,6,8'
    AND NOT (v_dir->>'my_discoverable')::boolean AND NOT (v_dir->>'my_listed')::boolean
    AND NOT (v_dir->>'directory_opt_out')::boolean,
    '62/gielda: ukryty przeglada liste, a my_discoverable = false mowi, ze sam na niej nie stoi');
  v_dir := pg_temp.dcb_call(4, 'gielda', '{"event_slug":"dcb-otwarte"}');
  PERFORM pg_temp.assert((v_dir->>'my_discoverable')::boolean AND NOT (v_dir->>'my_listed')::boolean
    AND (v_dir->>'directory_opt_out')::boolean,
    '62/gielda: wypisany ma konto widoczne, ale my_listed = false');

  -- Jeden zbior na obu listach dla KAZDEGO widza, takze ukrytego i wypisanego: wlasna
  -- decyzja o widocznosci nie odbiera dostepu do listy.
  PERFORM pg_temp.assert(
    (SELECT string_agg(w || '>' || pg_temp.dcb_who(pg_temp.dcb_call(w, 'uczestnicy',
              '{"event_slug":"dcb-otwarte"}')), ' ' ORDER BY w)
       FROM unnest(ARRAY[1, 2, 3, 4, 5, 6, 8]) w)
    = '1>1,2,5,8 2>1,2,5,6,8 3>1,2,5,6,8 4>1,2,5,6,8 5>1,2,5,6,8 6>2,5,6,8 8>1,2,5,6,8',
    '62/uczestnicy: kazdy widzi cala liste poza osoba z blokady, ukryty i wypisany rowniez');
  PERFORM pg_temp.assert(
    (SELECT bool_and(
       pg_temp.dcb_who(pg_temp.dcb_call(w, 'gielda', '{"event_slug":"dcb-otwarte"}'))
       = array_to_string(array_remove(string_to_array(pg_temp.dcb_who(pg_temp.dcb_call(w,
           'uczestnicy', '{"event_slug":"dcb-otwarte"}')), ','), w::text), ','))
       FROM unnest(ARRAY[1, 2, 3, 4, 5, 6, 8]) w),
    '62/obie listy: gielda to dokladnie lista uczestnikow bez samego widza');
  PERFORM pg_temp.assert(
    (SELECT bool_and(NOT (pg_temp.dcb_call(w, l, '{"event_slug":"dcb-otwarte"}')
                            ->>'my_account_elsewhere')::boolean)
       FROM unnest(ARRAY[1, 3, 4]) w, unnest(ARRAY['gielda', 'uczestnicy']) l),
    '62/obie listy: konto w tym najemcy, takze ukryte, nie jest kontem z innego serwisu');

  -- Wyszukiwarka nie jest objazdem filtra.
  PERFORM pg_temp.assert(
    (pg_temp.dcb_call(1, 'gielda', '{"event_slug":"dcb-otwarte","q":"nazwisko6"}')->>'total_count')::int = 0
    AND (pg_temp.dcb_call(1, 'gielda', '{"event_slug":"dcb-otwarte","q":"nazwisko3"}')->>'total_count')::int = 0
    AND (pg_temp.dcb_call(1, 'uczestnicy', '{"event_slug":"dcb-otwarte","q":"nazwisko6"}')->>'total_count')::int = 0
    AND (pg_temp.dcb_call(1, 'gielda', '{"event_slug":"dcb-otwarte","q":"nazwisko2"}')->>'total_count')::int = 1,
    '62/wyszukiwarka: nazwisko osoby spoza listy daje zero, osoby z listy - jeden');
END
$do$;

-- Skan przy wejsciu zmienia status na 'attended'. Uczestnik, ktory wszedl, nadal stoi
-- na obu listach, mozna go zaprosic i liczy sie w zasiegu organizatora.
SAVEPOINT dcb_wejscie;
UPDATE public.event_registrations SET status = 'attended', attended_at = now()
 WHERE id IN (pg_temp.dcb_id('9', 1), pg_temp.dcb_id('9', 2));
SELECT pg_temp.assert(
  public._event_registration_listed('11111111-1111-1111-1111-111111111111',
    pg_temp.dcb_id('e', 1), pg_temp.dcb_id('9', 2))
  AND pg_temp.dcb_who(pg_temp.dcb_call(5, 'gielda', '{"event_slug":"dcb-otwarte"}')) = '1,2,6,8'
  AND pg_temp.dcb_who(pg_temp.dcb_call(5, 'uczestnicy', '{"event_slug":"dcb-otwarte"}')) = '1,2,5,6,8',
  '62/wejscie: osoba z odnotowana obecnoscia zostaje na obu listach');
SELECT pg_temp.assert(pg_temp.dcb_refusal(5, 2, pg_temp.dcb_slot(0)) IS NULL,
  '62/wejscie: osobe z odnotowana obecnoscia wolno zaprosic');
SELECT pg_temp.dcb_as(99);
SELECT pg_temp.assert(
  public.admin_event_meeting_settings_get(pg_temp.dcb_id('e', 1))->'directory_reach'
    = '{"eligible":8,"listed":5,"account_hidden":1,"opted_out":1,"no_account":1}'::jsonb,
  '62/wejscie: zasieg organizatora nie maleje po wejsciu uczestnikow');
SELECT pg_temp.act_as();
ROLLBACK TO SAVEPOINT dcb_wejscie;

-- Druga grupa: PYT i FOT. Zakres `own_group`, filtr grupy i `can_meet`.
SAVEPOINT dcb_grupa;
INSERT INTO public.event_groups
  (id, tenant_id, event_id, key, name_pl, name_en, can_meet, attendee_visibility)
VALUES (pg_temp.dcb_id('7', 1), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', 1),
        'dcb_druga', 'Druga', 'Second', true, 'own_group');
UPDATE public.event_registrations SET group_id = pg_temp.dcb_id('7', 1)
 WHERE id IN (pg_temp.dcb_id('9', 1), pg_temp.dcb_id('9', 5));
SELECT pg_temp.assert(
  pg_temp.dcb_who(pg_temp.dcb_call(1, 'gielda', '{"event_slug":"dcb-otwarte"}')) = '5',
  '62/grupa: zakres own_group pokazuje tylko osoby z tej samej grupy');
UPDATE public.event_groups SET attendee_visibility = 'registered' WHERE id = pg_temp.dcb_id('7', 1);
SELECT pg_temp.assert(
  pg_temp.dcb_who(pg_temp.dcb_call(1, 'gielda', '{"event_slug":"dcb-otwarte"}')) = '2,5,8'
  AND pg_temp.dcb_who(pg_temp.dcb_call(1, 'gielda', jsonb_build_object(
        'event_slug', 'dcb-otwarte', 'group_id', pg_temp.dcb_id('7', 1)))) = '5'
  AND pg_temp.dcb_who(pg_temp.dcb_call(1, 'uczestnicy', jsonb_build_object(
        'event_slug', 'dcb-otwarte', 'group_id', pg_temp.dcb_id('7', 1)))) = '1,5',
  '62/grupa: filtr grupy zaweza obie listy');
UPDATE public.event_registrations SET group_id = NULL WHERE id = pg_temp.dcb_id('9', 1);
UPDATE public.event_groups SET can_meet = false WHERE id = pg_temp.dcb_id('7', 1);
SELECT pg_temp.assert(
  pg_temp.dcb_who(pg_temp.dcb_call(1, 'gielda', '{"event_slug":"dcb-otwarte"}')) = '2,8',
  '62/grupa: osoby, ktorej regula nie pozwala zaprosic, nie ma w katalogu gieldy');
ROLLBACK TO SAVEPOINT dcb_grupa;

-- Zgloszenie dowiazane do konta z innego najemcy: to nie jest konto ukryte.
SAVEPOINT dcb_obce;
INSERT INTO auth.users (id, email) VALUES (pg_temp.dcb_id('a', 7), 'dcb.p7@example.org');
INSERT INTO public.profiles (id, tenant_id, first_name, last_name, discoverable)
VALUES (pg_temp.dcb_id('a', 7), '62000000-0000-0000-0000-0000000000b0', 'Imie7', 'Nazwisko7', true);
UPDATE public.event_people SET user_id = pg_temp.dcb_id('a', 7) WHERE id = pg_temp.dcb_id('8', 7);
SELECT pg_temp.assert(
  (SELECT bool_and((x->>'my_account_elsewhere')::boolean AND NOT (x->>'my_discoverable')::boolean
                   AND NOT (x->>'my_listed')::boolean AND pg_temp.dcb_who(x) LIKE '1,2,5,6,8')
     FROM unnest(ARRAY['gielda', 'uczestnicy']) l,
          LATERAL pg_temp.dcb_call(7, l, '{"event_slug":"dcb-otwarte"}') x),
  '62/konto z innego najemcy: obie listy mowia to wprost, a osoba na nich nie staje');
SELECT pg_temp.assert(
  pg_temp.dcb_who(pg_temp.dcb_call(2, 'gielda', '{"event_slug":"dcb-otwarte"}')) = '1,5,6,8',
  '62/konto z innego najemcy: zgoda z tamtego serwisu nie wystawia nazwiska tutaj');
ROLLBACK TO SAVEPOINT dcb_obce;

-- ---------------------------------------------------------------------------
-- SEKCJA 3: CHATHAM HOUSE
-- Na E2 przyjetych jest szesc osob, z widocznym kontem piec.
-- ---------------------------------------------------------------------------
DO $do$
DECLARE
  v_dir jsonb;
  v_group uuid;
BEGIN
  v_dir := pg_temp.dcb_call(1, 'gielda', '{"event_slug":"dcb-chatham"}');
  PERFORM pg_temp.assert(v_dir->>'blocked' = 'chatham_house'
    AND jsonb_array_length(v_dir->'rows') = 0 AND (v_dir->>'total_count')::int = 0
    AND v_dir::text NOT LIKE '%Nazwisko%',
    '62/Chatham: katalog gieldy podaje powod i nie oddaje ani jednego nazwiska');
  v_dir := pg_temp.dcb_call(1, 'uczestnicy', '{"event_slug":"dcb-chatham"}');
  PERFORM pg_temp.assert(v_dir->>'blocked' = 'chatham_house'
    AND v_dir->'rows' = '[]'::jsonb AND v_dir::text NOT LIKE '%Nazwisko%',
    '62/Chatham: lista uczestnikow tez nie oddaje ani jednego nazwiska');
  PERFORM pg_temp.assert(
    pg_temp.dcb_call(7, 'gielda', '{"event_slug":"dcb-chatham"}')->>'blocked' = 'requester_not_participating',
    '62/Chatham: niezapisany dostaje swoj powod, a nie informacje o regule');

  SELECT g.id INTO v_group FROM public.event_groups g
   WHERE g.event_id = pg_temp.dcb_id('e', 2) AND NOT g.is_default ORDER BY g.sort_order LIMIT 1;
  PERFORM pg_temp.assert(
    (SELECT array_agg(DISTINCT (pg_temp.dcb_call(w, 'uczestnicy',
        jsonb_build_object('event_slug', 'dcb-chatham') || f)->>'total_count')::int)
       FROM unnest(ARRAY[1, 2, 6]) w,
            unnest(ARRAY['{}', '{"q":"nazwisko2"}', '{"q":"nikt-taki"}', '{"q":"firma6"}',
                         jsonb_build_object('group_id', v_group)]::jsonb[]) f) = ARRAY[5],
    '62/Chatham: liczba jest ta sama bez filtra, z nazwiskiem, z firma, z grupa i mimo blokady (pieciu)');
END
$do$;

-- ---------------------------------------------------------------------------
-- SEKCJA 4: IDENTYFIKATOR ZGLOSZENIA PRELEGENTA
-- ---------------------------------------------------------------------------
INSERT INTO public.speaker_profiles (id, tenant_id, person_id, is_public)
SELECT pg_temp.dcb_id('f', n), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('8', n), true
  FROM unnest(ARRAY[2, 3, 6]) n;
INSERT INTO public.event_sessions
  (id, tenant_id, event_id, title_pl, title_en, starts_at, ends_at, status)
SELECT pg_temp.dcb_id('5', e), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', e),
       'Panel', 'Panel', now() + interval '3 days', now() + interval '3 days 1 hour', 'published'
  FROM generate_series(1, 2) e;
INSERT INTO public.event_session_speakers (tenant_id, event_id, session_id, speaker_profile_id)
SELECT '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', e), pg_temp.dcb_id('5', e),
       pg_temp.dcb_id('f', n)
  FROM generate_series(1, 2) e, unnest(ARRAY[2, 3, 6]) n;

CREATE FUNCTION pg_temp.dcb_speaker_regs(_who integer, _slug text, _n integer) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE v_res jsonb;
BEGIN
  PERFORM pg_temp.dcb_as(_who);
  SELECT x->'registration_ids' INTO v_res
    FROM jsonb_array_elements(public.event_attendee_sessions(
           jsonb_build_object('event_slug', _slug))->'speakers') x
   WHERE x->>'person_id' = pg_temp.dcb_id('8', _n)::text;
  PERFORM pg_temp.act_as();
  RETURN v_res;
END $$;

SELECT pg_temp.assert(
  pg_temp.dcb_speaker_regs(1, 'dcb-otwarte', 2) = jsonb_build_array(pg_temp.dcb_id('9', 2)),
  '62/prelegent: uczestnik dostaje identyfikator zgloszenia osoby z listy');
SELECT pg_temp.assert(
  pg_temp.dcb_speaker_regs(1, 'dcb-otwarte', 6) = '[]'::jsonb
  AND pg_temp.dcb_speaker_regs(2, 'dcb-otwarte', 6) = jsonb_build_array(pg_temp.dcb_id('9', 6)),
  '62/prelegent: osoba, ktora zablokowala pytajacego, nie ma u niego identyfikatora; u innych ma');
SELECT pg_temp.assert(
  pg_temp.dcb_speaker_regs(99, 'dcb-otwarte', 2) = '[]'::jsonb,
  '62/prelegent: zalogowany, ktory nie bierze udzialu, widzi program bez identyfikatorow');
SELECT pg_temp.assert(
  pg_temp.dcb_speaker_regs(1, 'dcb-otwarte', 3) = '[]'::jsonb,
  '62/prelegent: prelegent z ukrytym kontem jest w programie, ale bez identyfikatora zgloszenia');
SELECT pg_temp.assert(
  pg_temp.dcb_speaker_regs(NULL, 'dcb-otwarte', 2) = '[]'::jsonb,
  '62/prelegent: niezalogowany widzi program, ale zadnego identyfikatora zgloszenia');
SELECT pg_temp.assert(
  pg_temp.dcb_speaker_regs(1, 'dcb-chatham', 2) = '[]'::jsonb,
  '62/prelegent: Chatham House nie potwierdza zgloszenia prelegenta');

-- ---------------------------------------------------------------------------
-- SEKCJA 5: ZAPROSZENIE - ODMOWA, KTORA NICZEGO NIE ZDRADZA
-- Wzorcem jest OKN: osoba z listy, ktora nie zglosila zadnego okna.
-- ---------------------------------------------------------------------------
SELECT pg_temp.assert(pg_temp.dcb_refusal(1, 2, pg_temp.dcb_slot(0)) IS NULL,
  '62/zaproszenie/KONTRAPUNKT: osobe z listy wolno zaprosic');
SELECT pg_temp.assert(
  pg_temp.dcb_refusal(1, 8, pg_temp.dcb_slot(0)) =
    'invitee_unavailable: the invitee has no open availability window for this slot',
  '62/zaproszenie: wzorzec odmowy - osoba bez okna dostepnosci');
SELECT pg_temp.assert(
  (SELECT bool_and(pg_temp.dcb_refusal(w, k, pg_temp.dcb_slot(0))
                   = pg_temp.dcb_refusal(1, 8, pg_temp.dcb_slot(0)))
     FROM (VALUES (1, 6), (6, 1), (1, 3), (1, 4), (1, 7)) v(w, k)),
  '62/zaproszenie: blokada (obie strony), ukryte konto, wypisanie i brak konta daja ZNAK W ZNAK te sama odmowe');
SELECT pg_temp.assert(
  pg_temp.dcb_refusal(1, 6, pg_temp.dcb_slot(0) + interval '7 minutes') LIKE 'slot_not_in_grid:%'
  AND pg_temp.dcb_refusal(1, 6, pg_temp.dcb_slot(0) + interval '7 minutes')
    = pg_temp.dcb_refusal(1, 8, pg_temp.dcb_slot(0) + interval '7 minutes'),
  '62/zaproszenie: termin spoza siatki odmawia tak samo przy blokadzie i bez niej');
SELECT pg_temp.assert(
  pg_temp.dcb_refusal(8, 3, pg_temp.dcb_slot(0)) LIKE 'requester_unavailable:%'
  AND pg_temp.dcb_refusal(8, 3, pg_temp.dcb_slot(0)) = pg_temp.dcb_refusal(8, 2, pg_temp.dcb_slot(0)),
  '62/zaproszenie: zapraszajacy bez wlasnego okna slyszy o sobie, nie o ukryciu drugiej osoby');
SELECT pg_temp.assert(
  pg_temp.dcb_refusal(8, 3, pg_temp.dcb_slot(0) + interval '7 minutes') LIKE 'slot_not_in_grid:%'
  AND pg_temp.dcb_refusal(8, 3, pg_temp.dcb_slot(0) + interval '7 minutes')
    = pg_temp.dcb_refusal(8, 2, pg_temp.dcb_slot(0) + interval '7 minutes'),
  '62/zaproszenie: przy dwoch bledach naraz siatka idzie przed oknem, takze dla osoby ukrytej');
SELECT pg_temp.assert(
  (SELECT bool_and(pg_temp.dcb_refusal(1, k, pg_temp.dcb_slot(0), f) = pg_temp.dcb_refusal(1, 8, pg_temp.dcb_slot(0), f)
                   AND pg_temp.dcb_refusal(1, 8, pg_temp.dcb_slot(0), f) LIKE 'invalid input syntax%')
     FROM unnest(ARRAY[3, 4, 6, 7]) k, unnest(ARRAY['{"sponsor_id":"x"}']::jsonb[]) f),
  '62/zaproszenie: bledny identyfikator partnera daje ten sam blad przy blokadzie, ukryciu i braku okna');
SAVEPOINT dcb_limit;
UPDATE public.event_meeting_settings SET max_invites_per_person = 1 WHERE event_id = pg_temp.dcb_id('e', 1);
SELECT pg_temp.dcb_as(1);
SELECT public.event_meeting_invite(jsonb_build_object('event_slug', 'dcb-otwarte',
  'counterpart_registration_id', pg_temp.dcb_id('9', 2), 'starts_at', pg_temp.dcb_slot(0)));
SELECT pg_temp.assert(
  pg_temp.dcb_refusal(1, 8, pg_temp.dcb_slot(1)) LIKE 'invite_limit_reached%'
  AND pg_temp.dcb_refusal(1, 6, pg_temp.dcb_slot(1)) = pg_temp.dcb_refusal(1, 8, pg_temp.dcb_slot(1)),
  '62/zaproszenie: po wyczerpaniu limitu blokada odmawia zdaniem o limicie, jak kazdemu');
ROLLBACK TO SAVEPOINT dcb_limit;
SELECT pg_temp.assert(pg_temp.dcb_refusal(3, 2, pg_temp.dcb_slot(0)) IS NULL,
  '62/zaproszenie: osoba ukryta nadal SAMA moze zaprosic kogos z listy');
SELECT pg_temp.assert(
  (SELECT count(*) FROM public.event_meetings WHERE event_id = pg_temp.dcb_id('e', 1)) = 0,
  '62/zaproszenie: zadna odmowa nie zostawila wiersza spotkania');

SELECT pg_temp.assert(
  pg_temp.dcb_free(1, 2) > 0
  AND (SELECT array_agg(DISTINCT pg_temp.dcb_free(w, k))
         FROM (VALUES (1, 8), (1, 6), (6, 1), (1, 3), (1, 4), (1, 7)) v(w, k)) = ARRAY[0],
  '62/terminy: blokada, ukrycie i brak konta wygladaja jak brak okna - pusta lista, bez bledu');

SELECT pg_temp.assert(
  (SELECT bool_and(pg_temp.dcb_free_raw(1, k, f) = pg_temp.dcb_free_raw(1, 8, f)
                   AND pg_temp.dcb_free_raw(1, 8, f) LIKE '22%')
     FROM unnest(ARRAY[3, 4, 6, 7]) k,
          unnest(ARRAY['{"limit":"x"}', '{"limit":"99999999999"}', '{"from":"x"}', '{"to":"x"}']::jsonb[]) f),
  '62/terminy: bledny ladunek daje ten sam blad przy blokadzie, ukryciu i braku okna');

-- Trwajace zaproszenie otwiera droge do osoby spoza listy tylko tej jednej parze.
SELECT pg_temp.dcb_as(3);
CREATE TEMP TABLE dcb_q (k text PRIMARY KEY, u uuid) ON COMMIT DROP;
INSERT INTO dcb_q SELECT 'ukr', (public.event_meeting_invite(jsonb_build_object(
  'event_slug', 'dcb-otwarte', 'counterpart_registration_id', pg_temp.dcb_id('9', 2),
  'starts_at', pg_temp.dcb_slot(1)))->>'meeting_id')::uuid;
SELECT pg_temp.assert(pg_temp.dcb_free(2, 3) > 0 AND pg_temp.dcb_free(1, 3) = 0,
  '62/terminy: zaproszony widzi terminy ukrytego, ktory go zaprosil; nikt inny');
SELECT pg_temp.dcb_as(2);
INSERT INTO dcb_q SELECT 'ukr2', (public.event_meeting_reschedule(jsonb_build_object(
  'meeting_id', (SELECT u FROM dcb_q WHERE k = 'ukr'),
  'starts_at', pg_temp.dcb_slot(2)))->>'meeting_id')::uuid;
SELECT pg_temp.assert(
  (SELECT status FROM public.event_meetings WHERE id = (SELECT u FROM dcb_q WHERE k = 'ukr2')) = 'invited',
  '62/przelozenie: zaproszony proponuje inny termin osobie ukrytej, ktora go zaprosila');
SELECT pg_temp.dcb_as(3);
SELECT public.event_meeting_respond(jsonb_build_object(
  'meeting_id', (SELECT u FROM dcb_q WHERE k = 'ukr2'), 'decision', 'decline',
  'decline_reason', 'Termin nie pasuje'));
SELECT pg_temp.assert(
  pg_temp.dcb_refusal(2, 3, pg_temp.dcb_slot(3)) LIKE 'invitee_unavailable:%',
  '62/zaproszenie: po odrzuceniu droga do osoby ukrytej znow jest zamknieta');

-- Przyjete spotkanie trwa mimo pozniejszego ukrycia konta; to samo spotkanie po czasie - nie.
SAVEPOINT dcb_przyjete;
INSERT INTO public.event_meetings
  (id, tenant_id, event_id, requester_registration_id, invitee_registration_id,
   starts_at, ends_at, status, expires_at, responded_at)
VALUES (pg_temp.dcb_id('b', 1), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', 1),
        pg_temp.dcb_id('9', 3), pg_temp.dcb_id('9', 2), pg_temp.dcb_slot(9), pg_temp.dcb_slot(10),
        'accepted', pg_temp.dcb_slot(9), now());
SELECT pg_temp.assert(pg_temp.dcb_free(2, 3) > 0 AND pg_temp.dcb_refusal(2, 3, pg_temp.dcb_slot(3)) IS NULL,
  '62/przyjete: z osoba ukryta, z ktora mam spotkanie, wolno dalej uzgadniac terminy');
SELECT pg_temp.dcb_as(2);
SELECT pg_temp.assert(
  public.event_meeting_reschedule(jsonb_build_object('meeting_id', pg_temp.dcb_id('b', 1),
    'starts_at', pg_temp.dcb_slot(11)))->>'status' = 'invited',
  '62/przyjete: przelozenie dziala mimo ukrytego konta drugiej strony');
ROLLBACK TO SAVEPOINT dcb_przyjete;
SAVEPOINT dcb_minione;
-- Bez wyzwalaczy: walidacja nie przyjmie spotkania w przeszlosci, a czas sam tu nie uplynie.
SET LOCAL session_replication_role = 'replica';
INSERT INTO public.event_meetings
  (id, tenant_id, event_id, requester_registration_id, invitee_registration_id,
   starts_at, ends_at, status, expires_at, responded_at)
VALUES (pg_temp.dcb_id('b', 1), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', 1),
        pg_temp.dcb_id('9', 3), pg_temp.dcb_id('9', 2), now() - interval '2 hours',
        now() - interval '1 hour', 'accepted', now() - interval '2 hours', now() - interval '1 day');
SET LOCAL session_replication_role = 'origin';
SELECT pg_temp.assert(
  pg_temp.dcb_free(2, 3) = 0 AND pg_temp.dcb_refusal(2, 3, pg_temp.dcb_slot(3)) LIKE 'invitee_unavailable:%',
  '62/przyjete: spotkanie, ktore juz sie odbylo, nie otwiera drogi do osoby ukrytej');
ROLLBACK TO SAVEPOINT dcb_minione;

-- Wlasne zaproszenie WID -> osoba, ktora potem ukryla konto. Wazne: wolno je przelozyc,
-- ale nie dokladac kolejnych. Wygasle (status zostaje 'invited'): nie otwiera niczego.
SAVEPOINT dcb_wlasne;
INSERT INTO public.event_meetings
  (id, tenant_id, event_id, requester_registration_id, invitee_registration_id,
   starts_at, ends_at, status, expires_at)
VALUES (pg_temp.dcb_id('b', 2), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', 1),
        pg_temp.dcb_id('9', 2), pg_temp.dcb_id('9', 3), pg_temp.dcb_slot(9), pg_temp.dcb_slot(10),
        'invited', pg_temp.dcb_slot(9));
SELECT pg_temp.assert(
  pg_temp.dcb_refusal(2, 3, pg_temp.dcb_slot(3)) = pg_temp.dcb_refusal(1, 8, pg_temp.dcb_slot(0)),
  '62/wlasne zaproszenie: bez odpowiedzi nie pozwala wysylac nastepnych do osoby ukrytej');
SELECT pg_temp.assert(pg_temp.dcb_free(2, 3) > 0,
  '62/wlasne zaproszenie: wazne zostawia terminy do przelozenia');
SAVEPOINT dcb_wygasle;
UPDATE public.event_meetings SET expires_at = now() - interval '1 hour' WHERE id = pg_temp.dcb_id('b', 2);
SELECT pg_temp.assert(
  pg_temp.dcb_free(2, 3) = 0 AND pg_temp.dcb_free(3, 2) > 0
  AND pg_temp.dcb_refusal(2, 3, pg_temp.dcb_slot(3)) LIKE 'invitee_unavailable:%',
  '62/wygasle zaproszenie: nie otwiera terminow ani zaproszenia osoby ukrytej');
SELECT pg_temp.dcb_as(2);
SELECT pg_temp.assert_raises_like(format(
  $q$SELECT public.event_meeting_reschedule(jsonb_build_object('meeting_id', '%s', 'starts_at', '%s'))$q$,
  pg_temp.dcb_id('b', 2), pg_temp.dcb_slot(11)),
  'invitee_unavailable: the invitee has no open availability window for this slot',
  '62/wygasle zaproszenie: przelozenie tez nie wznawia kontaktu z osoba ukryta');
ROLLBACK TO SAVEPOINT dcb_wygasle;
SELECT pg_temp.dcb_as(2);
SELECT pg_temp.assert(
  public.event_meeting_reschedule(jsonb_build_object('meeting_id', pg_temp.dcb_id('b', 2),
    'starts_at', pg_temp.dcb_slot(11)))->>'status' = 'invited',
  '62/wlasne zaproszenie: wazne wolno przelozyc');
ROLLBACK TO SAVEPOINT dcb_wlasne;
SELECT pg_temp.act_as();

-- ---------------------------------------------------------------------------
-- SEKCJA 6: ZALOZENIE BLOKADY
-- Stan przed blokada WID -> PYT: PYT zaprosil WID (slot 4), WID zaprosil PYT
-- (slot 5), przyjete spotkanie (slot 6), zaproszenie wygasle (slot 7) oraz
-- zaproszenie PYT -> FOT (slot 8), ktore do pary nie nalezy.
-- ---------------------------------------------------------------------------
INSERT INTO public.event_meetings
  (id, tenant_id, event_id, requester_registration_id, invitee_registration_id,
   starts_at, ends_at, status, expires_at, responded_at)
SELECT pg_temp.dcb_id('b', v.n), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', 1),
       pg_temp.dcb_id('9', v.od), pg_temp.dcb_id('9', v.komu),
       pg_temp.dcb_slot(v.n), pg_temp.dcb_slot(v.n + 1), v.stan,
       CASE WHEN v.n = 7 THEN now() - interval '1 hour' ELSE pg_temp.dcb_slot(v.n) END,
       CASE WHEN v.stan = 'accepted' THEN now() END
  FROM (VALUES (4, 1, 2, 'invited'), (5, 2, 1, 'invited'), (6, 1, 2, 'accepted'),
               (7, 1, 2, 'invited'), (8, 1, 5, 'invited')) v(n, od, komu, stan);
DELETE FROM public.domain_events;

INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id)
VALUES (pg_temp.dcb_id('a', 2), pg_temp.dcb_id('a', 1), '11111111-1111-1111-1111-111111111111');

SELECT pg_temp.assert(
  (SELECT string_agg(m.status || ':' || COALESCE(m.cancelled_side, '-'), ',' ORDER BY m.id)
     FROM public.event_meetings m
    WHERE m.id IN (SELECT pg_temp.dcb_id('b', n) FROM generate_series(4, 8) n))
  = 'cancelled:invitee,cancelled:requester,accepted:-,invited:-,invited:-',
  '62/nowa blokada: zamyka otwarte zaproszenia w obie strony; przyjete, wygasle i cudze zostaja');
SELECT pg_temp.assert(
  (SELECT count(*) FROM public.event_meetings m
    WHERE m.id IN (pg_temp.dcb_id('b', 4), pg_temp.dcb_id('b', 5))
      AND m.cancelled_at IS NOT NULL AND m.cancelled_by = pg_temp.dcb_id('a', 2)
      AND m.cancel_reason IS NULL) = 2,
  '62/nowa blokada: odwolanie jest datowane i podpisane, bez podania powodu');
SELECT pg_temp.assert(
  (SELECT count(*) FROM public.domain_events d WHERE d.event_type = 'event_meeting.cancelled.v1') = 2
  AND (SELECT bool_and((SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(d.payload) k)
                       = ARRAY['by', 'event_id', 'meeting_id', 'starts_at'])
         FROM public.domain_events d)
  AND (SELECT count(*) FROM public.domain_events d WHERE d::text ILIKE '%block%') = 0,
  '62/nowa blokada: dwa zdarzenia w ksztalcie zwyklego odwolania, zadne nie wspomina o blokadzie');
SELECT pg_temp.assert(
  (SELECT string_agg(d.payload->>'by', ',' ORDER BY d.aggregate_id) = 'invitee,requester'
      AND array_agg(d.aggregate_id::text ORDER BY d.aggregate_id)
            = ARRAY[pg_temp.dcb_id('b', 4)::text, pg_temp.dcb_id('b', 5)::text]
      AND bool_and(d.payload->>'meeting_id' = d.aggregate_id::text
               AND d.payload->>'event_id' = pg_temp.dcb_id('e', 1)::text
               AND d.actor_id = pg_temp.dcb_id('a', 2))
     FROM public.domain_events d),
  '62/nowa blokada: zdarzenie wskazuje wlasciwe spotkanie, wydarzenie, strone i osobe, ktora odwolala');
SELECT pg_temp.assert(
  (SELECT count(*) FROM public.event_meeting_attendees a
    WHERE a.meeting_id = pg_temp.dcb_id('b', 4) AND a.status = 'cancelled') = 2,
  '62/nowa blokada: stan przechodzi na obie strony spotkania');

-- Przyjete spotkanie: odwolac wolno, przelozyc nie.
SELECT pg_temp.dcb_as(1);
SELECT pg_temp.assert_raises_like(format(
  $q$SELECT public.event_meeting_reschedule(jsonb_build_object('meeting_id', '%s', 'starts_at', '%s'))$q$,
  pg_temp.dcb_id('b', 6), pg_temp.dcb_slot(9)),
  'invitee_unavailable: the invitee has no open availability window for this slot',
  '62/przelozenie: po blokadzie nowego terminu nie da sie zaproponowac');
SELECT pg_temp.assert(
  public.event_meeting_cancel(jsonb_build_object('meeting_id', pg_temp.dcb_id('b', 6)))->>'status' = 'cancelled',
  '62/odwolanie: przyjete spotkanie z osoba z blokady wolno odwolac');

-- Zaproszenie sprzed migracji: blokada juz stoi, a wiersz nadal jest otwarty.
INSERT INTO public.event_meetings
  (id, tenant_id, event_id, requester_registration_id, invitee_registration_id,
   starts_at, ends_at, status, expires_at)
SELECT pg_temp.dcb_id('b', n), '11111111-1111-1111-1111-111111111111', pg_temp.dcb_id('e', 1),
       pg_temp.dcb_id('9', 1), pg_temp.dcb_id('9', 6), pg_temp.dcb_slot(n), pg_temp.dcb_slot(n + 1),
       'invited', pg_temp.dcb_slot(n)
  FROM generate_series(10, 11) n;
SELECT pg_temp.dcb_as(6);
SELECT pg_temp.assert_raises_like(format(
  $q$SELECT public.event_meeting_respond(jsonb_build_object('meeting_id', '%s', 'decision', 'accept'))$q$,
  pg_temp.dcb_id('b', 10)),
  'invitation_not_open: this invitation has already been answered',
  '62/odpowiedz: zaproszenia miedzy osobami z blokada nie da sie przyjac');
SELECT pg_temp.assert(
  public.event_meeting_respond(jsonb_build_object('meeting_id', pg_temp.dcb_id('b', 11),
    'decision', 'decline', 'decline_reason', 'Nie skorzystam'))->>'status' = 'declined',
  '62/odpowiedz: odrzucic wolno zawsze');

-- Zdjecie blokady przywraca wszystko.
DELETE FROM public.user_blocks WHERE blocker_id = pg_temp.dcb_id('a', 6);
SELECT pg_temp.assert(
  pg_temp.dcb_who(pg_temp.dcb_call(1, 'gielda', '{"event_slug":"dcb-otwarte"}')) = '5,6,8'
  AND pg_temp.dcb_refusal(1, 6, pg_temp.dcb_slot(0)) IS NULL,
  '62/zdjecie blokady: osoba wraca na liste i mozna ja zaprosic');
SELECT pg_temp.dcb_as(6);
SELECT pg_temp.assert(
  public.event_meeting_respond(jsonb_build_object('meeting_id', pg_temp.dcb_id('b', 10),
    'decision', 'accept'))->>'status' = 'accepted',
  '62/zdjecie blokady: zalegle zaproszenie znow da sie przyjac');

-- ---------------------------------------------------------------------------
-- SEKCJA 7: ORGANIZATOR I „MOJE ZGLOSZENIA”
-- ---------------------------------------------------------------------------
-- UKR ma konto ukryte I wypisal sie z listy: liczy sie raz, jako konto ukryte.
UPDATE public.event_registrations SET directory_opt_out = true WHERE id = pg_temp.dcb_id('9', 3);
SELECT pg_temp.dcb_as(99);
SELECT pg_temp.assert(
  public.admin_event_meeting_settings_get(pg_temp.dcb_id('e', 1))->'directory_reach'
    = '{"eligible":8,"listed":5,"account_hidden":1,"opted_out":1,"no_account":1}'::jsonb,
  '62/organizator: zasieg listy - osmiu przyjetych, pieciu widocznych, reszta z powodem (suma sie zgadza)');
SELECT pg_temp.assert(
  public.admin_event_meeting_settings_get(pg_temp.dcb_id('e', 3))->'directory_reach'
    = '{"eligible":0,"listed":0,"account_hidden":0,"opted_out":0,"no_account":0}'::jsonb,
  '62/organizator: wydarzenie bez przyjetych uczestnikow oddaje zera, nie brak pola');
SELECT pg_temp.assert(
  public.admin_event_meeting_settings_get(pg_temp.dcb_id('e', 1))::text NOT LIKE '%Nazwisko%',
  '62/organizator: zasieg to same liczby, bez nazwisk');

SELECT pg_temp.dcb_as(1);
SELECT pg_temp.assert(
  (SELECT jsonb_object_agg(x->>'event_slug', x->>'event_status')
     FROM jsonb_array_elements(public.event_my_registrations('{}')->'registrations') x)
    = '{"dcb-otwarte":"published","dcb-chatham":"published","dcb-odwolane":"cancelled"}'::jsonb,
  '62/moje zgloszenia: kazdy wiersz niesie stan wydarzenia, takze odwolanego');
SELECT pg_temp.act_as();

-- WID: oplacone zamkniete odwolaniem (E4), rezygnacja dzien przed odwolaniem (E5),
-- oplacone na E6, ktore trwa. FOT: odmowa datowana razem z odwolaniem E4, na E6 miejsce
-- z pakietu firmy.
INSERT INTO public.events
  (id, tenant_id, slug, title_pl, title_en, starts_at, status, registration_mode, registration_flow)
SELECT pg_temp.dcb_id('e', n), '11111111-1111-1111-1111-111111111111', 'dcb-e' || n,
       'E' || n, 'E' || n, now() + interval '3 days', 'published', 'rsvp', 'instant'
  FROM generate_series(4, 6) n;
INSERT INTO public.event_registrations
  (id, tenant_id, event_id, person_id, status, registration_mode, payment_status, paid_at,
   cancelled_at, source)
SELECT pg_temp.dcb_id('d', v.n * 10 + v.kto), '11111111-1111-1111-1111-111111111111',
       pg_temp.dcb_id('e', v.n), pg_temp.dcb_id('8', v.kto), v.stan, 'rsvp', v.platnosc,
       CASE WHEN v.platnosc = 'paid' THEN now() - interval '2 days' END,
       CASE v.stan WHEN 'cancelled' THEN now() - interval '1 day' WHEN 'rejected' THEN now() END,
       v.zrodlo
  FROM (VALUES (4, 2, 'approved', 'paid', 'self_registration'),
               (4, 5, 'rejected', 'not_required', 'self_registration'),
               (5, 2, 'cancelled', 'paid', 'self_registration'),
               (6, 2, 'approved', 'paid', 'self_registration'),
               (6, 5, 'approved', 'not_required', 'package_invitation')) v(n, kto, stan, platnosc, zrodlo);
UPDATE public.events SET status = 'cancelled' WHERE id IN (pg_temp.dcb_id('e', 4), pg_temp.dcb_id('e', 5));

SELECT pg_temp.dcb_as(2);
SELECT pg_temp.assert(
  (SELECT string_agg(concat_ws(':', x->>'event_slug', x->>'status', x->>'closed_by_event'), ' '
                     ORDER BY x->>'event_slug')
     FROM jsonb_array_elements(public.event_my_registrations('{}')->'registrations') x
    WHERE x->>'event_slug' LIKE 'dcb-e_')
  = 'dcb-e4:cancelled:true dcb-e5:cancelled:false dcb-e6:approved:false',
  '62/moje zgloszenia: odwolanie wydarzenia odroznia sie od wczesniejszej rezygnacji uczestnika');
SELECT pg_temp.dcb_as(1);
SELECT pg_temp.assert(
  (SELECT bool_and(x->'closed_by_event' = 'false'::jsonb)
     FROM jsonb_array_elements(public.event_my_registrations('{}')->'registrations') x),
  '62/moje zgloszenia: nieoplacone na odwolanym wydarzeniu zostaje otwarte, a pole nigdy nie jest puste');
SELECT pg_temp.dcb_as(5);
SELECT pg_temp.assert(
  (SELECT jsonb_object_agg(x->>'event_slug', x->>'source')
     FROM jsonb_array_elements(public.event_my_registrations('{}')->'registrations') x)
    @> '{"dcb-e6":"package_invitation"}'::jsonb,
  '62/moje zgloszenia: wiersz niesie zrodlo, wiec miejsce z pakietu firmy nie udaje bezplatnego');
SELECT pg_temp.assert(
  (SELECT x->'closed_by_event' FROM jsonb_array_elements(
            public.event_my_registrations('{}')->'registrations') x
    WHERE x->>'event_slug' = 'dcb-e4') = 'false'::jsonb,
  '62/moje zgloszenia: odmowa zostaje odmowa, takze gdy wydarzenie odwolano w tej samej chwili');
-- Wydarzenie odwolane, zanim zapisywano date odwolania: „nie wiadomo” to falsz, nie brak pola.
SELECT pg_temp.act_as();
SET LOCAL session_replication_role = 'replica';
UPDATE public.events SET cancelled_at = NULL WHERE id = pg_temp.dcb_id('e', 4);
SET LOCAL session_replication_role = 'origin';
SELECT pg_temp.dcb_as(2);
SELECT pg_temp.assert(
  (SELECT x->'closed_by_event' FROM jsonb_array_elements(
            public.event_my_registrations('{}')->'registrations') x
    WHERE x->>'event_slug' = 'dcb-e4') = 'false'::jsonb,
  '62/moje zgloszenia: odwolanie bez daty nie przypisuje przyczyny, ktorej nie znamy');
SELECT pg_temp.act_as();

-- ---------------------------------------------------------------------------
-- SEKCJA 8: GRANTY
-- ---------------------------------------------------------------------------
SELECT pg_temp.assert(
  (SELECT bool_and(NOT has_function_privilege('anon', f, 'EXECUTE')
                   AND NOT has_function_privilege('authenticated', f, 'EXECUTE')
                   AND has_function_privilege('service_role', f, 'EXECUTE'))
     FROM unnest(ARRAY[
       'public._event_registration_listed(uuid, uuid, uuid)',
       'public._event_meeting_pair_blocked(uuid, uuid, uuid)',
       'public._event_meeting_contact_open(uuid, uuid, uuid, uuid, boolean)',
       'public._event_meeting_assert_contact_open(uuid, uuid, uuid, uuid, timestamptz, timestamptz, boolean)',
       'public.tg_user_blocks_close_event_invitations()']) f),
  '62/granty: nowe funkcje pomocnicze wylacznie dla service_role (inaczej klient pytalby wprost, kto kogo zablokowal)');
SELECT pg_temp.assert(
  (SELECT bool_and(NOT has_function_privilege('anon', f, 'EXECUTE')
                   AND has_function_privilege('authenticated', f, 'EXECUTE'))
     FROM unnest(ARRAY[
       'public.event_attendees(jsonb)', 'public.event_meeting_directory(jsonb)',
       'public.event_meeting_free_slots(jsonb)', 'public.event_meeting_invite(jsonb)',
       'public.event_meeting_reschedule(jsonb)', 'public.event_meeting_respond(jsonb)',
       'public.event_my_registrations(jsonb)', 'public.admin_event_meeting_settings_get(uuid)']) f)
  AND has_function_privilege('anon', 'public.event_attendee_sessions(jsonb)', 'EXECUTE'),
  '62/granty: publiczne funkcje bez zmian - zalogowany tak, anonim tylko program prelegentow');

ROLLBACK;

\echo '== 62 imienne listy: koniec =='
