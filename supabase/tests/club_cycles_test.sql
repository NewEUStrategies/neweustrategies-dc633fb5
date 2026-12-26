-- ============================================================================
-- pgTAP: cykl pracy klubu (migracja 20261221200000).
--
-- Co przybija:
--   * NAZWISKA PO ZGODZIE: prowadzący i osoba opracowująca wnioski są widoczni
--     dla członków dopiero po własnej zgodzie; gość, zalogowany spoza klubu i
--     redakcja spoza klubu nie dostają nazwiska ani identyfikatora nigdy.
--   * POWIĄZANIA: dokument, wątek i spotkanie tylko z tego samego klubu, a
--     tytuł i adres wychodzą tylko do osoby z prawem odczytu tego obiektu.
--   * JEDEN CYKL W TOKU na klub, usuwanie tylko cyklu zaplanowanego.
--   * NAJEMCA: klub, najemca, autor i zgody nie przychodzą z żądania.
--   * KASKADY: usunięcie wątku, dokumentu, spotkania, konta i całego klubu.
--
-- Każde wywołanie idzie przez `pg_temp.as_user`, czyli pod PRAWDZIWĄ rolą
-- `anon` / `authenticated`, i zwraca wynik albo "SQLSTATE komunikat".
-- ============================================================================
BEGIN;
SELECT plan(87);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain)
VALUES ('c7c00000-0000-0000-0000-0000000000a0', 'Club cycles A', 'club-cycles-a', 'club-cycles-a.example'),
       ('c7c00000-0000-0000-0000-0000000000b0', 'Club cycles B', 'club-cycles-b', 'club-cycles-b.example');

