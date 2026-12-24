-- ============================================================================
-- pgTAP: wzmianki w kręgach i zgłoszenie pojedynczej wiadomości
-- (migracja 20261221180000).
--
-- Co przybija:
--   * WZMIANKA TYLKO DLA OBECNYCH UCZESTNIKÓW KRĘGU. Asercje porównują CAŁY
--     zbiór powiadomień po wiadomości, nie wybraną osobę: osoba spoza kręgu,
--     osoba, która wyszła, inny najemca i para zablokowana nie dostają
--     powiadomienia, krawędzi w `cross_references` ani zdarzenia na szynie.
--   * ZWYKŁE POWIADOMIENIA NIE GINĄ: kto nie dostał wzmianki, dostaje zwykły
--     wiersz - także jedenasta wspomniana osoba (limit 10 w `process_mentions`)
--     i wszyscy, gdy obsługa wzmianek padnie. Nikt nie dostaje dwóch.
--   * WYCISZENIE CHRONI PRZED SERIĄ: wzmianka przebija wyciszenie kręgu, ale
--     najwyżej pięć razy na pięć minut.
--   * WPIS CHRONIONY W KLUBIE nie zdradza autora zgłaszającemu także w wersji
--     `club_report_content` z tej migracji (późniejszy plik wygrywa).
--   * ZGŁOSZENIE NIE JEST WYROCZNIĄ: każdy powód niedostępności wiadomości daje
--     ten sam komunikat, a zapis wymaga bycia uczestnikiem, który ją widzi.
--   * DZIENNIK KLUBU nie oddaje zgłoszonej osobie z redakcji nazwiska ani
--     dopisku, które ukrywa przed nią kolejka zgłoszeń.
--   * KOPIA jest dowodem (przeżywa cofnięcie i tryb znikający), nie zawiera
--     ścieżki pliku i czytają ją wyłącznie role, które czytają wiadomości.
--
-- Role: gość (anon), zalogowany spoza rozmowy, członek kręgu, właścicielka
-- kręgu, moderator klubu, autor, redaktorka, administrator, administrator
-- innego najemcy, osoba z pary zablokowanej, była członkini.
-- ============================================================================
BEGIN;
SELECT plan(91);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain) VALUES
  ('c8000000-0000-0000-0000-0000000000a0', 'Kręgi A', 'kregi-a', 'kregi-a.example'),
  ('c8000000-0000-0000-0000-0000000000b0', 'Kręgi B', 'kregi-b', 'kregi-b.example');

CREATE FUNCTION pg_temp.u(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c8000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid
$$;

-- 13-24 to dodatkowi członkowie dużego kręgu (limit dziesięciu wzmianek).
CREATE TEMP TABLE _people (n integer PRIMARY KEY, name text, tenant uuid);
INSERT INTO _people VALUES
  (1, 'Anna',     'c8000000-0000-0000-0000-0000000000a0'),
  (2, 'Bartek',   'c8000000-0000-0000-0000-0000000000a0'),
  (3, 'Celina',   'c8000000-0000-0000-0000-0000000000a0'),
  (4, 'Darek',    'c8000000-0000-0000-0000-0000000000a0'),
  (5, 'Ewa',      'c8000000-0000-0000-0000-0000000000a0'),
  (6, 'Filip',    'c8000000-0000-0000-0000-0000000000a0'),
  (7, 'Grzegorz', 'c8000000-0000-0000-0000-0000000000a0'),
  (8, 'Admin',    'c8000000-0000-0000-0000-0000000000a0'),
  (9, 'Edyta',    'c8000000-0000-0000-0000-0000000000a0'),
  (10, 'Autor',   'c8000000-0000-0000-0000-0000000000a0'),
  (11, 'Zofia',   'c8000000-0000-0000-0000-0000000000b0'),
  (12, 'AdminB',  'c8000000-0000-0000-0000-0000000000b0');
INSERT INTO _people
SELECT i, 'Osoba' || i, 'c8000000-0000-0000-0000-0000000000a0' FROM generate_series(13, 24) i;

INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), lower(name) || '@kregi.test' FROM _people;
INSERT INTO public.profiles (id, tenant_id, display_name, slug, discoverable)
SELECT pg_temp.u(n), tenant, name, 'wm-' || lower(name), true FROM _people;

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  (pg_temp.u(8),  'admin',  'c8000000-0000-0000-0000-0000000000a0'),
  (pg_temp.u(9),  'editor', 'c8000000-0000-0000-0000-0000000000a0'),
  (pg_temp.u(10), 'author', 'c8000000-0000-0000-0000-0000000000a0'),
  (pg_temp.u(12), 'admin',  'c8000000-0000-0000-0000-0000000000b0');

-- Rozmowy: k = krąg, t = krąg znikający (24 h), z = duży krąg, d = rozmowa
-- dwóch osób (Anna i Celina).
CREATE FUNCTION pg_temp.c(p_key text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c8c00000-0000-0000-0000-0000000000' ||
          CASE p_key WHEN 'k' THEN '01' WHEN 't' THEN '02' WHEN 'z' THEN '03' WHEN 'd' THEN '04' END)::uuid
$$;
INSERT INTO public.conversations (id, tenant_id, kind, created_by, title, message_ttl_seconds) VALUES
  (pg_temp.c('k'), 'c8000000-0000-0000-0000-0000000000a0', 'group',  pg_temp.u(1), 'Krąg', NULL),
  (pg_temp.c('t'), 'c8000000-0000-0000-0000-0000000000a0', 'group',  pg_temp.u(1), 'Krąg znikający', 86400),
  (pg_temp.c('z'), 'c8000000-0000-0000-0000-0000000000a0', 'group',  pg_temp.u(1), 'Duży krąg', NULL),
  (pg_temp.c('d'), 'c8000000-0000-0000-0000-0000000000a0', 'direct', pg_temp.u(1), NULL, NULL);
INSERT INTO public.conversation_participants (conversation_id, user_id, tenant_id, role)
SELECT pg_temp.c(x.k), pg_temp.u(m), 'c8000000-0000-0000-0000-0000000000a0',
       CASE WHEN m = 1 THEN 'owner' ELSE 'member' END
  FROM (VALUES ('k', ARRAY[1, 2, 3, 4, 5, 7, 9]),
               ('t', ARRAY[1, 2, 7]),
               ('z', ARRAY[1, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]),
               ('d', ARRAY[1, 3])) AS x(k, members)
 CROSS JOIN LATERAL unnest(x.members) AS m;

