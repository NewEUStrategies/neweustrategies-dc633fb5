-- ============================================================================
-- pgTAP: treść zamkniętego klubu i tożsamość uczestnika
-- (20261224230600_club_private_poll_and_ping_leaks).
--
-- Co przybija:
--   * ANKIETA z wątku podlega prawom wątku na każdej drodze: tabela, wyniki,
--     zbiorcze wyniki, lista w wątku i głos;
--   * PROŚBA DO EKSPERTA nie zdradza proszącego w wątku poufnym, nie omija
--     blokady i nie wynosi tytułu wątku, którego adresat nie otworzy;
--   * kto stracił dostęp do klubu, nie dostaje już powiadomień o odpowiedziach;
--   * wzmianka nie dociera mimo blokady.
--
-- Osoby: 1 administrator, 2 prowadząca, 3 członek, 4 obcy, 5 wykluczony,
-- 6 inny najemca, 7 ekspert (członek), 8 obserwatorka, 9 członkini.
-- Kluby: tajny (dział jawny) i publiczny (dział jawny i dział Chatham House).
-- ============================================================================
BEGIN;
SELECT plan(44);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain) VALUES
  ('cf000000-0000-0000-0000-0000000000a0', 'Przecieki A', 'przecieki-a', 'przecieki-a.example'),
  ('cf000000-0000-0000-0000-0000000000b0', 'Przecieki B', 'przecieki-b', 'przecieki-b.example');