INSERT INTO auth.users (id, email)
SELECT ('c7c00000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'cy-' || i || '@test.local'
  FROM generate_series(1, 15) i;

-- 9 jest ukryty w katalogu (`discoverable = false`), 8 i 15 należą do najemcy B.
INSERT INTO public.profiles (id, tenant_id, display_name, slug, discoverable)
SELECT ('c7c00000-0000-0000-0000-0000000000' || lpad(u.n::text, 2, '0'))::uuid,
       CASE WHEN u.n IN (8, 15) THEN 'c7c00000-0000-0000-0000-0000000000b0'::uuid
            ELSE 'c7c00000-0000-0000-0000-0000000000a0'::uuid END,
       u.name, 'cy-' || u.n, u.n <> 9
  FROM (VALUES (1, 'CY Administrator'), (2, 'CY Lider'), (3, 'CY Moderator'), (4, 'CY Wskazana'),
               (5, 'CY Członek'), (6, 'CY Obserwator'), (7, 'CY Obcy'), (8, 'CY Administrator B'),
               (9, 'CY Ukryta'), (10, 'CY Odchodząca'), (11, 'CY Zbanowany'), (12, 'CY Moderator innego klubu'),
               (13, 'CY Redaktor'), (14, 'CY Po kadencji'), (15, 'CY Członek B')) u(n, name);

INSERT INTO public.user_roles (user_id, role, tenant_id)
VALUES ('c7c00000-0000-0000-0000-000000000001', 'admin', 'c7c00000-0000-0000-0000-0000000000a0'),
       ('c7c00000-0000-0000-0000-000000000013', 'editor', 'c7c00000-0000-0000-0000-0000000000a0'),
       ('c7c00000-0000-0000-0000-000000000008', 'admin', 'c7c00000-0000-0000-0000-0000000000b0');

CREATE FUNCTION pg_temp.uid(p_n integer) RETURNS uuid LANGUAGE sql AS $$
  SELECT ('c7c00000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid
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
-- Poprawny komplet pól obowiązkowych, dopełniany zmianą z przypadku.
CREATE FUNCTION pg_temp.cycle(p_extra jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS $$
  SELECT '{"title_pl":"CY cykl","title_en":"CY cycle","question_pl":"Pytanie przewodnie cyklu?",
           "question_en":"Guiding question of the cycle?","starts_on":"2026-01-01","ends_on":"2026-03-31"}'::jsonb || p_extra
$$;
CREATE FUNCTION pg_temp.save(p_n integer, p_club text, p_extra jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_n, format('SELECT public.club_cycle_upsert(%L::uuid, %L::jsonb)::text',
                                     current_setting('cy.' || p_club), pg_temp.cycle(p_extra)))
$$;
-- Zmiana istniejącego cyklu: 'ok' albo błąd.
CREATE FUNCTION pg_temp.edit(p_n integer, p_club text, p_cycle text, p_patch jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN r.v = current_setting('cy.' || p_cycle) THEN 'ok' ELSE r.v END
    FROM (SELECT pg_temp.as_user(p_n, format('SELECT public.club_cycle_upsert(%L::uuid, %L::jsonb)::text',
            current_setting('cy.' || p_club),
            p_patch || jsonb_build_object('id', current_setting('cy.' || p_cycle)))) AS v) r
$$;
CREATE FUNCTION pg_temp.answer(p_n integer, p_cycle text, p_accept boolean) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_n, format('SELECT public.club_cycle_respond_role(%L::uuid, %L::boolean)::text',
                                     current_setting('cy.' || p_cycle), p_accept))
$$;
-- "prowadzi/opracowuje/czeka na moją odpowiedź" widziane przez czytelnika.
CREATE FUNCTION pg_temp.people(p_n integer, p_club text, p_cycle text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_n, format($q$
    SELECT concat_ws('/', COALESCE(moderator->>'name', moderator::text, '-') || COALESCE(':' || (moderator->>'confirmed'), ''),
                          COALESCE(rapporteur->>'name', rapporteur::text, '-') || COALESCE(':' || (rapporteur->>'confirmed'), ''),
                          my_role_pending)
      FROM public.club_cycles_list(%L::uuid, 100) WHERE id = %L::uuid $q$,
    current_setting('cy.' || p_club), current_setting('cy.' || p_cycle)))
$$;
SELECT set_config('request.headers', '{"x-tenant-host":"club-cycles-a.example"}', true);

-- ----------------------------------------------------------------------------
-- 0. Kluby: publiczny (główny), drugi publiczny z własnym moderatorem,
--    prywatny, tajny, w trybie Chatham House oraz klub najemcy B
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT set_config('cy.' || c.key, public.admin_club_upsert(
         jsonb_build_object('slug', 'cy-' || c.key, 'name_pl', 'CY ' || c.key, 'name_en', 'CY ' || c.key,
                            'visibility', c.visibility, 'status', 'active', 'attribution_mode', c.mode,
                            'who_can_post', 'members'))::text, true)
  FROM (VALUES ('pub', 'public', 'attributed'), ('other', 'public', 'attributed'), ('priv', 'private', 'attributed'),
               ('sec', 'secret', 'attributed'), ('chat', 'public', 'chatham')) c(key, visibility, mode);
SELECT set_config('cy.g_' || g.key, public.admin_club_group_upsert(
         jsonb_build_object('club_id', current_setting('cy.' || g.club), 'slug', 'cy-g-' || g.key,
                            'name_pl', 'CY ' || g.key, 'name_en', 'CY ' || g.key, 'status', 'active') || g.extra)::text, true)
  FROM (VALUES ('open', 'pub', '{}'::jsonb), ('closed', 'pub', '{"visibility":"private"}'::jsonb),
               ('other', 'other', '{}'::jsonb)) g(key, club, extra);
SELECT public.admin_club_member_upsert(current_setting('cy.' || m.club)::uuid, pg_temp.uid(m.n), m.role, 'active',
                                       CASE WHEN m.n = 14 THEN now() - interval '1 day' END)
  FROM (VALUES ('pub', 2, 'lead'), ('pub', 3, 'moderator'), ('pub', 4, 'member'), ('pub', 5, 'member'),
               ('pub', 6, 'observer'), ('pub', 9, 'member'), ('pub', 10, 'member'), ('pub', 11, 'member'),
               ('pub', 14, 'moderator'), ('other', 12, 'moderator'), ('priv', 2, 'lead'), ('priv', 5, 'member'),
               ('sec', 2, 'lead'), ('sec', 5, 'member'), ('chat', 2, 'lead'), ('chat', 4, 'member')) m(club, n, role);
UPDATE public.club_members SET status = 'banned' WHERE user_id = pg_temp.uid(11);

SELECT pg_temp.act_as(8);
SELECT set_config('cy.b', public.admin_club_upsert(
  '{"slug":"cy-b","name_pl":"CY B","name_en":"CY B","visibility":"public","status":"active"}'::jsonb)::text, true);
SELECT public.admin_club_member_upsert(current_setting('cy.b')::uuid, pg_temp.uid(15), 'member', 'active', NULL);

-- Obiekty do powiązań. Tytuł ukrytych zawiera słowo TAJEMNICA, więc wyciek
-- widać w całym wierszu, a nie tylko w polu, o które pytamy.
SELECT pg_temp.act_as(1);
SELECT set_config('cy.d_' || d.key, public.club_document_upsert(current_setting('cy.' || d.club)::uuid,
         jsonb_build_object('slug', 'cy-d-' || d.key, 'title_pl', d.title, 'title_en', d.title,
                            'external_url', 'https://example.org/' || d.key) || d.extra)::text, true)
  FROM (VALUES ('ok', 'pub', 'CY dokument', '{}'::jsonb),
               ('draft', 'pub', 'TAJEMNICA szkic', '{"status":"draft"}'::jsonb),
               ('mods', 'pub', 'TAJEMNICA prowadzenia', '{"visibility":"moderators"}'::jsonb),
               ('closed', 'pub', 'TAJEMNICA działu', jsonb_build_object('group_id', current_setting('cy.g_closed'))),
               ('other', 'other', 'TAJEMNICA innego klubu', '{}'::jsonb)) d(key, club, title, extra);
SELECT set_config('cy.e_' || e.key, public.club_event_upsert(current_setting('cy.' || e.club)::uuid,
         jsonb_build_object('slug', 'cy-e-' || e.key, 'title_pl', e.title, 'title_en', e.title,
                            'starts_at', '2026-02-01T10:00:00Z', 'meeting_url', 'https://meet.example.org/TAJEMNICA') || e.extra)::text, true)
  FROM (VALUES ('ok', 'pub', 'CY spotkanie', '{}'::jsonb),
               ('tier', 'pub', 'TAJEMNICA planu', '{"min_tier_rank":9000}'::jsonb),
               ('closed', 'pub', 'TAJEMNICA działu', jsonb_build_object('group_id', current_setting('cy.g_closed'))),
               ('other', 'other', 'TAJEMNICA innego klubu', '{}'::jsonb)) e(key, club, title, extra);
SELECT set_config('cy.t_' || t.key, (SELECT id::text FROM public.club_create_thread(
         p_group_id => current_setting('cy.g_' || t.grp)::uuid, p_title => t.title, p_body => 'Treść wątku testowego.')), true)
  FROM (VALUES ('ok', 'open', 'CY dyskusja'), ('closed', 'closed', 'TAJEMNICA działu zamkniętego'),
               ('hidden', 'open', 'TAJEMNICA ukryta'), ('other', 'other', 'TAJEMNICA innego klubu')) t(key, grp, title);
UPDATE public.club_threads SET status = 'hidden' WHERE id = current_setting('cy.t_hidden')::uuid;
SELECT pg_temp.act_as(8);
SELECT set_config('cy.d_b', public.club_document_upsert(current_setting('cy.b')::uuid,
  '{"slug":"cy-d-b","title_pl":"TAJEMNICA B","title_en":"TAJEMNICA B","external_url":"https://example.org/b"}'::jsonb)::text, true);
SELECT pg_temp.act_as(NULL);

-- ----------------------------------------------------------------------------
-- 1. Struktura i granty
-- ----------------------------------------------------------------------------
SELECT is(
  (SELECT c.relrowsecurity || ':' || (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid)
     FROM pg_class c WHERE c.oid = 'public.club_cycles'::regclass),
  'true:0', 'tabela ma RLS i ani jednej polityki');
SELECT is(
  (SELECT COALESCE(string_agg(r || ':' || p, ','), '-')
     FROM unnest(ARRAY['anon', 'authenticated']) r
    CROSS JOIN unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    WHERE has_table_privilege(r, 'public.club_cycles', p)),
  '-', 'role klienckie nie mają żadnego prawa do tabeli');
SELECT ok(has_table_privilege('service_role', 'public.club_cycles', 'SELECT, INSERT, UPDATE, DELETE'),
  'service_role ma pełny dostęp do tabeli');
SELECT is(
  (SELECT string_agg(f.sig || '=' || concat_ws('+',
            CASE WHEN has_function_privilege('anon', 'public.' || f.sig, 'EXECUTE') THEN 'anon' END,
            CASE WHEN has_function_privilege('authenticated', 'public.' || f.sig, 'EXECUTE') THEN 'auth' END,
            CASE WHEN has_function_privilege('service_role', 'public.' || f.sig, 'EXECUTE') THEN 'service' END), ' ' ORDER BY f.sig)
     FROM (VALUES ('club_cycles_list(uuid,integer)'), ('club_cycle_upsert(uuid,jsonb)'),
                  ('club_cycle_respond_role(uuid,boolean)'), ('club_cycle_delete(uuid)')) f(sig)),
  'club_cycle_delete(uuid)=auth+service club_cycle_respond_role(uuid,boolean)=auth+service '
  || 'club_cycle_upsert(uuid,jsonb)=auth+service club_cycles_list(uuid,integer)=anon+auth+service',
  'gość wykona wyłącznie odczyt, zapis wymaga zalogowania');
SELECT is(
  (SELECT COALESCE(string_agg(p.proname, ','), '-') FROM pg_proc p
     LEFT JOIN LATERAL aclexplode(p.proacl) a ON a.grantee = 0
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE '%club_cycle%'
      AND (p.proacl IS NULL OR a.grantee IS NOT NULL)),
  '-', 'PUBLIC nie wykonuje żadnej funkcji cyklu');
SELECT is(
  (SELECT COALESCE(string_agg(f, ','), '-')
     FROM unnest(ARRAY['public.club_cycles_guard()', 'public.tg_club_cycles_seams()']) f
    CROSS JOIN unnest(ARRAY['anon', 'authenticated']) r
    WHERE has_function_privilege(r, f, 'EXECUTE')),
  '-', 'funkcji wyzwalaczy nie da się wywołać z klienta');
SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE '%club_cycle%'
      AND p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']),
  6, 'sześć funkcji SECURITY DEFINER ma przypięty search_path');
SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('club_cycles_list', 'club_cycle_upsert', 'club_cycle_respond_role', 'club_cycle_delete')
      AND obj_description(p.oid, 'pg_proc') IS NOT NULL),
  4, 'cztery RPC mają opis');
