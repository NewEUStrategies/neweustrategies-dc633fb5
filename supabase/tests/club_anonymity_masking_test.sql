-- ============================================================================
-- pgTAP: tożsamość chroniona w klubach (migracje 20261221120000,
-- 20261221120100 i 20261221120200).
--
-- Co przybija:
--   * LOGIKĘ TRÓJWARTOŚCIOWĄ: `user_id <> auth.uid()` dawało gościowi NULL,
--     więc `club_reaction_actors` oddawała nazwiska reagujących w trybie
--     Chatham House. Gość nie ma teraz EXECUTE, a sama maska jest odporna na
--     NULL (sekcja 2 woła funkcję bez tożsamości jako właściciel).
--   * TRYB TRZYPOZIOMOWY: wątek nadpisuje dział, dział nadpisuje klub. Wątek
--     zaostrzony do 'chatham' w jawnym dziale nie zdradza autora na liście,
--     w strumieniu, w przestrzeni wątku, w powiadomieniu ani w zdarzeniu.
--   * BRAMKĘ DZIAŁU: dział z własną widocznością nie wychodzi do gościa ani
--     do zalogowanego spoza klubu żadną z list.
--   * SYGNAŁY POŚREDNIE: „już tu jest", dorobek eksperta i kropka obecności
--     liczą wyłącznie wpisy podpisane.
--   * PARĘ ALIAS = NAZWISKO: ten sam wpis ma w każdym RPC ten sam podpis,
--     licznik osób to liczba widocznych podpisów, zgłoszenie wpisu i data
--     dołączenia do klubu nie wskazują autora aliasu.
--   * OBIETNICĘ WSTECZ: wątek napisany jako poufny zostaje poufny po
--     przeniesieniu i po poluzowaniu trybu działu albo klubu.
--   * ZAOSTRZENIE TRYBU: wpis, który stał już pod nazwiskiem, nie dostaje aliasu
--     wspólnego z anonimowymi ani z nowymi wpisami tej samej osoby.
--   * COFNIĘCIE POMYŁKI: zaostrzenie, pod którym nikt nic nie napisał, da się
--     odwrócić razem z podpisami; wątek z nowym śladem zostaje poufny.
--
-- Role: gość (anon), obcy (zalogowany spoza klubu, czytelnik z ograniczonym
-- dostępem do działów), członek, autorka wątków, moderator, administrator.
-- ============================================================================
BEGIN;
SELECT plan(102);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain)
VALUES ('ca000000-0000-0000-0000-0000000000a0', 'Club anonymity', 'club-anonymity', 'club-anonymity.example');

INSERT INTO auth.users (id, email)
SELECT ('ca000000-0000-0000-0000-00000000000' || i)::uuid, 'ca-' || i || '@test.local'
  FROM generate_series(1, 6) i;

INSERT INTO public.profiles (id, tenant_id, display_name, slug, discoverable)
VALUES ('ca000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-0000000000a0', 'CA Admin', 'ca-admin', true),
       ('ca000000-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-0000000000a0', 'CA Autorka', 'ca-autorka', true),
       ('ca000000-0000-0000-0000-000000000003', 'ca000000-0000-0000-0000-0000000000a0', 'CA Reagujący', 'ca-reagujacy', true),
       ('ca000000-0000-0000-0000-000000000004', 'ca000000-0000-0000-0000-0000000000a0', 'CA Moderator', 'ca-moderator', true),
       ('ca000000-0000-0000-0000-000000000005', 'ca000000-0000-0000-0000-0000000000a0', 'CA Członek', 'ca-czlonek', true),
       ('ca000000-0000-0000-0000-000000000006', 'ca000000-0000-0000-0000-0000000000a0', 'CA Obcy', 'ca-obcy', true);

INSERT INTO public.user_roles (user_id, role, tenant_id)
VALUES ('ca000000-0000-0000-0000-000000000001', 'admin', 'ca000000-0000-0000-0000-0000000000a0');

CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', 'ca000000-0000-0000-0000-00000000000' || p_n,
                                'role', 'authenticated')::text END, true)
$$;
SELECT set_config('request.headers', '{"x-tenant-host":"club-anonymity.example"}', true);

-- ----------------------------------------------------------------------------
-- 0. Klub publiczny z aliasami (działy: otwarty, prywatny, poufny) oraz klub
--    w pełni podpisany (na ranking autorów)
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT set_config('ca.club', public.admin_club_upsert(
  '{"slug":"ca-aliasy","name_pl":"CA aliasy","name_en":"CA aliases","visibility":"public","status":"active","attribution_mode":"anonymous_allowed","who_can_post":"members"}'::jsonb)::text, true);
SELECT set_config('ca.club_signed', public.admin_club_upsert(
  '{"slug":"ca-podpisany","name_pl":"CA podpisany","name_en":"CA signed","visibility":"public","status":"active","attribution_mode":"attributed","who_can_post":"members"}'::jsonb)::text, true);
SELECT set_config('ca.g_' || g.key, public.admin_club_group_upsert(
         jsonb_build_object('club_id', current_setting('ca.' || g.club), 'slug', 'ca-' || g.key,
                            'name_pl', 'CA ' || g.key, 'name_en', 'CA ' || g.key, 'status', 'active') || g.extra)::text, true)
  FROM (VALUES ('open', 'club', '{}'::jsonb),
               ('priv', 'club', '{"visibility":"private"}'::jsonb),
               ('chat', 'club', '{"attribution_mode":"chatham"}'::jsonb),
               ('sign', 'club_signed', '{}'::jsonb)) AS g(key, club, extra);
SELECT public.admin_club_member_upsert(current_setting('ca.' || c.club)::uuid, m.uid, m.role, 'active', NULL)
  FROM (VALUES ('club'), ('club_signed')) c(club)
 CROSS JOIN (VALUES ('ca000000-0000-0000-0000-000000000002'::uuid, 'member'),
                    ('ca000000-0000-0000-0000-000000000003'::uuid, 'member'),
                    ('ca000000-0000-0000-0000-000000000004'::uuid, 'moderator'),
                    ('ca000000-0000-0000-0000-000000000005'::uuid, 'member')) m(uid, role);

-- Wątki autorki. `thr` jest zaostrzony NA POZIOMIE WĄTKU w dziale z aliasami.
SELECT pg_temp.act_as(2);
SELECT set_config('ca.t_open', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('ca.g_open')::uuid, p_title => 'CA wątek jawny', p_body => 'Treść wątku jawnego.')), true);
SELECT set_config('ca.t_thr', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('ca.g_open')::uuid, p_title => 'CA wątek poufny',
  p_body => 'Treść wątku poufnego, @ca-czlonek zobacz.', p_attribution_mode => 'chatham')), true);
SELECT set_config('ca.t_chat', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('ca.g_chat')::uuid, p_title => 'CA wątek działu poufnego', p_body => 'Treść wątku działu poufnego.')), true);
SELECT set_config('ca.t_priv', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('ca.g_priv')::uuid, p_title => 'CA wątek działu prywatnego', p_body => 'Treść działu prywatnego.')), true);
SELECT set_config('ca.t_anon', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('ca.g_open')::uuid, p_title => 'CA wątek z aliasem', p_body => 'Treść wątku z aliasem.',
  p_kind => 'question', p_anonymous => true)), true);
SELECT pg_temp.act_as(4);
SELECT set_config('ca.t_sign', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('ca.g_sign')::uuid, p_title => 'CA podpisany', p_body => 'Treść wątku podpisanego.')), true);
SELECT set_config('ca.t_sthr', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('ca.g_sign')::uuid, p_title => 'CA poufny w podpisanym', p_body => 'Treść wątku poufnego.',
  p_attribution_mode => 'chatham')), true);

-- Reagujący (3): odpowiada wszędzie, w wątku z aliasem anonimowo; reaguje na
-- wątki. Autorka (2): w klubie podpisanym pisze TYLKO w wątku poufnym.
SELECT pg_temp.act_as(3);
SELECT set_config('ca.r_' || x.k, (SELECT reply_id::text FROM public.club_reply(
         current_setting('ca.t_' || x.k)::uuid, 'Odpowiedź reagującego ' || x.k, NULL, x.k = 'anon')), true)
  FROM (VALUES ('open'), ('thr'), ('chat'), ('priv'), ('anon')) x(k);
