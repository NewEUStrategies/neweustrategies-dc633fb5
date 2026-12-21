-- ============================================================================
-- pgTAP: tożsamość chroniona w klubach (migracje 20261221120000 i 20261221120100).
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
--
-- Role: gość (anon), obcy (zalogowany spoza klubu, czytelnik z ograniczonym
-- dostępem do działów), członek, autorka wątków, moderator, administrator.
-- ============================================================================
BEGIN;
SELECT plan(41);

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
  2, 'licznik bez nazwisk dalej liczy cały ruch');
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
-- 9. Strażnik nawrotu: żadna funkcja czytająca wątki nie liczy trybu z dwóch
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

SELECT * FROM finish();
ROLLBACK;