-- Celina wycisza krąg i rozmowę z Anną, Darek wyłącza powiadomienia
-- o wiadomościach w całości.
UPDATE public.conversation_participants SET muted_until = now() + interval '1 day'
 WHERE user_id = pg_temp.u(3);
INSERT INTO public.notification_preferences (user_id, tenant_id, enabled_message)
VALUES (pg_temp.u(4), 'c8000000-0000-0000-0000-0000000000a0', false)
ON CONFLICT (user_id) DO UPDATE SET enabled_message = false;

-- Wywołania użytkowników idą rolą `authenticated` (granty i RLS), odczyt
-- skutków rolą właściciela.
CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', 'c8000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'),
                                'role', 'authenticated')::text END, true)
$$;
CREATE FUNCTION pg_temp.m(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c8d00000-0000-0000-0000-000000000' || lpad(p_n::text, 3, '0'))::uuid
$$;
CREATE FUNCTION pg_temp.send(p_msg integer, p_from integer, p_conv text, p_body text)
RETURNS uuid LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_from);
  INSERT INTO public.messages (id, conversation_id, sender_id, kind, body)
  VALUES (pg_temp.m(p_msg), pg_temp.c(p_conv), pg_temp.u(p_from), 'text', p_body);
  RETURN pg_temp.m(p_msg);
END $$;
CREATE FUNCTION pg_temp.report(p_as integer, p_msg uuid, p_reason text, p_details text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_as);
  RETURN public.report_chat_message(p_msg, p_reason, p_details);
END $$;
CREATE FUNCTION pg_temp.report_person(p_as integer, p_who integer)
RETURNS uuid LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_as);
  RETURN public.report_user(pg_temp.u(p_who), 'spam', NULL);
END $$;
CREATE FUNCTION pg_temp.queue(p_as integer, p_status text DEFAULT 'open')
RETURNS SETOF jsonb LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_as);
  RETURN QUERY SELECT to_jsonb(l) FROM public.admin_list_user_reports(p_status, 100, 0) l;
END $$;

-- Pełny zbiór skutków od ostatniego `reset()`.
CREATE FUNCTION pg_temp.reset() RETURNS void LANGUAGE sql AS $$
  DELETE FROM public.notifications    WHERE tenant_id::text LIKE 'c8000000-%';
  DELETE FROM public.cross_references WHERE tenant_id::text LIKE 'c8000000-%';
  DELETE FROM public.domain_events    WHERE tenant_id::text LIKE 'c8000000-%';
$$;
CREATE FUNCTION pg_temp.deliveries() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(p.name || ':' || CASE n.icon WHEN 'at-sign' THEN 'wzmianka'
                                                          WHEN 'MessagesSquare' THEN 'zwykłe'
                                                          ELSE COALESCE(n.icon, '?') END,
                             ', ' ORDER BY p.n, n.icon), '')
    FROM public.notifications n JOIN _people p ON pg_temp.u(p.n) = n.user_id
$$;
CREATE FUNCTION pg_temp.edges() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT string_agg(p.name, ', ' ORDER BY p.n)
                     FROM public.cross_references x JOIN _people p ON pg_temp.u(p.n)::text = x.target_id
                    WHERE x.source_type = 'message' AND x.relation = 'mention'), '')
         || ' | ' ||
         COALESCE((SELECT string_agg(p.name, ', ' ORDER BY p.n)
                     FROM public.domain_events e JOIN _people p ON pg_temp.u(p.n)::text = e.payload ->> 'mentioned_user_id'
                    WHERE e.event_type = 'mention.created.v1'), '')
$$;
SELECT set_config('request.headers', '{"x-tenant-host":"kregi-a.example"}', true);

-- ----------------------------------------------------------------------------
-- 0. Struktura i uprawnienia
-- ----------------------------------------------------------------------------
SELECT ok(NOT has_function_privilege('anon', 'public.report_chat_message(uuid, text, text)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.report_user(uuid, text, text)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.club_report_content(text, uuid, text, text)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.admin_list_user_reports(text, integer, integer)', 'EXECUTE'),
  'gość nie ma EXECUTE na żadnej funkcji zgłoszeń ani na kolejce');
SELECT ok(has_function_privilege('authenticated', 'public.report_chat_message(uuid, text, text)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.report_user(uuid, text, text)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.club_report_content(text, uuid, text, text)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.admin_list_user_reports(text, integer, integer)', 'EXECUTE')
      AND has_function_privilege('service_role', 'public.report_chat_message(uuid, text, text)', 'EXECUTE')
      AND has_function_privilege('service_role', 'public.admin_list_user_reports(text, integer, integer)', 'EXECUTE'),
  'zalogowany i service_role zachowują EXECUTE, także po DROP + CREATE kolejki');
SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('tg_messages_notify_recipients', 'chat_purge_expired_messages', 'process_mentions')
      AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))),
  0, 'funkcji wewnętrznych (rozdzielnik, sprzątanie, wzmianki) klient nie wywoła');
SELECT is(
  (SELECT string_agg(p.proname, ', ' ORDER BY p.proname) FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
      AND p.proconfig = ARRAY['search_path=public, pg_temp']
      AND p.proname IN ('tg_messages_notify_recipients', 'chat_purge_expired_messages', 'report_chat_message',
                        'report_user', 'club_report_content', 'admin_list_user_reports')),
  'admin_list_user_reports, chat_purge_expired_messages, club_report_content, report_chat_message, report_user, tg_messages_notify_recipients',
  'każda funkcja w jednym wariancie, SECURITY DEFINER, z przypiętym search_path');
SELECT ok(
  NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.messages'::regclass AND tgname = 'trg_messages_cohesion')
  AND to_regprocedure('public.tg_messages_cohesion()') IS NULL
  AND (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.messages'::regclass
          AND tgfoid = 'public.tg_messages_notify_recipients()'::regprocedure) = 1,
  'stary wyzwalacz wzmianek usunięty, rozdzielnik powiadomień podpięty raz');
SELECT is(
  (SELECT count(*)::int FROM (VALUES ('anon'), ('authenticated')) r(role)
     CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(priv)
    WHERE has_table_privilege(r.role, 'public.user_reports', p.priv)
       OR (p.priv <> 'DELETE' AND has_any_column_privilege(r.role, 'public.user_reports', p.priv))),
  0, 'user_reports (z kopią wiadomości) bez żadnego grantu klienckiego');