-- Limit serii odpowiedzi (okno minutowe): pierwsza piątka cofnięta o godzinę.
UPDATE public.club_replies SET created_at = now() - interval '1 hour'
 WHERE author_id = 'ca000000-0000-0000-0000-000000000003';
SELECT public.club_reply(current_setting('ca.t_' || x.k)::uuid, 'Odpowiedź reagującego ' || x.k, NULL, false)
  FROM (VALUES ('sign'), ('sthr')) x(k);
SELECT public.club_react('thread', current_setting('ca.t_' || x.k)::uuid, 'insightful')
  FROM (VALUES ('open'), ('thr'), ('chat'), ('priv')) x(k);
SELECT pg_temp.act_as(2);
SELECT public.club_reply(current_setting('ca.t_sthr')::uuid, 'Odpowiedź autorki w wątku poufnym', NULL, false);
SELECT public.club_react('reply', current_setting('ca.r_' || x.k)::uuid, 'thanks')
  FROM (VALUES ('open'), ('thr'), ('chat')) x(k);

-- Pytania: na jedno w wątku z aliasem odpowiada autorka, na drugie moderator.
SELECT pg_temp.act_as(5);
SELECT set_config('ca.q_author', public.club_thread_question_ask(current_setting('ca.t_anon')::uuid, 'Pytanie do autorki wątku?')::text, true);
SELECT set_config('ca.q_mod', public.club_thread_question_ask(current_setting('ca.t_anon')::uuid, 'Pytanie do moderacji?')::text, true);
SELECT pg_temp.act_as(2);
SELECT public.club_thread_question_answer(current_setting('ca.q_author')::uuid, 'Odpowiedź autorki wątku.');
SELECT pg_temp.act_as(4);
SELECT public.club_thread_question_answer(current_setting('ca.q_mod')::uuid, 'Odpowiedź moderatora.');

-- Czas wpisów rozsunięty, żeby dało się odróżnić podpisane od poufnych:
-- wpisy podpisane reagującego sprzed trzech dni, reszta z tej chwili.
UPDATE public.club_replies SET created_at = now() - interval '3 days'
 WHERE id = ANY(ARRAY[current_setting('ca.r_open'), current_setting('ca.r_priv')]::uuid[]);

INSERT INTO public.club_member_expertise (club_id, user_id, topic, tenant_id)
SELECT current_setting('ca.club')::uuid, u, 'energy', 'ca000000-0000-0000-0000-0000000000a0'
  FROM unnest(ARRAY['ca000000-0000-0000-0000-000000000003', 'ca000000-0000-0000-0000-000000000005']::uuid[]) u;
UPDATE public.club_threads SET topic = 'energy' WHERE club_id = current_setting('ca.club')::uuid;

CREATE TEMP TABLE ca_ids AS
SELECT k, current_setting('ca.t_' || k)::uuid AS tid, current_setting('ca.r_' || k)::uuid AS rid
  FROM (VALUES ('open'), ('thr'), ('chat'), ('priv'), ('anon')) v(k);
GRANT SELECT ON ca_ids TO anon, authenticated;

-- Zbiór "wątek:nazwisko" albo "wątek:-", żeby porażka mówiła, CO wyciekło.
CREATE FUNCTION pg_temp.actors(p_type text) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(i.k || ':' || COALESCE(a.display_name, '-'), ',' ORDER BY i.k), '')
    FROM public.club_reaction_actors(p_type,
           (SELECT array_agg(CASE WHEN p_type = 'thread' THEN tid ELSE rid END) FROM ca_ids)) a
    JOIN ca_ids i ON a.target_id = CASE WHEN p_type = 'thread' THEN i.tid ELSE i.rid END
$$;
CREATE FUNCTION pg_temp.listed() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(i.k || ':' || COALESCE(l.author_name, '-'), ',' ORDER BY i.k), '')
    FROM public.club_threads_list(current_setting('ca.club')::uuid) l
    JOIN ca_ids i ON i.tid = l.id
$$;

-- ----------------------------------------------------------------------------
-- 1. Granty
-- ----------------------------------------------------------------------------
SELECT ok(NOT has_function_privilege('anon', 'public.club_reaction_actors(text, uuid[], integer)', 'EXECUTE'),
  'gość nie wykona club_reaction_actors');
SELECT ok(has_function_privilege('authenticated', 'public.club_reaction_actors(text, uuid[], integer)', 'EXECUTE'),
  'zalogowany wykona club_reaction_actors');
SELECT ok(has_function_privilege('anon', 'public.club_reactions_for(text, uuid[])', 'EXECUTE'),
  'gość dalej czyta same liczniki reakcji');
SELECT is(
  (SELECT COALESCE(string_agg(p.proname, ',' ORDER BY p.proname), '-')
     FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
    WHERE p.pronamespace = 'public'::regnamespace AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'
      AND p.proname IN ('club_reaction_actors', 'club_threads_list', 'club_thread_access', 'club_activity_feed',
                        'club_workspace_stats', 'club_thread_questions_list', 'club_thread_seam_context')),
  '-', 'PUBLIC nie wykonuje żadnej z poprawionych funkcji');

-- ----------------------------------------------------------------------------
-- 2. Reagujący
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$SELECT * FROM public.club_reaction_actors('thread', ARRAY['ca000000-0000-0000-0000-0000000000ff']::uuid[])$$,
  '42501', NULL, 'wywołanie jako gość kończy się odmową');
RESET ROLE;
-- Ta sama tożsamość (brak), ale z prawem wykonania: maska ma się bronić sama.
SELECT is(pg_temp.actors('thread'), 'chat:-,open:CA Reagujący,thr:-',
  'bez tożsamości maska działa (NULL nie otwiera nazwiska), dział prywatny nie wychodzi');
SELECT is(pg_temp.actors('reply'), 'chat:-,open:CA Autorka,thr:-',
  'bez tożsamości maska działa także pod odpowiedziami');
SELECT is(
  (SELECT count(*)::int FROM public.club_reaction_actors('thread', (SELECT array_agg(tid) FROM ca_ids))
    WHERE is_me IS DISTINCT FROM false),
  0, 'is_me jest prawdą albo fałszem, nigdy NULL');
SELECT is(
  (SELECT count(*)::int FROM public.club_reaction_actors('thread', (SELECT array_agg(tid) FROM ca_ids))
    WHERE display_name IS NULL AND (user_id IS NOT NULL OR slug IS NOT NULL OR avatar_url IS NOT NULL OR headline IS NOT NULL)),
  0, 'zamaskowany wiersz nie niesie żadnego pola tożsamości');

SELECT pg_temp.act_as(5);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.actors('thread'), 'chat:-,open:CA Reagujący,priv:CA Reagujący,thr:-',
  'członek: tryb wątku i tryb działu maskują, dział prywatny jest czytelny');
RESET ROLE;
SELECT pg_temp.act_as(6);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.actors('thread'), 'chat:-,open:CA Reagujący,thr:-',
  'zalogowany spoza klubu nie dostaje reagujących z działu prywatnego');
RESET ROLE;
SELECT pg_temp.act_as(3);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT string_agg(i.k || ':' || a.display_name || ':' || a.is_me, ',' ORDER BY i.k)
     FROM public.club_reaction_actors('thread', (SELECT array_agg(tid) FROM ca_ids)) a
     JOIN ca_ids i ON i.tid = a.target_id),
  'chat:CA Reagujący:true,open:CA Reagujący:true,priv:CA Reagujący:true,thr:CA Reagujący:true',
  'reagujący widzi własną reakcję także w trybie poufnym');
SELECT is(pg_temp.actors('reply'), 'chat:-,open:CA Autorka,thr:-',
  'reagujący nie widzi cudzych reakcji pod własną odpowiedzią w trybie poufnym');
RESET ROLE;
SELECT pg_temp.act_as(4);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.actors('thread'), 'chat:-,open:CA Reagujący,priv:CA Reagujący,thr:-',
  'moderator nie dostaje nazwisk tą drogą (ujawnia wyłącznie club_moderator_reveal_author)');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 3. Listy wątków i strumień
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT is(pg_temp.listed(), 'anon:-,chat:-,open:CA Autorka,thr:-',
  'gość: bez działu prywatnego, wątek poufny bez nazwiska');
