-- ============================================================================
-- pgTAP: prywatną rozmowę czytają jej uczestnicy
-- (20261224230400_chat_private_reads_and_moderation).
--
-- Co przybija:
--   * uczestnik czyta WYŁĄCZNIE własny wiersz ustawień; o innych dostaje rolę
--     i - gdy obie strony mają włączone potwierdzenia - czas odczytu;
--   * panel administratora pokazuje liczby, bez treści i osób;
--   * wiadomość usuwa się tylko po zgłoszeniu, ze śladem w dzienniku, i nikt nie
--     jest sędzią we własnej sprawie;
--   * integracje i dziennik zdarzeń nie wynoszą rozmów;
--   * zapytanie do eksperta ma granice, a notatka administratora nie wycieka.
--
-- Osoby: 1 Ala, 2 Bartek, 3 Celina (potwierdzenia wyłączone), 4 obcy, 5 admin,
-- 6 redaktorka, 7 superadministrator, 8 autor, 9 inny najemca (administrator).
-- ============================================================================
BEGIN;
SELECT plan(61);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain) VALUES
  ('cd000000-0000-0000-0000-0000000000a0', 'Odczyt A', 'odczyt-a', 'odczyt-a.example'),
  ('cd000000-0000-0000-0000-0000000000b0', 'Odczyt B', 'odczyt-b', 'odczyt-b.example');