SELECT is(
  left(pg_temp.as_user(1, 'SELECT count(*)::text FROM public.club_cycles'), 5),
  '42501', 'nawet administrator nie czyta tabeli wprost');
-- Klucz obcy bez indeksu czyta całą tabelę cykli przy KAŻDYM usuwanym wątku.
SELECT is(
  (SELECT COALESCE(string_agg(a.attname, ',' ORDER BY a.attname), '-')
     FROM pg_constraint k
     JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
    WHERE k.conrelid = 'public.club_cycles'::regclass AND k.contype = 'f'
      AND k.confrelid IN ('public.club_threads'::regclass, 'public.club_documents'::regclass, 'public.club_events'::regclass)
      AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = k.conrelid AND i.indkey[0] = k.conkey[1])),
  '-', 'usuwanie wątku, dokumentu i spotkania znajduje powiązane cykle po indeksie');
-- Pasek cyklu jest na każdym wejściu do klubu. Koszt powyżej progu oznacza
-- kompilację JIT całego zapytania (około 2 s zamiast kilkudziesięciu ms).
CREATE FUNCTION pg_temp.list_cost() RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE
  v_plan json;
BEGIN
  EXECUTE 'EXPLAIN (FORMAT JSON) ' || regexp_replace(regexp_replace(
      (SELECT prosrc FROM pg_proc WHERE oid = 'public.club_cycles_list(uuid,integer)'::regprocedure),
      '\mp_club_id\M', quote_literal(current_setting('cy.pub')) || '::uuid', 'g'), '\mp_limit\M', '100', 'g')
    INTO v_plan;
  RETURN (v_plan->0->'Plan'->>'Total Cost')::numeric;
END $$;
SELECT cmp_ok(pg_temp.list_cost(), '<', current_setting('jit_above_cost')::numeric / 10,
  'lista cykli jest dla planisty krótkim zapytaniem, bez kompilacji JIT');

-- ----------------------------------------------------------------------------
-- 2. Kto zapisuje
-- ----------------------------------------------------------------------------
SELECT is(left(pg_temp.save(NULL, 'pub', '{}'), 5), '42501', 'gość nie założy cyklu');
SELECT is(
  (SELECT string_agg(n || ':' || pg_temp.save(n, 'pub', '{}'), ', ' ORDER BY n)
     FROM unnest(ARRAY[5, 6, 7, 8, 11, 12, 13, 14]) n),
  (SELECT string_agg(n || ':42501 clubs: forbidden', ', ' ORDER BY n) FROM unnest(ARRAY[5, 6, 7, 8, 11, 12, 13, 14]) n),
  'odmowa: członek, obserwator, obcy, administrator B, zbanowany, moderator innego klubu, redaktor, moderator po kadencji');
SELECT is(
  (SELECT string_agg(n || ':' || (pg_temp.save(n, 'pub', '{"title_pl":"CY próba"}') ~ '^[0-9a-f-]{36}$'), ',' ORDER BY n)
     FROM unnest(ARRAY[1, 2, 3]) n),
  '1:true,2:true,3:true', 'zapis: administrator, lider i moderator klubu');
DELETE FROM public.club_cycles;
SELECT is(pg_temp.as_user(2, 'SELECT public.club_cycle_upsert(NULL, ''{}'')::text'), '42501 clubs: not found',
  'brak klubu daje odmowę, nie wyjątek schematu');

SELECT set_config('cy.main', pg_temp.save(2, 'pub', jsonb_build_object(
  'tenant_id', 'c7c00000-0000-0000-0000-0000000000b0', 'club_id', current_setting('cy.other'),
  'created_by', pg_temp.uid(5), 'closed_at', '2020-01-01', 'moderator_id', pg_temp.uid(4),
  'moderator_confirmed_at', '2020-01-01', 'rapporteur_confirmed_at', '2020-01-01')), true);
SELECT is(
  (SELECT concat_ws('|', tenant_id = 'c7c00000-0000-0000-0000-0000000000a0', club_id = current_setting('cy.pub')::uuid,
                    created_by = pg_temp.uid(2), status, closed_at IS NULL, moderator_confirmed_at IS NULL)
     FROM public.club_cycles WHERE id = current_setting('cy.main')::uuid),
  't|t|t|planned|t|t', 'najemca, klub, autor, zamknięcie i zgoda z żądania są ignorowane');

SELECT set_config('cy.foreign', pg_temp.save(12, 'other', '{"title_pl":"CY cudzy"}'), true);
SELECT is(
  concat_ws(' | ', pg_temp.edit(2, 'pub', 'foreign', '{"title_pl":"Przejęty"}'),
                   pg_temp.edit(12, 'pub', 'main', '{"title_pl":"Przejęty"}'),
                   pg_temp.edit(12, 'other', 'main', '{"title_pl":"Przejęty"}'),
                   pg_temp.edit(8, 'b', 'main', '{"title_pl":"Przejęty"}')),
  '42501 clubs: not found | 42501 clubs: forbidden | 42501 clubs: not found | 42501 clubs: not found',
  'cykl innego klubu i innego najemcy jest nietykalny mimo znanego id');
SELECT is(
  (SELECT count(*)::int FROM public.club_cycles WHERE title_pl = 'Przejęty'), 0, 'żadna z tych prób nic nie zapisała');