SELECT is(
  (SELECT count(*)::int FROM public.club_threads_list(current_setting('ca.club')::uuid) l
    WHERE l.author_name IS NULL
      AND (l.author_id IS NOT NULL OR l.author_slug IS NOT NULL OR l.author_avatar IS NOT NULL OR l.author_alias IS NULL)),
  0, 'wątek bez nazwiska nie niesie żadnego pola autora i ma alias');
SELECT is(
  (SELECT COALESCE(string_agg(i.k || ':' || COALESCE(f.author_name, '-'), ',' ORDER BY i.k), '')
     FROM public.club_activity_feed(30, 'new', NULL, 10) f JOIN ca_ids i ON i.tid = f.thread_id),
  'anon:-,chat:-,open:CA Autorka,thr:-', 'strumień aktywności maskuje według trybu wątku');
RESET ROLE;
SELECT pg_temp.act_as(6);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.listed(), 'anon:-,chat:-,open:CA Autorka,thr:-',
  'zalogowany spoza klubu nie dostaje wątku działu prywatnego');
SELECT is(
  (SELECT count(*)::int FROM public.club_threads_list(current_setting('ca.club')::uuid, current_setting('ca.g_priv')::uuid)),
  0, 'dział prywatny wskazany wprost też milczy');
RESET ROLE;
SELECT pg_temp.act_as(5);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.listed(), 'anon:-,chat:-,open:CA Autorka,priv:CA Autorka,thr:-',
  'członek widzi dział prywatny, wątek poufny dalej bez nazwiska');
RESET ROLE;
SELECT pg_temp.act_as(4);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.listed(), 'anon:-,chat:-,open:CA Autorka,priv:CA Autorka,thr:-',
  'moderator widzi wszystkie działy i te same maski');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 4. Przestrzeń wątku (club_thread_access)
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT is(
  (SELECT count(*)::int FROM ca_ids i CROSS JOIN LATERAL public.club_thread_participants(i.tid) p
    WHERE i.k IN ('thr', 'chat', 'anon')
      AND (p.user_id IS NOT NULL OR p.display_name IS NOT NULL OR p.profile_slug IS NOT NULL
           OR p.participant_key LIKE 'user:%')),
  0, 'uczestnicy wątku poufnego i z aliasem bez tożsamości');
SELECT is(
  (SELECT count(*)::int FROM ca_ids i CROSS JOIN LATERAL public.club_thread_participants(i.tid) p
    WHERE i.k = 'open' AND p.display_name IN ('CA Autorka', 'CA Reagujący')),
  2, 'uczestnicy wątku jawnego dalej z nazwiskiem');
SELECT ok(
  (SELECT bool_and(s.author_label NOT LIKE 'CA %')
     FROM public.club_thread_search((SELECT tid FROM ca_ids WHERE k = 'thr'), 'odpowiedź') s),
  'szukanie w wątku poufnym podpisuje trafienia aliasem');
RESET ROLE;
SELECT pg_temp.act_as(5);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT string_agg(COALESCE(q.answered_by_name, '-'), ',' ORDER BY COALESCE(q.answered_by_name, '-'))
     FROM public.club_thread_questions_list((SELECT tid FROM ca_ids WHERE k = 'anon')) q),
  '-,CA Moderator', 'odpowiedź autorki wątku z aliasem jest bez nazwiska, odpowiedź moderatora z nazwiskiem');
SELECT is(
  (SELECT count(*)::int FROM public.club_thread_questions_list((SELECT tid FROM ca_ids WHERE k = 'anon')) q
    WHERE q.answered_by_name IS NULL AND q.answered_by_id IS NOT NULL),
  0, 'bez nazwiska odpowiadającego nie ma też jego identyfikatora');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 5. Powiadomienie i zdarzenia domenowe
-- ----------------------------------------------------------------------------
SELECT is(
  (SELECT count(*)::int FROM public.notifications n
    WHERE n.user_id = 'ca000000-0000-0000-0000-000000000005' AND n.href LIKE '%/t/ca-watek-poufny%'),
  1, 'wzmianka w wątku poufnym dociera');
SELECT is(
  (SELECT count(*)::int FROM public.notifications n
    WHERE n.user_id = 'ca000000-0000-0000-0000-000000000005' AND n.href LIKE '%/t/ca-watek-poufny%'
      AND concat_ws(' ', n.title_pl, n.title_en, n.body_pl, n.body_en) LIKE '%CA Autorka%'),
  0, 'powiadomienie o wzmiance nie podaje autorki wątku poufnego');
SELECT is(
  (SELECT count(*)::int FROM public.domain_events e
    WHERE e.aggregate_id IN (SELECT tid::text FROM ca_ids WHERE k IN ('thr', 'chat', 'anon')
                             UNION ALL SELECT rid::text FROM ca_ids WHERE k IN ('thr', 'chat', 'anon'))
      AND e.actor_id IS NOT NULL),
  0, 'zdarzenia domenowe wątków chronionych nie mają aktora');

-- ----------------------------------------------------------------------------
-- 6. Sygnały pośrednie przy nazwisku
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(5);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT string_agg(i.k || ':' || e.in_thread, ',' ORDER BY i.k)
     FROM ca_ids i CROSS JOIN LATERAL public.club_thread_experts(i.tid) e
    WHERE e.user_id = 'ca000000-0000-0000-0000-000000000003'),
  'anon:false,chat:false,open:true,priv:true,thr:false',
  '„już tu jest" zapala się wyłącznie od wpisu podpisanego');
SELECT is(
  (SELECT thread_count || '/' || reply_count || '/' || (last_active_at < now() - interval '2 days')
     FROM public.club_experts_list(current_setting('ca.club')::uuid)
    WHERE user_id = 'ca000000-0000-0000-0000-000000000003'),
  '0/2/true', 'dorobek i ostatnia aktywność eksperta liczą tylko wpisy podpisane');
SELECT is(
  (SELECT f->>'is_active' FROM public.club_roster_signal(current_setting('ca.club')::uuid) s,
          jsonb_array_elements(s.faces) f
    WHERE f->>'user_id' = 'ca000000-0000-0000-0000-000000000003'),
  'false', 'świeży wpis z aliasem nie zapala kropki przy nazwisku');
SELECT is(
  (SELECT f->>'is_active' FROM public.club_roster_signal(current_setting('ca.club')::uuid) s,
          jsonb_array_elements(s.faces) f
    WHERE f->>'user_id' = 'ca000000-0000-0000-0000-000000000002'),
  'true', 'świeży wpis podpisany zapala kropkę');
SELECT is(
  (SELECT active_24h FROM public.club_roster_signal(current_setting('ca.club')::uuid)),
  1, 'licznik aktywnych liczy to samo co kropki - wpis z aliasem go nie podnosi');
SELECT is(
  (SELECT string_agg(c->>'name', ',') FROM public.club_workspace_stats(current_setting('ca.club_signed')::uuid) s,
          jsonb_array_elements(s.top_contributors) c),
  'CA Reagujący', 'ranking autorów pomija osobę, która pisała tylko w wątku poufnym');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 7. Przekrój klubu a dział prywatny
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT is(
  (SELECT threads_total || ':' || (group_breakdown::text LIKE '%CA priv%') FROM public.club_workspace_stats(current_setting('ca.club')::uuid)),
  '4:false', 'gość nie poznaje nazwy ani ruchu działu prywatnego');
RESET ROLE;
SELECT pg_temp.act_as(5);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT threads_total || ':' || (group_breakdown::text LIKE '%CA priv%') FROM public.club_workspace_stats(current_setting('ca.club')::uuid)),
  '5:true', 'członek widzi pełny przekrój');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 8. Panel administracji
-- ----------------------------------------------------------------------------
UPDATE public.club_replies SET status = 'pending' WHERE id = current_setting('ca.r_thr')::uuid;
SELECT pg_temp.act_as(1);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT attribution_mode FROM public.admin_club_threads(current_setting('ca.club')::uuid)
    WHERE id = current_setting('ca.t_thr')::uuid),
  'chatham', 'lista administracyjna podaje tryb wątku, więc panel ostrzega o ochronie');
SELECT is(
  (SELECT count(*)::int FROM public.admin_club_replies(current_setting('ca.t_thr')::uuid)
    WHERE author_id IS NOT NULL OR author_name IS NOT NULL),
  0, 'odpowiedzi wątku poufnego bez nazwiska także w panelu');
