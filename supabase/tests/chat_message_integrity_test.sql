-- ============================================================================
-- pgTAP: wiadomość jest tym, co wysłano (20261223230300_chat_message_integrity).
--
-- Co przybija:
--   * klient nie ustawi czasu, znaczników ani cudzego nadawcy, a limit na
--     minutę liczy serwer;
--   * redakcja i administracja nie czytają, nie zmieniają i nie kasują
--     prywatnych rozmów;
--   * poprawka i cofnięcie obejmują też podgląd, powiadomienia i indeks słów;
--   * przeczytanie rozmowy czyta jej powiadomienia, a kto wyłączył
--     potwierdzenia, nie wysyła żadnego sygnału;
--   * po zniknięciu wiadomości licznik nieprzeczytanych się zgadza;
--   * blokada w rozmowie dwóch osób zamyka każdą drogę do drugiej strony,
--     a w kręgu nie ucisza pozostałych.
--
-- Osoby: 1 Ala, 2 Bartek, 3 Celina, 4 obcy, 5 administrator, 6 redaktorka,
-- 7 superadministrator, 8 inny najemca, 9 Dorota (z blokadą do Ali w kręgu).
-- Rozmowy: …c1 Ala-Bartek, …c2 krąg Ala, Bartek, Celina, Dorota, …c3 Bartek-Celina.
-- ============================================================================
BEGIN;
SELECT plan(72);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain) VALUES
  ('cc000000-0000-0000-0000-0000000000a0', 'Treść A', 'tresc-a', 'tresc-a.example'),
  ('cc000000-0000-0000-0000-0000000000b0', 'Treść B', 'tresc-b', 'tresc-b.example');