CREATE FUNCTION pg_temp.u(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('cf000000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'przecieki-' || n || '@test.local' FROM generate_series(1, 9) n;
INSERT INTO public.profiles (id, tenant_id, display_name, slug, discoverable)
SELECT pg_temp.u(n), CASE WHEN n = 6 THEN 'cf000000-0000-0000-0000-0000000000b0'::uuid ELSE 'cf000000-0000-0000-0000-0000000000a0' END,
       (ARRAY['Admin', 'Lidia Prowadząca', 'Cezary Członek', 'Obcy', 'Wykluczony', 'Najemca B', 'Ewa Ekspertka', 'Obserwatorka', 'Marta Członkini'])[n], 'przecieki-' || n, true
  FROM generate_series(1, 9) n;
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES (pg_temp.u(1), 'admin', 'cf000000-0000-0000-0000-0000000000a0');

CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text END, true)
$$;
SELECT set_config('request.headers', '{"x-tenant-host":"przecieki-a.example"}', true);

SELECT pg_temp.act_as(1);
SELECT set_config('cf.c_' || k, public.admin_club_upsert(jsonb_build_object('slug', 'pr-' || k, 'name_pl', 'Klub ' || k, 'name_en', 'Club ' || k,
         'visibility', v, 'status', 'active', 'attribution_mode', 'attributed', 'who_can_post', 'members'))::text, true)
  FROM (VALUES ('tajny', 'secret'), ('jawny', 'public')) x(k, v);
SELECT set_config('cf.g_' || k, public.admin_club_group_upsert(jsonb_build_object('club_id', current_setting('cf.c_' || c), 'slug', 'pr-' || k,
         'name_pl', 'Dział ' || k, 'name_en', 'Group ' || k, 'status', 'active') || extra)::text, true)
  FROM (VALUES ('tajny', 'tajny', '{}'::jsonb), ('jawny', 'jawny', '{}'), ('poufny', 'jawny', '{"attribution_mode": "chatham"}')) x(k, c, extra);
SELECT public.admin_club_member_upsert(current_setting('cf.c_' || c)::uuid, pg_temp.u(n), r, 'active', NULL)
  FROM unnest(ARRAY['tajny', 'jawny']) c, (VALUES (2, 'lead'), (3, 'member'), (5, 'member'), (7, 'member'), (8, 'observer'), (9, 'member')) m(n, r);
UPDATE public.club_members SET status = 'banned' WHERE user_id = pg_temp.u(5);

CREATE FUNCTION pg_temp.thread(p_n integer, p_group text, p_title text, p_anon boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act_as(p_n);
  RETURN (SELECT id FROM public.club_create_thread(p_group_id => current_setting('cf.g_' || p_group)::uuid, p_title => p_title,
                                                   p_body => 'Treść wątku klubu, dość długa.', p_anonymous => p_anon));
END $$;
SELECT set_config('cf.t_tajny', pg_temp.thread(2, 'tajny', 'Tajny temat klubu')::text, true),
       set_config('cf.t_jawny', pg_temp.thread(2, 'jawny', 'Jawny temat klubu')::text, true),
       set_config('cf.t_poufny', pg_temp.thread(2, 'poufny', 'Poufny temat klubu')::text, true);
SELECT pg_temp.act_as(2);
SELECT set_config('cf.p_' || k, public.club_thread_poll_create(current_setting('cf.t_' || k)::uuid, 'Pytanie ' || k, 'Question ' || k,
         '[{"pl":"Tak","en":"Yes"},{"pl":"Nie","en":"No"}]')::text, true) FROM unnest(ARRAY['tajny', 'jawny']) k;
SELECT pg_temp.act_as(NULL);
INSERT INTO public.polls (id, tenant_id, question_pl, question_en, options, status)
VALUES (pg_temp.u(0), 'cf000000-0000-0000-0000-0000000000a0', 'Pytanie serwisu', 'Site question', '[{"pl":"Tak","en":"Yes"},{"pl":"Nie","en":"No"}]', 'open');
SELECT set_config('cf.p_serwis', pg_temp.u(0)::text, true);

-- Jedna wartość jako klient; numer NULL = gość.
CREATE FUNCTION pg_temp.guest(p_sql text) RETURNS text LANGUAGE plpgsql SET role = 'anon' AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.act_as(NULL);
  EXECUTE p_sql INTO v;
  RETURN COALESCE(v, '-');
EXCEPTION WHEN insufficient_privilege THEN RETURN 'odmowa';
  WHEN OTHERS THEN RETURN SQLERRM;
END $$;
CREATE FUNCTION pg_temp.member(p_n integer, p_sql text) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  EXECUTE p_sql INTO v;
  RETURN COALESCE(v, '-');
EXCEPTION WHEN insufficient_privilege THEN RETURN 'odmowa';
  WHEN OTHERS THEN RETURN regexp_replace(SQLERRM, '^club_thread_expert_ping: ', '');
END $$;
CREATE FUNCTION pg_temp.ask(p_n integer, p_sql text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN p_n IS NULL THEN pg_temp.guest(p_sql) ELSE pg_temp.member(p_n, p_sql) END
$$;
-- Ten sam odczyt po kolei: gość, obcy, wykluczony, inny najemca, obserwatorka, członek, prowadząca, administrator.
CREATE FUNCTION pg_temp.everyone(p_sql text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(COALESCE(n::text, 'g') || ':' || pg_temp.ask(n, p_sql), ' ' ORDER BY o) FROM unnest(ARRAY[NULL, 4, 5, 6, 8, 3, 2, 1]) WITH ORDINALITY x(n, o)
$$;

-- ----------------------------------------------------------------------------
-- 1. Ankieta tajnego klubu
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.everyone('SELECT string_agg(split_part(question_pl, '' '', 2), ''+'' ORDER BY question_pl) FROM public.polls WHERE tenant_id = ''cf000000-0000-0000-0000-0000000000a0'''),
  'g:jawny+serwisu 4:jawny+serwisu 5:serwisu 6:- 8:jawny+serwisu+tajny 3:jawny+serwisu+tajny 2:jawny+serwisu+tajny 1:jawny+serwisu+tajny',
  'pytanie z tajnego klubu czyta tylko klub i administrator; wykluczony nie czyta też klubu publicznego, inny najemca niczego');
SELECT is(pg_temp.everyone(format('SELECT public.get_poll_results(%L) ->> ''visible''', current_setting('cf.p_tajny'))),
  'g:polls: not found 4:polls: not found 5:polls: not found 6:polls: not found 8:false 3:false 2:false 1:true', 'wyniki tak samo; przed głosem widzi je administrator');
SELECT is(pg_temp.everyone(format('SELECT count(*) FROM public.get_poll_results_bulk(ARRAY[%L, %L]::uuid[])', current_setting('cf.p_tajny'), current_setting('cf.p_serwis'))),
  'g:1 4:1 5:1 6:0 8:2 3:2 2:2 1:2', 'zbiorcze wyniki pomijają ją po cichu');
SELECT is(pg_temp.everyone(format('SELECT count(*) FROM public.club_thread_polls_list(%L)', current_setting('cf.t_tajny'))),
  'g:0 4:0 5:0 6:0 8:1 3:1 2:1 1:1', 'lista ankiet wątku też');
SELECT is(pg_temp.everyone(format('SELECT (public.vote_poll(%L, 0)) ->> ''total''', current_setting('cf.p_tajny'))),
  'g:odmowa 4:polls: not found 5:polls: not found 6:polls: closed 8:polls: not found 3:1 2:2 1:3', 'głosuje ten, kto może reagować w wątku; obserwatorka czyta, ale nie głosuje');
SELECT is((SELECT count(*)::integer FROM public.poll_votes WHERE poll_id = current_setting('cf.p_tajny')::uuid), 3, 'żaden odrzucony głos się nie zapisał');
SELECT is(pg_temp.ask(3, format('SELECT concat_ws(''|'', r ->> ''total'', r -> ''counts'', r ->> ''my_vote'') FROM public.vote_poll(%L, 1) r', current_setting('cf.p_tajny'))), '3|{"0": 2, "1": 1}|1', 'zmiana głosu nie dodaje drugiego');
SELECT is(concat_ws(' ', pg_temp.ask(3, format('SELECT public.vote_poll(%L, 2)', current_setting('cf.p_tajny'))), pg_temp.ask(3, format('SELECT public.vote_poll(%L, -1)', current_setting('cf.p_tajny'))),
    pg_temp.ask(3, format('SELECT public.vote_poll(%L, NULL)', current_setting('cf.p_tajny')))), 'polls: invalid option polls: invalid option polls: invalid option', 'odpowiedź spoza listy');
SELECT is(pg_temp.ask(3, 'SELECT count(*) || ''/'' || count(*) FILTER (WHERE user_id = auth.uid()) FROM public.poll_votes') || ' ' || pg_temp.ask(1, 'SELECT count(*) FROM public.poll_votes'), '1/1 1', 'kto jak głosował, nie widzi nikt, także administrator');
SELECT is(pg_temp.ask(3, format('INSERT INTO public.poll_votes (poll_id, user_id, tenant_id, option_idx) VALUES (%L, auth.uid(), ''cf000000-0000-0000-0000-0000000000a0'', 0) RETURNING 1', current_setting('cf.p_jawny')))
  || pg_temp.ask(3, format('UPDATE public.polls SET club_thread_id = NULL WHERE id = %L RETURNING 1', current_setting('cf.p_tajny'))), 'odmowa-', 'głosu ani powiązania z wątkiem nie da się wpisać z pominięciem funkcji');

UPDATE public.club_threads SET locked_at = now() WHERE id = current_setting('cf.t_tajny')::uuid;
SELECT is(pg_temp.ask(9, format('SELECT public.vote_poll(%L, 0)', current_setting('cf.p_tajny'))) || ' / ' || pg_temp.ask(3, format('SELECT public.get_poll_results(%L) ->> ''total''', current_setting('cf.p_tajny'))), 'polls: not found / 3', 'zamknięty wątek nie przyjmuje głosów, wyniki zostają');
UPDATE public.club_threads SET locked_at = NULL, status = 'pending' WHERE id = current_setting('cf.t_tajny')::uuid;
SELECT is(pg_temp.ask(3, format('SELECT count(*) FROM public.polls WHERE id = %L', current_setting('cf.p_tajny'))) || pg_temp.ask(2, format('SELECT count(*) FROM public.polls WHERE id = %L', current_setting('cf.p_tajny'))), '01', 'ankietę wątku czekającego na akceptację widzi tylko prowadząca i autor');
UPDATE public.club_threads SET status = 'open' WHERE id = current_setting('cf.t_tajny')::uuid;
SELECT pg_temp.member(3, format('SELECT public.club_leave(%L)::text', current_setting('cf.c_tajny')));
SELECT is(pg_temp.ask(3, format('SELECT count(*) FROM public.polls WHERE id = %L', current_setting('cf.p_tajny'))) || pg_temp.ask(3, format('SELECT public.get_poll_results(%L)', current_setting('cf.p_tajny'))), '0polls: not found', 'po wyjściu z klubu ankieta znika, choć głos był oddany');
SELECT pg_temp.act_as(1);
SELECT public.admin_club_member_upsert(current_setting('cf.c_tajny')::uuid, pg_temp.u(3), 'member', 'active', NULL);
SELECT is(pg_temp.ask(NULL, format('SELECT public.get_poll_results(%L) ->> ''visible''', current_setting('cf.p_jawny'))) || ' ' || pg_temp.ask(4, format('SELECT public.vote_poll(%L, 0)', current_setting('cf.p_jawny')))
       || ' ' || pg_temp.ask(4, format('SELECT public.vote_poll(%L, 0) ->> ''total''', current_setting('cf.p_serwis'))), 'false polls: not found 1', 'klub publiczny: pytanie jest jawne, głosują członkowie; ankieta serwisu działa jak dotąd');

-- Druga droga powstawania: panel administratora.
SELECT pg_temp.act_as(1);
SELECT set_config('cf.p_panel', (SELECT poll_id::text FROM public.admin_club_poll_create(current_setting('cf.g_tajny')::uuid, 'Ankieta z panelu', 'Treść ankiety z panelu.', 'Pytanie panelu', 'Panel question', '[{"pl":"A","en":"A"},{"pl":"B","en":"B"}]')), true);
SELECT is(pg_temp.everyone(format('SELECT count(*) FROM public.polls WHERE id = %L', current_setting('cf.p_panel'))), 'g:0 4:0 5:0 6:0 8:1 3:1 2:1 1:1', 'ankieta założona z panelu też należy do klubu');
DELETE FROM public.club_threads WHERE id = (SELECT club_thread_id FROM public.polls WHERE id = current_setting('cf.p_panel')::uuid);
SELECT is((SELECT count(*)::integer FROM public.polls WHERE id = current_setting('cf.p_panel')::uuid), 0, 'usunięty wątek zabiera ankietę, zamiast ją upublicznić');
SELECT is(concat_ws(' ', pg_temp.ask(3, format('SELECT public.club_thread_poll_create(%L, ''Pytanie'', ''Question'', ''["a","b"]'')', current_setting('cf.t_tajny'))),
    pg_temp.ask(4, format('SELECT public.club_thread_poll_create(%L, ''Pytanie'', ''Question'', ''["a","b"]'')', current_setting('cf.t_tajny')))), 'odmowa odmowa', 'ankiety zakłada prowadzący');

-- ----------------------------------------------------------------------------
-- 2. Prośba do eksperta
-- ----------------------------------------------------------------------------
CREATE FUNCTION pg_temp.ping(p_n integer, p_thread text, p_to integer) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(p_n, format('SELECT public.club_thread_expert_ping(%L, %L)', current_setting('cf.t_' || p_thread), pg_temp.u(p_to)))
$$;
CREATE FUNCTION pg_temp.inbox(p_n integer) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(concat_ws(' ', body_pl, body_en), ' | ' ORDER BY body_pl), '-') FROM public.notifications WHERE user_id = pg_temp.u(p_n) AND kind = 'club'
$$;
DELETE FROM public.notifications WHERE tenant_id = 'cf000000-0000-0000-0000-0000000000a0';
SELECT is(pg_temp.ping(3, 'jawny', 7), 'true', 'członek prosi ekspertkę o zdanie');
SELECT is(pg_temp.inbox(7), 'Cezary Członek prosi o Twoje zdanie w temacie "Jawny temat klubu". Cezary Członek is asking for your view on "Jawny temat klubu".', 'w wątku podpisanym prosi z nazwiska');
SELECT is((SELECT title_pl FROM public.notifications WHERE user_id = pg_temp.u(7) AND kind = 'club'), 'Poproszono Cię o zdanie', 'tytuł taki sam jak w tekstach aplikacji');
SELECT is(pg_temp.ping(3, 'jawny', 7) || (SELECT count(*) FROM public.notifications WHERE user_id = pg_temp.u(7)), 'false1', 'druga prośba tej samej osoby jest pomijana');
DELETE FROM public.notifications WHERE tenant_id = 'cf000000-0000-0000-0000-0000000000a0';
SELECT is(pg_temp.ping(3, 'poufny', 7), 'true', 'prośba w dziale Chatham House');
SELECT ok(pg_temp.inbox(7) NOT LIKE '%Cezary%' AND pg_temp.inbox(7) LIKE 'Uczestnik dyskusji%', 'nie podaje nazwiska');
SELECT is((SELECT count(*)::integer FROM public.notifications n WHERE n.user_id = pg_temp.u(7) AND to_jsonb(n)::text LIKE '%' || pg_temp.u(3)::text || '%'), 0, 'ani identyfikatora proszącego');
UPDATE public.club_threads SET is_anonymous = true WHERE id = current_setting('cf.t_tajny')::uuid;
DELETE FROM public.notifications WHERE tenant_id = 'cf000000-0000-0000-0000-0000000000a0';
SELECT pg_temp.ping(3, 'tajny', 7);
SELECT ok(pg_temp.inbox(7) LIKE 'Uczestnik dyskusji%', 'wątek anonimowy: prośba też');
UPDATE public.club_threads SET is_anonymous = false WHERE id = current_setting('cf.t_tajny')::uuid;
INSERT INTO public.club_replies (tenant_id, club_id, thread_id, author_id, body, is_anonymous)
VALUES ('cf000000-0000-0000-0000-0000000000a0', current_setting('cf.c_tajny')::uuid, current_setting('cf.t_tajny')::uuid, pg_temp.u(9), 'Odpowiedź pod aliasem', true);
DELETE FROM public.notifications WHERE tenant_id = 'cf000000-0000-0000-0000-0000000000a0';
SELECT pg_temp.ping(9, 'tajny', 7);
SELECT ok(pg_temp.inbox(7) LIKE 'Uczestnik dyskusji%' AND pg_temp.inbox(7) NOT LIKE '%Marta%', 'kto pisał w wątku pod aliasem, nie ujawnia się prośbą');
SELECT is(concat_ws(' ', pg_temp.ask(7, 'SELECT count(*) FROM public.club_expert_pings'), pg_temp.ask(1, 'SELECT count(*) FROM public.club_expert_pings')), 'odmowa odmowa', 'rejestru próśb nie czyta nikt');

DELETE FROM public.club_expert_pings;
DELETE FROM public.notifications WHERE tenant_id = 'cf000000-0000-0000-0000-0000000000a0';
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id) VALUES (pg_temp.u(7), pg_temp.u(3), 'cf000000-0000-0000-0000-0000000000a0');
SELECT is(pg_temp.ping(3, 'jawny', 7) || pg_temp.ping(7, 'jawny', 3) || (SELECT count(*) FROM public.club_expert_pings) || pg_temp.inbox(7) || pg_temp.inbox(3), 'falsefalse0--', 'blokada w obie strony: brak sygnału i ta sama odpowiedź co przy ponowieniu');
SELECT is(concat_ws(' / ', pg_temp.ping(3, 'jawny', 4), pg_temp.ping(3, 'jawny', 3), pg_temp.ping(3, 'tajny', 5), pg_temp.ping(3, 'jawny', 6),
    pg_temp.ask(3, format('SELECT public.club_thread_expert_ping(%L, NULL)', current_setting('cf.t_jawny')))), 'not a member / self / not a member / not a member / not a member', 'adresat musi być czynnym członkiem klubu');
SELECT is(concat_ws(' ', pg_temp.ping(NULL, 'jawny', 7), pg_temp.ping(4, 'tajny', 7), pg_temp.ping(5, 'tajny', 7), pg_temp.ping(6, 'jawny', 7), pg_temp.ping(8, 'jawny', 7)), 'odmowa odmowa odmowa odmowa odmowa', 'prosi ten, kto może się w wątku odezwać');
UPDATE public.club_threads SET status = x FROM unnest(ARRAY['pending']) x WHERE id = current_setting('cf.t_jawny')::uuid;
SELECT is(pg_temp.ping(2, 'jawny', 7), 'odmowa', 'wątek czekający na akceptację nie wychodzi tytułem');
UPDATE public.club_threads SET status = 'hidden' WHERE id = current_setting('cf.t_jawny')::uuid;
SELECT is(pg_temp.ping(2, 'jawny', 7), 'odmowa', 'ukryty też nie');
UPDATE public.club_threads SET status = 'open', locked_at = now() WHERE id = current_setting('cf.t_jawny')::uuid;
SELECT is(pg_temp.ping(2, 'jawny', 7) || pg_temp.inbox(7), 'odmowa-', 'ani zamknięty');
UPDATE public.club_threads SET locked_at = NULL WHERE id = current_setting('cf.t_jawny')::uuid;

-- ----------------------------------------------------------------------------
-- 3. Powiadomienia po utracie dostępu
-- ----------------------------------------------------------------------------
CREATE FUNCTION pg_temp.reply(p_n integer, p_thread text, p_body text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM public.notifications WHERE tenant_id = 'cf000000-0000-0000-0000-0000000000a0';
  PERFORM pg_temp.act_as(p_n);
  PERFORM public.club_reply(current_setting('cf.t_' || p_thread)::uuid, p_body);
END $$;
CREATE FUNCTION pg_temp.notified() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(DISTINCT right(user_id::text, 1), ',' ORDER BY right(user_id::text, 1)), '-') FROM public.notifications WHERE tenant_id = 'cf000000-0000-0000-0000-0000000000a0'
$$;
INSERT INTO public.club_thread_subscriptions (thread_id, user_id, state)
SELECT current_setting('cf.t_tajny')::uuid, pg_temp.u(n), 'subscribed' FROM unnest(ARRAY[3, 7, 8, 9]) n ON CONFLICT (thread_id, user_id) DO UPDATE SET state = 'subscribed';
SELECT pg_temp.reply(7, 'tajny', 'Odpowiedź pierwsza');
SELECT is(pg_temp.notified(), '2,3,8,9', 'odpowiedź dociera do autorki i śledzących');
-- Wykluczenie z pominięciem wyzwalacza, który kasuje subskrypcje: samo prawo odczytu wystarcza.
ALTER TABLE public.club_members DISABLE TRIGGER club_members_drop_subscriptions_tg;
UPDATE public.club_members SET status = 'banned' WHERE user_id = pg_temp.u(3) AND club_id = current_setting('cf.c_tajny')::uuid;
ALTER TABLE public.club_members ENABLE TRIGGER club_members_drop_subscriptions_tg;
SELECT pg_temp.reply(7, 'tajny', 'Odpowiedź druga');
SELECT is(pg_temp.notified(), '2,8,9', 'wykluczony nie dostaje tytułu wątku');
UPDATE public.club_members SET unread_count = 4 WHERE user_id = pg_temp.u(9) AND club_id = current_setting('cf.c_tajny')::uuid;
DELETE FROM public.club_members WHERE user_id = pg_temp.u(9) AND club_id = current_setting('cf.c_tajny')::uuid;
SELECT is((SELECT count(*)::integer FROM public.club_thread_subscriptions s JOIN public.club_threads t ON t.id = s.thread_id WHERE s.user_id = pg_temp.u(9) AND t.club_id = current_setting('cf.c_tajny')::uuid), 0, 'usunięcie członkostwa kasuje subskrypcje w tym klubie');
SELECT pg_temp.reply(7, 'tajny', 'Odpowiedź trzecia');
SELECT is(pg_temp.notified(), '2,8', 'i kończy powiadomienia');
SELECT pg_temp.act_as(1);
SELECT public.admin_club_member_remove(current_setting('cf.c_tajny')::uuid, pg_temp.u(2));
SELECT pg_temp.reply(7, 'tajny', 'Odpowiedź czwarta');
SELECT is(pg_temp.notified(), '8', 'autorka usunięta z klubu nie dostaje powiadomień o własnym wątku');
INSERT INTO public.club_thread_subscriptions (thread_id, user_id, state) VALUES (current_setting('cf.t_jawny')::uuid, pg_temp.u(2), 'muted') ON CONFLICT (thread_id, user_id) DO UPDATE SET state = 'muted';
SELECT pg_temp.reply(7, 'jawny', 'Odpowiedź w jawnym');
SELECT ok(pg_temp.notified() !~ '2', 'wyciszony własny wątek milczy');
SELECT lives_ok(format('DELETE FROM public.clubs WHERE id = %L', current_setting('cf.c_tajny')), 'klub z członkami, subskrypcjami i licznikami daje się skasować');

-- ----------------------------------------------------------------------------
-- 4. Wzmianka i blokada
-- ----------------------------------------------------------------------------
SELECT pg_temp.reply(9, 'jawny', 'Pytanie do @przecieki-7, bez blokady');
SELECT ok(pg_temp.inbox(7) <> '-' OR EXISTS (SELECT 1 FROM public.notifications WHERE user_id = pg_temp.u(7)), 'wzmianka dociera');
SELECT pg_temp.reply(3, 'jawny', 'Pytanie do @przecieki-7 mimo blokady');
SELECT is((SELECT count(*)::integer FROM public.notifications WHERE user_id = pg_temp.u(7) AND to_jsonb(notifications)::text ~* 'cezary|mention|wspomn|wzmian'), 0, 'zablokowany nie dotrze wzmianką');
SELECT is(public.club_mention_visible_to('club_reply', (SELECT id::text FROM public.club_replies WHERE author_id = pg_temp.u(3) ORDER BY created_at DESC, id LIMIT 1), pg_temp.u(9)), true, 'inni ją widzą');
SELECT is(public.club_mention_visible_to('club_thread', 'nie-uuid', pg_temp.u(7)), false, 'zły identyfikator to brak zgody, nie błąd');

SELECT * FROM finish();
ROLLBACK;
