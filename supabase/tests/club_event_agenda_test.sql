-- ============================================================================
-- pgTAP: agenda spotkania klubu (migracja 20261221220000).
--
-- Co przybija:
--   * GRANICE: najwyżej 20 bloków, tytuł do 200 znaków w co najmniej jednym języku,
--     długość od 1 do 480 minut albo jej brak. Każde przekroczenie ma własny komunikat.
--   * UJEDNOLICENIE: przycięte tytuły, pusty tytuł jako `null`, obce klucze odpadają.
--   * BRAK KLUCZA `agenda` nie rusza zapisanej listy (klient sprzed tej zmiany).
--   * DOSTĘP: czyta ten, kto otworzy stronę spotkania, zapisuje ten, kto je redaguje.
--   * WIDOK zeszedł przez DROP, więc granty są sprawdzane osobno.
--
-- Każde wywołanie idzie przez `pg_temp.as_user`, czyli pod PRAWDZIWĄ rolą
-- `anon` / `authenticated`, i zwraca wynik albo "SQLSTATE komunikat".
-- ============================================================================
BEGIN;
SELECT plan(60);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain)
VALUES ('c7ea0000-0000-0000-0000-0000000000a0', 'Club agenda A', 'club-agenda-a', 'club-agenda-a.example'),
       ('c7ea0000-0000-0000-0000-0000000000b0', 'Club agenda B', 'club-agenda-b', 'club-agenda-b.example');