-- ----------------------------------------------------------------------------
-- 3. Puste dane i granice
-- ----------------------------------------------------------------------------
SELECT is(
  (SELECT string_agg(pg_temp.as_user(2, format('SELECT public.club_cycle_upsert(%L::uuid, %s)::text', current_setting('cy.pub'), p)), ' | ' ORDER BY i)
     FROM unnest(ARRAY['NULL', '''[]''::jsonb', '''"x"''::jsonb', '''{}''::jsonb']) WITH ORDINALITY u(p, i)),
  '22023 clubs: invalid payload | 22023 clubs: invalid payload | 22023 clubs: invalid payload | '
  || '22023 clubs: cycle title must have 2 to 200 characters',
  'puste i niepoprawne żądanie ma czytelny błąd');
SELECT is(
  (SELECT string_agg(i || ':' || pg_temp.save(2, 'pub', p), E'\n' ORDER BY i)
     FROM unnest(ARRAY[
       jsonb_build_object('title_pl', repeat('a', 201)), '{"title_en":" x "}', '{"question_pl":"Za mało"}',
       jsonb_build_object('question_en', repeat('a', 401)), '{"starts_on":""}', '{"ends_on":null}',
       '{"ends_on":"infinity"}', '{"starts_on":"2026-04-01"}', '{"status":"paused"}']::jsonb[]) WITH ORDINALITY u(p, i)),
  concat_ws(E'\n', '1:22023 clubs: cycle title must have 2 to 200 characters',
    '2:22023 clubs: cycle title must have 2 to 200 characters',
    '3:22023 clubs: cycle question must have 10 to 400 characters',
    '4:22023 clubs: cycle question must have 10 to 400 characters',
    '5:22023 clubs: cycle dates required', '6:22023 clubs: cycle dates required', '7:22023 clubs: cycle dates required',
    '8:22023 clubs: cycle ends before it starts', '9:22023 clubs: unknown cycle status'),
  'granice długości, dat i stanu');
SELECT set_config('cy.edge', pg_temp.save(2, 'pub', jsonb_build_object(
  'title_pl', '  ' || repeat('ą', 200) || '  ', 'question_pl', repeat('ż', 400), 'question_en', repeat('q', 10), 'title_en', 'EU',
  'ends_on', '2026-01-01', 'status', '')), true);
SELECT is(
  (SELECT concat_ws('|', char_length(title_pl), char_length(question_pl), status, ends_on = starts_on)
     FROM public.club_cycles WHERE id::text = current_setting('cy.edge')),
  '200|400|planned|t', 'wartości graniczne przechodzą, spacje są obcięte, cykl może trwać jeden dzień');
SELECT is(
  concat_ws(' | ', pg_temp.edit(2, 'pub', 'main', '{"title_pl":" "}'), pg_temp.edit(2, 'pub', 'main', '{"question_en":null}'),
                   pg_temp.edit(2, 'pub', 'main', '{"ends_on":""}')),
  '22023 clubs: cycle title must have 2 to 200 characters | 22023 clubs: cycle question must have 10 to 400 characters | '
  || '22023 clubs: cycle dates required',
  'zmiana nie wyczyści pola obowiązkowego i nie udaje zapisu');
SELECT is(pg_temp.edit(3, 'pub', 'main', '{}'), 'ok', 'zmiana bez pól jest dozwolona');
SELECT is(
  (SELECT concat_ws('|', title_pl, starts_on, ends_on, moderator_id = pg_temp.uid(4))
     FROM public.club_cycles WHERE id = current_setting('cy.main')::uuid),
  'CY cykl|2026-01-01|2026-03-31|t', 'pominięte klucze zostawiają wartości');

-- ----------------------------------------------------------------------------
-- 4. Jeden cykl w toku, zamykanie, kolejność
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.edit(2, 'pub', 'main', '{"status":"active"}'), 'ok', 'cykl zaplanowany można rozpocząć');
SELECT is(
  concat_ws(' | ', pg_temp.save(2, 'pub', '{"status":"active"}'), pg_temp.save(2, 'pub', '{"status":"synthesis"}'),
                   pg_temp.edit(3, 'pub', 'edge', '{"status":"synthesis"}')),
  '23505 clubs: another cycle is in progress | 23505 clubs: another cycle is in progress | 23505 clubs: another cycle is in progress',
  'drugi cykl w toku jest odrzucony także obok opracowania wniosków');
SELECT throws_ok(
  format($$INSERT INTO public.club_cycles (tenant_id, club_id, title_pl, title_en, question_pl, question_en, starts_on, ends_on, status)
           SELECT tenant_id, club_id, title_pl, title_en, question_pl, question_en, starts_on, ends_on, 'synthesis'
             FROM public.club_cycles WHERE id = %L$$, current_setting('cy.main')),
  '23505', NULL, 'regułę trzyma indeks, więc obowiązuje także service_role');
SELECT is(pg_temp.edit(2, 'pub', 'main', '{"status":"synthesis"}'), 'ok', 'ten sam cykl przechodzi do opracowania wniosków');
SELECT is(pg_temp.save(12, 'other', '{"status":"active"}') ~ '^[0-9a-f-]{36}$', true, 'inny klub prowadzi własny cykl równolegle');
SELECT is(pg_temp.edit(2, 'pub', 'main', '{"status":"closed"}'), 'ok', 'cykl można zamknąć bez dokumentu końcowego');
SELECT set_config('cy.next', pg_temp.save(2, 'pub', '{"title_pl":"CY następny","status":"active","starts_on":"2026-04-01","ends_on":"2026-06-30"}'), true);
SELECT is(
  (SELECT string_agg(status || ':' || (closed_at IS NOT NULL), ',' ORDER BY starts_on)
     FROM public.club_cycles WHERE id::text IN (current_setting('cy.main'), current_setting('cy.next'))),
  'closed:true,active:false', 'zamknięcie zapisuje chwilę i zwalnia miejsce na następny cykl');
-- Przygotowanie wypisuje `t`, nie `ok`: pg_prove liczy każdy wiersz `ok` jako test.
SELECT pg_temp.edit(2, 'pub', 'main', '{"status":"planned"}') = 'ok';
SELECT is((SELECT status || ':' || (closed_at IS NULL) FROM public.club_cycles WHERE id = current_setting('cy.main')::uuid),
  'planned:true', 'ponowne otwarcie czyści chwilę zamknięcia');
SELECT pg_temp.edit(2, 'pub', 'main', '{"status":"closed"}') = 'ok';
SELECT pg_temp.edit(2, 'pub', 'edge', '{"title_pl":"CY daleki","starts_on":"2026-10-01","ends_on":"2026-12-31"}') = 'ok';
SELECT set_config('cy.near', pg_temp.save(2, 'pub', '{"title_pl":"CY bliski","starts_on":"2026-07-01","ends_on":"2026-09-30"}'), true);
SELECT set_config('cy.old', pg_temp.save(2, 'pub', '{"title_pl":"CY dawny","starts_on":"2025-01-01","ends_on":"2025-03-31","status":"closed"}'), true);
SELECT is(
  pg_temp.as_user(5, format('SELECT string_agg(title_pl, '', '' ORDER BY n) FROM (SELECT title_pl, row_number() OVER () n FROM public.club_cycles_list(%L)) x', current_setting('cy.pub'))),
  'CY następny, CY bliski, CY daleki, CY cykl, CY dawny', 'kolejność: w toku, najbliższe zaplanowane, najnowsze zamknięte');
SELECT is(
  (SELECT string_agg(pg_temp.as_user(5, format('SELECT count(*)::text FROM public.club_cycles_list(%L, %s)', current_setting('cy.pub'), l)), ',' ORDER BY i)
     FROM unnest(ARRAY['0', '-5', '2', 'NULL', '100000']) WITH ORDINALITY u(l, i)),
  '1,1,2,5,5', 'limit jest przycięty z obu stron');

-- ----------------------------------------------------------------------------
-- 5. Powiązania
-- ----------------------------------------------------------------------------
SELECT is(
  (SELECT string_agg(pg_temp.edit(2, 'pub', 'next', p), E'\n' ORDER BY i)
     FROM unnest(ARRAY[
       jsonb_build_object('briefing_document_id', current_setting('cy.d_other')),
       jsonb_build_object('outcome_document_id', current_setting('cy.d_b')),
       jsonb_build_object('outcome_document_id', gen_random_uuid()),
       jsonb_build_object('thread_id', current_setting('cy.t_other')),
       jsonb_build_object('event_id', current_setting('cy.e_other')),
       jsonb_build_object('moderator_id', pg_temp.uid(12)),
       jsonb_build_object('rapporteur_id', pg_temp.uid(15)),
       jsonb_build_object('rapporteur_id', pg_temp.uid(11)),
       jsonb_build_object('rapporteur_id', gen_random_uuid())]) WITH ORDINALITY u(p, i)),
  concat_ws(E'\n', '22023 clubs: document not in this club', '22023 clubs: document not in this club',
    '22023 clubs: document not in this club', '22023 clubs: thread not in this club', '22023 clubs: event not in this club',
    '22023 clubs: not a member', '22023 clubs: not a member', '22023 clubs: not a member', '22023 clubs: not a member'),
  'obiekt i osoba spoza klubu są odrzucone, a obcy i nieistniejący dają ten sam błąd');
SELECT throws_ok(
  format('UPDATE public.club_cycles SET thread_id = %L WHERE id = %L', current_setting('cy.t_other'), current_setting('cy.next')),
  '22023', 'clubs: thread not in this club', 'strażnik działa także przy zapisie z service_role');
SELECT throws_ok(
  format('UPDATE public.club_cycles SET club_id = %L WHERE id = %L', current_setting('cy.other'), current_setting('cy.next')),
  '22023', 'clubs: cycle cannot change club', 'cykl nie zmienia klubu');
UPDATE public.club_cycles SET tenant_id = 'c7c00000-0000-0000-0000-0000000000b0' WHERE id = current_setting('cy.next')::uuid;
SELECT is((SELECT tenant_id FROM public.club_cycles WHERE id = current_setting('cy.next')::uuid),
  'c7c00000-0000-0000-0000-0000000000a0'::uuid, 'najemca wiersza zawsze pochodzi z klubu');

-- Dostępne każdemu czytelnikowi klubu publicznego.
SELECT is(pg_temp.edit(2, 'pub', 'next', jsonb_build_object(
  'briefing_document_id', current_setting('cy.d_ok'), 'outcome_document_id', current_setting('cy.d_ok'),
  'thread_id', current_setting('cy.t_ok'), 'event_id', current_setting('cy.e_ok'))), 'ok', 'powiązania z własnego klubu przechodzą');
CREATE FUNCTION pg_temp.links(p_n integer) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_n, format($q$
    SELECT concat_ws(',', COALESCE(briefing->>'title_pl', '-'), COALESCE(outcome->>'title_pl', '-'),
                          COALESCE(thread->>'title', '-'), COALESCE(event->>'title_pl', '-'))
           || CASE WHEN l::text LIKE '%%TAJEMNICA%%' THEN ' WYCIEK' ELSE '' END
      FROM public.club_cycles_list(%L::uuid) l WHERE id = %L::uuid $q$,
    current_setting('cy.pub'), current_setting('cy.next')))
$$;
SELECT is(
  (SELECT string_agg(DISTINCT pg_temp.links(n), ' | ') FROM unnest(ARRAY[NULL, 7, 5, 6, 3, 1]) n),
  'CY dokument,CY dokument,CY dyskusja,CY spotkanie',
  'jawne powiązania widzi każdy czytelnik, a adres spotkania wideo nie wychodzi nikomu');

-- Ukryte: szkic, notatka prowadzenia, wątek ukryty, próg planu.
SELECT pg_temp.edit(2, 'pub', 'next', jsonb_build_object(
  'briefing_document_id', current_setting('cy.d_draft'), 'outcome_document_id', current_setting('cy.d_mods'),
  'thread_id', current_setting('cy.t_hidden'), 'event_id', current_setting('cy.e_tier'))) = 'ok';
SELECT is(
  (SELECT string_agg(DISTINCT pg_temp.links(n), ' | ') FROM unnest(ARRAY[NULL, 7, 5, 6, 13]) n),
  '-,-,-,-', 'szkic, dokument prowadzenia, ukryty wątek i spotkanie powyżej planu nie zdradzają tytułu');
SELECT is(replace(pg_temp.links(3), ' WYCIEK', ''), 'TAJEMNICA szkic,TAJEMNICA prowadzenia,-,TAJEMNICA planu',
  'prowadzenie widzi dokumenty i spotkanie, ukrytego wątku nie widzi nikt');
SELECT is(
  pg_temp.edit(3, 'pub', 'next', '{"title_en":"CY renamed"}') || ':' ||
  (SELECT concat_ws(',', thread_id IS NOT NULL, event_id IS NOT NULL, briefing_document_id IS NOT NULL)
     FROM public.club_cycles WHERE id = current_setting('cy.next')::uuid),
  'ok:t,t,t', 'zapis innego pola nie czyści niewidocznego powiązania');

-- Dział zamknięty: członek czyta, gość i zalogowany spoza klubu nie.
SELECT pg_temp.edit(2, 'pub', 'next', jsonb_build_object(
  'briefing_document_id', current_setting('cy.d_closed'), 'outcome_document_id', NULL,
  'thread_id', current_setting('cy.t_closed'), 'event_id', current_setting('cy.e_closed'))) = 'ok';
SELECT is(
  (SELECT string_agg(DISTINCT pg_temp.links(n), ' | ') FROM unnest(ARRAY[NULL, 7]) n),
  '-,-,-,-', 'dokument, wątek i spotkanie z działu zamkniętego są niewidoczne spoza klubu');
SELECT is(replace(pg_temp.links(5), ' WYCIEK', ''), 'TAJEMNICA działu,-,TAJEMNICA działu zamkniętego,TAJEMNICA działu',
  'członek klubu czyta dział zamknięty, a wyczyszczone powiązanie jest puste');
UPDATE public.club_groups SET status = 'draft' WHERE id = current_setting('cy.g_closed')::uuid;
SELECT is(
  (SELECT string_agg(DISTINCT pg_temp.links(n), ' | ') FROM unnest(ARRAY[NULL, 7, 4, 5, 6]) n),
  '-,-,-,-', 'dział w przygotowaniu nie zdradza członkom dokumentu, wątku ani spotkania');
UPDATE public.club_groups SET status = 'active', opens_at = now() + interval '1 day' WHERE id = current_setting('cy.g_closed')::uuid;
SELECT is(
  (SELECT string_agg(DISTINCT pg_temp.links(n), ' | ') FROM unnest(ARRAY[NULL, 7, 4, 5, 6]) n),
  '-,-,-,-', 'dział przed dniem otwarcia także');
UPDATE public.club_groups SET opens_at = NULL WHERE id = current_setting('cy.g_closed')::uuid;

-- ----------------------------------------------------------------------------
-- 6. Zgoda na nazwisko
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.edit(2, 'pub', 'next', jsonb_build_object('moderator_id', pg_temp.uid(4), 'rapporteur_id', pg_temp.uid(4))),
  'ok', 'jedna osoba może dostać obie role');