CREATE FUNCTION pg_temp.u(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('cd000000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
CREATE FUNCTION pg_temp.c(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('cd000000-0000-0000-0000-0000000000c' || p_n)::uuid
$$;
CREATE FUNCTION pg_temp.m(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('cd000000-0000-0000-0000-0000000001' || lpad(p_n::text, 2, '0'))::uuid
$$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'odczyt-' || n || '@test.local' FROM generate_series(1, 9) n;
INSERT INTO public.profiles (id, tenant_id, display_name, slug, avatar_url, hide_avatar)
SELECT pg_temp.u(n), CASE WHEN n = 9 THEN 'cd000000-0000-0000-0000-0000000000b0'::uuid ELSE 'cd000000-0000-0000-0000-0000000000a0' END,
       (ARRAY['Ala', 'Bartek', 'Celina', 'Obcy', 'Admin', 'Redaktorka', 'Super', 'Autor', 'Admin B'])[n], 'odczyt-' || n,
       'https://media.example/' || n || '.webp', n = 2
  FROM generate_series(1, 9) n;
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  (pg_temp.u(5), 'admin', 'cd000000-0000-0000-0000-0000000000a0'),
  (pg_temp.u(6), 'editor', 'cd000000-0000-0000-0000-0000000000a0'),
  (pg_temp.u(7), 'super_admin', 'cd000000-0000-0000-0000-0000000000a0'),
  (pg_temp.u(8), 'author', 'cd000000-0000-0000-0000-0000000000a0'),
  (pg_temp.u(9), 'admin', 'cd000000-0000-0000-0000-0000000000b0');
INSERT INTO public.notification_preferences (user_id, tenant_id, read_receipts_enabled)
VALUES (pg_temp.u(3), 'cd000000-0000-0000-0000-0000000000a0', false);
-- …c1 krąg Ala*, Bartek, Celina; …c2 Ala-Bartek; …c3 krąg redakcji: Redaktorka*, Admin.
INSERT INTO public.conversations (id, tenant_id, kind, title, direct_key) VALUES
  (pg_temp.c(1), 'cd000000-0000-0000-0000-0000000000a0', 'group', 'Krąg odczytu', NULL),
  (pg_temp.c(2), 'cd000000-0000-0000-0000-0000000000a0', 'direct', NULL, 'odczyt-2'),
  (pg_temp.c(3), 'cd000000-0000-0000-0000-0000000000a0', 'group', 'Krąg redakcji', NULL);
INSERT INTO public.conversation_participants (conversation_id, user_id, tenant_id, role, last_read_at, last_delivered_at, muted_until, created_at)
SELECT pg_temp.c(c), pg_temp.u(n), 'cd000000-0000-0000-0000-0000000000a0', r, now() - interval '5 minutes', now() - interval '4 minutes',
       now() + interval '1 year', now() - make_interval(days => 10 - n)
  FROM (VALUES (1, 1, 'owner'), (1, 2, 'member'), (1, 3, 'member'), (2, 1, 'member'), (2, 2, 'member'), (3, 6, 'owner'), (3, 5, 'member')) v(c, n, r);

CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text END, true)
$$;
-- Zapytanie zwracające jedną wartość, wykonane jako klient.
CREATE FUNCTION pg_temp.ask(p_n integer, p_sql text) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  EXECUTE p_sql INTO v;
  RETURN v;
EXCEPTION WHEN insufficient_privilege THEN RETURN 'odmowa';
  WHEN OTHERS THEN RETURN regexp_replace(SQLERRM, '^(chat|expert_request|reports): ', '');
END $$;
CREATE FUNCTION pg_temp.send(p_n integer, p_conv integer, p_msg integer, p_body text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(p_n, format('INSERT INTO public.messages (id, conversation_id, sender_id, kind, body) VALUES (%L, %L, %L, ''text'', %L) RETURNING ''ok''',
                                 pg_temp.m(p_msg), pg_temp.c(p_conv), pg_temp.u(p_n), p_body))
$$;

-- ----------------------------------------------------------------------------
-- 1. Własny wiersz i skład rozmowy
-- ----------------------------------------------------------------------------
SELECT is((SELECT string_agg(n || ':' || pg_temp.ask(n, 'SELECT count(*) || ''/'' || count(*) FILTER (WHERE user_id = auth.uid()) FROM public.conversation_participants'), ' ' ORDER BY n) FROM generate_series(1, 9) n),
  '1:2/2 2:2/2 3:1/1 4:0/0 5:1/1 6:1/1 7:0/0 8:0/0 9:0/0', 'każdy czyta wyłącznie własne wiersze uczestnictwa');
-- „imię:rola:czy widać odczyt:czy widać dostarczenie"
CREATE FUNCTION pg_temp.members(p_n integer, p_ids text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(p_n, format($q$
    SELECT string_agg(right(m.conversation_id::text, 1) || '=' || (
             SELECT string_agg(concat_ws(':', right(e ->> 'user_id', 1), e ->> 'role', e ->> 'last_read_at' IS NOT NULL, e ->> 'last_delivered_at' IS NOT NULL), ',')
               FROM jsonb_array_elements(m.members) e), ' ' ORDER BY m.conversation_id)
      FROM public.my_conversation_members(%s) m$q$, p_ids))
$$;
SELECT is(pg_temp.members(1, format('ARRAY[%L, %L]::uuid[]', pg_temp.c(1), pg_temp.c(2))),
  '1=1:owner:t:t,2:member:t:t,3:member:f:f 2=1:member:t:t,2:member:t:t', 'pełny skład w kolejności dołączenia; Celina nie pokazuje odczytu');
SELECT is(pg_temp.members(3, format('ARRAY[%L]::uuid[]', pg_temp.c(1))), '1=1:owner:f:f,2:member:f:f,3:member:t:t',
  'kto nie pokazuje własnego odczytu, nie widzi cudzego');
SELECT is(pg_temp.ask(1, format('SELECT string_agg(k, '','' ORDER BY k) FROM (SELECT DISTINCT jsonb_object_keys(jsonb_array_elements(members)) k FROM public.my_conversation_members(ARRAY[%L]::uuid[])) x', pg_temp.c(1))),
  'joined_at,last_delivered_at,last_read_at,role,user_id', 'bez wyciszenia, archiwum, licznika i czasu wyczyszczenia');
SELECT is((SELECT string_agg(n || ':' || COALESCE(pg_temp.members(n, format('ARRAY[%L, %L]::uuid[]', pg_temp.c(1), pg_temp.c(2))), '-'), ' ') FROM unnest(ARRAY[4, 5, 6, 7, 9]) n),
  '4:- 5:- 6:- 7:- 9:-', 'składu cudzej rozmowy nie zobaczy obcy, administrator, redaktorka, superadministrator ani inny najemca');
SELECT is(concat_ws('|', COALESCE(pg_temp.members(1, 'NULL'), '-'), COALESCE(pg_temp.members(1, '''{}'''), '-'),
    COALESCE(pg_temp.members(1, format('ARRAY[NULL, %L, %L, gen_random_uuid()]::uuid[]', pg_temp.c(2), pg_temp.c(2))), '-'),
    COALESCE(pg_temp.members(1, format('array_fill(%L::uuid, ARRAY[1001])', pg_temp.c(2))), '-')),
  '-|-|2=1:member:t:t,2:member:t:t|-', 'puste, powtórzone i zbyt długie listy');
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.my_conversation_members(ARRAY[gen_random_uuid()])$$, '42501', NULL, 'gość nie pyta o skład');
SELECT throws_ok($$SELECT 1 FROM public.conversation_participants$$, '42501', NULL, 'ani nie czyta uczestnictwa');
RESET ROLE;
SELECT is(pg_temp.ask(1, format('SELECT string_agg(concat_ws('':'', display_name, avatar_url IS NOT NULL), '','' ORDER BY display_name) FROM public.get_chat_peers(ARRAY[%L, %L, %L, %L, %L]::uuid[])',
    pg_temp.u(1), pg_temp.u(2), pg_temp.u(3), pg_temp.u(4), pg_temp.u(9))), 'Ala:t,Bartek:f,Celina:t', 'wizytówki tylko osób ze wspólnej rozmowy, z poszanowaniem ukrytego zdjęcia');
DELETE FROM public.conversation_participants WHERE conversation_id = pg_temp.c(1) AND user_id = pg_temp.u(3);
SELECT is(COALESCE(pg_temp.members(3, format('ARRAY[%L]::uuid[]', pg_temp.c(1))), '-'), '-', 'po wyjściu z kręgu jego skład jest niedostępny');
INSERT INTO public.conversation_participants (conversation_id, user_id, tenant_id, cleared_before)
VALUES (pg_temp.c(1), pg_temp.u(3), 'cd000000-0000-0000-0000-0000000000a0', now() - interval '1 minute');

-- ----------------------------------------------------------------------------
-- 2. Panel administratora: same liczby
-- ----------------------------------------------------------------------------
-- Przygotowanie wypisuje `t`, nie `ok`: pg_prove liczy każdy wiersz `ok` jako test.
SELECT pg_temp.send(1, 1, 1, 'poufna wiadomość w kręgu') = 'ok';
SELECT pg_temp.send(1, 2, 2, 'poufna wiadomość do Bartka') = 'ok';
SELECT pg_temp.send(2, 2, 3, 'obraźliwa wiadomość Bartka') = 'ok';
SELECT pg_temp.send(5, 3, 4, 'nieuprzejma wiadomość administratora') = 'ok';
SELECT is((SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_proc p, unnest(p.proargnames, p.proargmodes) WITH ORDINALITY a(attname, mode, attnum)
            WHERE p.oid = 'public.admin_list_conversations(integer, integer)'::regprocedure AND a.mode = 't'),
  'id,kind,created_at,last_message_at,message_ttl_seconds,participant_count,message_count,open_reports,total_count', 'lista rozmów nie ma tytułu, podglądu ani osób');
SELECT is((SELECT string_agg(n || ':' || COALESCE(pg_temp.ask(n, 'SELECT count(*) || ''/'' || sum(message_count) || ''/'' || max(total_count) FROM public.admin_list_conversations(NULL, -5)'), '-'), ' ' ORDER BY n) FROM unnest(ARRAY[1, 4, 5, 6, 7, 8, 9]) n),
  '1:odmowa 4:odmowa 5:3/4/3 6:3/4/3 7:3/4/3 8:odmowa 9:-', 'widzi ją administrator i redaktor swojego najemcy; nie autor, nie członek');
SELECT is(pg_temp.ask(5, 'SELECT count(*) || ''/'' || max(total_count) FROM public.admin_list_conversations(1, 1)'), '1/3', 'stronicowanie z pełną liczbą');

-- ----------------------------------------------------------------------------
-- 3. Moderacja tylko po zgłoszeniu
-- ----------------------------------------------------------------------------
CREATE FUNCTION pg_temp.remove(p_n integer, p_msg integer) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(p_n, format('SELECT ''ok'' FROM public.admin_soft_delete_message(%L)', pg_temp.m(p_msg)))
$$;
SELECT is(concat_ws(' ', pg_temp.remove(5, 2), pg_temp.remove(6, 2), pg_temp.remove(7, 2)), 'odmowa odmowa odmowa', 'niezgłoszonej wiadomości nie usunie nikt z redakcji');
SELECT is(pg_temp.ask(5, 'SELECT ''ok'' FROM public.admin_soft_delete_message(NULL)'), 'odmowa', 'pusty identyfikator też nie');
CREATE FUNCTION pg_temp.report(p_n integer, p_msg integer, p_reason text DEFAULT 'harassment') RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(p_n, format('SELECT CASE WHEN public.report_chat_message(%L, %L, ''dopisek'') IS NOT NULL THEN ''ok'' END', pg_temp.m(p_msg), p_reason))
$$;
SELECT is(concat_ws(' / ', pg_temp.report(4, 3), pg_temp.report(5, 3), pg_temp.report(9, 3), pg_temp.report(2, 3)),
  'message not available / message not available / message not available / invalid target', 'zgłasza tylko adresat wiadomości');
UPDATE public.messages SET created_at = now() - interval '2 hours' WHERE id = pg_temp.m(1);
SELECT is(pg_temp.report(3, 1), 'message not available', 'osoba dopisana później nie zgłosi (i nie skopiuje) wiadomości sprzed dołączenia');
SELECT is(pg_temp.report(1, 3), 'ok', 'Ala zgłasza Bartka');
SELECT is((SELECT concat_ws('|', count(*), max(message_snapshot ->> 'body')) FROM public.user_reports WHERE message_id = pg_temp.m(3)), '1|obraźliwa wiadomość Bartka', 'zgłoszenie niesie kopię');
SELECT is(concat_ws(' ', pg_temp.remove(1, 3), pg_temp.remove(8, 3), pg_temp.remove(9, 3)), 'odmowa odmowa odmowa', 'usunąć nie może zgłaszająca, autor ani administrator innego najemcy');
SELECT is(pg_temp.remove(6, 3), 'ok', 'redaktorka usuwa zgłoszoną wiadomość');
SELECT is((SELECT concat_ws('|', m.body, m.deleted_at IS NOT NULL, length(m.search_vector::text)) FROM public.messages m WHERE id = pg_temp.m(3)), 't|0', 'treść znika, także z indeksu słów');
SELECT is((SELECT count(*)::integer FROM public.notifications n WHERE to_jsonb(n)::text LIKE '%obraźliwa%'), 0, 'i z powiadomień');
SELECT is((SELECT string_agg(concat_ws('|', action, actor_id = pg_temp.u(6), entity_id::text = pg_temp.m(3)::text, metadata ? 'report_id', metadata::text LIKE '%obraźliwa%'), ';') FROM public.audit_log WHERE tenant_id = 'cd000000-0000-0000-0000-0000000000a0' AND action LIKE 'chat.%'),
  'chat.message_removed|t|t|t|f', 'w dzienniku zostaje kto, co i na jakiej podstawie, bez treści');
SELECT pg_temp.remove(6, 3) = 'ok';
SELECT is((SELECT count(*)::integer FROM public.audit_log WHERE tenant_id = 'cd000000-0000-0000-0000-0000000000a0' AND action LIKE 'chat.%'), 1, 'powtórne kliknięcie nie dopisuje drugiego śladu');
-- Redaktorka zgłasza administratora ze wspólnego kręgu.
SELECT is(pg_temp.report(6, 4), 'ok', 'zgłoszenie dotyczące administratora');
SELECT is(pg_temp.remove(5, 4) || ' ' || pg_temp.remove(6, 4) || ' ' || pg_temp.remove(7, 4), 'odmowa odmowa ok', 'nie rozstrzyga osoba zgłoszona ani zgłaszająca, tylko ktoś trzeci');
SELECT is(pg_temp.ask(5, 'SELECT string_agg(concat_ws(''|'', reporter_id, details, message_id, message_snapshot, conversation_id), '';'') FROM public.admin_list_user_reports(NULL) WHERE reported_id = auth.uid()'), '',
  'zgłoszony administrator nie dowie się, kto i co zgłosił');
-- Właściciel serwisu bywa WYŁĄCZNIE superadministratorem (rola nadawana z automatu).
SELECT is((SELECT string_agg(n || ':' || pg_temp.ask(n, 'SELECT count(*) || ''/'' || count(message_snapshot) FROM public.admin_list_user_reports(''open'')'), ' ' ORDER BY n) FROM unnest(ARRAY[1, 4, 5, 6, 7, 8, 9]) n),
  '1:0/0 4:0/0 5:2/1 6:2/2 7:2/2 8:2/0 9:0/0', 'kolejkę zgłoszeń widzi redakcja, także sam superadministrator; autor bez treści');
SELECT is(concat_ws(' / ', pg_temp.ask(4, resolve), pg_temp.ask(7, resolve), pg_temp.ask(7, resolve)), 'staff role required / ok / report not found', 'i superadministrator je rozstrzyga')
  FROM (SELECT format('SELECT ''ok'' FROM public.admin_resolve_user_report(%L, ''resolved'')', r.id) FROM public.user_reports r WHERE r.message_id = pg_temp.m(3)) x(resolve);
INSERT INTO public.user_connections (tenant_id, requester_id, addressee_id) VALUES ('cd000000-0000-0000-0000-0000000000a0', pg_temp.u(1), pg_temp.u(2));
SELECT is((SELECT string_agg(n || ':' || pg_temp.ask(n, 'SELECT pending_total FROM public.admin_network_stats()'), ' ' ORDER BY n) FROM unnest(ARRAY[1, 5, 7, 9]) n),
  '1:0 5:1 7:1 9:0', 'liczby sieci kontaktów też');

-- ----------------------------------------------------------------------------
-- 4. Zdarzenia i integracje
-- ----------------------------------------------------------------------------
SELECT ok((SELECT count(*) >= 4 AND NOT bool_or(payload::text ~ 'wiadomość') FROM public.domain_events WHERE tenant_id = 'cd000000-0000-0000-0000-0000000000a0' AND aggregate_type = 'message'),
  'zdarzenie o wiadomości powstaje bez treści');
SELECT is((SELECT string_agg(n || ':' || pg_temp.ask(n, 'SELECT count(*) FROM public.domain_events WHERE aggregate_type IN (''message'', ''conversation'') AND actor_id IS DISTINCT FROM auth.uid()'), ' ' ORDER BY n) FROM generate_series(4, 9) n),
  '4:0 5:0 6:0 7:0 8:0 9:0', 'redakcja nie widzi w dzienniku, kto z kim pisze');
SELECT is(pg_temp.ask(5, 'SELECT count(*) FROM public.cross_references WHERE source_type = ''message'''), '0', 'ani wzmianek z rozmów');
INSERT INTO public.integration_endpoints (id, tenant_id, name, url, event_types, enabled) VALUES
  (pg_temp.m(51), 'cd000000-0000-0000-0000-0000000000a0', 'Wszystko', 'https://obce.example/1', '{}', true),
  (pg_temp.m(52), 'cd000000-0000-0000-0000-0000000000a0', 'Wybrane', 'https://obce.example/2', '{message.sent.v1}', true),
  (pg_temp.m(53), 'cd000000-0000-0000-0000-0000000000a0', 'Wyłączone', 'https://obce.example/3', '{message.sent.v1}', false),
  (pg_temp.m(54), 'cd000000-0000-0000-0000-0000000000b0', 'Inny najemca', 'https://obce.example/4', '{message.sent.v1}', true);
SELECT pg_temp.send(1, 1, 5, 'tajemnica integracji') = 'ok';
SELECT public.emit_domain_event('cd000000-0000-0000-0000-0000000000a0', 'post', 'x', 'post.published.v1', '{}');
SELECT is((SELECT string_agg(e.name || ':' || d.event_type || ':' || (d.payload::text LIKE '%tajemnica%'), ' ' ORDER BY e.name) FROM public.integration_deliveries d JOIN public.integration_endpoints e ON e.id = d.endpoint_id
            WHERE e.id IN (pg_temp.m(51), pg_temp.m(52), pg_temp.m(53), pg_temp.m(54))), 'Wszystko:post.published.v1:false Wybrane:message.sent.v1:false',
  'rozmowy wychodzą tylko tam, gdzie wybrano je wprost, i nigdy z treścią');

-- ----------------------------------------------------------------------------
-- 5. Zapytania do ekspertów: Obcy (4, plan Pro) pyta Alę (1, ekspertka)
-- ----------------------------------------------------------------------------
INSERT INTO public.author_profiles (user_id, tenant_id, is_public) VALUES (pg_temp.u(1), 'cd000000-0000-0000-0000-0000000000a0', true);
INSERT INTO public.membership_grants (tenant_id, user_id, tier_key, starts_at)
SELECT 'cd000000-0000-0000-0000-0000000000a0', pg_temp.u(n), 'pro', now() - interval '1 day' FROM unnest(ARRAY[2, 4]) n;
CREATE FUNCTION pg_temp.inquire(p_n integer, p_args text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(p_n, format('SELECT CASE WHEN public.send_expert_request(%s) IS NOT NULL THEN ''ok'' END', p_args))
$$;
CREATE FUNCTION pg_temp.args(p_to integer, p_rest text DEFAULT '') RETURNS text LANGUAGE sql AS $$
  SELECT format('p_recipient_id => %L, p_subject => ''Pytanie o rynek'', p_reason => ''Uzasadnienie dłuższe niż dwadzieścia znaków'' %s', pg_temp.u(p_to), p_rest)
$$;
SELECT is(pg_temp.inquire(4, pg_temp.args(1, extra)), want, 'zapytanie: ' || label) FROM (VALUES
  ('sześć pytań', $$, p_questions => array_fill('p'::text, ARRAY[6])$$, 'too many questions'),
  ('sześć pytań w tablicy dwuwymiarowej', $$, p_questions => array_fill('p'::text, ARRAY[2, 3])$$, 'too many questions'),
  ('pytanie ponad 500 znaków', $$, p_questions => ARRAY[repeat('p', 501)]$$, 'too long'),
  ('oczekiwania ponad 2000 znaków', $$, p_expected_answers => repeat('p', 2001)$$, 'too long'),
  ('cztery odnośniki', $$, p_external_links => array_fill('https://a.example'::text, ARRAY[4])$$, 'too many links'),
  ('odnośniki w tablicy dwuwymiarowej', $$, p_external_links => array_fill('https://a.example'::text, ARRAY[2, 2])$$, 'too many links'),
  ('odnośnik javascript', $$, p_external_links => ARRAY['javascript:alert(1)']$$, 'invalid link'),
  ('pusty odnośnik', $$, p_external_links => ARRAY[NULL]::text[]$$, 'invalid link'),
  ('odnośnik ponad 2048 znaków', $$, p_external_links => ARRAY['https://a.example/' || repeat('p', 2048)]$$, 'invalid link')) t(label, extra, want);
SELECT is(concat_ws(' / ', pg_temp.inquire(4, replace(pg_temp.args(1), 'Pytanie o rynek', 'Hej')), pg_temp.inquire(4, 'NULL, ''Pytanie o rynek'', ''Uzasadnienie dłuższe niż dwadzieścia znaków'''),
    pg_temp.inquire(4, pg_temp.args(4)), pg_temp.inquire(4, pg_temp.args(9)), pg_temp.inquire(4, pg_temp.args(2)), pg_temp.inquire(3, pg_temp.args(1))),
  'subject length / invalid recipient / invalid recipient / recipient not available / recipient is not gated / tier disabled', 'temat, adresat i plan');
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id) VALUES (pg_temp.u(1), pg_temp.u(4), 'cd000000-0000-0000-0000-0000000000a0');
SELECT is(pg_temp.inquire(4, pg_temp.args(1)), 'recipient not available', 'zablokowany dostaje ten sam komunikat co przy braku osoby');
DELETE FROM public.user_blocks WHERE blocker_id = pg_temp.u(1);
SELECT is(pg_temp.inquire(4, pg_temp.args(1, $$, p_questions => ARRAY['Kiedy?', NULL], p_external_links => ARRAY['https://a.example']$$)), 'ok', 'poprawne zapytanie');
SELECT set_config('cd.req', id::text, true) FROM public.expert_inmails WHERE sender_id = pg_temp.u(4);
SELECT is((SELECT questions::text FROM public.expert_inmails WHERE id = current_setting('cd.req')::uuid), '{Kiedy?}', 'puste pytania nie są zapisywane');
SELECT pg_temp.act_as(NULL);
UPDATE public.expert_inmails SET admin_note = 'notatka administratora' WHERE id = current_setting('cd.req')::uuid;
SELECT is(concat_ws(' ', pg_temp.ask(4, 'SELECT admin_note FROM public.expert_inmails'), pg_temp.ask(1, 'SELECT * FROM public.expert_inmails')), 'odmowa odmowa', 'notatki administratora nie czyta nadawca ani ekspertka');
SELECT ok(pg_temp.ask(1, 'SELECT to_jsonb(r)::text FROM public.list_my_expert_requests(''received'') r') NOT LIKE '%notatka%'
      AND pg_temp.ask(4, 'SELECT to_jsonb(r)::text FROM public.list_my_inmails(''sent'') r') NOT LIKE '%notatka%', 'także przez listę zapytań');
SELECT is(pg_temp.ask(1, 'SELECT concat_ws(''|'', counterpart_name, counterpart_slug, subject) FROM public.list_my_expert_requests()') || ' / ' ||
          pg_temp.ask(4, 'SELECT counterpart_name FROM public.list_my_expert_requests(''sent'')'), 'Obcy|odczyt-4|Pytanie o rynek / Ala', 'lista podaje drugą stronę');
SELECT is(pg_temp.ask(4, 'SELECT count(*) FROM public.list_my_expert_requests(''received'')') || pg_temp.ask(2, 'SELECT count(*) FROM public.list_my_expert_requests(''sent'')') || pg_temp.ask(4, 'SELECT count(*) FROM public.list_my_expert_requests(NULL)')
       || pg_temp.ask(5, 'SELECT count(*) FROM public.expert_inmails') || pg_temp.ask(9, 'SELECT count(*) FROM public.expert_inmails'), '00000', 'cudzych zapytań nie ma na żadnej liście');
SELECT is(concat_ws(' / ', pg_temp.ask(5, 'SELECT count(*) FROM public.admin_list_expert_requests()'), pg_temp.ask(1, 'SELECT count(*) FROM public.admin_list_inmails()'),
    pg_temp.ask(7, 'SELECT concat_ws(''|'', sender_name, recipient_name, admin_note, total_count) FROM public.admin_list_expert_requests(''pending'')'),
    pg_temp.ask(7, 'SELECT count(*) FROM public.admin_list_inmails(NULL, 0, -1)')), 'forbidden / forbidden / Obcy|Ala|notatka administratora|1 / 1', 'pełną listę widzi superadministrator');
CREATE FUNCTION pg_temp.resolve(p_n integer, p_action text, p_note text DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(p_n, format('SELECT public.resolve_expert_request(%L, %L, %L) ->> ''status''', current_setting('cd.req'), p_action, p_note))
$$;
SELECT is(concat_ws(' / ', pg_temp.resolve(4, 'approve'), pg_temp.resolve(2, 'approve'), pg_temp.resolve(5, 'approve'), pg_temp.resolve(9, 'approve'), pg_temp.resolve(1, 'cancel'), pg_temp.resolve(1, 'usuń'),
    pg_temp.resolve(1, 'decline', repeat('p', 2001))),
  'forbidden / forbidden / forbidden / not found / forbidden / invalid action / too long', 'rozstrzyga ekspertka, wycofuje nadawca');
SELECT is(pg_temp.resolve(4, 'cancel'), 'cancelled', 'nadawca wycofuje zapytanie');
SELECT is(pg_temp.resolve(1, NULL), 'invalid action', 'puste działanie nie przyjmuje wycofanego zapytania');
SELECT is(concat_ws(' / ', pg_temp.resolve(1, 'approve'), pg_temp.resolve(1, 'decline'), pg_temp.resolve(1, 'answered')),
  'invalid status transition / invalid status transition / invalid status transition', 'wycofanego nie da się rozstrzygnąć');
SELECT pg_temp.act_as(NULL);
UPDATE public.expert_inmails SET status = 'pending' WHERE id = current_setting('cd.req')::uuid;
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id) VALUES (pg_temp.u(4), pg_temp.u(1), 'cd000000-0000-0000-0000-0000000000a0');
SELECT is(pg_temp.resolve(1, 'approve'), 'recipient not available', 'przyjęcie nie otwiera rozmowy mimo blokady');
DELETE FROM public.user_blocks WHERE blocker_id = pg_temp.u(4);
SELECT is(pg_temp.resolve(1, 'approve'), 'approved', 'ekspertka przyjmuje zapytanie');
SELECT is((SELECT count(*)::integer FROM public.conversation_participants cp JOIN public.expert_inmails ei ON ei.converted_conversation_id = cp.conversation_id WHERE ei.id = current_setting('cd.req')::uuid), 2, 'rozmowa ma dwie osoby');
SELECT is((SELECT string_agg(pg_temp.inquire(4, pg_temp.args(1)), ',') FROM generate_series(1, 3)), 'ok,ok,monthly quota exceeded', 'miesięczna pula trzech zapytań');

SELECT * FROM finish();
ROLLBACK;
