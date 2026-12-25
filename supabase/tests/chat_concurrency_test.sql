-- ============================================================================
-- pgTAP: czat w dwóch sesjach naraz (20261224230100, 20261224230300).
--
-- Jedna sesja nie zobaczy zakleszczenia ani wyścigu o limit, więc tu działają
-- prawdziwe połączenia (dblink), jak w metering_concurrency_test.sql:
--   * trzecia sesja trzyma blokadę, dwie badane ustawiają się za nią w kolejce,
--     a po jej zwolnieniu MUSZĄ przejść obie;
--   * przy odwrotnej kolejności blokad (uczestnik przed rozmową) Postgres
--     odrzuca jedną z nich - bywało nią wysłanie wiadomości w chwili, gdy druga
--     strona właśnie czytała rozmowę.
--
-- Scenografia jest ZATWIERDZANA osobnym połączeniem na własnym najemcy
-- `ca7c0000-…-aa` i sprzątana na początku i na końcu, także po błędzie. Bez
-- rozszerzenia, drogi połączenia albo prawa do założenia kont plik zgłasza SKIP
-- z powodem. Kolejności blokad pilnuje wtedy chatPolicyContract.test.ts.
--
-- Osoby: 1 nadawca, 2 czytający, 3-5 wspólni dla dwóch kręgów, 6 drugi nadawca.
-- ============================================================================
BEGIN;
SELECT plan(11);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'dblink') THEN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
      CREATE EXTENSION dblink WITH SCHEMA extensions;
    ELSE
      CREATE EXTENSION dblink;
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'dblink niedostepny: %', SQLERRM;
END $$;
DO $$
BEGIN
  PERFORM set_config('search_path',
    current_setting('search_path') || ', ' || quote_ident(n.nspname), true)
    FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
   WHERE e.extname = 'dblink';
END $$;