SELECT is(
  (SELECT string_agg(COALESCE(n::text, 'gość') || '=' || pg_temp.people(n, 'pub', 'next'), ' ' ORDER BY n NULLS FIRST)
     FROM unnest(ARRAY[NULL, 5, 6, 7, 13]) n),
  'gość=-/-/f 5=-/-/f 6=-/-/f 7=-/-/f 13=-/-/f', 'przed zgodą nazwiska nie widzi gość, członek, obserwator, obcy ani redakcja');
SELECT is(
  concat_ws(' ', pg_temp.people(4, 'pub', 'next'), pg_temp.people(3, 'pub', 'next'), pg_temp.people(1, 'pub', 'next')),
  'CY Wskazana:false/CY Wskazana:false/t CY Wskazana:false/CY Wskazana:false/f CY Wskazana:false/CY Wskazana:false/f',
  'przed zgodą nazwisko widzi sama osoba (z prośbą o decyzję) i prowadzenie');
SELECT is(
  (SELECT string_agg(title_pl || '|' || COALESCE(body_pl, '') || '|' || href, ';') FROM public.notifications
    WHERE user_id = pg_temp.uid(4) AND href = '/club/cy-pub/schedule'),
  'Zaproponowano Ci rolę w cyklu pracy klubu|CY cykl|/club/cy-pub/schedule',
  'jedna prośba o zgodę mimo dwóch ról i dwóch cykli, bez nazwiska wskazującego');