SELECT is(
  pg_get_function_result('public.admin_list_user_reports(text, integer, integer)'::regprocedure),
  'TABLE(id uuid, reporter_id uuid, reporter_name text, reported_id uuid, reported_name text, reason text, details text, status text, created_at timestamp with time zone, resolved_at timestamp with time zone, resolution_note text, total_count bigint, message_id uuid, conversation_id uuid, message_snapshot jsonb)',
  'kolejka: dotychczasowe kolumny bez zmian, trzy nowe na końcu');
SELECT is(
  pg_get_function_result('public.user_reports_export_my_data(integer)'::regprocedure),
  'TABLE(id uuid, reported_id uuid, reason text, details text, status text, created_at timestamp with time zone, resolved_at timestamp with time zone)',
  'eksport danych zgłaszającego nie zyskuje cudzej wiadomości');
SELECT throws_ok(format(
  $$INSERT INTO public.user_reports (tenant_id, reporter_id, reported_id, reason, message_id)
    VALUES ('c8000000-0000-0000-0000-0000000000a0', %L, %L, 'spam', gen_random_uuid())$$, pg_temp.u(1), pg_temp.u(2)),
  '23514', NULL, 'wskazanie wiadomości bez rozmowy i kopii nie przejdzie (wszystko albo nic)');
SELECT throws_ok(format(
  $$INSERT INTO public.user_reports (tenant_id, reporter_id, reported_id, reason, message_id, conversation_id, message_snapshot)
    VALUES ('c8000000-0000-0000-0000-0000000000a0', %L, %L, 'spam', gen_random_uuid(), gen_random_uuid(), '"tekst"')$$,
    pg_temp.u(1), pg_temp.u(2)),
  '23514', NULL, 'kopia wiadomości musi być obiektem');

-- ----------------------------------------------------------------------------
-- 1. Wzmianki: kto dostaje, a kto nie
-- ----------------------------------------------------------------------------
-- Ewa wychodzi z kręgu zwykłą drogą.
SELECT pg_temp.act_as(5);
SET LOCAL ROLE authenticated;
SELECT public.leave_group_conversation('c8c00000-0000-0000-0000-000000000001');
RESET ROLE;

SELECT pg_temp.reset();
SELECT pg_temp.send(1, 1, 'k',
  'Hej @wm-bartek, zerknij (@WM-Bartek!). Do wiadomości: @wm-filip @wm-ewa @wm-zofia @wm-anna @wm-nikt, adres kontakt@wm-grzegorz.pl');
SELECT is(pg_temp.deliveries(), 'Bartek:wzmianka, Grzegorz:zwykłe, Edyta:zwykłe',
  'wspomniany członek: jedna wzmianka; pozostali: zwykłe; osoba spoza kręgu, była członkini, inny najemca i nadawczyni: nic');
SELECT is(pg_temp.edges(), 'Bartek | Bartek',
  'krawędź w grafie i zdarzenie na szynie powstają wyłącznie dla członka kręgu');
SELECT is(
  (SELECT concat_ws(' # ', n.kind, n.title_pl, n.title_en, COALESCE(n.body_pl, n.body_en, 'bez treści'), n.href)
     FROM public.notifications n WHERE n.icon = 'at-sign'),
  'message # Anna wspomniał(a) o Tobie # Anna mentioned you # bez treści # /messages?c=c8c00000-0000-0000-0000-000000000001&m=c8d00000-0000-0000-0000-000000000001',
  'wzmianka: bez treści wiadomości, z adresem wskazującym konkretną wiadomość');
SELECT is(
  (SELECT concat_ws(' # ', n.title_pl, left(n.body_pl, 15), n.href) FROM public.notifications n WHERE n.user_id = pg_temp.u(7)),
  'Anna # Hej @wm-bartek, # /messages?c=c8c00000-0000-0000-0000-000000000001',
  'zwykłe powiadomienie zachowuje dotychczasową treść i adres');

SELECT pg_temp.send(2, 7, 'k', '@wm-bartek jeszcze jedno');
SELECT is(
  (SELECT count(*)::int FROM public.notifications WHERE user_id = pg_temp.u(2) AND icon = 'at-sign'), 2,
  'druga wzmianka w ciągu pięciu minut to drugi wiersz (dedup nie połyka)');

SELECT pg_temp.reset();
SELECT pg_temp.send(3, 1, 'k', 'Bez wzmianki, sam znak @ i @x');
SELECT is(pg_temp.deliveries(), 'Bartek:zwykłe, Grzegorz:zwykłe, Edyta:zwykłe',
  'wiadomość bez wzmianki: zwykłe powiadomienia, wyciszona i wyłączony nic');
SELECT pg_temp.reset();
SELECT pg_temp.send(4, 1, 'k', '@wm-celina @wm-darek pilne');
SELECT is(pg_temp.deliveries(), 'Bartek:zwykłe, Celina:wzmianka, Grzegorz:zwykłe, Edyta:zwykłe',
  'wzmianka przebija wyciszenie kręgu, ale nie globalny wyłącznik powiadomień o wiadomościach');

SELECT pg_temp.reset();
SELECT pg_temp.send(5, 1, 'd', '@wm-celina napisz, @wm-bartek też');
SELECT is(pg_temp.deliveries(), '', 'rozmowa dwóch osób: wzmianka nie omija wyciszenia i nikogo nie dokłada');
UPDATE public.conversation_participants SET muted_until = NULL WHERE conversation_id = pg_temp.c('d');
SELECT pg_temp.send(6, 1, 'd', '@wm-celina napisz, @wm-bartek też');
SELECT is(pg_temp.deliveries() || ' / ' || pg_temp.edges(), 'Celina:zwykłe /  | ',
  'rozmowa dwóch osób bez wyciszenia: dokładnie jedno zwykłe powiadomienie, bez krawędzi i zdarzeń');

-- Edycja: wzmianka dopisana po wysłaniu nikogo nie zawiadamia.
SELECT pg_temp.reset();
UPDATE public.messages SET body = 'Poprawka: @wm-grzegorz @wm-bartek' WHERE id = pg_temp.m(3);
SELECT is(pg_temp.deliveries() || pg_temp.edges(), ' | ', 'edycja wiadomości nie wysyła wzmianek');

