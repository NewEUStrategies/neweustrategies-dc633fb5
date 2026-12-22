-- ============================================================================
-- pgTAP: lista prowadzącego "bez odpowiedzi" `club_unanswered_list`
-- (migracja 20261221150000).
--
-- Co przybija:
--   1. kształt i granty: jedna sygnatura, SECURITY DEFINER, STABLE, przypięty
--      search_path, EXECUTE wyłącznie dla zalogowanych;
--   2. dostęp: prowadzący, moderator i administrator tego samego najemcy widzą
--      listę; gość, członek, obserwator, obcy, redaktor, moderator po terminie
--      roli, moderator zablokowany albo po odejściu i administrator innego
--      najemcy dostają pusty zbiór (pusty jest też nieznany klub i NULL);
--   3. zakres: okno 4 h - 30 dni, rodzaj i status wątku, status wpisu, stan
--      i okno działu, stan klubu - tak samo dla administratora;
--   4. odpowiedzi: cudza widoczna zdejmuje wpis, dopisek autora podpisanego
--      nie, anonimowa zdejmuje zawsze, oczekująca i ukryta nie;
--   5. ANONIMOWOŚĆ: wynik dla wierszy zamaskowanych NIE ZALEŻY od autora.
--      Test podmienia autora na każdy rodzaj osoby (wołający, zablokowany, po
--      odejściu, usunięte konto, nowa osoba, administrator, autor odpowiedzi)
--      i porównuje PEŁNY wynik trojga prowadzących bajt w bajt; osobno sprawdza
--      skutek uboczny zapisu: autor dopisany do składu pierwszym wpisem;
--   6. kolejność, oznaczenie nowej osoby, podpis, skrót treści i limit.
--
-- Wywołania idą rolą `authenticated` z tożsamością w `request.jwt.claims`.
-- Wewnątrz transakcji `now()` jest stałe, więc granice okna sprawdzamy co do
-- sekundy, ustawiając `created_at` wprost.
-- ============================================================================
BEGIN;
SELECT plan(112);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain)
VALUES ('cb000000-0000-0000-0000-0000000000a0', 'Club unanswered', 'club-unanswered', 'club-unanswered.example'),
       ('cb000000-0000-0000-0000-0000000000b0', 'Club unanswered B', 'club-unanswered-b', 'club-unanswered-b.example');

-- Osoby: 1 administrator, 2 prowadzący, 3 moderator, 4 członek od dawna,
-- 5 obserwator, 6 nowa osoba, 7 obcy, 8 zablokowany, 9 po odejściu,
-- 10 konto do usunięcia, 11 administrator najemcy B, 12 moderator po terminie
-- roli, 13 zablokowany moderator, 14 moderator po odejściu, 15 nowa osoba bez
-- nazwy, 16 członkostwo oczekujące, 17 redaktor (bez roli w klubie),
-- 18 nowy prowadzący, 19 nowy obserwator, 20 drugi redaktor, 21 osoba przyjęta
-- ze zgłoszenia, 22 konto bez profilu.
CREATE FUNCTION pg_temp.uid(p_n integer) RETURNS uuid LANGUAGE sql AS $$
  SELECT ('cb000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid
$$;
INSERT INTO auth.users (id, email)
SELECT pg_temp.uid(i), 'cu-' || i || '@test.local' FROM generate_series(1, 22) i;
INSERT INTO public.profiles (id, tenant_id, display_name, first_name, last_name, slug, avatar_url, hide_avatar, discoverable)
SELECT pg_temp.uid(i),
       CASE WHEN i = 11 THEN 'cb000000-0000-0000-0000-0000000000b0' ELSE 'cb000000-0000-0000-0000-0000000000a0' END::uuid,
       CASE WHEN i IN (15, 19) THEN NULL ELSE 'CU ' || i END,
       CASE WHEN i = 19 THEN 'Olga' END, CASE WHEN i = 19 THEN 'Nowa' END,
       'cu-' || i, 'https://cdn.example/cu-' || i || '.png', i = 19, true
  FROM generate_series(1, 22) i;
INSERT INTO public.user_roles (user_id, role, tenant_id)
VALUES (pg_temp.uid(1), 'admin', 'cb000000-0000-0000-0000-0000000000a0'),
       (pg_temp.uid(11), 'admin', 'cb000000-0000-0000-0000-0000000000b0'),
       (pg_temp.uid(17), 'editor', 'cb000000-0000-0000-0000-0000000000a0'),
       (pg_temp.uid(20), 'editor', 'cb000000-0000-0000-0000-0000000000a0');

CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', pg_temp.uid(p_n), 'role', 'authenticated')::text END, true)
$$;
SELECT set_config('request.headers', '{"x-tenant-host":"club-unanswered.example"}', true);

-- Klucz czytelny w komunikacie porażki -> identyfikator w bazie.
CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid NOT NULL);
GRANT SELECT ON ids TO authenticated;
CREATE FUNCTION pg_temp.id(p_k text) RETURNS uuid LANGUAGE sql AS $$ SELECT i.id FROM ids i WHERE i.k = p_k $$;

CREATE FUNCTION pg_temp.slug(p_k text) RETURNS text LANGUAGE sql AS $$
  SELECT 'cu-' || regexp_replace(p_k, '[^a-z0-9]+', '-', 'g')
$$;

CREATE FUNCTION pg_temp.grp(p_k text, p_club text, p_extra jsonb DEFAULT '{}') RETURNS void LANGUAGE sql AS $$
  WITH g AS (
    INSERT INTO public.club_groups (tenant_id, club_id, slug, name_pl, name_en, status, visibility,
                                    attribution_mode, opens_at, closes_at)
    SELECT c.tenant_id, c.id, pg_temp.slug(p_k), 'Dział ' || p_k, 'Group ' || p_k,
           COALESCE(p_extra->>'status', 'active'), p_extra->>'visibility', p_extra->>'attribution_mode',
           (p_extra->>'opens_at')::timestamptz, (p_extra->>'closes_at')::timestamptz
      FROM public.clubs c WHERE c.id = pg_temp.id(p_club)
    RETURNING club_groups.id)
  INSERT INTO ids SELECT p_k, g.id FROM g
$$;