CREATE FUNCTION pg_temp.u(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('cc000000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
CREATE FUNCTION pg_temp.c(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('cc000000-0000-0000-0000-0000000000c' || p_n)::uuid
$$;
CREATE FUNCTION pg_temp.m(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('cc000000-0000-0000-0000-0000000001' || lpad(p_n::text, 2, '0'))::uuid
$$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'tresc-' || n || '@test.local' FROM generate_series(1, 9) n;
INSERT INTO public.profiles (id, tenant_id, display_name, slug)
SELECT pg_temp.u(n), CASE WHEN n = 8 THEN 'cc000000-0000-0000-0000-0000000000b0'::uuid ELSE 'cc000000-0000-0000-0000-0000000000a0' END,
       (ARRAY['Ala', 'Bartek', 'Celina', 'Obcy', 'Admin', 'Redaktorka', 'Super', 'Najemca B', 'Dorota'])[n], 'tresc-' || n
  FROM generate_series(1, 9) n;
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  (pg_temp.u(5), 'admin', 'cc000000-0000-0000-0000-0000000000a0'),
  (pg_temp.u(6), 'editor', 'cc000000-0000-0000-0000-0000000000a0'),
  (pg_temp.u(7), 'super_admin', 'cc000000-0000-0000-0000-0000000000a0');
INSERT INTO public.conversations (id, tenant_id, kind, title, direct_key) VALUES
  (pg_temp.c(1), 'cc000000-0000-0000-0000-0000000000a0', 'direct', NULL, 'tresc-1'),
  (pg_temp.c(2), 'cc000000-0000-0000-0000-0000000000a0', 'group', 'Krąg treści', NULL),
  (pg_temp.c(3), 'cc000000-0000-0000-0000-0000000000a0', 'direct', NULL, 'tresc-3');
INSERT INTO public.conversation_participants (conversation_id, user_id, tenant_id, role)
SELECT pg_temp.c(c), pg_temp.u(n), 'cc000000-0000-0000-0000-0000000000a0', CASE WHEN c = 2 AND n = 1 THEN 'owner' ELSE 'member' END
  FROM (VALUES (1, 1), (1, 2), (2, 1), (2, 2), (2, 3), (2, 9), (3, 2), (3, 3)) v(c, n);
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id)
VALUES (pg_temp.u(9), pg_temp.u(1), 'cc000000-0000-0000-0000-0000000000a0');

CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text END, true)
$$;
-- Dowolne polecenie klienta: liczba wierszy albo komunikat odmowy.
CREATE FUNCTION pg_temp.run(p_n integer, p_sql text) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE v integer;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  EXECUTE p_sql;
  GET DIAGNOSTICS v = ROW_COUNT;
  RETURN v::text;
EXCEPTION WHEN insufficient_privilege THEN RETURN 'odmowa';
  WHEN OTHERS THEN RETURN replace(SQLERRM, 'chat: ', '');
END $$;
CREATE FUNCTION pg_temp.send(p_n integer, p_conv integer, p_msg integer, p_body text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.run(p_n, format('INSERT INTO public.messages (id, conversation_id, sender_id, kind, body) VALUES (%L, %L, %L, ''text'', %L)',
                                 pg_temp.m(p_msg), pg_temp.c(p_conv), pg_temp.u(p_n), p_body))
$$;
CREATE FUNCTION pg_temp.note(p_user integer, p_like text) RETURNS integer LANGUAGE sql AS $$
  SELECT count(*)::integer FROM public.notifications n WHERE n.user_id = pg_temp.u(p_user) AND to_jsonb(n)::text ILIKE '%' || p_like || '%'
$$;

-- ----------------------------------------------------------------------------
-- 1. Wstawianie
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.run(1, format('INSERT INTO public.messages (conversation_id, sender_id, kind, body, %I) VALUES (%L, %L, ''text'', ''x'', %s)',
            col, pg_temp.c(1), pg_temp.u(1), val)), 'odmowa', 'klient nie ustawia kolumny ' || col)
  FROM (VALUES ('created_at', 'now() + interval ''1 year'''), ('edited_at', 'now()'), ('deleted_at', 'now()'), ('expires_at', 'now()'),
               ('attachment_expires_at', 'NULL'), ('attachment_purged_at', 'now()'), ('search_vector', '''x''')) t(col, val);
SELECT is(pg_temp.run(1, format('INSERT INTO public.messages (conversation_id, sender_id, kind, body) VALUES (%L, %L, ''text'', ''x'')', pg_temp.c(1), pg_temp.u(2))),
  'odmowa', 'nie wyśle wiadomości jako ktoś inny');
SELECT is(concat_ws(' ', pg_temp.send(4, 1, 90, 'x'), pg_temp.send(5, 1, 90, 'x'), pg_temp.send(7, 1, 90, 'x'), pg_temp.send(8, 1, 90, 'x')),
  'odmowa odmowa odmowa odmowa', 'do rozmowy nie pisze nikt spoza niej, także administrator');
SELECT is(pg_temp.run(1, format('INSERT INTO public.messages (id, conversation_id, tenant_id, sender_id, kind, body) VALUES (%L, %L, ''cc000000-0000-0000-0000-0000000000b0'', %L, ''text'', ''podany najemca'')',
            pg_temp.m(1), pg_temp.c(1), pg_temp.u(1))), '1', 'podany najemca jest pomijany');
SELECT is((SELECT tenant_id::text || (created_at = now()) FROM public.messages WHERE id = pg_temp.m(1)), 'cc000000-0000-0000-0000-0000000000a0true',
  'liczy się najemca rozmowy i czas serwera');
SELECT matches(pg_temp.send(1, 1, 1, 'ponowna wysyłka'), 'messages_pkey', 'ponowienie z tym samym identyfikatorem nie dubluje wiadomości');
SELECT is(concat_ws(' | ', pg_temp.send(1, 1, 91, ''), pg_temp.send(1, 1, 91, '   '), pg_temp.send(1, 1, 91, NULL), pg_temp.send(1, 1, 91, repeat('x ', 4001))) ~ '^(.*messages_content_check.*\| ){3}.*messages_content_check.*$',
  true, 'pusta i zbyt długa treść odpada');
SELECT is(pg_temp.send(1, 1, 2, repeat('ż ', 4000)), '1', 'osiem tysięcy znaków się mieści');
SELECT is((SELECT char_length(last_message_preview) FROM public.conversations WHERE id = pg_temp.c(1)), 140, 'podgląd jest skrócony');
SELECT pg_temp.send(2, 3, 3, 'Bartek do Celiny');
SELECT is(pg_temp.run(1, format('INSERT INTO public.messages (id, conversation_id, sender_id, kind, body, reply_to_id) VALUES (%L, %L, %L, ''text'', ''odpowiedź'', %L)',
            pg_temp.m(4), pg_temp.c(1), pg_temp.u(1), pg_temp.m(3))), '1', 'odpowiedź na wiadomość z innej rozmowy');
SELECT is((SELECT reply_to_id FROM public.messages WHERE id = pg_temp.m(4)), NULL, 'nie zostawia do niej odnośnika');

-- Limit trzydziestu na minutę: licznik nadawcy, wspólny dla wszystkich jego rozmów.
UPDATE public.messages SET created_at = now() - interval '2 minutes' WHERE tenant_id = 'cc000000-0000-0000-0000-0000000000a0';
SELECT is((SELECT string_agg(DISTINCT pg_temp.send(3, CASE WHEN i % 2 = 0 THEN 2 ELSE 3 END, 20 + i, 'seria ' || i), ',') FROM generate_series(1, 30) i), '1', 'trzydzieści wiadomości');
SELECT is(pg_temp.send(3, 2, 60, 'trzydziesta pierwsza'), 'rate limited', 'trzydziesta pierwsza w tej samej minucie odpada');
SELECT is(pg_temp.send(2, 2, 61, 'inna osoba'), '1', 'limit jednej osoby nie dotyka drugiej');
DELETE FROM public.messages WHERE tenant_id = 'cc000000-0000-0000-0000-0000000000a0';
DELETE FROM public.notifications WHERE tenant_id = 'cc000000-0000-0000-0000-0000000000a0';
UPDATE public.conversation_participants SET unread_count = 0 WHERE tenant_id = 'cc000000-0000-0000-0000-0000000000a0';

-- ----------------------------------------------------------------------------
-- 2. Redakcja i administracja
-- ----------------------------------------------------------------------------
SELECT pg_temp.send(1, 1, 5, 'poufny plan ministerstwa');
SELECT pg_temp.run(2, format('INSERT INTO public.message_reactions (message_id, user_id, emoji) VALUES (%L, %L, ''👍'')', pg_temp.m(5), pg_temp.u(2)));
SELECT is((SELECT string_agg(concat_ws(':', n, pg_temp.run(n, 'SELECT 1 FROM public.messages'), pg_temp.run(n, 'SELECT 1 FROM public.conversations'),
             pg_temp.run(n, 'SELECT 1 FROM public.conversation_participants'), pg_temp.run(n, 'SELECT 1 FROM public.message_reactions')), ' ' ORDER BY n)
             FROM unnest(ARRAY[4, 5, 6, 7, 8]) n),
  '4:0:0:0:0 5:0:0:0:0 6:0:0:0:0 7:0:0:0:0 8:0:0:0:0', 'obcy, administrator, redaktorka, superadministrator i inny najemca nie widzą rozmowy');
SELECT is((SELECT string_agg(concat_ws(':', n, pg_temp.run(n, format('UPDATE public.messages SET body = ''podmiana'' WHERE id = %L', pg_temp.m(5))),
             pg_temp.run(n, format('UPDATE public.messages SET deleted_at = now() WHERE id = %L', pg_temp.m(5))),
             pg_temp.run(n, format('DELETE FROM public.messages WHERE id = %L', pg_temp.m(5))),
             pg_temp.run(n, format('DELETE FROM public.conversations WHERE id = %L', pg_temp.c(1)))), ' ' ORDER BY n)
             FROM unnest(ARRAY[2, 5, 6, 7]) n),
  '2:0:0:odmowa:odmowa 5:0:0:odmowa:odmowa 6:0:0:odmowa:odmowa 7:0:0:odmowa:odmowa', 'ani jej nie zmienią, ani nie skasują; rozmówca też nie');
SELECT is((SELECT body FROM public.messages WHERE id = pg_temp.m(5)), 'poufny plan ministerstwa', 'treść zostaje taka, jaką wysłano');
SELECT is((SELECT string_agg(pg_temp.run(1, format('UPDATE public.messages SET %s WHERE id = %L', what, pg_temp.m(5))), ' ')
             FROM unnest(ARRAY['created_at = now()', 'edited_at = NULL', 'sender_id = sender_id', 'conversation_id = conversation_id', 'kind = kind',
                               'expires_at = NULL', 'reply_to_id = NULL', 'forwarded = true']) what),
  'odmowa odmowa odmowa odmowa odmowa odmowa odmowa odmowa', 'nadawca zmienia wyłącznie treść i cofnięcie');
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT 1 FROM public.messages$$, '42501', NULL, 'gość nie ma dostępu do wiadomości');
SELECT throws_ok($$SELECT public.mark_conversation_read('cc000000-0000-0000-0000-0000000000c1')$$, '42501', NULL, 'ani do ich stanu');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 3. Poprawka i cofnięcie
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.run(1, format('UPDATE public.messages SET body = ''jawny plan spotkania'' WHERE id = %L', pg_temp.m(5))), '1', 'poprawka w ciągu pięciu minut');
SELECT is((SELECT concat_ws('|', m.body, m.edited_at IS NOT NULL, c.last_message_preview, m.search_vector::text ILIKE '%ministerst%')
             FROM public.messages m JOIN public.conversations c ON c.id = m.conversation_id WHERE m.id = pg_temp.m(5)),
  'jawny plan spotkania|t|jawny plan spotkania|f', 'nowa treść jest w wiadomości, podglądzie i wyszukiwaniu');