SELECT is(
  concat_ws(' | ', left(pg_temp.answer(NULL, 'next', true), 5), pg_temp.answer(5, 'next', true), pg_temp.answer(2, 'next', true),
                   pg_temp.answer(8, 'next', false), pg_temp.answer(4, 'next', NULL)),
  '42501 | 42501 clubs: not found | 42501 clubs: not found | 42501 clubs: not found | 22023 clubs: decision required',
  'za osobę nie odpowie gość, członek, prowadzący ani obcy najemca, a odpowiedź pusta nie jest zgodą');
SELECT is((SELECT moderator_confirmed_at IS NULL AND rapporteur_confirmed_at IS NULL AND moderator_id IS NOT NULL
             FROM public.club_cycles WHERE id = current_setting('cy.next')::uuid), true, 'te próby niczego nie zmieniły');

SELECT is(pg_temp.answer(4, 'next', true), 'true', 'osoba wskazana wyraża zgodę');
SELECT is(
  (SELECT string_agg(n || '=' || pg_temp.people(n, 'pub', 'next'), ' ' ORDER BY n) FROM unnest(ARRAY[4, 5, 6]) n),
  '4=CY Wskazana:true/CY Wskazana:true/f 5=CY Wskazana:true/CY Wskazana:true/f 6=CY Wskazana:true/CY Wskazana:true/f',
  'po zgodzie nazwisko widzą członkowie i obserwatorzy');
SELECT is(
  (SELECT string_agg(DISTINCT pg_temp.as_user(n, format(
            'SELECT concat_ws('':'', l::text ~ %L, moderator IS NULL, rapporteur IS NULL) FROM public.club_cycles_list(%L) l WHERE id = %L',
            'Wskazana|' || pg_temp.uid(4), current_setting('cy.pub'), current_setting('cy.next'))), ',')
     FROM unnest(ARRAY[NULL, 7, 13]) n),
  'f:t:t', 'po zgodzie gość, obcy i redakcja nadal nie dostają nazwiska ani identyfikatora');
INSERT INTO public.club_members (tenant_id, club_id, user_id, role, status)
VALUES ('c7c00000-0000-0000-0000-0000000000a0', current_setting('cy.pub')::uuid, pg_temp.uid(7), 'member', 'pending'),
       ('c7c00000-0000-0000-0000-0000000000a0', current_setting('cy.pub')::uuid, pg_temp.uid(12), 'moderator', 'invited');
SELECT is(
  concat_ws(' ', pg_temp.people(7, 'pub', 'next'), pg_temp.people(12, 'pub', 'next'), pg_temp.edit(12, 'pub', 'next', '{}')),
  '-/-/f -/-/f 42501 clubs: forbidden', 'prośba o dostęp i zaproszenie, nawet na moderatora, to jeszcze nie członkostwo');
DELETE FROM public.club_members WHERE club_id = current_setting('cy.pub')::uuid AND user_id IN (pg_temp.uid(7), pg_temp.uid(12));
SELECT is(
  pg_temp.edit(3, 'pub', 'next', jsonb_build_object('title_pl', 'CY poprawiony', 'moderator_id', pg_temp.uid(4))) || ':' ||
  pg_temp.people(5, 'pub', 'next'),
  'ok:CY Wskazana:true/CY Wskazana:true/f', 'poprawka cyklu z tą samą osobą nie cofa zgody');
SELECT is(
  pg_temp.edit(3, 'pub', 'next', jsonb_build_object('moderator_id', pg_temp.uid(10), 'moderator_confirmed_at', now())) || ':' ||
  pg_temp.people(5, 'pub', 'next'),
  'ok:-/CY Wskazana:true/f', 'nowa osoba w roli zaczyna bez zgody, zgoda poprzedniej nie przechodzi');