SELECT is(
  (SELECT COALESCE(author_name, '-') || ':' || is_anonymous FROM public.admin_club_moderation_queue(current_setting('ca.club')::uuid)
    WHERE target_id = current_setting('ca.r_thr')::uuid),
  '-:true', 'kolejka moderacji maskuje autora wpisu z wątku poufnego');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 9. Ten sam wpis, ten sam podpis: wątek z aliasem, w którym autorka (2)
--    i reagujący (3) piszą także pod nazwiskiem
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(3);
SELECT set_config('ca.s3', (SELECT reply_id::text FROM public.club_reply(
  current_setting('ca.t_anon')::uuid, 'Odpowiedź podpisana reagującego', NULL, false)), true);
SELECT pg_temp.act_as(2);
SELECT set_config('ca.s2', (SELECT reply_id::text FROM public.club_reply(
  current_setting('ca.t_anon')::uuid, 'Odpowiedź podpisana autorki', NULL, false)), true);
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT is(
  (SELECT string_agg(s.author_label, ',' ORDER BY s.author_label)
     FROM public.club_thread_search(current_setting('ca.t_anon')::uuid, 'podpisana') s
    WHERE s.section = 'reply'),
  'CA Autorka,CA Reagujący', 'szukanie: podpisana odpowiedź ma nazwisko, a nie alias jej autora');
SELECT is(
  (SELECT count(*)::int
     FROM public.club_thread_search(current_setting('ca.t_anon')::uuid, 'odpowiedź', 100) s
     JOIN public.club_replies_list(current_setting('ca.t_anon')::uuid) l ON l.id = s.item_id
    WHERE s.author_label IS DISTINCT FROM COALESCE(l.author_name, l.author_alias)),
  0, 'szukanie i lista odpowiedzi podpisują każdy wpis tak samo');
SELECT is(
  (SELECT string_agg(COALESCE(p.display_name, 'alias') || ':' || p.is_thread_author || ':' || p.reply_count, ','
                     ORDER BY COALESCE(p.display_name, 'alias') COLLATE "C", p.is_thread_author, p.reply_count)
     FROM public.club_thread_participants(current_setting('ca.t_anon')::uuid) p),
  'CA Autorka:false:1,CA Reagujący:false:1,alias:false:0,alias:false:1,alias:true:0',
  'uczestnicy: podpisana odpowiedź nie dokłada się do wiersza aliasu');
SELECT is(
  (SELECT v.participant_count FROM public.club_threads_list(current_setting('ca.club')::uuid) v
    WHERE v.id = current_setting('ca.t_anon')::uuid),
  (SELECT (count(DISTINCT author_name) + count(DISTINCT author_alias))::int
     FROM public.club_replies_list(current_setting('ca.t_anon')::uuid)),
  'licznik uczestników wątku = widoczne nazwiska i aliasy');
RESET ROLE;

-- Jeden dzień, jedna osoba, dwa podpisy: nazwisko i alias.
UPDATE public.club_replies SET created_at = current_date - 20 + interval '10 hours'
 WHERE id IN (current_setting('ca.r_anon')::uuid, current_setting('ca.s3')::uuid);
-- Ten sam dzień, dwa wątki poufne, jedna osoba: dwa aliasy, których nic nie łączy.
UPDATE public.club_replies SET created_at = current_date - 25 + interval '10 hours', status = 'visible'
 WHERE id IN (current_setting('ca.r_thr')::uuid, current_setting('ca.r_chat')::uuid);
UPDATE public.club_replies SET created_at = current_date - 28 + interval '10 hours'
 WHERE id = current_setting('ca.r_priv')::uuid;
UPDATE public.club_replies SET created_at = now() - interval '200 days'
 WHERE id IN (current_setting('ca.r_open')::uuid, current_setting('ca.s2')::uuid);
SET LOCAL ROLE anon;
SELECT is(
  (SELECT string_agg((current_date - day) || ':' || replies || ':' || participants, ',' ORDER BY day)
     FROM public.club_activity_series(current_setting('ca.club')::uuid, 30) WHERE replies > 0),
  '25:2:2,20:2:2', 'wykres dzienny: osoby liczone podpisami, bez ruchu działu prywatnego');
SELECT is(
  (SELECT active_participants FROM public.club_workspace_stats(current_setting('ca.club')::uuid, 30)),
  4, 'przekrój klubu: aktywni liczeni podpisami, nie kontami');
RESET ROLE;
SELECT pg_temp.act_as(5);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT string_agg((current_date - day) || ':' || replies || ':' || participants, ',' ORDER BY day)
     FROM public.club_activity_series(current_setting('ca.club')::uuid, 30) WHERE replies > 0),
  '28:1:1,25:2:2,20:2:2', 'członek widzi na wykresie także dział prywatny');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 10. Zgłoszenie wpisu nie jest wyrocznią autora
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(6);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(x.id)::int FROM (VALUES
     (public.club_report_content('reply', current_setting('ca.r_anon')::uuid, 'spam')),
     (public.club_report_content('reply', current_setting('ca.r_thr')::uuid, 'spam')),
     (public.club_report_content('thread', current_setting('ca.t_anon')::uuid, 'spam')),
     (public.club_report_content('thread', current_setting('ca.t_chat')::uuid, 'other', 'opis'))) x(id)),
  0, 'zgłoszenie wpisu chronionego nie oddaje identyfikatora powiązanego z osobą');
SELECT is((SELECT count(*)::int FROM public.user_reports_export_my_data()), 0,
  'eksport zgłaszającego nie zawiera autora zgłoszonego wpisu chronionego');
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.club_moderation_log
    WHERE action = 'report' AND moderator_id = 'ca000000-0000-0000-0000-000000000006'),
  4, 'zgłoszenia wpisów chronionych trafiają do dziennika klubu');

-- Zgłoszenie sprzed migracji: wiersz z autorem aliasu i ślad o tym samym czasie.
INSERT INTO public.user_reports (id, tenant_id, reporter_id, reported_id, reason, created_at)
VALUES ('ca000000-0000-0000-0000-0000000000e1', 'ca000000-0000-0000-0000-0000000000a0',
        'ca000000-0000-0000-0000-000000000005', 'ca000000-0000-0000-0000-000000000003', 'spam', now() - interval '10 days');
INSERT INTO public.club_moderation_log (tenant_id, club_id, moderator_id, action, target_type, target_id, created_at)
VALUES ('ca000000-0000-0000-0000-0000000000a0', current_setting('ca.club')::uuid, 'ca000000-0000-0000-0000-000000000005',
        'report', 'reply', current_setting('ca.r_anon')::uuid, now() - interval '10 days');
SELECT pg_temp.act_as(5);
SET LOCAL ROLE authenticated;
SELECT isnt(public.club_report_content('reply', current_setting('ca.r_open')::uuid, 'spam'), NULL,
  'zgłoszenie wpisu podpisanego dalej trafia do kolejki osób');
SELECT is(
  (SELECT string_agg((e.id = 'ca000000-0000-0000-0000-0000000000e1') || ':' || COALESCE(e.reported_id::text, '-'), ','
                     ORDER BY e.created_at)
     FROM public.user_reports_export_my_data() e),
  'true:-,false:ca000000-0000-0000-0000-000000000003',
  'stare zgłoszenie aliasu bez osoby i nie skleja się ze zgłoszeniem wpisu podpisanego');
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM pg_proc p CROSS JOIN (VALUES ('anon'), ('authenticated')) r(rola)
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'club_report_hides_author'
      AND NOT has_function_privilege(r.rola, p.oid, 'EXECUTE')),
  2, 'klient nie zapyta wprost, czy zgłoszenie dotyczyło wpisu chronionego');

-- ----------------------------------------------------------------------------
-- 11. Data dołączenia do klubu nie wskazuje autora aliasu (administracja pisze
--     bez członkostwa, a wpis dopisuje ją do składu)
-- ----------------------------------------------------------------------------
DELETE FROM public.club_members
 WHERE user_id = 'ca000000-0000-0000-0000-000000000001' AND club_id = current_setting('ca.club')::uuid;
CREATE FUNCTION pg_temp.admin_in_club() RETURNS integer LANGUAGE sql AS $$
  SELECT count(*)::int FROM public.club_members
   WHERE user_id = 'ca000000-0000-0000-0000-000000000001' AND club_id = current_setting('ca.club')::uuid