SELECT is(pg_temp.note(2, 'poufny') || '/' || pg_temp.note(2, 'jawny plan'), '0/1', 'i w powiadomieniu odbiorcy');
UPDATE public.messages SET created_at = now() - interval '6 minutes' WHERE id = pg_temp.m(5);
SELECT is(pg_temp.run(1, format('UPDATE public.messages SET body = ''za późno'' WHERE id = %L', pg_temp.m(5))), 'edit denied', 'po pięciu minutach poprawek już nie ma');
UPDATE public.messages SET created_at = now() WHERE id = pg_temp.m(5);

SELECT pg_temp.send(1, 2, 6, 'sekret kręgu dla @tresc-3');
SELECT is(concat_ws('/', pg_temp.note(2, 'sekret kręgu'), pg_temp.note(3, pg_temp.m(6)::text), pg_temp.note(9, pg_temp.c(2)::text)), '1/1/0',
  'krąg: zwykłe powiadomienie, wzmianka, a osoba z blokadą nie dostaje nic');
SELECT pg_temp.send(2, 2, 7, 'inna wiadomość kręgu');
UPDATE public.messages SET created_at = created_at + interval '1 second' WHERE id = pg_temp.m(7);
UPDATE public.notifications SET created_at = created_at + interval '1 second' WHERE meta ->> 'message_id' = pg_temp.m(7)::text;
SELECT is(pg_temp.run(1, format('UPDATE public.messages SET deleted_at = ''2001-01-01'' WHERE id = %L', pg_temp.m(6))), '1', 'cofnięcie wysłania');
SELECT is((SELECT concat_ws('|', COALESCE(body, '-'), deleted_at = now(), length(search_vector::text)) FROM public.messages WHERE id = pg_temp.m(6)), '-|t|0',
  'treść i indeks słów są puste, a czas cofnięcia ustawia serwer');