-- Podpis pod zdjęciem.
SELECT pg_temp.act_as(1);
INSERT INTO storage.objects (bucket_id, name) VALUES ('chat-attachments',
  concat_ws('/', 'c8000000-0000-0000-0000-0000000000a0', pg_temp.c('k'), pg_temp.u(1), 'tajna-sciezka.png'));
INSERT INTO public.messages (id, conversation_id, sender_id, kind, body, attachment_path, attachment_name, attachment_mime, attachment_size)
VALUES (pg_temp.m(7), pg_temp.c('k'), pg_temp.u(1), 'image', 'Na zdjęciu @wm-bartek',
        concat_ws('/', 'c8000000-0000-0000-0000-0000000000a0', pg_temp.c('k'), pg_temp.u(1), 'tajna-sciezka.png'),
        'zdjecie.png', 'image/png', 2048);
SELECT is(pg_temp.deliveries(), 'Bartek:wzmianka, Grzegorz:zwykłe, Edyta:zwykłe',
  'wzmianka działa także w podpisie załącznika');

-- Limit dziesięciu wzmianek nie może nikomu zabrać powiadomienia.
SELECT pg_temp.reset();
SELECT pg_temp.send(8, 1, 'z', (SELECT string_agg('@wm-osoba' || i, ' ' ORDER BY i DESC) FROM generate_series(13, 24) i));
SELECT is(
  (SELECT format('%s osób, %s wierszy, %s wzmianek', count(DISTINCT user_id), count(*), count(*) FILTER (WHERE icon = 'at-sign'))
     FROM public.notifications WHERE tenant_id = 'c8000000-0000-0000-0000-0000000000a0'),
  '12 osób, 12 wierszy, 10 wzmianek',
  'dwanaście wspomnianych osób: każda dokładnie jedno powiadomienie, ponad limitem zwykłe');
SELECT is(
  (SELECT string_agg(p.n::text, ',' ORDER BY p.n) FROM public.notifications n JOIN _people p ON pg_temp.u(p.n) = n.user_id
    WHERE n.icon = 'MessagesSquare'), '13,14',
  'limit dziesięciu wzmianek bierze pierwsze w treści, a nie przypadkowe');

-- Seria rozłożona w czasie mieści się w limicie 30 wiadomości na minutę, więc
-- wyciszenia pilnuje osobny limit wzmianek. Wyciszona Celina i niewyciszony
-- Grzegorz.
SELECT pg_temp.reset();
INSERT INTO public.messages (conversation_id, sender_id, kind, body, created_at)
SELECT 'c8c00000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'text',
       'Seria ' || i || ' @wm-celina @wm-grzegorz', now() - interval '1 hour' FROM generate_series(1, 40) i;
SELECT is(
  (SELECT string_agg(x.name || ':' || x.c, ', ' ORDER BY x.n)
     FROM (SELECT p.n, p.name, count(*) AS c FROM public.notifications n JOIN _people p ON pg_temp.u(p.n) = n.user_id
            GROUP BY p.n, p.name) x),
  'Bartek:40, Celina:5, Grzegorz:40, Edyta:40',
  'seria: osoba z wyciszonym kręgiem dostaje pięć wzmianek, pozostali nie tracą żadnego powiadomienia');
SELECT pg_temp.send(12, 1, 'd', 'Bez wzmianki');
SELECT is(
  (SELECT count(*)::int FROM public.notifications WHERE user_id = pg_temp.u(3)
    AND href = '/messages?c=c8c00000-0000-0000-0000-000000000004'), 1,
  'limit serii dotyczy jednego kręgu, a nie zwykłych powiadomień z innej rozmowy');

-- Krąg znikający: żadna treść nie zostaje w powiadomieniach.
SELECT pg_temp.reset();
SELECT pg_temp.send(9, 1, 't', '@wm-bartek hasło to jaskółka');
SELECT is(pg_temp.deliveries(), 'Bartek:wzmianka, Grzegorz:zwykłe', 'krąg znikający: wzmianka i zwykłe jak w każdym kręgu');
SELECT is(
  (SELECT count(*)::int FROM public.notifications n WHERE to_jsonb(n)::text ILIKE '%jaskółka%'), 0,
  'krąg znikający: treść wiadomości nie trafia do powiadomień');

-- Para zablokowana: krąg działa dalej, a wiadomość tej pary nie zawiadamia.
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id)
VALUES (pg_temp.u(7), pg_temp.u(1), 'c8000000-0000-0000-0000-0000000000a0');
SELECT pg_temp.reset();
SELECT lives_ok($$SELECT pg_temp.send(10, 1, 'k', '@wm-grzegorz @wm-bartek odezwijcie się')$$,
  'blokada w parze nie ucisza kręgu: wiadomość dochodzi do pozostałych');
SELECT is(pg_temp.deliveries(), 'Bartek:wzmianka, Edyta:zwykłe',
  'osoba z pary zablokowanej nie dostaje ani wzmianki, ani zwykłego powiadomienia');
SELECT is(pg_temp.edges(), 'Bartek | Bartek', 'para zablokowana nie ma krawędzi w grafie ani zdarzenia na szynie');

-- ----------------------------------------------------------------------------
-- 2. Zgłoszenie wiadomości: kto może i co zostaje zapisane
-- ----------------------------------------------------------------------------
SELECT pg_temp.send(20, 2, 'k', 'Obraźliwa treść numer 20');
SELECT pg_temp.reset();
SELECT ok(pg_temp.report(1, pg_temp.m(20), 'harassment', '  ' || repeat('x', 1200)) IS NOT NULL,
  'członkini kręgu zgłasza cudzą wiadomość');
SELECT is(
  (SELECT jsonb_build_object('tenant', r.tenant_id, 'kto', r.reporter_id, 'kogo', r.reported_id, 'powod', r.reason,
                             'dopisek', length(r.details), 'status', r.status, 'rozmowa', r.conversation_id)
     FROM public.user_reports r WHERE r.message_id = pg_temp.m(20)),
  jsonb_build_object('tenant', 'c8000000-0000-0000-0000-0000000000a0', 'kto', pg_temp.u(1), 'kogo', pg_temp.u(2),
                     'powod', 'harassment', 'dopisek', 1000, 'status', 'open', 'rozmowa', pg_temp.c('k')),
  'zgłaszający, zgłoszony, najemca i rozmowa pochodzą z bazy, dopisek przycięty do 1000 znaków');