$$;
SELECT pg_temp.act_as(1);
SELECT public.club_reply(current_setting('ca.t_open')::uuid, 'Alias administracji', NULL, true);
SELECT is(pg_temp.admin_in_club(), 0, 'odpowiedź z aliasem nie dopisuje autora do składu');
SELECT public.club_reply(current_setting('ca.t_thr')::uuid, 'Poufnie od administracji', NULL, false);
SELECT is(pg_temp.admin_in_club(), 0, 'odpowiedź w wątku poufnym nie dopisuje autora do składu');
SELECT public.club_create_thread(p_group_id => current_setting('ca.g_chat')::uuid,
  p_title => 'CA poufny administracji', p_body => 'Treść wątku poufnego administracji.');
SELECT is(pg_temp.admin_in_club(), 0, 'wątek w dziale poufnym nie dopisuje autora do składu');
SELECT set_config('ca.wall', (SELECT post_id::text FROM public.club_post_create(
  current_setting('ca.club')::uuid, current_setting('ca.g_chat')::uuid, NULL, 'Wpis na ścianie działu poufnego')), true);
SELECT is(pg_temp.admin_in_club(), 1, 'wpis na ścianie jest podpisany, więc dopisuje');
DELETE FROM public.club_members
 WHERE user_id = 'ca000000-0000-0000-0000-000000000001' AND club_id = current_setting('ca.club')::uuid;
SELECT public.club_post_comment_create(current_setting('ca.wall')::uuid, 'Komentarz w dziale poufnym');
SELECT is(pg_temp.admin_in_club(), 0, 'komentarz w dziale poufnym nie dopisuje autora do składu');
SELECT public.club_reply(current_setting('ca.t_open')::uuid, 'Podpisane od administracji', NULL, false);
SELECT is(pg_temp.admin_in_club(), 1, 'odpowiedź podpisana dopisuje jak dotąd');

-- ----------------------------------------------------------------------------
-- 12. Wątek napisany jako poufny zostaje poufny
-- ----------------------------------------------------------------------------
-- Dział `chat` poufny własnym trybem; drugi klub poufny trybem klubu.
SELECT set_config('ca.club_ch', public.admin_club_upsert(
  '{"slug":"ca-poufny","name_pl":"CA poufny","name_en":"CA chatham","visibility":"public","status":"active","attribution_mode":"chatham","who_can_post":"members"}'::jsonb)::text, true);
SELECT set_config('ca.g_' || k, public.admin_club_group_upsert(jsonb_build_object(
         'club_id', current_setting('ca.club_ch'), 'slug', 'ca-' || k, 'name_pl', 'CA ' || k, 'name_en', 'CA ' || k,
         'status', 'active') || extra)::text, true)
  FROM (VALUES ('dzi', '{}'::jsonb), ('del', '{}'::jsonb), ('jaw', '{"attribution_mode":"attributed"}'::jsonb)) v(k, extra);
SELECT set_config('ca.t_' || k, (SELECT id::text FROM public.club_create_thread(
         p_group_id => current_setting('ca.g_' || k)::uuid, p_title => 'CA dziedziczy ' || k, p_body => 'Treść wątku ' || k || '.')), true)
  FROM (VALUES ('dzi'), ('del')) v(k);
CREATE FUNCTION pg_temp.reply_alias(p_reply text) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  SELECT l.author_alias FROM public.club_replies r
   CROSS JOIN LATERAL public.club_replies_list(r.thread_id) l
   WHERE r.id = current_setting('ca.' || p_reply)::uuid AND l.id = r.id
$$;
SELECT set_config('ca.alias_chat', pg_temp.reply_alias('r_chat'), true);
SELECT public.admin_club_thread_move(current_setting('ca.t_chat')::uuid, current_setting('ca.g_open')::uuid);
SELECT public.admin_club_group_delete(current_setting('ca.g_del')::uuid, current_setting('ca.g_jaw')::uuid);
SELECT set_config('ca.t_zost', (SELECT id::text FROM public.club_threads
  WHERE group_id = current_setting('ca.g_chat')::uuid LIMIT 1), true);
SELECT public.admin_club_group_upsert(jsonb_build_object('id', current_setting('ca.g_chat'), 'attribution_mode', 'attributed'));
SELECT public.admin_club_upsert(jsonb_build_object('id', current_setting('ca.club_ch'), 'attribution_mode', 'attributed'));
CREATE FUNCTION pg_temp.author_of(p_key text) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(l.author_name, '-') || ':' || (l.author_alias IS NOT NULL)
    FROM unnest(ARRAY[current_setting('ca.club'), current_setting('ca.club_ch')]::uuid[]) c(id)
   CROSS JOIN LATERAL public.club_threads_list(c.id) l
   WHERE l.id = current_setting('ca.t_' || p_key)::uuid
$$;
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT is(pg_temp.author_of('chat'), '-:true', 'przeniesienie do jawnego działu nie odsłania autorki');
SELECT is(
  (SELECT count(*)::int FROM public.club_replies_list(current_setting('ca.t_chat')::uuid) WHERE author_name IS NOT NULL),
  0, 'odpowiedzi w przeniesionym wątku też zostają bez nazwisk');
SELECT is(pg_temp.reply_alias('r_chat'), current_setting('ca.alias_chat'),
  'wątek poufny od początku zachowuje dotychczasowe aliasy');
SELECT is(pg_temp.author_of('del'), '-:true', 'usunięcie działu z przeniesieniem wątków nie odsłania autorki');
SELECT is(pg_temp.author_of('zost'), '-:true', 'poluzowanie trybu działu nie odsłania starych wątków');
SELECT is(pg_temp.author_of('dzi'), '-:true', 'poluzowanie trybu klubu nie odsłania starych wątków');
RESET ROLE;
SELECT pg_temp.act_as(1);
SELECT set_config('ca.t_nowy', (SELECT id::text FROM public.club_create_thread(
  p_group_id => current_setting('ca.g_dzi')::uuid, p_title => 'CA nowy jawny', p_body => 'Treść nowego wątku.')), true);
SELECT is(pg_temp.author_of('nowy'), 'CA Admin:false', 'nowy wątek bierze już nowy tryb');

-- ----------------------------------------------------------------------------
-- 13. Stan wpisu: wyszukiwarka i panele wątku mają tę samą bramkę co wątek
--     i lista odpowiedzi. Wpis czekający na akceptację widzi autor i moderacja,
--     a ukryty wątek znika razem z przestrzenią roboczą.
-- ----------------------------------------------------------------------------
CREATE FUNCTION pg_temp.search_hits() RETURNS integer LANGUAGE sql AS $$
  SELECT count(*)::int FROM public.club_thread_search(current_setting('ca.t_sign')::uuid, 'reagującego')
$$;
CREATE FUNCTION pg_temp.faces() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(p.display_name || ':' || p.reply_count, ',' ORDER BY p.display_name)
         || '/' || (SELECT w.participant_count FROM public.club_thread_workspace(current_setting('ca.t_sign')::uuid) w)
    FROM public.club_thread_participants(current_setting('ca.t_sign')::uuid) p
$$;
UPDATE public.club_replies SET status = 'pending' WHERE thread_id = current_setting('ca.t_sign')::uuid;
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT is(pg_temp.search_hits(), 0, 'gość nie znajduje odpowiedzi czekającej na akceptację');
SELECT is(pg_temp.faces(), 'CA Moderator:0/1', 'gość nie widzi na liście uczestników autora odpowiedzi bez akceptacji');
RESET ROLE;
SELECT pg_temp.act_as(5);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.search_hits(), 0, 'członek nie znajduje cudzej odpowiedzi czekającej na akceptację');
SELECT is(pg_temp.faces(), 'CA Moderator:0/1', 'członek też go tam nie widzi');
RESET ROLE;
SELECT pg_temp.act_as(3);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.search_hits(), 1, 'autor znajduje swoją odpowiedź czekającą na akceptację');
SELECT is(pg_temp.faces(), 'CA Moderator:0,CA Reagujący:1/2', 'autor widzi siebie wśród uczestników od razu');
RESET ROLE;
SELECT pg_temp.act_as(4);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.search_hits(), 1, 'moderator znajduje odpowiedź czekającą na akceptację');
SELECT is(pg_temp.faces(), 'CA Moderator:0,CA Reagujący:1/2', 'moderator widzi go wśród uczestników');
RESET ROLE;
UPDATE public.club_replies SET status = 'visible' WHERE thread_id = current_setting('ca.t_sign')::uuid;
UPDATE public.club_threads SET status = 'hidden' WHERE id = current_setting('ca.t_sign')::uuid;
SELECT pg_temp.act_as(5);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.search_hits(), 0, 'członek nie przeszukuje ukrytego wątku');
SELECT is(
  (SELECT count(*)::int FROM public.club_thread_participants(current_setting('ca.t_sign')::uuid)),
  0, 'członek nie widzi uczestników ukrytego wątku');