SELECT is(concat_ws('/', pg_temp.note(2, 'sekret kręgu'), pg_temp.note(3, pg_temp.m(6)::text), pg_temp.note(3, 'inna wiadomość')), '0/0/1',
  'znika powiadomienie i wzmianka, powiadomienia o innych wiadomościach zostają');
SELECT is((SELECT last_message_preview FROM public.conversations WHERE id = pg_temp.c(2)), 'inna wiadomość kręgu', 'cofnięcie starszej wiadomości nie rusza podglądu');
SELECT is(pg_temp.run(1, format('UPDATE public.messages SET deleted_at = NULL, body = ''wskrzeszona'' WHERE id = %L', pg_temp.m(6))), 'edit denied', 'cofniętej nie da się przywrócić');
SELECT pg_temp.run(1, format('UPDATE public.messages SET deleted_at = now() WHERE id = %L', pg_temp.m(5)));
SELECT is((SELECT last_message_kind || COALESCE(last_message_preview, '-') FROM public.conversations WHERE id = pg_temp.c(1)), 'deleted-', 'cofnięcie ostatniej czyści podgląd');

-- ----------------------------------------------------------------------------
-- 4. Przeczytane
-- ----------------------------------------------------------------------------
DELETE FROM public.notifications WHERE tenant_id = 'cc000000-0000-0000-0000-0000000000a0';
SELECT pg_temp.send(1, 2, 8, 'pierwsza');
SELECT pg_temp.send(1, 2, 9, 'druga dla @tresc-3');
SELECT pg_temp.send(2, 3, 10, 'z innej rozmowy');
SELECT is((SELECT unread_count FROM public.conversation_participants WHERE conversation_id = pg_temp.c(2) AND user_id = pg_temp.u(3)) >= 2, true, 'licznik nieprzeczytanych rośnie');
ALTER TABLE public.conversations DISABLE TRIGGER conversations_set_updated_at;
UPDATE public.conversations SET updated_at = now() - interval '1 hour' WHERE tenant_id = 'cc000000-0000-0000-0000-0000000000a0';
CREATE FUNCTION pg_temp.signalled(p_conv integer) RETURNS boolean LANGUAGE sql AS $$
  SELECT updated_at = now() FROM public.conversations WHERE id = pg_temp.c(p_conv)