-- Klub publiczny (obcy go CZYTA, więc pusty wynik nie bierze się z braku
-- odczytu) ze stałą obsadą i działem `<klub>.g`.
CREATE FUNCTION pg_temp.club(p_k text, p_attribution text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act_as(1);
  INSERT INTO ids SELECT p_k, public.admin_club_upsert(jsonb_build_object(
    'slug', 'cu-' || p_k, 'name_pl', 'CU ' || p_k, 'name_en', 'CU ' || p_k, 'visibility', 'public',
    'status', 'active', 'attribution_mode', p_attribution, 'who_can_post', 'members'))::uuid;
  PERFORM public.admin_club_member_upsert(pg_temp.id(p_k), pg_temp.uid(m.n), m.role, m.status, NULL)
     FROM (VALUES (2, 'lead', 'active'), (3, 'moderator', 'active'), (4, 'member', 'active'),
                  (5, 'observer', 'active'), (6, 'member', 'active'), (8, 'member', 'banned'),
                  (9, 'member', 'left'), (10, 'member', 'active'), (12, 'moderator', 'active'),
                  (13, 'moderator', 'banned'), (14, 'moderator', 'left'), (15, 'member', 'active'),
                  (16, 'member', 'pending'), (18, 'lead', 'active'), (19, 'observer', 'active')) m(n, role, status)
     -- Osoba 10 traci konto w sekcji 5, kluby sekcji 6 powstają już bez niej.
     JOIN public.profiles p ON p.id = pg_temp.uid(m.n);
  -- Dołączyli dawno, poza osobami, które mają uchodzić za nowe.
  UPDATE public.club_members m
     SET joined_at = now() - CASE WHEN m.user_id = ANY (ARRAY[pg_temp.uid(6), pg_temp.uid(12), pg_temp.uid(15),
                                                             pg_temp.uid(16), pg_temp.uid(18), pg_temp.uid(19)])
                                  THEN interval '3 days' ELSE interval '200 days' END,
         role_expires_at = CASE WHEN m.user_id = pg_temp.uid(12) THEN now() - interval '1 day' END
   WHERE m.club_id = pg_temp.id(p_k);
  PERFORM pg_temp.grp(p_k || '.g', p_k);
END $$;

CREATE FUNCTION pg_temp.thread(p_k text, p_group text, p_author integer, p_age interval, p_extra jsonb DEFAULT '{}')
RETURNS void LANGUAGE sql AS $$
  WITH t AS (
    INSERT INTO public.club_threads (tenant_id, club_id, group_id, author_id, slug, title, body, kind, status,
                                     is_anonymous, attribution_mode, locked_at, posted_by_admin_id, created_at)
    SELECT g.tenant_id, g.club_id, g.id, pg_temp.uid(p_author), pg_temp.slug(p_k), 'Wątek ' || p_k,
           COALESCE(p_extra->>'body', 'Treść wątku ' || p_k), COALESCE(p_extra->>'kind', 'discussion'),
           COALESCE(p_extra->>'status', 'open'), COALESCE((p_extra->>'anon')::boolean, false),
           p_extra->>'attribution_mode', (p_extra->>'locked_at')::timestamptz,
           pg_temp.uid((p_extra->>'on_behalf_by')::integer), now() - p_age
      FROM public.club_groups g WHERE g.id = pg_temp.id(p_group)
    RETURNING club_threads.id)
  INSERT INTO ids SELECT p_k, t.id FROM t
$$;
CREATE FUNCTION pg_temp.post(p_k text, p_club text, p_group text, p_author integer, p_age interval, p_extra jsonb DEFAULT '{}')
RETURNS void LANGUAGE sql AS $$
  WITH po AS (
    INSERT INTO public.club_posts (tenant_id, club_id, group_id, author_id, body, attachments, status, created_at)
    SELECT c.tenant_id, c.id, pg_temp.id(p_group), pg_temp.uid(p_author), COALESCE(p_extra->>'body', 'Wpis ' || p_k),
           COALESCE(p_extra->'attachments', '[]'::jsonb), COALESCE(p_extra->>'status', 'published'), now() - p_age
      FROM public.clubs c WHERE c.id = pg_temp.id(p_club)
    RETURNING club_posts.id)
  INSERT INTO ids SELECT p_k, po.id FROM po
$$;
CREATE FUNCTION pg_temp.reply(p_thread text, p_author integer, p_anon boolean DEFAULT false, p_status text DEFAULT 'visible')
RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.club_replies (tenant_id, club_id, thread_id, author_id, body, is_anonymous, status)
  SELECT t.tenant_id, t.club_id, t.id, pg_temp.uid(p_author), 'Odpowiedź', p_anon, p_status
    FROM public.club_threads t WHERE t.id = pg_temp.id(p_thread)
$$;
CREATE FUNCTION pg_temp.comment(p_post text, p_author integer, p_status text DEFAULT 'visible')
RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.club_post_comments (tenant_id, club_id, post_id, author_id, body, status)
  SELECT po.tenant_id, po.club_id, po.id, pg_temp.uid(p_author), 'Komentarz', p_status
    FROM public.club_posts po WHERE po.id = pg_temp.id(p_post)
$$;

-- Lista oczami osoby `p_n`: klucze w kolejności, w jakiej oddaje je RPC.
CREATE FUNCTION pg_temp.seen_by(p_n integer, p_club text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  SELECT COALESCE(string_agg(COALESCE(i.k, '?'), ',' ORDER BY l.ord), '') INTO v
    FROM public.club_unanswered_list((SELECT id FROM ids WHERE k = p_club), 20) WITH ORDINALITY
         AS l(item_type, item_id, thread_slug, title, excerpt, g_pl, g_en, is_masked, author_name,
              author_avatar, is_newcomer, created_at, total_count, ord)
    LEFT JOIN ids i ON i.id = l.item_id;
  RETURN v;
END $$;
CREATE FUNCTION pg_temp.has(p_n integer, p_club text, p_k text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_k = ANY (string_to_array(pg_temp.seen_by(p_n, p_club), ','))
$$;
-- PEŁNY wynik trojga prowadzących (prowadzący, moderator, administrator).
CREATE FUNCTION pg_temp.full_output(p_club text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v jsonb := '{}'; r jsonb; n integer;
BEGIN
  FOREACH n IN ARRAY ARRAY[1, 2, 3] LOOP
    PERFORM pg_temp.act_as(n);
    SELECT COALESCE(jsonb_agg(to_jsonb(l) ORDER BY l.ord), '[]') INTO r
      FROM public.club_unanswered_list(pg_temp.id(p_club), 20) WITH ORDINALITY
           AS l(item_type, item_id, thread_slug, title, excerpt, g_pl, g_en, is_masked, author_name,
                author_avatar, is_newcomer, created_at, total_count, ord);
    v := v || jsonb_build_object('osoba ' || n, r);
  END LOOP;
  RETURN v;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Kształt i granty
-- ----------------------------------------------------------------------------
SELECT is(
  (SELECT count(*)::int FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'club_unanswered_list'),
  1, 'dokładnie jeden wariant funkcji (przeciążenie = PGRST203)');
SELECT is(
  pg_get_function_arguments('public.club_unanswered_list(uuid, integer)'::regprocedure),
  'p_club_id uuid, p_limit integer DEFAULT 5', 'nazwy parametrów i domyślny limit');
SELECT is(
  pg_get_function_result('public.club_unanswered_list(uuid, integer)'::regprocedure),
  'TABLE(item_type text, item_id uuid, thread_slug text, title text, excerpt text, group_name_pl text, group_name_en text, is_masked boolean, author_name text, author_avatar text, is_newcomer boolean, created_at timestamp with time zone, total_count bigint)',
  'kolumny wyniku (kontrakt z klientem)');
SELECT is(
  (SELECT p.prosecdef || '/' || p.provolatile::text || '/' || array_to_string(p.proconfig, ';')
     FROM pg_proc p WHERE p.oid = 'public.club_unanswered_list(uuid, integer)'::regprocedure),
  'true/s/search_path=public, pg_temp', 'SECURITY DEFINER, STABLE (tylko odczyt), przypięty search_path');
SELECT ok(NOT has_function_privilege('anon', 'public.club_unanswered_list(uuid, integer)', 'EXECUTE'),
  'gość nie wykona club_unanswered_list');
SELECT ok(has_function_privilege('authenticated', 'public.club_unanswered_list(uuid, integer)', 'EXECUTE'),
  'zalogowany wykona club_unanswered_list');
SELECT is(
  (SELECT count(*)::int FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
    WHERE p.oid = 'public.club_unanswered_list(uuid, integer)'::regprocedure AND a.grantee = 0),
  0, 'PUBLIC nie ma żadnego prawa do funkcji');
SELECT isnt(obj_description('public.club_unanswered_list(uuid, integer)'::regprocedure, 'pg_proc'), NULL,
  'funkcja ma opis');

-- ----------------------------------------------------------------------------
-- 2. Dostęp
-- ----------------------------------------------------------------------------
SELECT pg_temp.club('acc', 'anonymous_allowed');
SELECT pg_temp.club('other', 'anonymous_allowed');
SELECT pg_temp.thread('acc.signed', 'acc.g', 4, '2 days');
SELECT pg_temp.thread('acc.anon', 'acc.g', 4, '1 day', '{"anon":true}');
SELECT pg_temp.post('acc.post', 'acc', NULL, 4, '5 hours');
-- Moderator klubu `acc` jest w `other` zwykłym członkiem.
SELECT pg_temp.act_as(1);
SELECT public.admin_club_member_upsert(pg_temp.id('other'), pg_temp.uid(3), 'member', 'active', NULL);
SELECT pg_temp.thread('other.signed', 'other.g', 4, '2 days');

SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.club_unanswered_list('cb000000-0000-0000-0000-0000000000ff'::uuid)$$,
  '42501', NULL, 'wywołanie jako gość kończy się odmową');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT is(pg_temp.seen_by(v.n, 'acc'), 'acc.signed,acc.anon,acc.post', v.d)
  FROM (VALUES (2, 'prowadzący widzi listę'), (3, 'moderator widzi listę'),
               (1, 'administrator tego samego najemcy widzi listę')) v(n, d);
SELECT is(pg_temp.seen_by(v.n, 'acc'), '', v.d)
  FROM (VALUES (NULL, 'rola authenticated bez tożsamości: pusty zbiór'),
               (4, 'członek (także autor wpisów): pusty zbiór'),
               (5, 'obserwator: pusty zbiór'),
               (7, 'zalogowany spoza klubu, choć klub czyta: pusty zbiór'),
               (17, 'redaktor bez roli w klubie: pusty zbiór'),
               (12, 'moderator po terminie roli: pusty zbiór'),
               (13, 'zablokowany moderator: pusty zbiór'),
               (14, 'moderator po odejściu z klubu: pusty zbiór'),
               (16, 'członkostwo oczekujące: pusty zbiór'),
               (11, 'administrator innego najemcy: pusty zbiór')) v(n, d);
SELECT is(pg_temp.seen_by(3, 'other'), '', 'moderator jednego klubu nie widzi listy klubu, w którym jest członkiem');
SELECT is(pg_temp.seen_by(1, 'nie-ma-takiego'), '', 'p_club_id NULL: pusty zbiór, bez błędu');
SELECT is((SELECT count(*)::int FROM public.club_unanswered_list('cb000000-0000-0000-0000-0000000000ff'::uuid)),
  0, 'nieznany klub: pusty zbiór, bez błędu');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 3. Zakres
-- ----------------------------------------------------------------------------
SELECT pg_temp.club('sc', 'anonymous_allowed');
SELECT pg_temp.grp('sc.' || g.k, 'sc', g.x)
  FROM (VALUES ('frozen', '{"status":"frozen"}'::jsonb),
               ('draft', '{"status":"draft"}'),
               ('archived', '{"status":"archived"}'),
               ('future', jsonb_build_object('opens_at', now() + interval '1 day')),
               ('closed', jsonb_build_object('closes_at', now() - interval '1 minute')),
               ('sched', jsonb_build_object('status', 'scheduled', 'opens_at', now() - interval '1 day')),
               ('secret', '{"visibility":"secret"}')) g(k, x);

SELECT pg_temp.thread('sc.t4h', 'sc.g', 4, '4 hours');
SELECT pg_temp.thread('sc.t3h59', 'sc.g', 4, '3 hours 59 minutes 59 seconds');
SELECT pg_temp.thread('sc.t29d', 'sc.g', 4, '29 days 23:59:59');
SELECT pg_temp.thread('sc.t30d', 'sc.g', 4, '30 days');
SELECT pg_temp.thread('sc.k-' || k, 'sc.g', 4, '1 day', jsonb_build_object('kind', k))
  FROM unnest(ARRAY['question', 'position', 'resource', 'announcement', 'poll']) k;
SELECT pg_temp.thread('sc.s-' || s, 'sc.g', 4, '1 day', jsonb_build_object('status', s))
  FROM unnest(ARRAY['pending', 'resolved', 'dormant', 'locked', 'hidden', 'deleted']) s;
SELECT pg_temp.thread('sc.locked_at', 'sc.g', 4, '1 day', jsonb_build_object('locked_at', now()));
SELECT pg_temp.post('sc.p4h', 'sc', NULL, 4, '4 hours');
SELECT pg_temp.post('sc.p3h59', 'sc', NULL, 4, '3 hours 59 minutes 59 seconds');
SELECT pg_temp.post('sc.p30d', 'sc', NULL, 4, '30 days');
SELECT pg_temp.post('sc.p-removed', 'sc', NULL, 4, '1 day', '{"status":"removed"}');
SELECT pg_temp.post('sc.p-group', 'sc', 'sc.g', 4, '1 day');
SELECT pg_temp.thread('sc.t-' || g, 'sc.' || g, 4, '1 day'), pg_temp.post('sc.p-' || g, 'sc', 'sc.' || g, 4, '1 day')
  FROM unnest(ARRAY['frozen', 'draft', 'archived', 'future', 'closed', 'sched', 'secret']) g;

SET LOCAL ROLE authenticated;
SELECT is(pg_temp.has(3, 'sc', v.k), v.want, v.d)
  FROM (VALUES
    ('sc.t4h', true, 'wątek sprzed dokładnie 4 h jest na liście'),
    ('sc.t3h59', false, 'wątek młodszy niż 4 h czeka na naturalną odpowiedź'),
    ('sc.t29d', true, 'wątek tuż przed upływem 30 dni jest na liście'),
    ('sc.t30d', false, 'wątek sprzed 30 dni schodzi z listy'),
    ('sc.k-question', true, 'pytanie jest na liście'),
    ('sc.k-position', true, 'stanowisko jest na liście'),
    ('sc.k-resource', true, 'materiał jest na liście'),
    ('sc.k-announcement', false, 'ogłoszenie nie czeka na odpowiedź'),
    ('sc.k-poll', false, 'na ankietę odpowiada się głosem'),
    ('sc.s-pending', false, 'wątek oczekujący na moderację nie jest na liście'),
    ('sc.s-resolved', false, 'wątek rozstrzygnięty nie jest na liście'),
    ('sc.s-dormant', false, 'wątek uśpiony nie jest na liście'),
    ('sc.s-locked', false, 'wątek zamknięty statusem nie jest na liście'),
    ('sc.s-hidden', false, 'wątek ukryty nie jest na liście'),
    ('sc.s-deleted', false, 'wątek usunięty nie jest na liście'),
    ('sc.locked_at', false, 'wątek z zamkniętymi odpowiedziami nie jest na liście'),
    ('sc.p4h', true, 'wpis ściany sprzed dokładnie 4 h jest na liście'),
    ('sc.p3h59', false, 'wpis ściany młodszy niż 4 h nie jest na liście'),
    ('sc.p30d', false, 'wpis ściany sprzed 30 dni nie jest na liście'),
    ('sc.p-removed', false, 'wpis usunięty nie jest na liście'),
    ('sc.p-group', true, 'wpis w dziale jest na liście'),
    ('sc.t-frozen', false, 'dział zamrożony: wątek poza listą'),
    ('sc.p-frozen', false, 'dział zamrożony: wpis poza listą'),
    ('sc.t-draft', false, 'szkic działu poza listą'),
    ('sc.t-archived', false, 'dział zarchiwizowany poza listą'),
    ('sc.t-future', false, 'dział przed otwarciem poza listą'),
    ('sc.t-closed', false, 'dział po zamknięciu poza listą'),
    ('sc.p-closed', false, 'dział po zamknięciu: wpis poza listą'),
    ('sc.t-sched', true, 'dział zaplanowany po godzinie otwarcia jest na liście'),
    ('sc.t-secret', true, 'moderator widzi dział tajny swojego klubu')) v(k, want, d);
SELECT is(pg_temp.seen_by(1, 'sc'), pg_temp.seen_by(3, 'sc'),
  'administrator (can_reply także w dziale zamrożonym) ma tę samą listę co moderator');
RESET ROLE;

SELECT pg_temp.club('off', 'attributed');
SELECT pg_temp.thread('off.t', 'off.g', 4, '1 day');
SELECT is(pg_temp.seen_by(1, 'off'), 'off.t', 'kontrola: klub czynny ma pozycję');
UPDATE public.clubs SET status = 'archived' WHERE id = pg_temp.id('off');
SELECT is(pg_temp.seen_by(1, 'off') || pg_temp.seen_by(3, 'off'), '', 'klub zarchiwizowany: pusty zbiór także dla administratora');

-- ----------------------------------------------------------------------------
-- 4. Co jest odpowiedzią (wpisy podpisane, autor 4)
-- ----------------------------------------------------------------------------
SELECT pg_temp.club('an', 'anonymous_allowed');
SELECT pg_temp.thread('an.' || k, 'an.g', 4, '1 day')
  FROM unnest(ARRAY['other', 'self', 'self-anon', 'other-anon', 'pending', 'hidden', 'gone', 'none']) k;
SELECT pg_temp.reply('an.other', 5);
SELECT pg_temp.reply('an.self', 4);
SELECT pg_temp.reply('an.self-anon', 4, true);
SELECT pg_temp.reply('an.other-anon', 5, true);
SELECT pg_temp.reply('an.pending', 5, false, 'pending');
SELECT pg_temp.reply('an.hidden', 5, false, 'hidden');
SELECT pg_temp.reply('an.gone', 5);
UPDATE public.club_replies SET author_id = NULL WHERE thread_id = pg_temp.id('an.gone');
SELECT pg_temp.post('an.p-' || k, 'an', NULL, 4, '1 day') FROM unnest(ARRAY['other', 'self', 'pending', 'deleted']) k;
SELECT pg_temp.comment('an.p-other', 5);
SELECT pg_temp.comment('an.p-self', 4);
SELECT pg_temp.comment('an.p-pending', 5, 'pending');
SELECT pg_temp.comment('an.p-deleted', 5, 'deleted');

SET LOCAL ROLE authenticated;
SELECT is(pg_temp.has(3, 'an', v.k), v.want, v.d)
  FROM (VALUES
    ('an.none', true, 'wątek bez odpowiedzi jest na liście'),
    ('an.other', false, 'odpowiedź innej osoby zdejmuje wątek'),
    ('an.self', true, 'podpisany dopisek autora nie jest odpowiedzią'),
    ('an.other-anon', false, 'anonimowa odpowiedź innej osoby zdejmuje wątek'),
    ('an.self-anon', false, 'anonimowa odpowiedź autora liczy się tak samo jak cudza - lista nie zdradza, czyja jest'),
    ('an.pending', true, 'odpowiedź oczekująca nie zdejmuje wątku'),
    ('an.hidden', true, 'odpowiedź ukryta nie zdejmuje wątku'),
    ('an.gone', false, 'odpowiedź usuniętego konta dalej jest odpowiedzią'),
    ('an.p-other', false, 'komentarz innej osoby zdejmuje wpis ściany'),
    ('an.p-self', true, 'komentarz autora wpisu nie jest odpowiedzią'),
    ('an.p-pending', true, 'komentarz oczekujący nie zdejmuje wpisu'),
    ('an.p-deleted', true, 'komentarz usunięty nie zdejmuje wpisu')) v(k, want, d);
RESET ROLE;

-- Pełna ścieżka prawdziwymi RPC: członek pisze, moderator odpowiada z listy.
SELECT pg_temp.club('e2e', 'anonymous_allowed');
SELECT pg_temp.act_as(6);
INSERT INTO ids SELECT 'e2e.t', id FROM public.club_create_thread(
  p_group_id => pg_temp.id('e2e.g'), p_title => 'Pierwszy wątek', p_body => 'Dzień dobry, jestem tu od wczoraj.', p_anonymous => true);
INSERT INTO ids SELECT 'e2e.p', post_id FROM public.club_post_create(p_club_id => pg_temp.id('e2e'), p_body => 'Dzień dobry wszystkim');
UPDATE public.club_threads SET created_at = now() - interval '6 hours' WHERE id = pg_temp.id('e2e.t');
UPDATE public.club_posts SET created_at = now() - interval '5 hours' WHERE id = pg_temp.id('e2e.p');
SELECT is(pg_temp.seen_by(3, 'e2e'), 'e2e.p,e2e.t', 'nowy wątek i wpis ściany trafiają na listę');
SELECT public.club_reply(pg_temp.id('e2e.t'), 'Witamy w klubie.');
SELECT public.club_post_comment_create(pg_temp.id('e2e.p'), 'Witamy!');
SELECT is(pg_temp.seen_by(3, 'e2e'), '', 'odpowiedź moderatora zdejmuje obie pozycje');

-- ----------------------------------------------------------------------------
-- 5. Anonimowość
-- ----------------------------------------------------------------------------
-- `mk`: klub z aliasami. Wpisy zamaskowane na cztery sposoby (wątek anonimowy,
-- tryb wątku, tryb działu, tryb klubu) napisała nowa osoba z awatarem.
SELECT pg_temp.club('mk', 'anonymous_allowed');
SELECT pg_temp.club('ch', 'chatham');
SELECT pg_temp.grp('mk.ch', 'mk', '{"attribution_mode":"chatham"}');
SELECT pg_temp.grp('ch.open', 'ch', '{"attribution_mode":"attributed"}');
SELECT pg_temp.thread('mk.anon', 'mk.g', 6, '9 days', '{"anon":true}');
SELECT pg_temp.thread('mk.thr', 'mk.g', 6, '8 days', '{"attribution_mode":"chatham"}');
SELECT pg_temp.thread('mk.grp', 'mk.ch', 6, '7 days');
SELECT pg_temp.post('mk.p-grp', 'mk', 'mk.ch', 6, '6 days');
-- Zamaskowane z odpowiedzią osoby 4: mają NIE wracać na listę, gdy autorem
-- okaże się ta sama osoba.
SELECT pg_temp.thread('mk.anon-re', 'mk.g', 6, '5 days', '{"anon":true}');
SELECT pg_temp.reply('mk.anon-re', 4, true);
SELECT pg_temp.thread('mk.grp-re', 'mk.ch', 6, '5 days');
SELECT pg_temp.reply('mk.grp-re', 4);
SELECT pg_temp.post('mk.p-grp-re', 'mk', 'mk.ch', 6, '5 days');
SELECT pg_temp.comment('mk.p-grp-re', 4);
-- Podpisane tło: pokazuje, że podmiana nie przestawia też sąsiadów.
SELECT pg_temp.thread('mk.bg-new', 'mk.g', 15, '1 day');
SELECT pg_temp.thread('mk.bg-old', 'mk.g', 5, '7 days 12 hours');
SELECT pg_temp.thread('ch.club', 'ch.g', 6, '9 days');
SELECT pg_temp.post('ch.p-club', 'ch', NULL, 6, '8 days');
SELECT pg_temp.thread('ch.grp-open', 'ch.open', 6, '7 days');
SELECT pg_temp.thread('ch.thr-open', 'ch.g', 6, '6 days', '{"attribution_mode":"attributed"}');

SET LOCAL ROLE authenticated;
SELECT is(pg_temp.seen_by(3, 'mk'), 'mk.bg-new,mk.anon,mk.thr,mk.bg-old,mk.grp,mk.p-grp',
  'wiersze zamaskowane stoją wyłącznie według czasu, choć napisała je nowa osoba');
SELECT is(
  (SELECT string_agg(i.k || ':' || l.is_masked || ':' || COALESCE(l.author_name, '-') || ':'
                     || COALESCE(l.author_avatar, '-') || ':' || l.is_newcomer, ' ' ORDER BY i.k)
     FROM public.club_unanswered_list((SELECT id FROM ids WHERE k = 'mk'), 20) l
     JOIN ids i ON i.id = l.item_id WHERE i.k NOT LIKE 'mk.bg%'),
  'mk.anon:true:-:-:false mk.grp:true:-:-:false mk.p-grp:true:-:-:false mk.thr:true:-:-:false',
  'wątek anonimowy, tryb wątku i tryb działu: bez nazwiska, awatara i znacznika nowej osoby');
SELECT is(
  (SELECT string_agg(i.k || ':' || l.is_masked || ':' || COALESCE(l.author_name, '-') || ':' || l.is_newcomer, ' ' ORDER BY i.k)
     FROM public.club_unanswered_list((SELECT id FROM ids WHERE k = 'ch'), 20) l JOIN ids i ON i.id = l.item_id),
  'ch.club:true:-:false ch.grp-open:false:CU 6:true ch.p-club:true:-:false ch.thr-open:false:CU 6:true',
  'klub poufny maskuje, a jawny dział i jawny wątek w nim - nie (najbliższy tryb wygrywa)');
RESET ROLE;

-- NIEZMIENNICZOŚĆ: podmiana autora wszystkich wpisów zamaskowanych nie zmienia
-- ani jednego pola w wyniku trojga prowadzących.
CREATE TEMP TABLE baseline AS SELECT pg_temp.full_output('mk') AS j;
CREATE FUNCTION pg_temp.output_with_author(p_author uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.club_threads t SET author_id = p_author
    FROM ids i WHERE i.id = t.id AND i.k IN ('mk.anon', 'mk.thr', 'mk.grp', 'mk.anon-re', 'mk.grp-re');
  UPDATE public.club_posts po SET author_id = p_author
    FROM ids i WHERE i.id = po.id AND i.k IN ('mk.p-grp', 'mk.p-grp-re');
  RETURN pg_temp.full_output('mk');
END $$;
SELECT is(jsonb_array_length(j->'osoba 3'), 6, 'kontrola: porównywany wynik nie jest pusty') FROM baseline;
SELECT is(pg_temp.output_with_author(CASE WHEN v.n IS NOT NULL THEN pg_temp.uid(v.n) END),
          (SELECT j FROM baseline), 'wynik nie zależy od autora wpisu zamaskowanego: ' || v.d)
  FROM (VALUES (3, 'moderator oglądający listę'), (2, 'prowadzący'), (1, 'administrator'),
               (4, 'autor odpowiedzi pod tym wpisem'), (5, 'obserwator'), (6, 'nowa osoba'),
               (8, 'osoba zablokowana w klubie'), (9, 'osoba po odejściu z klubu'),
               (7, 'osoba spoza klubu'), (NULL, 'usunięte konto')) v(n, d);
SELECT is((SELECT count(*)::int FROM public.club_threads t JOIN ids i ON i.id = t.id
            WHERE i.k LIKE 'mk.%' AND t.author_id IS NULL),
  5, 'kontrola: podmiana naprawdę dotarła do wątków');

-- Sprawdzian autorstwa przez odpowiedź w imieniu: dwa takie same wątki osoby 6,
-- administrator odpowiada raz w imieniu autora, raz w imieniu kogoś innego.
SELECT pg_temp.thread('mk.try-a', 'mk.ch', 6, '2 days');
SELECT pg_temp.thread('mk.try-b', 'mk.ch', 6, '2 days');
SELECT is(pg_temp.has(1, 'mk', 'mk.try-a') || '/' || pg_temp.has(1, 'mk', 'mk.try-b'), 'true/true',
  'kontrola: oba wątki czekają');
SELECT public.admin_club_reply_create(pg_temp.id('mk.try-a'), 'W imieniu autora', pg_temp.uid(6));
SELECT public.admin_club_reply_create(pg_temp.id('mk.try-b'), 'W imieniu innej osoby', pg_temp.uid(4));
SELECT is(pg_temp.has(1, 'mk', 'mk.try-a') || '/' || pg_temp.has(1, 'mk', 'mk.try-b'), 'false/false',
  'odpowiedź w imieniu osoby nie zdradza, czy to ona napisała wpis');

-- Dane historyczne: do migracji 20261221120100 pierwszy wpis redaktora - także
-- anonimowy - dopisywał go do składu z joined_at = chwila wpisu. Nowe wpisy
-- chronione już tego nie robią (club_anonymity_masking_test), ale stare wiersze
-- zostają, więc wstawiamy je tu wprost. Dwa takie same kluby, wątek anonimowy
-- sprzed 30 dni napisał raz redaktor 17, raz 20, potem oboje podpisują po wpisie
-- na ścianie. Lista ma być w obu klubach ta sama.
SELECT pg_temp.club('ja', 'anonymous_allowed');
SELECT pg_temp.club('jb', 'anonymous_allowed');
SELECT pg_temp.thread('ja.anon', 'ja.g', 17, '30 days', '{"anon":true}');
SELECT pg_temp.thread('jb.anon', 'jb.g', 20, '30 days', '{"anon":true}');
INSERT INTO public.club_members (club_id, user_id, tenant_id, role, status, invite_source, joined_at)
SELECT t.club_id, t.author_id, t.tenant_id, 'member', 'active', 'auto', t.created_at
  FROM public.club_threads t
 WHERE t.id IN (pg_temp.id('ja.anon'), pg_temp.id('jb.anon'));
SELECT pg_temp.post(k || '.p17', k, NULL, 17, '2 days'), pg_temp.post(k || '.p20', k, NULL, 20, '1 day')
  FROM unnest(ARRAY['ja', 'jb']) k;
SELECT is(
  (SELECT string_agg(i.k || ':' || (m.joined_at > now() - interval '30 days'), ' ' ORDER BY i.k, m.user_id)
     FROM public.club_members m JOIN ids i ON i.id = m.club_id
    WHERE i.k IN ('ja', 'jb') AND m.user_id IN (pg_temp.uid(17), pg_temp.uid(20))),
  'ja:false ja:true jb:true jb:false', 'kontrola: data dołączenia redaktora to chwila jego pierwszego wpisu');
CREATE FUNCTION pg_temp.signed_rows(p_club text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act_as(3);
  RETURN (SELECT string_agg(l.author_name || ':' || l.is_newcomer, ' ' ORDER BY l.ord)
            FROM public.club_unanswered_list(pg_temp.id(p_club), 20) WITH ORDINALITY
                 AS l(item_type, item_id, thread_slug, title, excerpt, g_pl, g_en, is_masked, author_name,
                      author_avatar, is_newcomer, created_at, total_count, ord));
END $$;
SELECT is(pg_temp.signed_rows('ja'), pg_temp.signed_rows('jb'),
  'wiersze podpisane nie zdradzają, kto napisał wątek anonimowy, którym dołączył do klubu');
SELECT is(pg_temp.signed_rows('ja'), 'CU 17:false CU 20:false',
  'redaktor dopisany do składu własnym wpisem nie jest nową osobą');

-- Usunięcie konta, blokada w klubie i blokada prywatna: podpisany wpis znika
-- albo zostaje według reguł, zamaskowany zostaje zawsze.
SELECT pg_temp.club('rm', 'anonymous_allowed');
SELECT pg_temp.thread('rm.' || v.k || v.x, 'rm.g', v.n, v.age::interval, jsonb_build_object('anon', v.x = '-anon'))
  FROM (VALUES ('ban', '', 4, '6 days'), ('ban', '-anon', 4, '5 days'), ('left', '', 5, '6 days'), ('left', '-anon', 5, '5 days'),
               ('del', '', 10, '6 days'), ('del', '-anon', 10, '5 days'), ('mine', '', 3, '4 days'), ('mine', '-anon', 3, '3 days')) v(k, x, n, age);
-- Moderator zablokował prywatnie autora: obowiązki w klubie zostają.
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id)
VALUES (pg_temp.uid(3), pg_temp.uid(4), 'cb000000-0000-0000-0000-0000000000a0');
CREATE FUNCTION pg_temp.sorted(p_n integer) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(x, ',' ORDER BY x) FROM unnest(string_to_array(pg_temp.seen_by(p_n, 'rm'), ',')) x
$$;
SELECT is(pg_temp.sorted(3), 'rm.ban,rm.ban-anon,rm.del,rm.del-anon,rm.left,rm.left-anon,rm.mine-anon',
  'własny podpisany wątek pominięty, własny anonimowy nie; blokada prywatna niczego nie ukrywa');
SELECT is(
  (SELECT string_agg(x, ',' ORDER BY x) FROM unnest(string_to_array(pg_temp.seen_by(2, 'rm'), ',')) x WHERE x LIKE '%-anon'),
  (SELECT string_agg(x, ',' ORDER BY x) FROM unnest(string_to_array(pg_temp.seen_by(3, 'rm'), ',')) x WHERE x LIKE '%-anon'),
  'dwoje prowadzących widzi te same wpisy anonimowe, także gdy jedno z nich jest autorem');
SELECT pg_temp.act_as(3);
SELECT public.club_ban_member(pg_temp.id('rm'), pg_temp.uid(4), true, 'test');
SELECT pg_temp.act_as(5);
SELECT public.club_leave(pg_temp.id('rm'));
DELETE FROM auth.users WHERE id = pg_temp.uid(10);
SELECT is(pg_temp.sorted(3), 'rm.ban-anon,rm.del-anon,rm.left-anon,rm.mine-anon',
  'po blokadzie, odejściu i usunięciu konta znikają wpisy podpisane, a zamaskowane zostają co do jednego');
SELECT is((SELECT DISTINCT l.total_count::int FROM public.club_unanswered_list(pg_temp.id('rm'), 20) l),
  4, 'licznik zgadza się z listą po tych zmianach');

-- ----------------------------------------------------------------------------
-- 6. Kolejność, nowa osoba, podpis, skrót i limit
-- ----------------------------------------------------------------------------
SELECT pg_temp.club('ord', 'anonymous_allowed');
SELECT pg_temp.thread('ord.old', 'ord.g', 4, '20 days');
SELECT pg_temp.thread('ord.new', 'ord.g', 6, '1 day');
SELECT pg_temp.post('ord.new-post', 'ord', NULL, 6, '2 days');
SELECT pg_temp.thread('ord.new-observer', 'ord.g', 19, '12 hours');
SELECT pg_temp.thread('ord.new-noname', 'ord.g', 15, '10 hours');
SELECT pg_temp.thread('ord.new-lead', 'ord.g', 18, '3 days');
SELECT pg_temp.thread('ord.new-expired', 'ord.g', 12, '9 hours');
SELECT pg_temp.thread('ord.behalf', 'ord.g', 6, '4 days', '{"on_behalf_by":1}');
SELECT pg_temp.thread('ord.pending', 'ord.g', 16, '5 days');
-- Administrator dodany do składu ręcznie, przed chwilą.
SELECT pg_temp.act_as(1);
SELECT public.admin_club_member_upsert(pg_temp.id('ord'), pg_temp.uid(1), 'member', 'active', NULL);
SELECT pg_temp.post('ord.admin', 'ord', NULL, 1, '6 days');
SELECT ok(
  (SELECT m.joined_at > now() - interval '1 day' AND m.invite_source = 'direct' FROM public.club_members m
    WHERE m.club_id = pg_temp.id('ord') AND m.user_id = pg_temp.uid(1)),
  'kontrola: administrator jest w klubie od przed chwilą, nie dzięki własnemu wpisowi');
-- Przyjęcie zgłoszenia zapisuje to samo źródło 'auto', co dopisanie autora wpisu.
INSERT INTO public.club_applications (id, tenant_id, user_id, specialization_slug, club_id, first_name, email)
VALUES ('cb000000-0000-0000-0000-0000000000e1', 'cb000000-0000-0000-0000-0000000000a0', pg_temp.uid(21),
        'energia', pg_temp.id('ord'), 'Kandydat', 'cu-21@test.local');
SELECT public.admin_club_application_set_status('cb000000-0000-0000-0000-0000000000e1', 'accepted', NULL);
SELECT pg_temp.post('ord.new-accepted', 'ord', NULL, 21, '8 hours');
SELECT is(
  (SELECT m.invite_source || ':' || m.status FROM public.club_members m
    WHERE m.club_id = pg_temp.id('ord') AND m.user_id = pg_temp.uid(21)),
  'auto:active', 'kontrola: przyjęte zgłoszenie ma źródło auto');
SELECT is(pg_temp.seen_by(3, 'ord'),
  'ord.new-post,ord.new,ord.new-observer,ord.new-noname,ord.new-expired,ord.new-accepted,'
  || 'ord.old,ord.admin,ord.pending,ord.behalf,ord.new-lead',
  'najpierw nowe osoby, w obu częściach od najdłużej czekających');
SELECT is(
  (SELECT string_agg(i.k, ',' ORDER BY i.k) FROM public.club_unanswered_list(pg_temp.id('ord'), 20) l
     JOIN ids i ON i.id = l.item_id WHERE l.is_newcomer),
  'ord.new,ord.new-accepted,ord.new-expired,ord.new-noname,ord.new-observer,ord.new-post',
  'nowa osoba: także przyjęta ze zgłoszenia; nie prowadzący, nie administrator, nie treść w czyimś imieniu, nie członkostwo oczekujące');
SELECT is(
  (SELECT string_agg(i.k || ':' || COALESCE(l.author_name, '-') || ':' || COALESCE(l.author_avatar, '-'), ' ' ORDER BY i.k)
     FROM public.club_unanswered_list(pg_temp.id('ord'), 20) l JOIN ids i ON i.id = l.item_id
    WHERE i.k IN ('ord.new', 'ord.new-noname', 'ord.new-observer')),
  'ord.new:CU 6:https://cdn.example/cu-6.png ord.new-noname:User:https://cdn.example/cu-15.png ord.new-observer:Olga Nowa:-',
  'podpis: nazwa, imię i nazwisko albo User; ukryty awatar zostaje ukryty');
SELECT is(
  (SELECT string_agg(l.item_type || ':' || COALESCE(l.thread_slug, '-') || ':' || COALESCE(l.title, '-') || ':'
                     || COALESCE(l.group_name_pl, '-') || ':' || COALESCE(l.group_name_en, '-'), ' ' ORDER BY i.k)
     FROM public.club_unanswered_list(pg_temp.id('ord'), 20) l JOIN ids i ON i.id = l.item_id
    WHERE i.k IN ('ord.new', 'ord.new-post')),
  'thread:cu-ord-new:Wątek ord.new:Dział ord.g:Group ord.g post:-:-:-:-',
  'wątek niesie slug, tytuł i dział, wpis ściany klubu - nie');

-- Konto bez wiersza profilu: NULL w nazwie znaczy wyłącznie "zamaskowany".
SELECT pg_temp.club('np', 'anonymous_allowed');
SELECT pg_temp.thread('np.signed', 'np.g', 22, '2 days');
SELECT pg_temp.thread('np.anon', 'np.g', 22, '1 day', '{"anon":true}');
DELETE FROM public.profiles WHERE id = pg_temp.uid(22);
SELECT pg_temp.act_as(3);
SELECT is(
  (SELECT string_agg(i.k || ':' || l.is_masked || ':' || COALESCE(l.author_name, 'NULL'), ' ' ORDER BY i.k)
     FROM public.club_unanswered_list(pg_temp.id('np'), 20) l JOIN ids i ON i.id = l.item_id),
  'np.anon:true:NULL np.signed:false:User',
  'podpisany autor bez profilu to User, a NULL zostaje wyłącznie przy wierszu zamaskowanym');

SELECT pg_temp.club('lim', 'attributed');
SELECT pg_temp.post('lim.' || lpad(i::text, 2, '0'), 'lim', NULL, 4, (i || ' days')::interval) FROM generate_series(1, 22) i;
SELECT pg_temp.act_as(3);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT count(*) || '/' || min(l.total_count) || '/' || max(l.total_count)
     FROM public.club_unanswered_list((SELECT id FROM ids WHERE k = 'lim'), v.p) l), v.want, v.d)
  FROM (VALUES (5, '5/22/22', 'limit 5: pięć wierszy, licznik całości'),
               (NULL, '5/22/22', 'limit NULL = 5'), (0, '1/22/22', 'limit 0 = 1'), (-7, '1/22/22', 'limit ujemny = 1'),
               (100, '20/22/22', 'limit ponad miarę = 20')) v(p, want, d);
SELECT is((SELECT count(*)::int FROM public.club_unanswered_list((SELECT id FROM ids WHERE k = 'lim'))),
  5, 'bez p_limit wraca pięć wierszy');
RESET ROLE;

SELECT pg_temp.club('ex', 'attributed');
SELECT pg_temp.post('ex.long', 'ex', NULL, 4, '4 days', jsonb_build_object('body', E'\n\n  Pierwszy\n\twiersz   ' || repeat('a', 5900)));
SELECT pg_temp.post('ex.file', 'ex', NULL, 4, '3 days', '{"body":"","attachments":[{"type":"file"}]}');
SELECT pg_temp.post('ex.cut', 'ex', NULL, 4, '2 days', jsonb_build_object('body', repeat('b', 159) || ' cdef'));
SELECT pg_temp.act_as(3);
SELECT is(
  (SELECT l.excerpt FROM public.club_unanswered_list(pg_temp.id('ex')) l WHERE l.item_id = pg_temp.id('ex.long')),
  'Pierwszy wiersz ' || repeat('a', 144), 'skrót: jeden wiersz, bez odstępów na początku, 160 znaków');
SELECT is(
  (SELECT l.excerpt FROM public.club_unanswered_list(pg_temp.id('ex')) l WHERE l.item_id = pg_temp.id('ex.cut')),
  repeat('b', 159), 'skrót ucięty na odstępie nie kończy się spacją');
SELECT is(
  (SELECT l.item_type || ':' || COALESCE(l.excerpt, 'NULL') FROM public.club_unanswered_list(pg_temp.id('ex')) l
    WHERE l.item_id = pg_temp.id('ex.file')),
  'post:NULL', 'wpis z samym załącznikiem ma pusty skrót');

SELECT * FROM finish();
ROLLBACK;