INSERT INTO auth.users (id, email)
SELECT ('c7ea0000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'ag-' || i || '@test.local'
  FROM generate_series(1, 7) i;

INSERT INTO public.profiles (id, tenant_id, display_name, slug)
SELECT ('c7ea0000-0000-0000-0000-0000000000' || lpad(u.n::text, 2, '0'))::uuid,
       CASE WHEN u.n = 7 THEN 'c7ea0000-0000-0000-0000-0000000000b0'::uuid
            ELSE 'c7ea0000-0000-0000-0000-0000000000a0'::uuid END, u.name, 'ag-' || u.n
  FROM (VALUES (1, 'AG Administrator'), (2, 'AG Lider'), (3, 'AG Moderator'), (4, 'AG Członek'),
               (5, 'AG Obcy'), (6, 'AG Lider innego klubu'), (7, 'AG Administrator B')) u(n, name);

INSERT INTO public.user_roles (user_id, role, tenant_id)
VALUES ('c7ea0000-0000-0000-0000-000000000001', 'admin', 'c7ea0000-0000-0000-0000-0000000000a0'),
       ('c7ea0000-0000-0000-0000-000000000007', 'admin', 'c7ea0000-0000-0000-0000-0000000000b0');

CREATE FUNCTION pg_temp.uid(p_n integer) RETURNS uuid LANGUAGE sql AS $$
  SELECT ('c7ea0000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid
$$;
CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', pg_temp.uid(p_n), 'role', 'authenticated')::text END, true)
$$;
-- Zapytanie pod rolą klienta. NULL = gość.
CREATE FUNCTION pg_temp.as_user(p_n integer, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v text;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  PERFORM set_config('role', CASE WHEN p_n IS NULL THEN 'anon' ELSE 'authenticated' END, true);
  BEGIN
    EXECUTE p_sql INTO v;
  EXCEPTION WHEN OTHERS THEN
    v := SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM set_config('role', 'none', true);
  PERFORM pg_temp.act_as(NULL);
  RETURN v;
END $$;
-- Zapis spotkania `p_event` w klubie `p_club`: 'ok' albo błąd.
CREATE FUNCTION pg_temp.edit(p_n integer, p_club text, p_event text, p_patch jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN r.v = current_setting('ag.' || p_event) THEN 'ok' ELSE r.v END
    FROM (SELECT pg_temp.as_user(p_n, format('SELECT public.club_event_upsert(%L::uuid, %L::jsonb)::text',
            current_setting('ag.' || p_club),
            p_patch || jsonb_build_object('id', current_setting('ag.' || p_event)))) AS v) r
$$;
CREATE FUNCTION pg_temp.agenda(p_blocks jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.edit(2, 'pub', 'e_pub', jsonb_build_object('agenda', p_blocks))
$$;
-- Agenda, którą dostaje strona spotkania. NULL = strona nie ma czego pokazać.
CREATE FUNCTION pg_temp.seen(p_n integer, p_club text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_n, format('SELECT agenda::text FROM public.club_event_view(%L::uuid, %L)',
                                     current_setting('ag.' || p_club), 'ag-e'))
$$;
CREATE FUNCTION pg_temp.stored(p_event text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT agenda FROM public.club_events WHERE id = current_setting('ag.' || p_event)::uuid
$$;
CREATE FUNCTION pg_temp.blocks(p_count integer) RETURNS jsonb LANGUAGE sql AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('title_pl', 'Blok ' || i, 'title_en', NULL, 'minutes', i) ORDER BY i), '[]')
    FROM generate_series(1, p_count) i
$$;
SELECT set_config('request.headers', '{"x-tenant-host":"club-agenda-a.example"}', true);

-- ----------------------------------------------------------------------------
-- 0. Klub publiczny, drugi publiczny z własnym liderem, tajny i klub najemcy B
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT set_config('ag.' || c.key, public.admin_club_upsert(
         jsonb_build_object('slug', 'ag-' || c.key, 'name_pl', 'AG ' || c.key, 'name_en', 'AG ' || c.key,
                            'visibility', c.visibility, 'status', 'active'))::text, true)
  FROM (VALUES ('pub', 'public'), ('other', 'public'), ('sec', 'secret')) c(key, visibility);
SELECT public.admin_club_member_upsert(current_setting('ag.' || m.club)::uuid, pg_temp.uid(m.n), m.role, 'active', NULL)
  FROM (VALUES ('pub', 2, 'lead'), ('pub', 3, 'moderator'), ('pub', 4, 'member'), ('other', 6, 'lead'),
               ('sec', 2, 'lead'), ('sec', 4, 'member')) m(club, n, role);
SELECT pg_temp.act_as(7);
SELECT set_config('ag.b', public.admin_club_upsert(
  '{"slug":"ag-b","name_pl":"AG B","name_en":"AG B","visibility":"public","status":"active"}'::jsonb)::text, true);
SELECT pg_temp.act_as(NULL);

-- ----------------------------------------------------------------------------
-- 1. Nowe spotkanie: bez klucza lista jest pusta, z kluczem zapisuje się od razu
-- ----------------------------------------------------------------------------
SELECT set_config('ag.e_pub', pg_temp.as_user(2, format('SELECT public.club_event_upsert(%L::uuid, %L::jsonb)::text',
         current_setting('ag.pub'), '{"slug":"ag-e","title_pl":"AG spotkanie","title_en":"AG meeting","starts_at":"2027-01-10T17:00:00Z"}')), true);
SELECT set_config('ag.e_sec', pg_temp.as_user(2, format('SELECT public.club_event_upsert(%L::uuid, %L::jsonb)::text',
         current_setting('ag.sec'), '{"slug":"ag-e","title_pl":"AG tajne","title_en":"AG secret","starts_at":"2027-01-10T17:00:00Z",
                                     "agenda":[{"title_pl":"Tajny blok","title_en":"Secret block","minutes":15}]}')), true);
SELECT set_config('ag.e_other', pg_temp.as_user(6, format('SELECT public.club_event_upsert(%L::uuid, %L::jsonb)::text',
         current_setting('ag.other'), '{"slug":"ag-e","title_pl":"AG inne","title_en":"AG other","starts_at":"2027-01-10T17:00:00Z"}')), true);

SELECT is(pg_temp.stored('e_pub'), '[]'::jsonb, 'nowe spotkanie bez klucza agenda ma pustą listę');
SELECT is(pg_temp.seen(4, 'pub'), '[]', 'strona dostaje pustą listę, a nie NULL: tak poznaje bazę z agendą');
SELECT is(pg_temp.stored('e_sec'), '[{"title_pl":"Tajny blok","title_en":"Secret block","minutes":15}]'::jsonb,
          'agenda podana przy tworzeniu zapisuje się razem ze spotkaniem');
SELECT ok(pg_temp.as_user(2, format('SELECT public.club_event_upsert(%L::uuid, %L::jsonb)::text', current_setting('ag.pub'),
            '{"slug":"ag-bad","title_pl":"AG zła","title_en":"AG bad","starts_at":"2027-01-10T17:00:00Z","agenda":[{"minutes":5}]}'))
          LIKE '22023 clubs: agenda%', 'zła agenda zatrzymuje także tworzenie');
SELECT is((SELECT count(*) FROM public.club_events WHERE slug = 'ag-bad'), 0::bigint, 'i nie zostawia spotkania');

-- ----------------------------------------------------------------------------
-- 2. Ujednolicenie
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.agenda('[{"title_pl":"  Otwarcie \n","title_en":"Opening","minutes":5,"room":"A","id":7},
                           {"title_en":"\t Discussion ","minutes":null},
                           {"title_pl":"Synteza","title_en":"   ","minutes":30.0}]'), 'ok', 'lider zapisuje agendę');
SELECT is(pg_temp.stored('e_pub'),
          '[{"title_pl":"Otwarcie","title_en":"Opening","minutes":5},
            {"title_pl":null,"title_en":"Discussion","minutes":null},
            {"title_pl":"Synteza","title_en":null,"minutes":30}]'::jsonb,
          'tytuły przycięte, pusty tytuł to null, obce klucze odpadły, kolejność bez zmian');
SELECT is((SELECT array_agg(b->>'minutes') FROM jsonb_array_elements(pg_temp.stored('e_pub')) b),
          ARRAY['5', NULL, '30'], 'długość jest liczbą całkowitą także w zapisie tekstowym');

-- ----------------------------------------------------------------------------
-- 3. Granice
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.agenda(pg_temp.blocks(20)), 'ok', '20 bloków wchodzi');
SELECT is(pg_temp.stored('e_pub'), pg_temp.blocks(20), 'i zostaje w tej samej kolejności');
SELECT is(pg_temp.agenda(pg_temp.blocks(21)), '22023 clubs: agenda has too many blocks', '21 bloków nie wchodzi');
SELECT is(pg_temp.agenda('{"title_pl":"Blok"}'), '22023 clubs: agenda must be a list', 'obiekt zamiast listy');
SELECT is(pg_temp.agenda('"tekst"'), '22023 clubs: agenda must be a list', 'tekst zamiast listy');
SELECT is(pg_temp.agenda(b.blocks), '22023 clubs: invalid agenda block', b.label)
  FROM (VALUES ('["Blok"]'::jsonb, 'blok nie jest obiektem'), ('[null]', 'blok null'), ('[["Blok"]]', 'blok jako lista'),
               ('[{"title_pl":12}]', 'tytuł liczbą'), ('[{"title_pl":"Blok","title_en":{"a":1}}]', 'tytuł obiektem')) b(blocks, label);
SELECT is(pg_temp.agenda(b.blocks), '22023 clubs: agenda block title required', b.label)
  FROM (VALUES ('[{}]'::jsonb, 'blok bez tytułu'), ('[{"title_pl":"  ","title_en":"\n","minutes":10}]', 'same białe znaki'),
               ('[{"title_pl":null,"title_en":null}]', 'oba tytuły null')) b(blocks, label);
SELECT is(pg_temp.agenda(jsonb_build_array(jsonb_build_object('title_pl', repeat('ż', 200)))), 'ok', 'tytuł 200 znaków wchodzi');
SELECT is(pg_temp.agenda(jsonb_build_array(jsonb_build_object('title_pl', '  ' || repeat('ż', 200) || '  '))), 'ok',
          'długość liczy się po przycięciu');
SELECT is(pg_temp.agenda(jsonb_build_array(jsonb_build_object('title_pl', repeat('ż', 201)))),
          '22023 clubs: agenda block title too long', 'tytuł PL 201 znaków');
SELECT is(pg_temp.agenda(jsonb_build_array(jsonb_build_object('title_pl', 'Blok', 'title_en', repeat('x', 201)))),
          '22023 clubs: agenda block title too long', 'tytuł EN 201 znaków');
SELECT is(pg_temp.agenda('[{"title_pl":"Od","minutes":1},{"title_pl":"Do","minutes":480}]'), 'ok', '1 i 480 minut wchodzą');
SELECT is(pg_temp.agenda(jsonb_build_array('{"title_pl":"Blok"}'::jsonb || jsonb_build_object('minutes', m.v))),
          '22023 clubs: agenda block minutes out of range', 'długość ' || m.v::text)
  FROM (VALUES ('0'::jsonb), ('481'), ('-5'), ('10.5'), ('"30"'), ('true'), ('1e30'), ('[30]')) m(v);

-- ----------------------------------------------------------------------------
-- 4. Klucz nieobecny, `null` i lista pusta
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.agenda('[{"title_pl":"Zostaje","title_en":"Stays","minutes":45}]'), 'ok', 'agenda wyjściowa');
SELECT is(pg_temp.edit(2, 'pub', 'e_pub', '{"title_pl":"AG po zmianie","ends_at":"2027-01-10T19:00:00Z"}'), 'ok',
          'zapis innych pól bez klucza agenda');
SELECT is(pg_temp.stored('e_pub'), '[{"title_pl":"Zostaje","title_en":"Stays","minutes":45}]'::jsonb,
          'nie rusza zapisanej agendy');
SELECT is(pg_temp.agenda('[{"title_pl":"Blok","minutes":0}]'), '22023 clubs: agenda block minutes out of range', 'odrzucony zapis');
SELECT is(pg_temp.stored('e_pub'), '[{"title_pl":"Zostaje","title_en":"Stays","minutes":45}]'::jsonb, 'zostawia poprzednią listę');
SELECT is(pg_temp.agenda('[]') || ' ' || pg_temp.stored('e_pub')::text, 'ok []', 'pusta lista czyści agendę');
SELECT is(pg_temp.agenda(pg_temp.blocks(2)) || ' ' || pg_temp.agenda('null') || ' ' || pg_temp.stored('e_pub')::text,
          'ok ok []', 'null też czyści');

-- ----------------------------------------------------------------------------
-- 5. Kto zapisuje
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.edit(3, 'pub', 'e_pub', jsonb_build_object('agenda', pg_temp.blocks(2))), 'ok', 'moderator klubu zapisuje');
SELECT is(pg_temp.edit(w.n, 'pub', 'e_pub', '{"agenda":[]}'), w.wanted, w.label)
  FROM (VALUES (4, '42501 clubs: forbidden', 'członek nie zapisuje'), (5, '42501 clubs: forbidden', 'obcy nie zapisuje'),
               (6, '42501 clubs: forbidden', 'lider innego klubu nie zapisuje'),
               (7, '42501 clubs: forbidden', 'administrator innego najemcy nie zapisuje'),
               (NULL, '42501 permission denied for function club_event_upsert', 'gość nie ma prawa wywołania')) w(n, wanted, label);
SELECT is(pg_temp.edit(6, 'other', 'e_pub', '{"agenda":[]}'), '42501 clubs: not found',
          'lider innego klubu nie sięgnie spotkania przez własny klub');
SELECT is(pg_temp.stored('e_pub'), pg_temp.blocks(2), 'żadna z odmów nie zmieniła agendy');

-- ----------------------------------------------------------------------------
-- 6. Kto czyta
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.seen(4, 'pub')::jsonb, pg_temp.blocks(2), 'członek czyta agendę klubu publicznego');
SELECT is(pg_temp.seen(NULL, 'pub')::jsonb, pg_temp.blocks(2), 'gość czyta ją razem ze stroną spotkania');
SELECT is(pg_temp.seen(4, 'sec')::jsonb, pg_temp.stored('e_sec'), 'członek klubu tajnego czyta agendę');
SELECT is(pg_temp.seen(NULL, 'sec'), NULL, 'gość nie dostaje wiersza klubu tajnego');
SELECT is(pg_temp.seen(5, 'sec'), NULL, 'osoba spoza klubu też nie');
SELECT is(pg_temp.seen(7, 'sec'), NULL, 'ani administrator innego najemcy');

-- ----------------------------------------------------------------------------
-- 7. Tabela i granty
-- ----------------------------------------------------------------------------
SELECT throws_ok(format('UPDATE public.club_events SET agenda = %L WHERE id = %L', '{}', current_setting('ag.e_pub')),
                 '23514', NULL, 'CHECK odrzuca obiekt także przy zapisie z pominięciem RPC');
SELECT throws_ok(format('UPDATE public.club_events SET agenda = %L WHERE id = %L', pg_temp.blocks(21), current_setting('ag.e_pub')),
                 '23514', NULL, 'i listę dłuższą niż 20 bloków');
SELECT is((SELECT array_agg(r.role ORDER BY r.role)::text FROM (VALUES ('anon'), ('authenticated'), ('service_role')) r(role)
            WHERE has_function_privilege(r.role, 'public.club_event_view(uuid, text)', 'EXECUTE')),
          '{anon,authenticated,service_role}', 'odczyt strony spotkania: gość, zalogowany i serwer');
SELECT is((SELECT array_agg(r.role ORDER BY r.role)::text FROM (VALUES ('anon'), ('authenticated'), ('service_role')) r(role)
            WHERE has_function_privilege(r.role, 'public.club_event_upsert(uuid, jsonb)', 'EXECUTE')),
          '{authenticated,service_role}', 'zapis spotkania: bez gościa');
-- Bez service_role: migracja mu nie nadaje prawa, a domyślne uprawnienia zależą od instalacji.
SELECT is((SELECT array_agg(r.role ORDER BY r.role)::text FROM (VALUES ('anon'), ('authenticated')) r(role)
            WHERE has_function_privilege(r.role, 'public.club_event_agenda_normalize(jsonb)', 'EXECUTE')),
          NULL, 'funkcja sprawdzająca agendę nie jest wystawiona klientom');

SELECT * FROM finish();
ROLLBACK;