RESET ROLE;
SELECT pg_temp.act_as(4);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.search_hits(), 1, 'moderator dalej przeszukuje ukryty wątek');
SELECT cmp_ok(
  (SELECT count(*)::int FROM public.club_thread_participants(current_setting('ca.t_sign')::uuid)),
  '>', 0, 'moderator dalej widzi uczestników ukrytego wątku');
RESET ROLE;
UPDATE public.club_threads SET status = 'open' WHERE id = current_setting('ca.t_sign')::uuid;

-- ----------------------------------------------------------------------------
-- 14. Zaostrzenie trybu: wpis podpisany traci nazwisko, ale czytelnicy je
--     pamiętają, więc jego alias nie może wskazać innych wpisów tej osoby.
--     Trzy drogi: tryb klubu, tryb działu, przeniesienie wątku.
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT set_config('ca.club_z', public.admin_club_upsert(
  '{"slug":"ca-zaostrzany","name_pl":"CA zaostrzany","name_en":"CA tightened","visibility":"public","status":"active","attribution_mode":"anonymous_allowed","who_can_post":"members"}'::jsonb)::text, true);
SELECT set_config('ca.g_' || k, public.admin_club_group_upsert(jsonb_build_object(
         'club_id', current_setting('ca.club_z'), 'slug', 'ca-' || k, 'name_pl', 'CA ' || k, 'name_en', 'CA ' || k,
         'status', 'active') || extra)::text, true)
  FROM (VALUES ('zklub', '{}'::jsonb), ('zdzial', '{}'::jsonb), ('zcel', '{"attribution_mode":"chatham"}'::jsonb)) v(k, extra);
SELECT public.admin_club_member_upsert(current_setting('ca.club_z')::uuid, ('ca000000-0000-0000-0000-00000000000' || n)::uuid, 'member', 'active', NULL)
  FROM (VALUES (2), (3)) v(n);
UPDATE public.club_threads SET created_at = now() - interval '2 days';
UPDATE public.club_replies SET created_at = now() - interval '2 days' WHERE created_at > now() - interval '2 days';

-- W każdym wątku: wpis otwierający autorki (2) z aliasem i jej odpowiedź
-- podpisana. Wątek `jawny` otwiera reagujący (3) pod nazwiskiem, a autorka
-- dokłada tam pytanie i źródło pod nazwiskiem oraz odpowiedź z aliasem.
CREATE TEMP TABLE ca_z (k text PRIMARY KEY, grp text, tid uuid, signed uuid, fresh uuid);
GRANT SELECT ON ca_z TO anon, authenticated;
SELECT pg_temp.act_as(2);
INSERT INTO ca_z (k, grp, tid)
SELECT v.k, v.grp, (SELECT id FROM public.club_create_thread(p_group_id => current_setting('ca.g_' || v.grp)::uuid,
         p_title => 'CA zaostrzany ' || v.k, p_body => 'Wpis otwierający z aliasem.', p_anonymous => true))
  FROM (VALUES ('klub', 'zklub'), ('dzial', 'zdzial'), ('przen', 'zklub')) v(k, grp);
UPDATE ca_z SET signed = (SELECT reply_id FROM public.club_reply(tid, 'Zaostrzany wpis podpisany', NULL, false));
SELECT pg_temp.act_as(3);
INSERT INTO ca_z (k, grp, tid)
SELECT 'jawny', 'zklub', (SELECT id FROM public.club_create_thread(p_group_id => current_setting('ca.g_zklub')::uuid,
         p_title => 'CA zaostrzany jawny', p_body => 'Wpis otwierający pod nazwiskiem.'));
SELECT set_config('ca.z_jawny_3', (SELECT reply_id::text FROM ca_z, public.club_reply(tid, 'Anonimowo od założyciela', NULL, true) WHERE k = 'jawny'), true);
SELECT pg_temp.act_as(2);
SELECT set_config('ca.z_jawny_2', (SELECT reply_id::text FROM ca_z, public.club_reply(tid, 'Zaostrzany wpis anonimowy', NULL, true) WHERE k = 'jawny'), true);
SELECT public.club_thread_question_ask(tid, 'Zaostrzany znak zapytania?') FROM ca_z WHERE k = 'jawny';
INSERT INTO public.club_thread_documents (tenant_id, club_id, thread_id, added_by, title, url)
SELECT 'ca000000-0000-0000-0000-0000000000a0', current_setting('ca.club_z')::uuid, tid,
       'ca000000-0000-0000-0000-000000000002', 'Źródło autorki', 'https://example.org/z' FROM ca_z WHERE k = 'jawny';
-- Podpisana odpowiedź, która w chwili zaostrzenia czeka na akceptację.
SELECT set_config('ca.z_pending', (SELECT reply_id::text FROM ca_z, public.club_reply(tid, 'Czekała na akceptację', NULL, false) WHERE k = 'klub'), true);
UPDATE public.club_replies SET created_at = now() - interval '1 hour' WHERE club_id = current_setting('ca.club_z')::uuid;
-- Własna chwila, bo alias rozpoznaje wpis po autorze i czasie, a transakcja testu stoi.
UPDATE public.club_replies SET status = 'pending', created_at = now() - interval '50 minutes'
 WHERE id = current_setting('ca.z_pending')::uuid;

SELECT pg_temp.act_as(1);
SELECT public.admin_club_thread_move(tid, current_setting('ca.g_zcel')::uuid) FROM ca_z WHERE k = 'przen';
SELECT public.admin_club_group_upsert(jsonb_build_object('id', current_setting('ca.g_zdzial'), 'attribution_mode', 'chatham'));
SELECT public.admin_club_upsert(jsonb_build_object('id', current_setting('ca.club_z'), 'attribution_mode', 'chatham'));
UPDATE public.club_replies SET status = 'visible' WHERE id = current_setting('ca.z_pending')::uuid;
-- Nowe odpowiedzi autorki, już pod regułą Chatham House. Czas transakcji testu
-- stoi, więc przesuwamy je za chwilę zaostrzenia i prosimy o przeliczenie licznika.
SELECT pg_temp.act_as(2);
UPDATE ca_z SET fresh = (SELECT reply_id FROM public.club_reply(tid, 'Zaostrzany wpis nowy', NULL, false)) WHERE k <> 'jawny';
UPDATE public.club_replies SET created_at = clock_timestamp() WHERE id IN (SELECT fresh FROM ca_z);
UPDATE public.club_replies SET status = status WHERE id IN (SELECT fresh FROM ca_z);

SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
CREATE TEMP VIEW ca_za AS
SELECT z.k, th.author_alias AS opening,
       max(r.author_alias) FILTER (WHERE r.id = z.signed) AS signed,
       max(r.author_alias) FILTER (WHERE r.id = z.fresh) AS fresh,
       count(r.author_name) AS names, count(DISTINCT r.author_alias)::int AS faces, th.participant_count
  FROM ca_z z
  JOIN public.club_threads_list(current_setting('ca.club_z')::uuid) th ON th.id = z.tid
 CROSS JOIN LATERAL public.club_replies_list(z.tid) r
 GROUP BY z.k, th.author_alias, th.participant_count;
SELECT is(
  (SELECT string_agg(k || ':' || names || ':' || (signed <> opening), ',' ORDER BY k) FROM ca_za WHERE k <> 'jawny'),
  'dzial:0:true,klub:0:true,przen:0:true',
  'po zaostrzeniu dawna podpisana odpowiedź nie ma aliasu anonimowego wpisu tej osoby');
SELECT is(
  (SELECT string_agg(k || ':' || (fresh = opening) || ':' || (fresh <> signed), ',' ORDER BY k) FROM ca_za WHERE k <> 'jawny'),
  'dzial:true:true,klub:true:true,przen:true:true',
  'odpowiedź napisana już pod regułą Chatham House nie łączy się z dawnym podpisem');
SELECT ok(
  (SELECT pg_temp.reply_alias('z_pending') NOT IN (opening, signed) FROM ca_za WHERE k = 'klub'),
  'odpowiedź zaakceptowana po zaostrzeniu ma trzeci alias: nie wskazuje ani dawnego podpisu, ani wpisów anonimowych');