UPDATE public.club_cycles SET rapporteur_id = pg_temp.uid(10) WHERE id = current_setting('cy.next')::uuid;
SELECT is(pg_temp.people(5, 'pub', 'next'), '-/-/f', 'strażnik zeruje przeniesioną zgodę także przy zapisie z service_role');
SELECT is(
  pg_temp.edit(3, 'pub', 'next', jsonb_build_object('rapporteur_id', pg_temp.uid(3))) || ':' || pg_temp.people(5, 'pub', 'next') || ':' ||
  (SELECT count(*) FROM public.notifications WHERE user_id = pg_temp.uid(3) AND href = '/club/cy-pub/schedule'),
  'ok:-/CY Moderator:true/f:0', 'wskazanie siebie jest zgodą i nie wysyła powiadomienia');

-- Rezygnacja i odejście z klubu.
SELECT is(
  pg_temp.answer(10, 'next', false) || ':' || pg_temp.people(3, 'pub', 'next') || ':' || pg_temp.answer(10, 'next', true),
  'true:-/CY Moderator:true/f:42501 clubs: not found', 'odmowa zwalnia rolę i nie da się jej potem zamienić na zgodę');
SELECT pg_temp.edit(2, 'pub', 'next', jsonb_build_object('moderator_id', pg_temp.uid(10), 'rapporteur_id', pg_temp.uid(4))) = 'ok';
SELECT pg_temp.answer(n, 'next', true) FROM unnest(ARRAY[4, 10]) n;
SELECT is(pg_temp.people(5, 'pub', 'next'), 'CY Odchodząca:true/CY Wskazana:true/f', 'dwie osoby, każda z własną zgodą');
SELECT pg_temp.as_user(10, format('SELECT public.club_leave(%L)::text', current_setting('cy.pub')));
SELECT is(pg_temp.edit(2, 'pub', 'next', '{"status":"closed"}'), 'ok', 'cykl można zamknąć po odejściu osoby w roli');
SELECT is(
  concat_ws(' ', pg_temp.people(5, 'pub', 'next'), pg_temp.people(2, 'pub', 'next'), pg_temp.people(10, 'pub', 'next')),
  '-/CY Wskazana:true/f -/CY Wskazana:true/f -/-/f', 'po odejściu nazwisko znika z archiwum, a były członek nie widzi nazwisk');
UPDATE public.club_cycles SET moderator_confirmed_at = NULL WHERE id = current_setting('cy.next')::uuid;
SELECT is(
  concat_ws(' | ', pg_temp.people(10, 'pub', 'next'), pg_temp.answer(10, 'next', true), pg_temp.answer(10, 'next', false),
                   pg_temp.answer(4, 'next', false), pg_temp.people(2, 'pub', 'next')),
  '-/-/f | 42501 clubs: not found | true | true | -/-/f',
  'były członek nie wyrazi zgody, ale zgodę wycofa zawsze; wycofanie działa też po zamknięciu cyklu');

-- Osoba ukryta w katalogu.
SELECT is(pg_temp.edit(1, 'pub', 'near', jsonb_build_object('moderator_id', pg_temp.uid(9))), 'ok', 'administrator wskazuje osobę ukrytą w katalogu');
SELECT is(
  concat_ws(' ', pg_temp.people(1, 'pub', 'near'), pg_temp.people(9, 'pub', 'near'), pg_temp.people(5, 'pub', 'near'), pg_temp.people(3, 'pub', 'near')),
  'CY Ukryta:false/-/f CY Ukryta:false/-/t -/-/f {"name": null, "user_id": null, "confirmed": false}:false/-/f',
  'przed zgodą osoba ukryta w katalogu jest dla moderatora kartą bez nazwiska i identyfikatora');
SELECT is(pg_temp.answer(9, 'near', true) || ':' || pg_temp.people(5, 'pub', 'near'), 'true:CY Ukryta:true/-/f',
  'jej własna zgoda pokazuje nazwisko członkom');

-- Blokada między osobami.
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id)
VALUES (pg_temp.uid(5), pg_temp.uid(2), 'c7c00000-0000-0000-0000-0000000000a0');
SELECT is(
  concat_ws(' | ', pg_temp.edit(2, 'pub', 'edge', jsonb_build_object('moderator_id', pg_temp.uid(5))),
                   pg_temp.edit(2, 'pub', 'edge', jsonb_build_object('rapporteur_id', pg_temp.uid(5))),
                   pg_temp.edit(3, 'pub', 'edge', jsonb_build_object('rapporteur_id', pg_temp.uid(5))),
                   pg_temp.edit(2, 'pub', 'edge', '{"title_en":"CY far"}')),
  '42501 clubs: user not available | 42501 clubs: user not available | ok | ok',
  'zablokowany prowadzący nie zaproponuje roli osobie, która go zablokowała; inny prowadzący i dalsze poprawki przechodzą');

-- ----------------------------------------------------------------------------
-- 7. Kto czyta
-- ----------------------------------------------------------------------------
SELECT set_config('cy.c_' || c, pg_temp.save(2, c, jsonb_build_object('title_pl', 'CY ' || c, 'status', 'active', 'moderator_id', pg_temp.uid(2))), true)
  FROM unnest(ARRAY['priv', 'sec', 'chat']) c;
CREATE FUNCTION pg_temp.seen(p_n integer) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(c || pg_temp.as_user(p_n, format('SELECT count(*)::text FROM public.club_cycles_list(%L)', current_setting('cy.' || c))), ' ' ORDER BY i)
    FROM unnest(ARRAY['pub', 'priv', 'sec', 'chat']) WITH ORDINALITY u(c, i)
$$;
SELECT is(
  (SELECT string_agg(COALESCE(n::text, 'gość') || ' ' || pg_temp.seen(n), E'\n' ORDER BY n NULLS FIRST) FROM unnest(ARRAY[NULL, 5, 7, 8, 11, 15]) n),
  concat_ws(E'\n', 'gość pub5 priv0 sec0 chat1', '5 pub5 priv1 sec1 chat1', '7 pub5 priv0 sec0 chat1',
                   '8 pub0 priv0 sec0 chat0', '11 pub0 priv0 sec0 chat1', '15 pub0 priv0 sec0 chat0'),
  'klub prywatny i tajny milczą spoza klubu, inny najemca i zbanowany nie widzą nic');
SELECT is(pg_temp.as_user(5, 'SELECT count(*)::text FROM public.club_cycles_list(NULL)'), '0', 'brak klubu to zero wierszy');
SELECT set_config('request.headers', '{"x-tenant-host":"club-cycles-b.example"}', true);
SELECT is(pg_temp.seen(NULL), 'pub0 priv0 sec0 chat0', 'gość na domenie najemcy B nie widzi cykli najemcy A');
SELECT set_config('request.headers', '{"x-tenant-host":"club-cycles-a.example"}', true);
SELECT is(
  (SELECT string_agg(n || ':' || pg_temp.as_user(n, format('SELECT bool_and(can_manage)::text FROM public.club_cycles_list(%L)', current_setting('cy.pub'))), ',' ORDER BY n)
     FROM unnest(ARRAY[1, 2, 3, 4, 5, 13, 14]) n),
  '1:true,2:true,3:true,4:false,5:false,13:false,14:false', 'can_manage odpowiada prawu zapisu');