CREATE FUNCTION pg_temp.u(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('ca7c0000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
CREATE FUNCTION pg_temp.c(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('ca7c0000-0000-0000-0000-0000000000c' || p_n)::uuid
$$;

-- Gniazdo unix jako bieżąca rola (lokalnie), potem hasło lokalnej bazy Supabase (CI).
CREATE FUNCTION pg_temp.connect(p_name text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  v_conn text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'dblink') THEN RETURN false; END IF;
  FOREACH v_conn IN ARRAY ARRAY[
    format('host=%s port=%s dbname=%s user=%s',
           split_part(current_setting('unix_socket_directories'), ',', 1),
           current_setting('port'), current_database(), current_user),
    format('host=%s port=%s dbname=%s user=postgres password=postgres',
           COALESCE(host(inet_server_addr()), '127.0.0.1'),
           COALESCE(inet_server_port()::text, current_setting('port')), current_database()),
    format('host=127.0.0.1 port=%s dbname=%s user=postgres password=postgres',
           current_setting('port'), current_database())]
  LOOP
    BEGIN
      PERFORM dblink_connect(p_name, v_conn);
      RETURN true;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'dblink: %', SQLERRM;
    END;
  END LOOP;
  RETURN false;
END $$;

CREATE FUNCTION pg_temp.cleanup() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM dblink_exec('seed', $sql$
    DELETE FROM public.conversations WHERE tenant_id = 'ca7c0000-0000-0000-0000-0000000000aa';
    DELETE FROM auth.users WHERE id::text LIKE 'ca7c0000-0000-0000-0000-00000000000_';
    DELETE FROM public.tenants WHERE id = 'ca7c0000-0000-0000-0000-0000000000aa';
  $sql$);
END $$;

-- Konta powstają bez wyzwalaczy rejestracji: przypisałyby je domyślnemu najemcy.
CREATE FUNCTION pg_temp.seed() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM dblink_exec('seed', $sql$
    INSERT INTO public.tenants (id, name, slug) VALUES
      ('ca7c0000-0000-0000-0000-0000000000aa', 'Czat równolegle', 'czat-rownolegle');
    SET session_replication_role = replica;
    INSERT INTO auth.users (id, email)
    SELECT ('ca7c0000-0000-0000-0000-00000000000' || n)::uuid, 'rownolegle-' || n || '@test.local'
      FROM generate_series(1, 6) n;
    INSERT INTO public.profiles (id, tenant_id, display_name, slug)
    SELECT ('ca7c0000-0000-0000-0000-00000000000' || n)::uuid, 'ca7c0000-0000-0000-0000-0000000000aa', 'Osoba ' || n, 'rownolegle-' || n
      FROM generate_series(1, 6) n;
    SET session_replication_role = origin;
    INSERT INTO public.conversations (id, tenant_id, kind, title, direct_key) VALUES
      ('ca7c0000-0000-0000-0000-0000000000c1', 'ca7c0000-0000-0000-0000-0000000000aa', 'direct', NULL, 'rownolegle-1'),
      ('ca7c0000-0000-0000-0000-0000000000c2', 'ca7c0000-0000-0000-0000-0000000000aa', 'group', 'Wychodzenie', NULL),
      ('ca7c0000-0000-0000-0000-0000000000c3', 'ca7c0000-0000-0000-0000-0000000000aa', 'group', 'Pierwszy', NULL),
      ('ca7c0000-0000-0000-0000-0000000000c4', 'ca7c0000-0000-0000-0000-0000000000aa', 'group', 'Drugi', NULL),
      ('ca7c0000-0000-0000-0000-0000000000c5', 'ca7c0000-0000-0000-0000-0000000000aa', 'direct', NULL, 'rownolegle-5');
    INSERT INTO public.conversation_participants (conversation_id, user_id, tenant_id, role, created_at)
    SELECT ('ca7c0000-0000-0000-0000-0000000000c' || v.c)::uuid, ('ca7c0000-0000-0000-0000-00000000000' || v.n)::uuid,
           'ca7c0000-0000-0000-0000-0000000000aa', v.role, now() + v.i * interval '1 second'
      FROM (VALUES (1, 1, 1, 'member'), (2, 1, 2, 'member'),
                   (3, 2, 1, 'owner'), (4, 2, 2, 'member'), (5, 2, 3, 'member'), (6, 2, 4, 'member'),
                   -- Ci sami ludzie w odwrotnej kolejności dołączenia.
                   (7, 3, 1, 'owner'), (8, 3, 3, 'member'), (9, 3, 4, 'member'), (10, 3, 5, 'member'),
                   (11, 4, 6, 'owner'), (12, 4, 5, 'member'), (13, 4, 4, 'member'), (14, 4, 3, 'member'),
                   (15, 5, 2, 'member'), (16, 5, 6, 'member')) v(i, c, n, role)
     ORDER BY v.i;
    DO $do$ BEGIN
      PERFORM public.recompute_user_pending_counters(('ca7c0000-0000-0000-0000-00000000000' || n)::uuid)
         FROM generate_series(1, 6) n;
    END $do$;
  $sql$);
END $$;

-- Połączenie badane działa jak klient: rola `authenticated` i tożsamość z JWT.
CREATE FUNCTION pg_temp.login(p_conn text, p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT dblink_exec(p_conn, format('RESET ROLE; SET lock_timeout = ''15s''; SET request.jwt.claims = %L; SET ROLE authenticated',
    json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text))
$$;
CREATE FUNCTION pg_temp.waits(p_conn_pid integer) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  FOR i IN 1..200 LOOP
    PERFORM pg_stat_clear_snapshot();
    IF EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid = p_conn_pid AND wait_event_type = 'Lock') THEN RETURN true; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  RETURN false;
END $$;
CREATE FUNCTION pg_temp.pid(p_conn text) RETURNS integer LANGUAGE sql AS $$
  SELECT t.pid FROM dblink(p_conn, 'SELECT pg_backend_pid()') AS t(pid integer)
$$;
CREATE FUNCTION pg_temp.outcome(p_conn text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_error text;
BEGIN
  PERFORM * FROM dblink_get_result(p_conn, false) AS t(r text);
  v_error := dblink_error_message(p_conn);
  PERFORM * FROM dblink_get_result(p_conn, false) AS t(r text);
  RETURN CASE WHEN v_error = 'OK' THEN 'ok'
              ELSE substring(v_error FROM '(deadlock detected|chat: [a-z ]+)') END;
END $$;

-- Trzecia sesja trzyma p_lock, `a` i `b` stają w kolejce, potem blokada znika.
CREATE FUNCTION pg_temp.together(p_lock text, p_a integer, p_sql_a text, p_b integer, p_sql_b text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_a integer := pg_temp.pid('a');
  v_b integer := pg_temp.pid('b');
  v_queued boolean;
BEGIN
  PERFORM pg_temp.login('a', p_a);
  PERFORM pg_temp.login('b', p_b);
  PERFORM dblink_exec('seed', 'BEGIN');
  PERFORM * FROM dblink('seed', p_lock) AS t(r text);
  PERFORM dblink_send_query('a', p_sql_a);
  v_queued := pg_temp.waits(v_a);
  PERFORM dblink_send_query('b', p_sql_b);
  v_queued := pg_temp.waits(v_b) AND v_queued;
  PERFORM dblink_exec('seed', 'COMMIT');
  RETURN CASE WHEN v_queued THEN '' ELSE 'bez kolejki: ' END || pg_temp.outcome('a') || ' | ' || pg_temp.outcome('b');
END $$;
CREATE FUNCTION pg_temp.send_sql(p_n integer, p_conv integer, p_body text) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO public.messages (conversation_id, sender_id, kind, body) VALUES (%L, %L, ''text'', %L) RETURNING id::text',
                pg_temp.c(p_conv), pg_temp.u(p_n), p_body)
$$;
-- NO KEY: wysłanie ma stanąć na zmianie rozmowy, nie wcześniej na kluczu obcym.
CREATE FUNCTION pg_temp.lock_sql(p_conv integer) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT id::text FROM public.conversations WHERE id = %L FOR NO KEY UPDATE', pg_temp.c(p_conv))
$$;

CREATE FUNCTION pg_temp.scenarios() RETURNS SETOF text LANGUAGE plpgsql AS $$
BEGIN
  IF NOT pg_temp.connect('seed') THEN
    RETURN NEXT skip('dblink niedostepny - dowod wspolbieznosci pominiety', 11);
    RETURN;
  END IF;
  BEGIN
    PERFORM pg_temp.cleanup();
    PERFORM pg_temp.seed();
  EXCEPTION WHEN insufficient_privilege THEN
    PERFORM dblink_disconnect('seed');
    RETURN NEXT skip('brak prawa do zalozenia kont testowych - dowod wspolbieznosci pominiety', 11);
    RETURN;
  END;
  PERFORM pg_temp.connect('a');
  PERFORM pg_temp.connect('b');

  BEGIN
    PERFORM dblink_exec('seed', format('INSERT INTO public.messages (conversation_id, sender_id, tenant_id, kind, body) VALUES (%L, %L, %L, ''text'', ''Pierwsza'')',
      pg_temp.c(1), pg_temp.u(1), 'ca7c0000-0000-0000-0000-0000000000aa'));

    RETURN NEXT is(pg_temp.together(pg_temp.lock_sql(1),
        1, pg_temp.send_sql(1, 1, 'W chwili czytania'),
        2, format('SELECT public.mark_conversation_read(%L)::text', pg_temp.c(1))),
      'ok | ok', 'wiadomość wysłana w chwili, gdy druga strona czyta rozmowę, dochodzi, a odczytanie się zapisuje');
    -- Która sesja była pierwsza, zależy od Postgresa: nowa wiadomość jest więc
    -- przeczytana albo nie, ale poprzednia jest przeczytana zawsze.
    RETURN NEXT cmp_ok((SELECT cp.unread_count FROM public.conversation_participants cp
                         WHERE cp.conversation_id = pg_temp.c(1) AND cp.user_id = pg_temp.u(2)), '<', 2,
      'starsza wiadomość jest przeczytana');

    RETURN NEXT is(pg_temp.together(pg_temp.lock_sql(1),
        1, pg_temp.send_sql(1, 1, 'W chwili dostarczenia'),
        2, 'SELECT public.mark_conversations_delivered()::text'),
      'ok | ok', 'potwierdzenie dostarczenia nie przeszkadza nowej wiadomości');

    RETURN NEXT is(pg_temp.together(pg_temp.lock_sql(1),
        1, pg_temp.send_sql(1, 1, 'W chwili czyszczenia'),
        2, format('SELECT public.chat_clear_history(%L)::text', pg_temp.c(1))),
      'ok | ok', 'wyczyszczenie historii u siebie nie przeszkadza nowej wiadomości');

    RETURN NEXT is(pg_temp.together(pg_temp.lock_sql(2),
        1, pg_temp.send_sql(1, 2, 'W chwili wyjścia'),
        2, format('SELECT public.leave_group_conversation(%L)::text', pg_temp.c(2))),
      'ok | ok', 'z kręgu można wyjść w chwili, gdy ktoś w nim pisze');

    RETURN NEXT is(pg_temp.together(pg_temp.lock_sql(2),
        1, format('SELECT public.leave_group_conversation(%L)::text', pg_temp.c(2)),
        3, format('SELECT public.leave_group_conversation(%L)::text', pg_temp.c(2))),
      'ok | ok', 'dwie osoby, w tym właściciel, wychodzą z kręgu naraz');
    RETURN NEXT is((SELECT string_agg(right(cp.user_id::text, 1) || ' ' || cp.role, ',')
                      FROM public.conversation_participants cp WHERE cp.conversation_id = pg_temp.c(2)), '4 owner',
      'krąg przechodzi na osobę, która została');

    RETURN NEXT is(pg_temp.together(
        format('SELECT user_id::text FROM public.user_pending_counters WHERE user_id = %L AND counter_key = ''chat_unread'' FOR UPDATE', pg_temp.u(4)),
        1, pg_temp.send_sql(1, 3, 'Do pierwszego kręgu'),
        6, pg_temp.send_sql(6, 4, 'Do drugiego kręgu')),
      'ok | ok', 'wiadomości w dwóch kręgach o wspólnych osobach dochodzą obie');
    RETURN NEXT is((SELECT string_agg(right(k.user_id::text, 1) || ':' || (k.value - x.unread), ' ' ORDER BY k.user_id)
                      FROM public.user_pending_counters k
                      CROSS JOIN LATERAL (SELECT sum(cp.unread_count) AS unread
                                            FROM public.conversation_participants cp WHERE cp.user_id = k.user_id) x
                     WHERE k.counter_key = 'chat_unread' AND k.user_id IN (pg_temp.u(3), pg_temp.u(4), pg_temp.u(5))),
      '3:0 4:0 5:0', 'i licznik na ikonie zgadza się z liczbą nieprzeczytanych u każdej z nich');

    -- Limit 30 na minutę: dwie ostatnie próby naraz, wolne jest jedno miejsce.
    PERFORM dblink_exec('seed', format('INSERT INTO public.messages (conversation_id, sender_id, tenant_id, kind, body)
      SELECT %L, %L, %L, ''text'', ''Seria '' || n FROM generate_series(1, 28) n',
      pg_temp.c(5), pg_temp.u(6), 'ca7c0000-0000-0000-0000-0000000000aa'));
    PERFORM pg_temp.login('a', 6);
    PERFORM pg_temp.login('b', 6);
    PERFORM dblink_exec('a', 'BEGIN');
    PERFORM * FROM dblink('a', pg_temp.send_sql(6, 5, 'Trzydziesta')) AS t(r text);
    PERFORM dblink_send_query('b', pg_temp.send_sql(6, 5, 'Trzydziesta pierwsza'));
    PERFORM pg_sleep(0.5);
    PERFORM dblink_exec('a', 'COMMIT');
    RETURN NEXT is(pg_temp.outcome('b'), 'chat: rate limited', 'równoległe wysłanie nie omija limitu na minutę');
    RETURN NEXT is((SELECT count(*)::integer FROM public.messages m WHERE m.sender_id = pg_temp.u(6)), 30,
      'w bazie jest dokładnie tyle wiadomości, ile pozwala limit');
  EXCEPTION WHEN OTHERS THEN
    PERFORM dblink_disconnect(c) FROM unnest(dblink_get_connections()) AS c WHERE c <> 'seed';
    PERFORM dblink_exec('seed', 'ROLLBACK', false);
    PERFORM pg_temp.cleanup();
    PERFORM dblink_disconnect('seed');
    RAISE;
  END;

  PERFORM dblink_disconnect('a');
  PERFORM dblink_disconnect('b');
  PERFORM pg_temp.cleanup();
  PERFORM dblink_disconnect('seed');
END $$;

SELECT * FROM pg_temp.scenarios();
SELECT * FROM finish();
ROLLBACK;