SELECT is(
  (SELECT string_agg(k || ':' || (participant_count = faces), ',' ORDER BY k) FROM ca_za WHERE k <> 'jawny'),
  'dzial:true,klub:true,przen:true', 'licznik osób w wątku nadal równa się liczbie widocznych podpisów');
SELECT is(
  (SELECT string_agg((p.alias = a.opening) || ':' || (p.alias = a.signed) || ':' || p.is_thread_author || ':' || p.reply_count, ','
                     ORDER BY p.is_thread_author DESC)
     FROM ca_z z JOIN ca_za a USING (k) CROSS JOIN LATERAL public.club_thread_participants(z.tid) p WHERE z.k = 'dzial'),
  'true:false:true:1,false:true:false:1', 'uczestnicy: dawny podpis stoi w osobnym wierszu');

-- Wątek otwarty pod nazwiskiem: założyciel, pytanie i źródło autorki.
SELECT isnt((SELECT opening FROM ca_za WHERE k = 'jawny'), pg_temp.reply_alias('z_jawny_3'),
  'wpis otwierający podpisany przed zaostrzeniem nie wskazuje anonimowej odpowiedzi założyciela');
SELECT is(
  (SELECT string_agg(DISTINCT x.alias, ',') FROM ca_z z
    CROSS JOIN LATERAL (
      SELECT v.author_alias AS alias FROM public.club_threads_list(current_setting('ca.club_z')::uuid) l
       CROSS JOIN LATERAL public.club_thread_view(current_setting('ca.club_z')::uuid, l.slug) v WHERE l.id = z.tid
      UNION ALL SELECT f.author_alias FROM public.club_activity_feed(30, 'new', NULL, 10) f WHERE f.thread_id = z.tid
      UNION ALL SELECT p.alias FROM public.club_thread_participants(z.tid) p WHERE p.is_thread_author) x
    WHERE z.k = 'jawny'),
  (SELECT opening FROM ca_za WHERE k = 'jawny'), 'lista, widok, strumień i uczestnicy podają ten sam alias wpisu otwierającego');
SELECT is(
  (SELECT string_agg((p.alias = pg_temp.reply_alias('z_jawny_2')) || ':' || p.reply_count || ':' || p.question_count || ':' || p.document_count, ','
                     ORDER BY p.reply_count DESC, p.question_count)
     FROM ca_z z CROSS JOIN LATERAL public.club_thread_participants(z.tid) p
    WHERE z.k = 'jawny' AND NOT p.is_thread_author AND p.alias <> pg_temp.reply_alias('z_jawny_3')),
  'true:1:0:0,false:0:1:1', 'podpisane pytanie i źródło nie dokładają się do anonimowej odpowiedzi tej osoby');
SELECT is(
  (SELECT string_agg(DISTINCT s.section || ':' || (s.author_label = COALESCE(r.author_alias, q.author_alias)), ',')
     FROM ca_z z CROSS JOIN LATERAL public.club_thread_search(z.tid, 'zaostrzany', 100) s
     LEFT JOIN LATERAL public.club_replies_list(z.tid) r ON r.id = s.item_id
     LEFT JOIN LATERAL public.club_thread_questions_list(z.tid) q ON q.id = s.item_id
    WHERE s.section IN ('reply', 'question')),
  'question:true,reply:true', 'szukanie podaje te same aliasy co listy odpowiedzi i pytań');
SELECT is(
  (SELECT q.author_alias = p.alias FROM ca_z z
    CROSS JOIN LATERAL public.club_thread_questions_list(z.tid) q
    CROSS JOIN LATERAL public.club_thread_participants(z.tid) p WHERE z.k = 'jawny' AND p.question_count = 1),
  true, 'lista pytań podaje alias z puli dawnych podpisów');
SELECT is(
  (SELECT active_participants FROM public.club_workspace_stats(current_setting('ca.club_z')::uuid, 30)),
  (SELECT sum(faces)::int FROM ca_za), 'przekrój klubu liczy aktywnych widocznymi podpisami także po zaostrzeniu');
SELECT is(
  (SELECT sum(participants)::int FROM public.club_activity_series(current_setting('ca.club_z')::uuid, 30)),
  (SELECT sum(faces)::int FROM ca_za), 'wykres dzienny liczy tak samo');
RESET ROLE;
SELECT pg_temp.act_as(1);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*)::int FROM public.club_replies_list((SELECT tid FROM ca_z WHERE k = 'klub')) l
     JOIN public.admin_club_replies((SELECT tid FROM ca_z WHERE k = 'klub')) a USING (id)
    WHERE a.author_alias IS DISTINCT FROM l.author_alias),
  0, 'panel podaje te same aliasy co lista odpowiedzi');
RESET ROLE;

-- Poluzowanie: wątki z poufnym wpisem zostają poufne z tą samą chwilą zaostrzenia.
SELECT pg_temp.act_as(1);
SELECT public.admin_club_group_upsert(jsonb_build_object('id', current_setting('ca.g_zdzial'), 'attribution_mode', 'attributed'));
SELECT public.admin_club_group_upsert(jsonb_build_object('id', current_setting('ca.g_zcel'), 'attribution_mode', 'attributed'));
SELECT public.admin_club_upsert(jsonb_build_object('id', current_setting('ca.club_z'), 'attribution_mode', 'attributed'));
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT is(
  (SELECT string_agg(k || ':' || names || ':' || (fresh = opening) || ':' || (fresh <> signed), ',' ORDER BY k) FROM ca_za WHERE k <> 'jawny'),
  'dzial:0:true:true,klub:0:true:true,przen:0:true:true',
  'poluzowanie trybu nie zrównuje aliasu poufnej odpowiedzi z aliasem dawnego podpisu');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 15. Cofnięcie pomyłki: administracja zaostrza tryb i zaraz wraca do dawnego.
--     Wątek, w którym nikt nic nie zostawił, odzyskuje podpisy; wątek z nową
--     odpowiedzią albo reakcją zostaje poufny.
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT set_config('ca.club_u', public.admin_club_upsert(
  '{"slug":"ca-cofany","name_pl":"CA cofany","name_en":"CA undone","visibility":"public","status":"active","attribution_mode":"anonymous_allowed","who_can_post":"members"}'::jsonb)::text, true);
SELECT set_config('ca.g_' || k, public.admin_club_group_upsert(jsonb_build_object(
         'club_id', current_setting('ca.club_u'), 'slug', 'ca-' || k, 'name_pl', 'CA ' || k, 'name_en', 'CA ' || k,
         'status', 'active') || extra)::text, true)
  FROM (VALUES ('uklub', '{}'::jsonb), ('udzial', '{}'::jsonb), ('ucel', '{"attribution_mode":"chatham"}'::jsonb)) v(k, extra);
CREATE TEMP TABLE ca_u (k text PRIMARY KEY, grp text, status text, tid uuid);
GRANT SELECT ON ca_u TO anon, authenticated;
INSERT INTO ca_u (k, grp, status) VALUES
  ('klub', 'uklub', 'open'), ('dzial', 'udzial', 'open'), ('przen', 'uklub', 'open'), ('czeka', 'uklub', 'pending'),
  ('wpis', 'uklub', 'open'), ('reakcja', 'uklub', 'open'), ('stanowisko', 'uklub', 'open');
WITH t AS (
  INSERT INTO public.club_threads (tenant_id, club_id, group_id, author_id, slug, title, body, status, created_at)
  SELECT 'ca000000-0000-0000-0000-0000000000a0', current_setting('ca.club_u')::uuid, current_setting('ca.g_' || grp)::uuid,
         'ca000000-0000-0000-0000-000000000003', 'ca-u-' || k, 'CA cofany ' || k, 'Wpis pod nazwiskiem.', status, now() - interval '1 day'
    FROM ca_u RETURNING id, slug)
UPDATE ca_u SET tid = t.id FROM t WHERE t.slug = 'ca-u-' || k;
-- Podpisana, anonimowa i dwie podpisane bez akceptacji (jedna doczeka się jej pod regułą).
INSERT INTO public.club_replies (tenant_id, club_id, thread_id, author_id, body, is_anonymous, status, created_at)
SELECT 'ca000000-0000-0000-0000-0000000000a0', current_setting('ca.club_u')::uuid, tid,
       'ca000000-0000-0000-0000-000000000002', v.body, v.body = 'anonimowa', v.status, now() - v.age * interval '1 minute'
  FROM ca_u CROSS JOIN (VALUES ('podpisana', 'visible', 60), ('anonimowa', 'visible', 59), ('czeka', 'pending', 58), ('przyjęta', 'pending', 57)) v(body, status, age)
 WHERE k <> 'czeka';