$$;
SELECT is(pg_temp.run(4, format('SELECT public.mark_conversation_read(%L)', pg_temp.c(2))) || pg_temp.signalled(2), '1false', 'obca osoba nie wysyła sygnału przeczytania');
SELECT is((SELECT count(*)::integer FROM public.conversation_participants WHERE conversation_id = pg_temp.c(2) AND unread_count > 0), 3, 'i nie rusza liczników');
SELECT pg_temp.run(3, format('SELECT public.mark_conversation_read(%L)', pg_temp.c(2)));
SELECT is((SELECT unread_count || '|' || (last_read_at = now()) FROM public.conversation_participants WHERE conversation_id = pg_temp.c(2) AND user_id = pg_temp.u(3)), '0|true', 'przeczytanie zeruje licznik');
CREATE FUNCTION pg_temp.unread(p_n integer) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(right(split_part(href, '&', 1), 2) || CASE WHEN href LIKE '%&m=%' THEN '@' ELSE '' END, ' ' ORDER BY href)
    FROM public.notifications WHERE user_id = pg_temp.u(p_n) AND read_at IS NULL
$$;
SELECT is(pg_temp.unread(3) || ' / ' || pg_temp.unread(2), 'c3 / c2 c2', 'i czyta powiadomienia tej rozmowy, razem ze wzmianką; inne rozmowy i osoby bez zmian');
SELECT is(pg_temp.signalled(2), true, 'uczestnicy dostają sygnał');
UPDATE public.conversations SET updated_at = now() - interval '1 hour' WHERE id = pg_temp.c(2);
SELECT pg_temp.run(3, format('SELECT public.mark_conversation_read(%L)', pg_temp.c(2)));
SELECT is(pg_temp.signalled(2), false, 'ponowne otwarcie bez nowych wiadomości nie wysyła nic');
INSERT INTO public.notification_preferences (user_id, tenant_id, read_receipts_enabled)
VALUES (pg_temp.u(2), 'cc000000-0000-0000-0000-0000000000a0', false);
SELECT pg_temp.run(2, format('SELECT public.mark_conversation_read(%L)', pg_temp.c(2)));
SELECT pg_temp.run(2, 'SELECT public.mark_conversations_delivered()');
SELECT is(pg_temp.signalled(2), false, 'kto wyłączył potwierdzenia, czyta bez śladu');
SELECT is((SELECT unread_count FROM public.conversation_participants WHERE conversation_id = pg_temp.c(2) AND user_id = pg_temp.u(2)), 0, 'ale swój licznik zeruje');
SELECT pg_temp.run(3, 'SELECT public.mark_conversations_delivered()');
SELECT is(pg_temp.signalled(3), true, 'dostarczenie wysyła sygnał tylko do rozmowy z cudzą wiadomością');
ALTER TABLE public.conversations ENABLE TRIGGER conversations_set_updated_at;