SELECT is(
  (SELECT r.message_snapshot - 'sent_at' FROM public.user_reports r WHERE r.message_id = pg_temp.m(20)),
  '{"kind": "text", "body": "Obraźliwa treść numer 20", "forwarded": false, "conversation_kind": "group"}'::jsonb,
  'kopia wiadomości tekstowej ma dokładnie te pola');
SELECT is(
  (SELECT (r.message_snapshot ->> 'sent_at')::timestamptz FROM public.user_reports r WHERE r.message_id = pg_temp.m(20)),
  (SELECT m.created_at FROM public.messages m WHERE m.id = pg_temp.m(20)), 'kopia pamięta chwilę wysłania');
SELECT is(
  (SELECT c.value FROM public.tenant_pending_counters c
    WHERE c.tenant_id = 'c8000000-0000-0000-0000-0000000000a0' AND c.counter_key = 'user_reports_open'), 1,
  'zgłoszenie wiadomości podnosi licznik otwartych zgłoszeń');
SELECT is(pg_temp.deliveries(), '', 'zgłoszony niczego się nie dowiaduje');

SELECT pg_temp.report(2, pg_temp.m(7), 'inappropriate', E' \n\t \r\n');
SELECT is(
  (SELECT concat_ws(' ', string_agg(k, ',' ORDER BY k),
                    (SELECT r.details IS NULL AND r.message_snapshot::text NOT ILIKE '%sciezka%'
                       FROM public.user_reports r WHERE r.message_id = pg_temp.m(7)))
     FROM jsonb_object_keys((SELECT r.message_snapshot FROM public.user_reports r WHERE r.message_id = pg_temp.m(7))) k),
  'attachment_mime,attachment_name,attachment_size,body,conversation_kind,forwarded,kind,sent_at t',
  'kopia załącznika: nazwa, typ i rozmiar, nigdy ścieżka pliku; dopisek z samych białych znaków to NULL');
SELECT ok(pg_temp.report(7, pg_temp.m(1), 'harassment') IS NOT NULL,
  'osoba, która zablokowała nadawczynię, nadal może zgłosić jej wiadomość');
SELECT pg_temp.report(3, pg_temp.m(5), 'spam');
SELECT is(
  (SELECT r.message_snapshot ->> 'conversation_kind' FROM public.user_reports r WHERE r.message_id = pg_temp.m(5)), 'direct',
  'zgłoszenie działa też w rozmowie dwóch osób');

-- Odmowy. Komunikat jest JEDEN: wywołujący nie dowie się, czy wiadomość istnieje.
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.report_chat_message('c8d00000-0000-0000-0000-000000000020', 'spam')$$,
  '42501', NULL, 'gość nie wywoła zgłoszenia');
RESET ROLE;
SELECT throws_ok($$SELECT pg_temp.report(NULL, pg_temp.m(20), 'spam')$$, 'P0001', 'reports: authentication required',
  'sesja bez użytkownika jest odrzucana');
SELECT throws_ok($$SELECT pg_temp.report(6, pg_temp.m(20), 'spam')$$, 'P0001', 'reports: message not available',
  'zalogowany spoza rozmowy: wiadomość niedostępna');
SELECT throws_ok($$SELECT pg_temp.report(6, gen_random_uuid(), 'spam')$$, 'P0001', 'reports: message not available',
  'nieistniejąca wiadomość: ten sam komunikat');
SELECT throws_ok($$SELECT pg_temp.report(1, NULL, 'spam')$$, 'P0001', 'reports: message not available',
  'pusty identyfikator: ten sam komunikat');
SELECT throws_ok($$SELECT pg_temp.report(5, pg_temp.m(20), 'spam')$$, 'P0001', 'reports: message not available',
  'była członkini: ten sam komunikat');
SELECT throws_ok($$SELECT pg_temp.report(8, pg_temp.m(20), 'spam')$$, 'P0001', 'reports: message not available',
  'administrator spoza rozmowy: ten sam komunikat (zgłasza uczestnik, nie personel)');
SELECT throws_ok($$SELECT pg_temp.report(11, pg_temp.m(20), 'spam')$$, 'P0001', 'reports: message not available',
  'inny najemca: ten sam komunikat');
SELECT throws_ok($$SELECT pg_temp.report(2, pg_temp.m(20), 'spam')$$, 'P0001', 'reports: invalid target',
  'własnej wiadomości nie da się zgłosić');
SELECT throws_ok($$SELECT pg_temp.report(1, pg_temp.m(2), 'nonsense')$$, 'P0001', 'reports: invalid reason', 'nieznany powód');
SELECT throws_ok($$SELECT pg_temp.report(1, pg_temp.m(2), NULL)$$, 'P0001', 'reports: invalid reason', 'pusty powód');

-- Uczestnictwo zapisane z innym najemcą (stary, niespójny wiersz) nie otwiera
-- wiadomości: Zofia jest z najemcy B, Filip z A, oba wiersze wskazują B.
INSERT INTO public.conversation_participants (conversation_id, user_id, tenant_id)
SELECT pg_temp.c('k'), pg_temp.u(n), 'c8000000-0000-0000-0000-0000000000b0' FROM unnest(ARRAY[6, 11]) n;
SELECT throws_ok($$SELECT pg_temp.report(11, pg_temp.m(20), 'spam')$$, 'P0001', 'reports: message not available',
  'niespójne uczestnictwo osoby z innego najemcy nie wystarcza');
SELECT throws_ok($$SELECT pg_temp.report(6, pg_temp.m(20), 'spam')$$, 'P0001', 'reports: message not available',
  'niespójne uczestnictwo osoby z tego samego najemcy też nie');
SELECT pg_temp.reset();
SELECT pg_temp.send(21, 2, 'k', '@wm-zofia @wm-filip czy to widzicie?');
SELECT ok(pg_temp.deliveries() !~ '(Zofia|Filip)' AND pg_temp.edges() = ' | ',
  'i nie daje wzmianki ani zwykłego powiadomienia');
DELETE FROM public.conversation_participants WHERE conversation_id = pg_temp.c('k') AND user_id IN (pg_temp.u(6), pg_temp.u(11));

-- Wyczyszczona historia: wiadomość sprzed `cleared_before` jest niewidoczna.
UPDATE public.messages SET created_at = now() - interval '2 hours' WHERE id = pg_temp.m(2);
UPDATE public.conversation_participants SET cleared_before = now() - interval '1 hour'
 WHERE conversation_id = pg_temp.c('k') AND user_id = pg_temp.u(9);