SELECT public.admin_club_thread_move(tid, current_setting('ca.g_ucel')::uuid) FROM ca_u WHERE k = 'przen';
SELECT public.admin_club_group_upsert(jsonb_build_object('id', current_setting('ca.g_udzial'), 'attribution_mode', 'chatham'));
SELECT public.admin_club_upsert(jsonb_build_object('id', current_setting('ca.club_u'), 'attribution_mode', 'chatham'));
-- Moderator znał autorkę czekającej odpowiedzi przed zaostrzeniem i pozna ją po cofnięciu.
CREATE FUNCTION pg_temp.moderator_sees() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(DISTINCT COALESCE(w.author_name, '-') || ':' || COALESCE(w.author_alias = a.author_alias, false), ',')
    FROM ca_u z CROSS JOIN LATERAL public.club_replies_list(z.tid) w
    JOIN LATERAL public.club_replies_list(z.tid) a ON a.body = 'anonimowa'
   WHERE w.body = 'czeka' AND z.k IN ('klub', 'dzial', 'przen')
$$;
SELECT is(pg_temp.moderator_sees(), '-:false',
  'zaostrzenie chowa autorkę czekającej odpowiedzi, a jej alias nie jest aliasem wpisu anonimowego tej osoby');
UPDATE public.club_replies r SET status = 'visible' FROM ca_u WHERE tid = r.thread_id AND r.body = 'przyjęta';
INSERT INTO public.club_replies (tenant_id, club_id, thread_id, author_id, body, created_at)
SELECT 'ca000000-0000-0000-0000-0000000000a0', current_setting('ca.club_u')::uuid, tid,
       'ca000000-0000-0000-0000-000000000005', 'poufna', clock_timestamp() FROM ca_u WHERE k = 'wpis';
INSERT INTO public.club_reactions (tenant_id, club_id, target_type, target_id, user_id, kind, created_at)
SELECT r.tenant_id, r.club_id, 'reply', r.id, 'ca000000-0000-0000-0000-000000000005', 'thanks', clock_timestamp()
  FROM public.club_replies r JOIN ca_u ON tid = r.thread_id WHERE k = 'reakcja' AND r.body = 'podpisana';
INSERT INTO public.club_stances (tenant_id, club_id, thread_id, user_id, stance, updated_at)
SELECT 'ca000000-0000-0000-0000-0000000000a0', current_setting('ca.club_u')::uuid, tid,
       'ca000000-0000-0000-0000-000000000005', 'oppose', clock_timestamp() FROM ca_u WHERE k = 'stanowisko';

SELECT public.admin_club_thread_move(tid, current_setting('ca.g_uklub')::uuid) FROM ca_u WHERE k = 'przen';
SELECT public.admin_club_group_upsert(jsonb_build_object('id', current_setting('ca.g_udzial'), 'attribution_mode', 'anonymous_allowed'));
SELECT public.admin_club_upsert(jsonb_build_object('id', current_setting('ca.club_u'), 'attribution_mode', 'anonymous_allowed'));

SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
CREATE TEMP VIEW ca_uv AS
SELECT z.k, l.author_name AS opening,
       (SELECT string_agg(r.body || '=' || COALESCE(r.author_name, 'alias'), ',' ORDER BY r.body COLLATE "C")
          FROM public.club_replies_list(z.tid) r) AS replies
  FROM ca_u z JOIN public.club_threads_list(current_setting('ca.club_u')::uuid) l ON l.id = z.tid;
SELECT is(
  (SELECT string_agg(k || ':' || COALESCE(opening, '-'), ',' ORDER BY k) FROM ca_uv WHERE k IN ('klub', 'dzial', 'przen')),
  'dzial:CA Reagujący,klub:CA Reagujący,przen:CA Reagujący',
  'cofnięte zaostrzenie oddaje podpis pod wątkiem: tryb klubu, tryb działu, przeniesienie');
SELECT is(
  (SELECT string_agg(DISTINCT replies, ' | ') FROM ca_uv WHERE k IN ('klub', 'dzial', 'przen')),
  'anonimowa=alias,podpisana=CA Autorka,przyjęta=CA Autorka',
  'podpisane odpowiedzi odzyskują nazwisko, także przyjęta w międzyczasie, a anonimowa go nie dostaje');
SELECT is(
  (SELECT string_agg(k || ':' || COALESCE(opening, '-') || ':' || (replies ~ 'CA '), ',' ORDER BY k)
     FROM ca_uv WHERE k IN ('wpis', 'reakcja', 'stanowisko')),
  'reakcja:-:false,stanowisko:-:false,wpis:-:false',
  'wątek, w którym ktoś coś zostawił pod regułą Chatham House, zostaje poufny');
RESET ROLE;
SELECT pg_temp.act_as(1);
SELECT is(pg_temp.moderator_sees(), 'CA Autorka:false',
  'odpowiedź, która dalej czeka na akceptację, wyjdzie pod nazwiskiem jak przed pomyłką');
SELECT is(
  (SELECT t.is_anonymous || ':' || (t.chatham_since IS NULL) || ':' || (t.chatham_held IS NULL) FROM public.club_threads t JOIN ca_u ON tid = t.id WHERE k = 'czeka'),
  'false:true:true', 'to samo dla wątku, który czeka na akceptację');

-- ----------------------------------------------------------------------------
-- 16. Strażnik nawrotu: żadna funkcja czytająca wątki nie liczy trybu z dwóch
--    poziomów. Wyjątki: `club_create_thread` (tryb BAZOWY, od którego wątek
--    wolno zaostrzyć), `club_activity_feed` (tryb działu dopełniany trybem
--    wątku w CTE `picked`) i `event_discussions` (etykieta działu; maska
--    autora liczy tam trzy poziomy).
-- ----------------------------------------------------------------------------
SELECT is(
  (SELECT COALESCE(string_agg(p.proname, ',' ORDER BY p.proname), '-')
     FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.prosrc ~ 'club_(threads|replies)'
      AND p.prosrc ~* 'coalesce\(\s*\w+\.attribution_mode\s*,\s*\w+\.attribution_mode\s*\)'
      AND p.proname NOT IN ('club_create_thread', 'club_activity_feed', 'event_discussions')),
  '-', 'tryb podpisu wątku ma zawsze trzy poziomy');
-- Alias bez trzeciego argumentu znaczy „wpis anonimowy": pominięty przy wpisie
-- podpisanym łączyłby po zaostrzeniu dawny podpis z resztą wpisów tej osoby.
SELECT is(
  (SELECT COALESCE(string_agg(DISTINCT p.proname, ','), '-')
     FROM pg_proc p CROSS JOIN LATERAL regexp_matches(p.prosrc, 'club_author_alias\(\s*[\w.]+\s*,\s*[\w.]+\s*\)', 'g') m
    WHERE p.pronamespace = 'public'::regnamespace),
  '-', 'każde wywołanie aliasu mówi, czy wpis był podpisany');
-- Dwóch sesji pgTAP nie poprowadzi, więc pilnujemy kolejności: bez blokady klubu
-- zmiana trybu działu i odpowiedź w jego wątku czekały na siebie nawzajem.
SELECT ok(
  (SELECT prosrc ~ 'FROM public\.clubs WHERE id = v_club_id FOR UPDATE;\s+UPDATE public\.club_groups'
     FROM pg_proc WHERE oid = 'public.admin_club_group_upsert(jsonb)'::regprocedure),
  'zapis działu blokuje wiersz klubu, zanim ruszy dział i jego wątki');
SELECT ok(
  (SELECT prosrc ~ 'FROM public\.clubs WHERE id = v_club FOR KEY SHARE;\s+IF p_target_type = ''thread'' THEN\s+UPDATE public\.club_threads'
     FROM pg_proc WHERE oid = 'public.club_moderate(text, uuid, text, text)'::regprocedure),
  'akceptacja i ukrycie zaczynają od wiersza klubu, tak jak zmiana trybu');

SELECT * FROM finish();
ROLLBACK;