-- ----------------------------------------------------------------------------
-- 5. Znikające wiadomości
-- ----------------------------------------------------------------------------
DELETE FROM public.messages WHERE tenant_id = 'cc000000-0000-0000-0000-0000000000a0';
DELETE FROM public.notifications WHERE tenant_id = 'cc000000-0000-0000-0000-0000000000a0';
UPDATE public.conversation_participants SET unread_count = 0, last_read_at = now() - interval '1 day', cleared_before = NULL
 WHERE tenant_id = 'cc000000-0000-0000-0000-0000000000a0';
SELECT pg_temp.send(1, 2, 30, 'zostaje');
UPDATE public.messages SET created_at = now() - interval '3 hours' WHERE id = pg_temp.m(30);
SELECT is(pg_temp.run(2, format('SELECT public.chat_set_message_ttl(%L, 60)', pg_temp.c(2))) || '/' || pg_temp.run(4, format('SELECT public.chat_set_message_ttl(%L, 86400)', pg_temp.c(2)))
          || '/' || pg_temp.run(2, format('SELECT public.chat_set_message_ttl(%L, 86400)', pg_temp.c(2))), 'invalid ttl/not a member/1', 'czas znikania ustawia uczestnik, tylko z listy');
SELECT pg_temp.send(1, 2, 31, 'znika jako przedostatnia');
SELECT pg_temp.send(1, 2, 32, 'znika jako ostatnia');
SELECT is((SELECT expires_at - now() FROM public.messages WHERE id = pg_temp.m(31)), interval '1 day', 'nowa wiadomość dostaje termin');
SELECT is(pg_temp.note(3, 'znika') || '/' || pg_temp.note(3, 'Nowa wiadomość'), '0/2', 'powiadomienie o znikającej wiadomości nie zawiera treści');
SELECT is(pg_temp.run(1, format('UPDATE public.messages SET body = ''znika po poprawce'' WHERE id = %L', pg_temp.m(32))) || pg_temp.note(3, 'znika'), '10', 'także po poprawce');
UPDATE public.messages SET expires_at = now() - interval '1 second' WHERE id IN (pg_temp.m(31), pg_temp.m(32));
SELECT is(pg_temp.run(3, 'SELECT 1 FROM public.messages'), '1', 'po terminie wiadomości nie widać, choć sprzątanie jeszcze nie ruszyło');
SELECT is((SELECT unread_count FROM public.conversation_participants WHERE conversation_id = pg_temp.c(2) AND user_id = pg_temp.u(3)), 3, 'licznik przed sprzątaniem');
SELECT is(public.chat_purge_expired_messages(), 2, 'sprzątanie usuwa dwie wygasłe');
SELECT is((SELECT string_agg(p.unread_count::text, ',' ORDER BY p.user_id) FROM public.conversation_participants p WHERE conversation_id = pg_temp.c(2)), '0,1,1,1',
  'licznik wraca do jednej, która została; nadawca ma zero');
SELECT is((SELECT last_message_preview FROM public.conversations WHERE id = pg_temp.c(2)), 'zostaje', 'podgląd wraca do ostatniej istniejącej');
UPDATE public.messages SET expires_at = now() - interval '1 second' WHERE id = pg_temp.m(30);
SELECT public.chat_purge_expired_messages();
SELECT is((SELECT concat_ws('|', last_message_kind, last_message_preview, last_message_sender) || (SELECT sum(unread_count) FROM public.conversation_participants WHERE conversation_id = pg_temp.c(2))
             FROM public.conversations WHERE id = pg_temp.c(2)), '0', 'pusta rozmowa nie ma podglądu ani nieprzeczytanych');