SELECT throws_ok($$SELECT pg_temp.report(9, pg_temp.m(2), 'spam')$$, 'P0001', 'reports: message not available',
  'wiadomość sprzed wyczyszczenia historii: ten sam komunikat');

-- Duplikat i dowód po cofnięciu wysłania.
SELECT is(pg_temp.report(1, pg_temp.m(20), 'spam'),
  (SELECT id FROM public.user_reports WHERE message_id = pg_temp.m(20) AND reporter_id = pg_temp.u(1)),
  'drugie zgłoszenie tej samej wiadomości zwraca istniejące');
SELECT isnt(pg_temp.report(9, pg_temp.m(20), 'spam'),
  (SELECT id FROM public.user_reports WHERE message_id = pg_temp.m(20) AND reporter_id = pg_temp.u(1)),
  'inna osoba zgłasza tę samą wiadomość osobno');
UPDATE public.messages SET deleted_at = now() WHERE id = pg_temp.m(20);
SELECT is(
  (SELECT m.body IS NULL FROM public.messages m WHERE m.id = pg_temp.m(20))::text || ' ' ||
  (SELECT r.message_snapshot ->> 'body' FROM public.user_reports r
    WHERE r.message_id = pg_temp.m(20) AND r.reporter_id = pg_temp.u(1)),
  'true Obraźliwa treść numer 20', 'cofnięcie wysłania kasuje wiadomość, kopia zostaje');
SELECT throws_ok($$SELECT pg_temp.report(7, pg_temp.m(20), 'spam')$$, 'P0001', 'reports: message not available',
  'cofniętej wiadomości nie da się już zgłosić');
UPDATE public.user_reports SET status = 'resolved' WHERE message_id = pg_temp.m(20) AND reporter_id = pg_temp.u(1);
SELECT is(pg_temp.report(1, pg_temp.m(20), 'spam'),
  (SELECT id FROM public.user_reports WHERE message_id = pg_temp.m(20) AND reporter_id = pg_temp.u(1)),
  'po rozstrzygnięciu (i po cofnięciu) ponowne zgłoszenie zwraca to samo');

-- ----------------------------------------------------------------------------
-- 3. Limity: wiadomości i osoby liczone osobno
-- ----------------------------------------------------------------------------
SELECT count(pg_temp.send(i, 2, 'k', 'Fala spamu ' || i)) FROM generate_series(30, 40) i;
SELECT is(
  (SELECT count(DISTINCT pg_temp.report(9, pg_temp.m(i), 'spam'))::int FROM generate_series(30, 38) i), 9,
  'dziesięć zgłoszeń wiadomości na dobę przechodzi (dziewięć plus wcześniejsze)');
SELECT throws_ok($$SELECT pg_temp.report(9, pg_temp.m(39), 'spam')$$, 'P0001', 'reports: rate limited',
  'jedenasta zgłoszona wiadomość w ciągu doby jest odrzucana');
SELECT ok(pg_temp.report(9, pg_temp.m(30), 'spam') IS NOT NULL, 'przy pełnym limicie powtórka nadal zwraca istniejące');
SELECT throws_ok($$SELECT pg_temp.report(9, pg_temp.m(8), 'spam')$$, 'P0001', 'reports: message not available',
  'pełny limit nie zmienia odpowiedzi dla cudzej rozmowy');
SELECT set_config('c8.person', pg_temp.report_person(9, 2)::text, true);
SELECT is(
  (SELECT r.message_id IS NULL AND r.status = 'open' FROM public.user_reports r WHERE r.id = current_setting('c8.person')::uuid), true,
  'po dziesięciu zgłoszeniach wiadomości da się zgłosić osobę i powstaje osobny wiersz');
SELECT is(
  (SELECT count(DISTINCT pg_temp.report_person(9, i))::int FROM generate_series(3, 6) i), 4,
  'pełna piątka zgłoszeń osób mieści się obok zgłoszeń wiadomości');
SELECT throws_ok($$SELECT pg_temp.report_person(9, 7)$$, 'P0001', 'reports: rate limited',
  'szóste zgłoszenie osoby w dobie nadal odpada');
UPDATE public.user_reports SET created_at = now() - interval '25 hours' WHERE reporter_id = pg_temp.u(9) AND message_id IS NOT NULL;
SELECT ok(pg_temp.report(9, pg_temp.m(39), 'spam') IS NOT NULL, 'po dobie limit wiadomości się odnawia');

-- Wpis w klubie zgłoszony po wiadomości tej samej osoby trafia do kolejki.
SELECT pg_temp.act_as(8);
SELECT set_config('c8.club', public.admin_club_upsert(
  '{"slug":"wm-klub","name_pl":"Klub","name_en":"Club","visibility":"public","status":"active","attribution_mode":"anonymous_allowed","who_can_post":"members"}'::jsonb)::text, true);
SELECT set_config('c8.group', public.admin_club_group_upsert(jsonb_build_object(
  'club_id', current_setting('c8.club'), 'slug', 'wm-dzial', 'name_pl', 'Dział', 'name_en', 'Group', 'status', 'active'))::text, true);
SELECT public.admin_club_member_upsert(current_setting('c8.club')::uuid, pg_temp.u(x.n), x.role, 'active', NULL)
  FROM (VALUES (1, 'member'), (2, 'member'), (7, 'moderator')) x(n, role);
SELECT pg_temp.act_as(2);
SELECT set_config('c8.thread', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('c8.group')::uuid, p_title => 'Wątek w klubie', p_body => 'Treść wątku w klubie.')), true);
SELECT pg_temp.report(1, pg_temp.m(40), 'spam');
SELECT set_config('c8.entry', public.club_report_content('thread', current_setting('c8.thread')::uuid, 'spam', NULL)::text, true);
SELECT is(
  (SELECT r.message_id IS NULL AND r.reported_id = pg_temp.u(2) FROM public.user_reports r
    WHERE r.id = current_setting('c8.entry')::uuid), true,
  'zgłoszenie wpisu w klubie nie ginie za otwartym zgłoszeniem wiadomości');

-- Wpis poufny: ani identyfikator, ani eksport nie wskazują autora - także po
-- własnym zgłoszeniu tej samej osoby (porównanie identyfikatorów).
SELECT pg_temp.act_as(2);
SELECT set_config('c8.hidden', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('c8.group')::uuid, p_title => 'Wątek poufny', p_body => 'Treść wątku poufnego.',
  p_attribution_mode => 'chatham')), true);