-- ----------------------------------------------------------------------------
-- 8. Zdarzenia domenowe
-- ----------------------------------------------------------------------------
SELECT is(
  (SELECT string_agg(concat_ws('/', payload->>'op', COALESCE(payload->>'previous_status', '-'), payload->>'status', actor_id = pg_temp.uid(2),
                               (SELECT string_agg(k, '+' ORDER BY k) FROM jsonb_object_keys(payload) k)), ',')
     FROM public.domain_events WHERE aggregate_type = 'club_cycle' AND aggregate_id = current_setting('cy.c_priv')),
  'insert/-/active/t/club_id+op+previous_status+status', 'jedno zdarzenie na zapis, tylko identyfikator klubu i stan');
SELECT is(
  (SELECT count(*) FILTER (WHERE aggregate_id = current_setting('cy.c_sec')) || ':' ||
          count(*) FILTER (WHERE aggregate_id = current_setting('cy.c_chat')) || ':' ||
          count(*) FILTER (WHERE aggregate_id = current_setting('cy.c_chat') AND actor_id IS NOT NULL)
     FROM public.domain_events WHERE aggregate_type = 'club_cycle'),
  '0:1:0', 'klub tajny nie nadaje nic, a w trybie Chatham House zdarzenie nie ma aktora');
SELECT is(
  (SELECT string_agg(e.op || ':' || e.actor, ',' ORDER BY e.op, e.actor)
     FROM (SELECT payload->>'op' AS op,
                  CASE actor_id WHEN pg_temp.uid(1) THEN 'administrator' WHEN pg_temp.uid(2) THEN 'lider'
                                ELSE COALESCE(actor_id::text, 'nikt') END AS actor
             FROM public.domain_events WHERE aggregate_type = 'club_cycle' AND aggregate_id = current_setting('cy.near')) e),
  'insert:lider,update:administrator,update:nikt', 'zapis prowadzenia ma aktora, a zgoda osoby wskazanej nie');
SELECT is(
  (SELECT count(*)::int FROM public.domain_events
    WHERE aggregate_type = 'club_cycle' AND actor_id IN (pg_temp.uid(4), pg_temp.uid(9), pg_temp.uid(10))),
  0, 'żadne zdarzenie nie zdradza redakcji, kto przyjął albo odrzucił rolę');

-- ----------------------------------------------------------------------------
-- 9. Usuwanie
-- ----------------------------------------------------------------------------
CREATE FUNCTION pg_temp.del(p_n integer, p_cycle text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user(p_n, format('SELECT public.club_cycle_delete(%L::uuid)::text', p_cycle))
$$;
SELECT is(
  concat_ws(' | ', left(pg_temp.del(NULL, current_setting('cy.edge')), 5), pg_temp.del(5, current_setting('cy.edge')),
                   pg_temp.del(12, current_setting('cy.edge')), pg_temp.del(8, current_setting('cy.edge')),
                   pg_temp.del(2, gen_random_uuid()::text), pg_temp.del(2, NULL)),
  '42501 | 42501 clubs: not found | 42501 clubs: not found | 42501 clubs: not found | 42501 clubs: not found | 42501 clubs: not found',
  'usunąć może tylko prowadzenie klubu, a odmowa nie potwierdza istnienia cyklu');
SELECT is(
  concat_ws(' | ', pg_temp.del(2, current_setting('cy.next')), pg_temp.del(2, current_setting('cy.c_priv')), pg_temp.del(3, current_setting('cy.edge')),
                   pg_temp.del(3, current_setting('cy.edge'))),
  '22023 clubs: only a planned cycle can be deleted | 22023 clubs: only a planned cycle can be deleted | true | 42501 clubs: not found',
  'usunąć da się tylko cykl zaplanowany');
SELECT is(
  (SELECT string_agg(concat_ws('/', payload->>'previous_status', payload->>'status', actor_id = pg_temp.uid(3)), ',')
     FROM public.domain_events
    WHERE aggregate_type = 'club_cycle' AND aggregate_id = current_setting('cy.edge') AND payload->>'op' = 'delete'),
  'planned/planned/t', 'usunięcie nadaje zdarzenie');

-- ----------------------------------------------------------------------------
-- 10. Kaskady
-- ----------------------------------------------------------------------------
SELECT pg_temp.edit(2, 'pub', 'near', jsonb_build_object(
  'briefing_document_id', current_setting('cy.d_ok'), 'outcome_document_id', current_setting('cy.d_ok'),
  'thread_id', current_setting('cy.t_ok'), 'event_id', current_setting('cy.e_ok'), 'rapporteur_id', pg_temp.uid(4))) = 'ok';
SELECT lives_ok(
  format('DELETE FROM public.club_threads WHERE id = %L', current_setting('cy.t_ok')), 'wątek powiązany z cyklem można usunąć');
SELECT is(
  pg_temp.as_user(2, format('SELECT concat_ws('':'', public.club_document_delete(%L), public.club_event_delete(%L))',
                            current_setting('cy.d_ok'), current_setting('cy.e_ok'))),
  't:t', 'dokument i spotkanie powiązane z cyklem można usunąć');
SELECT lives_ok(format('DELETE FROM auth.users WHERE id = %L', pg_temp.uid(9)), 'konto osoby w roli można usunąć');
SELECT is(
  (SELECT concat_ws(',', num_nonnulls(briefing_document_id, outcome_document_id, thread_id, event_id, moderator_id, moderator_confirmed_at),
                    rapporteur_id = pg_temp.uid(4))
     FROM public.club_cycles WHERE id = current_setting('cy.near')::uuid),
  '0,t', 'cykl zostaje, a usunięte powiązania, osoba i jej zgoda są puste');

SELECT pg_temp.edit(2, 'pub', 'near', jsonb_build_object(
  'briefing_document_id', current_setting('cy.d_draft'), 'thread_id', current_setting('cy.t_closed'), 'event_id', current_setting('cy.e_tier'))) = 'ok';
SELECT lives_ok(
  format('DELETE FROM public.clubs WHERE id = %L', current_setting('cy.pub')),
  'klub z cyklem powiązanym z wątkiem, dokumentem i spotkaniem można usunąć');
SELECT is(
  (SELECT count(*) FILTER (WHERE club_id = current_setting('cy.pub')::uuid) || ':' || count(*) FILTER (WHERE id = current_setting('cy.foreign')::uuid)
     FROM public.club_cycles),
  '0:1', 'razem z klubem znikają jego cykle i tylko one');

SELECT * FROM finish();
ROLLBACK;