SELECT is(public.chat_purge_expired_messages(), 0, 'kolejny przebieg nic nie zmienia');
-- Obcy dołącza bez wglądu we wcześniejszą rozmowę; podgląd jest wspólny, więc jej nie cytuje.
SELECT pg_temp.send(1, 2, 33, 'sprzed dołączenia'), pg_temp.send(1, 2, 34, 'znika');
SELECT pg_temp.run(1, format('INSERT INTO public.message_reactions (message_id, user_id, emoji) VALUES (%L, %L, ''👍'')', pg_temp.m(33), pg_temp.u(1)));
SELECT public._chat_add_members(pg_temp.c(2), pg_temp.u(1), ARRAY[pg_temp.u(4)], true);
SELECT is((SELECT concat_ws('|', last_message_kind, last_message_preview, last_message_sender) FROM public.conversations WHERE id = pg_temp.c(2)), 'joined',
  'na liście stoi informacja o nowej osobie, a nie „brak wiadomości”');
SELECT is(concat_ws('|', pg_temp.run(1, format('SELECT 1 FROM public.message_reactions WHERE message_id = %L', pg_temp.m(33))),
                         pg_temp.run(4, format('SELECT 1 FROM public.message_reactions WHERE message_id = %L', pg_temp.m(33)))), '1|0',
  'nowa osoba nie czyta też reakcji sprzed dołączenia');
UPDATE public.messages SET expires_at = CASE WHEN id = pg_temp.m(34) THEN now() - interval '1 second' END WHERE id IN (pg_temp.m(33), pg_temp.m(34));
SELECT public.chat_purge_expired_messages();
SELECT is((SELECT concat_ws('|', last_message_kind, last_message_preview, last_message_sender) FROM public.conversations WHERE id = pg_temp.c(2)), 'joined',
  'sprzątanie nie wyciąga na listę wiadomości sprzed dołączenia nowej osoby ani nie kasuje informacji o niej');
SELECT pg_temp.send(1, 2, 35, 'już przy wszystkich'), pg_temp.send(1, 2, 36, 'znika');
UPDATE public.messages SET created_at = clock_timestamp(), expires_at = CASE WHEN id = pg_temp.m(36) THEN now() - interval '1 second' END WHERE id IN (pg_temp.m(35), pg_temp.m(36));
SELECT public.chat_purge_expired_messages();
SELECT is((SELECT last_message_preview FROM public.conversations WHERE id = pg_temp.c(2)), 'już przy wszystkich', 'a wiadomość, którą mają wszyscy, wraca');
DELETE FROM public.conversation_participants WHERE conversation_id = pg_temp.c(2) AND user_id = pg_temp.u(4);
DELETE FROM public.messages WHERE conversation_id = pg_temp.c(2);

-- ----------------------------------------------------------------------------
-- 6. Blokada
-- ----------------------------------------------------------------------------
SELECT pg_temp.send(1, 1, 40, 'przed blokadą od Ali');
SELECT pg_temp.send(2, 1, 41, 'przed blokadą od Bartka');
SELECT pg_temp.run(1, format('INSERT INTO public.message_reactions (message_id, user_id, emoji) VALUES (%L, %L, ''👍'')', pg_temp.m(41), pg_temp.u(1)));
SELECT is(concat_ws(' | ',
    pg_temp.run(1, format('INSERT INTO public.message_reactions (message_id, user_id, emoji) VALUES (%L, %L, ''zadzwoń'')', pg_temp.m(40), pg_temp.u(1))),
    pg_temp.run(1, format('INSERT INTO public.message_reactions (message_id, user_id, emoji) VALUES (%L, %L, ''привет'')', pg_temp.m(40), pg_temp.u(1))),
    pg_temp.run(1, format('SELECT public.chat_set_appearance(%L, p_quick_emoji => ''napisz mi'')', pg_temp.c(1)))),
  'invalid reaction | invalid reaction | invalid quick emoji', 'reakcja i szybka reakcja to emoji, nie krótki tekst');