SELECT pg_temp.act_as(7);
SELECT public.club_report_content('thread', current_setting('c8.hidden')::uuid, 'spam', NULL);
SELECT is(
  (SELECT count(*)::int FROM public.user_reports WHERE reporter_id = pg_temp.u(7) AND reported_id = pg_temp.u(2) AND message_id IS NULL), 0,
  'zgłoszenie wpisu poufnego nie zapisuje pary zgłaszający - autor, którą oddałby eksport danych');
SELECT pg_temp.report_person(7, 2);
SELECT is(public.club_report_content('thread', current_setting('c8.hidden')::uuid, 'spam', NULL), NULL,
  'i nie oddaje identyfikatora zgłoszenia osoby, z którym dałoby się je porównać');

-- ----------------------------------------------------------------------------
-- 4. Kolejka moderacji: kto widzi kopię i kto widzi zgłaszającego
-- ----------------------------------------------------------------------------
SELECT pg_temp.send(50, 9, 'k', 'Wiadomość redaktorki');
SELECT pg_temp.report(1, pg_temp.m(50), 'harassment', 'Dopisek Anny');
SELECT is(
  (SELECT string_agg(p.name || ':' || (SELECT count(*) FROM pg_temp.queue(p.n)), ', ' ORDER BY p.n)
     FROM _people p WHERE p.n IN (1, 2, 6, 7, 11, 12)),
  'Anna:0, Bartek:0, Filip:0, Grzegorz:0, Zofia:0, AdminB:0',
  'kolejki nie widzi właścicielka kręgu, członek, obcy, moderator klubu ani administrator innego najemcy');
SELECT is(
  (SELECT concat_ws(' # ', q ->> 'reporter_name', q ->> 'details', q ->> 'conversation_id', q -> 'message_snapshot' ->> 'body')
     FROM pg_temp.queue(8) q WHERE q ->> 'message_id' = pg_temp.m(50)::text),
  'Anna # Dopisek Anny # c8c00000-0000-0000-0000-000000000001 # Wiadomość redaktorki',
  'administrator widzi zgłaszającą, dopisek i kopię wiadomości');
SELECT is(
  (SELECT q -> 'message_snapshot' ->> 'body' FROM pg_temp.queue(9) q WHERE q ->> 'message_id' = pg_temp.m(40)::text),
  'Fala spamu 40', 'redaktorka (rola czytająca wiadomości) widzi kopię cudzej wiadomości');
SELECT is(
  (SELECT concat_ws(' ', count(*) > 5, count(q ->> 'message_id') > 5, count(q ->> 'conversation_id'), count(q ->> 'message_snapshot'),
                    count(*) FILTER (WHERE q::text LIKE '%Fala spamu%'))
     FROM pg_temp.queue(10) q),
  't t 0 0 0', 'rola autora widzi, że zgłoszono wiadomość, ale nie rozmowę ani treść');
SELECT is(
  (SELECT q - 'id' - 'created_at' - 'total_count' FROM pg_temp.queue(9) q WHERE q ->> 'reported_id' = pg_temp.u(9)::text),
  jsonb_build_object('reporter_id', NULL, 'reporter_name', NULL, 'reported_id', pg_temp.u(9), 'reported_name', 'Edyta',
                     'reason', 'harassment', 'details', NULL, 'status', 'open', 'resolved_at', NULL, 'resolution_note', NULL,
                     'message_id', NULL, 'conversation_id', NULL, 'message_snapshot', NULL),
  'zgłoszona osoba z redakcji nie poznaje zgłaszającego, dopisku ani wskazanej wiadomości');

-- Notatka o rozstrzygnięciu często nazywa zgłaszającego.
SELECT pg_temp.send(51, 9, 'k', 'Druga wiadomość redaktorki');
SELECT pg_temp.report(1, pg_temp.m(51), 'spam');
SELECT pg_temp.act_as(8);
SELECT public.admin_resolve_user_report(
  (SELECT id FROM public.user_reports WHERE message_id = pg_temp.m(50)), 'resolved', 'Rozmowa z Anną');
SELECT pg_temp.act_as(9);
SELECT throws_ok($$SELECT public.admin_resolve_user_report(
  (SELECT id FROM public.user_reports WHERE message_id = pg_temp.m(51)), 'dismissed', 'Moja notatka')$$,
  'P0001', 'reports: report not found', 'zgłoszona osoba z redakcji nie rozstrzyga własnej sprawy');
-- Sprawy zamknięte samodzielnie, zanim weszła ta reguła, zostają w bazie.
UPDATE public.user_reports SET status = 'dismissed', resolved_by = pg_temp.u(9), resolved_at = now(), resolution_note = 'Moja notatka'
 WHERE message_id = pg_temp.m(51);
SELECT is(
  (SELECT string_agg(COALESCE(q ->> 'resolution_note', '-'), ', ' ORDER BY q ->> 'status')
     FROM pg_temp.queue(9, '') q WHERE q ->> 'reported_id' = pg_temp.u(9)::text),
  'Moja notatka, -', 'zgłoszona osoba z redakcji widzi swoją notatkę, ale nie notatkę innej osoby');
SELECT is(
  (SELECT q ->> 'resolution_note' FROM pg_temp.queue(8, 'resolved') q WHERE q ->> 'message_id' = pg_temp.m(50)::text),
  'Rozmowa z Anną', 'administrator nadal widzi notatkę o rozstrzygnięciu');

-- Dziennik moderacji klubu: ten sam zgłaszający, o jedną zakładkę dalej.
SELECT pg_temp.act_as(8);
SELECT set_config('c8.adm_thread', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('c8.group')::uuid, p_title => 'Wątek admina', p_body => 'Treść wątku administratora.')), true);
SELECT set_config('c8.adm_reply', (SELECT reply_id::text FROM public.club_reply(
  current_setting('c8.thread')::uuid, 'Odpowiedź administratora', NULL, false)), true);
SELECT pg_temp.act_as(1);
SELECT public.club_report_content('thread', current_setting('c8.adm_thread')::uuid, 'harassment', 'Dopisek: boję się'),
       public.club_report_content('reply', current_setting('c8.adm_reply')::uuid, 'spam', 'Drugi dopisek');