SELECT pg_temp.run(1, format('SELECT public.chat_set_appearance(%L, ''ocean'', ''dots'', ''🎉'')', pg_temp.c(1)));
SELECT is((SELECT concat_ws('|', theme, wallpaper, quick_emoji) FROM public.conversations WHERE id = pg_temp.c(1)), 'ocean|dots|🎉', 'wygląd rozmowy zmienia każda ze stron');
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id)
VALUES (pg_temp.u(2), pg_temp.u(1), 'cc000000-0000-0000-0000-0000000000a0');
SELECT is(
  (SELECT string_agg(DISTINCT pg_temp.run(n, replace(q, '$me', quote_literal(pg_temp.u(n)))), ',')
     FROM unnest(ARRAY[1, 2]) n, unnest(ARRAY[
       format('INSERT INTO public.messages (conversation_id, sender_id, kind, body) VALUES (%L, $me, ''text'', ''halo'')', pg_temp.c(1)),
       format('INSERT INTO public.message_reactions (message_id, user_id, emoji) VALUES (%L, $me, ''😡'')', pg_temp.m(40)),
       format('SELECT public.chat_set_nickname(%L, $me, ''Odezwij się'')', pg_temp.c(1)),
       format('SELECT public.chat_set_appearance(%L, ''rose'')', pg_temp.c(1)),
       format('SELECT public.chat_set_message_ttl(%L, 86400)', pg_temp.c(1))]) q),
  'blocked', 'blokada zamyka obu stronom wysyłkę, reakcję, pseudonim, wygląd i czas znikania');
SELECT is(pg_temp.run(1, format('UPDATE public.messages SET body = ''mimo blokady'' WHERE id = %L', pg_temp.m(40))) || ' / ' ||
          pg_temp.run(1, format('UPDATE public.message_reactions SET emoji = ''😡'' WHERE message_id = %L', pg_temp.m(41))), 'blocked / blocked', 'poprawkę i zmianę reakcji też');
SELECT is(pg_temp.run(1, format('UPDATE public.messages SET deleted_at = now() WHERE id = %L', pg_temp.m(40))) || pg_temp.run(1, format('DELETE FROM public.message_reactions WHERE message_id = %L', pg_temp.m(41))),
  '11', 'swoje można mimo blokady cofnąć');
DELETE FROM public.notifications WHERE tenant_id = 'cc000000-0000-0000-0000-0000000000a0';
SELECT is(pg_temp.send(1, 2, 42, 'do kręgu') || pg_temp.send(9, 2, 43, 'Dorota do kręgu') || pg_temp.send(2, 2, 44, 'Bartek do kręgu'), '111', 'w kręgu blokada nikogo nie ucisza');
SELECT is(concat_ws('/', pg_temp.note(9, 'do kręgu') + pg_temp.note(9, 'Nowa wiadomość'), pg_temp.note(3, 'Nowa wiadomość'), pg_temp.note(1, 'Nowa wiadomość')), '1/3/0',
  'ale pary z blokadą nie dostają od siebie powiadomień');
SELECT is(pg_temp.run(1, format('INSERT INTO public.message_reactions (message_id, user_id, emoji) VALUES (%L, %L, ''👍'')', pg_temp.m(43), pg_temp.u(1))), '1', 'reakcje w kręgu działają');
SELECT is(concat_ws(' | ', pg_temp.run(4, format('SELECT public.chat_set_nickname(%L, %L, ''x'')', pg_temp.c(2), pg_temp.u(1))),
    pg_temp.run(1, format('SELECT public.chat_set_nickname(%L, %L, ''x'')', pg_temp.c(2), pg_temp.u(4))),
    pg_temp.run(1, format('SELECT public.chat_set_nickname(%L, %L, %L)', pg_temp.c(2), pg_temp.u(3), repeat('p', 61))),
    pg_temp.run(1, format('SELECT public.chat_set_nickname(%L, %L, ''Cela'')', pg_temp.c(2), pg_temp.u(3)))),
  'not a member | target not a member | nickname too long | 1', 'pseudonim nadaje uczestnik uczestnikowi');
UPDATE public.notification_preferences SET allow_messages_from = 'nobody' WHERE user_id = pg_temp.u(2);
SELECT is(pg_temp.send(3, 3, 45, 'do Bartka') || ' / ' || pg_temp.send(3, 2, 46, 'do kręgu mimo ciszy Bartka'), 'recipient unavailable / 1',
  'kto nie przyjmuje wiadomości, zamyka rozmowę dwóch osób, ale nie krąg');

SELECT * FROM finish();
ROLLBACK;