CREATE FUNCTION pg_temp.club_log(p_who integer) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act_as(p_who);
  RETURN (SELECT string_agg(concat_ws('/', l.target_type, COALESCE(l.moderator_name, '-'), l.reason), ', ' ORDER BY l.target_type DESC)
            FROM public.admin_club_moderation_log(current_setting('c8.club')::uuid, 100) l
           WHERE l.target_id IN (current_setting('c8.adm_thread')::uuid, current_setting('c8.adm_reply')::uuid));
END $$;
SELECT is(pg_temp.club_log(8), 'thread/-/harassment, reply/-/spam',
  'dziennik klubu nie mówi administratorowi, kto i z jakim dopiskiem zgłosił JEGO wpis');
INSERT INTO public.user_roles (user_id, role, tenant_id)
VALUES (pg_temp.u(24), 'admin', 'c8000000-0000-0000-0000-0000000000a0');
SELECT is(pg_temp.club_log(24), 'thread/Anna/harassment: Dopisek: boję się, reply/Anna/spam: Drugi dopisek',
  'drugi administrator widzi zgłaszającą i dopisek, więc zgłoszenie ma kto rozpatrzyć');
SELECT is(
  (SELECT string_agg(COALESCE(l.moderator_name, '-'), ',') FROM public.admin_club_moderation_log(current_setting('c8.club')::uuid, 100) l
    WHERE l.target_id = current_setting('c8.thread')::uuid AND l.action = 'report'),
  'Anna', 'zgłoszenie cudzego wpisu zostaje w dzienniku bez zmian');
SELECT is(pg_temp.club_log(1), NULL, 'osoba bez uprawnień administratora nadal nie widzi dziennika');

-- Wiersze z jednej chwili (tu wszystkie z jednej transakcji) mają stałą kolejność.
SELECT pg_temp.act_as(8);
SELECT is(
  (SELECT array_agg(l.id ORDER BY s.i) FROM generate_series(0, 60) s(i)
    CROSS JOIN LATERAL public.admin_list_user_reports('', 1, s.i) l),
  (SELECT array_agg(r.id ORDER BY r.created_at DESC, r.id DESC) FROM public.user_reports r
    WHERE r.tenant_id = 'c8000000-0000-0000-0000-0000000000a0'),
  'strony kolejki po jednym wierszu dają cały zbiór w stałej kolejności, bez powtórek');
SET LOCAL track_functions = 'all';
CREATE FUNCTION pg_temp.role_checks(p_limit integer) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_before bigint := COALESCE(pg_stat_get_xact_function_calls('public.has_role(uuid, public.app_role)'::regprocedure), 0);
BEGIN
  PERFORM public.admin_list_user_reports('', p_limit, 0);
  RETURN pg_stat_get_xact_function_calls('public.has_role(uuid, public.app_role)'::regprocedure) - v_before;
END $$;
SELECT ok(pg_temp.role_checks(1) > 0 AND pg_temp.role_checks(100) = pg_temp.role_checks(1),
  'liczba sprawdzeń roli nie zależy od liczby wierszy na stronie');
RESET track_functions;

-- ----------------------------------------------------------------------------
-- 5. Sprzątanie rozmów znikających
-- ----------------------------------------------------------------------------
SELECT pg_temp.report(2, pg_temp.m(9), 'other');
SELECT is(
  (SELECT (r.message_snapshot ->> 'expires_at')::timestamptz FROM public.user_reports r WHERE r.message_id = pg_temp.m(9)),
  now() + interval '1 day', 'kopia z rozmowy znikającej jest oznaczona terminem znikania');
SELECT pg_temp.reset();
ALTER TABLE public.messages DISABLE TRIGGER messages_guard;
SELECT pg_temp.send(60, 1, 't', '@wm-bartek w kręgu znikającym'), pg_temp.send(61, 1, 'k', '@wm-bartek w zwykłym kręgu');
ALTER TABLE public.messages ENABLE TRIGGER messages_guard;
UPDATE public.notifications SET created_at = now() - interval '2 days' WHERE tenant_id = 'c8000000-0000-0000-0000-0000000000a0';
UPDATE public.messages SET expires_at = now() - interval '1 hour' WHERE conversation_id = pg_temp.c('t');
SELECT throws_ok($$SELECT pg_temp.report(7, pg_temp.m(60), 'spam')$$, 'P0001', 'reports: message not available',
  'wygasłej wiadomości nie da się zgłosić, nawet zanim posprząta ją zadanie');
SELECT is(public.chat_purge_expired_messages(), 2, 'sprzątanie usuwa obie wygasłe wiadomości');
SELECT is(
  (SELECT string_agg(DISTINCT right(split_part(n.href, '&m=', 1), 2) || ':' || n.icon, ', ') FROM public.notifications n
    WHERE n.user_id = pg_temp.u(2)),
  '01:at-sign', 'znika powiadomienie o wzmiance z kręgu znikającego, zostaje wzmianka ze zwykłego');
SELECT is(
  (SELECT r.message_snapshot ->> 'body' FROM public.user_reports r WHERE r.message_id = pg_temp.m(9)),
  '@wm-bartek hasło to jaskółka', 'kopia zgłoszonej wiadomości przeżywa sprzątanie');

-- ----------------------------------------------------------------------------
-- 6. Awaria obsługi wzmianek (na końcu: podmienia `process_mentions`)
-- ----------------------------------------------------------------------------
DELETE FROM public.user_blocks WHERE tenant_id = 'c8000000-0000-0000-0000-0000000000a0';
CREATE OR REPLACE FUNCTION public.process_mentions(p_tenant_id uuid, p_source_type text, p_source_id text, p_body text,
  p_actor_id uuid, p_kind text, p_href text, p_actor_label text DEFAULT NULL::text, p_record_actor boolean DEFAULT true)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  RAISE EXCEPTION 'awaria testowa';
END $$;
SELECT pg_temp.reset();
SET LOCAL client_min_messages = error;
SELECT lives_ok($$SELECT pg_temp.send(70, 1, 'k', '@wm-bartek mimo awarii')$$, 'awaria wzmianek nie zatrzymuje wiadomości');
RESET client_min_messages;
SELECT is(pg_temp.deliveries(), 'Bartek:zwykłe, Grzegorz:zwykłe, Edyta:zwykłe',
  'przy awarii wzmianek wspomniany dostaje zwykłe powiadomienie, a nie ciszę');

SELECT * FROM finish();
ROLLBACK;
