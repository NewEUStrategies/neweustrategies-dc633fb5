-- ============================================================================
-- pgTAP: wątki klubowe przypięte do artykułu (`club_threads_for_anchor`).
--
-- Pod artykułem stoi lista rozmów, które się do niego odnoszą. Lista jest na
-- stronie PUBLICZNEJ, więc jedyną bramką jest prawo odczytu liczone w bazie.
-- Co przybija:
--   * gość widzi tylko wątki działów, które sam może czytać; tytuł wątku
--     z klubu członków, prywatnego i tajnego nie wychodzi nigdy,
--   * zalogowany spoza klubu nie widzi klubu prywatnego ani tajnego, członek
--     klubu prywatnego i tajnego - widzi,
--   * wątki ukryte, czekające na akceptację i z działu archiwalnego nie wchodzą,
--   * inny artykuł, inny rodzaj kotwicy i inny najemca = pusto,
--   * kształt wyniku nie niesie autora (nazwisko przy anonimowym wątku).
--
-- Role: gość (anon), obcy (zalogowany spoza klubów), członek, administrator
-- innego najemcy.
-- ============================================================================
BEGIN;
SELECT plan(15);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain)
VALUES ('cf000000-0000-0000-0000-0000000000a0', 'Anchor A', 'anchor-a', 'anchor-a.example'),
       ('cf000000-0000-0000-0000-0000000000b0', 'Anchor B', 'anchor-b', 'anchor-b.example');

INSERT INTO auth.users (id, email)
SELECT ('cf000000-0000-0000-0000-00000000000' || i)::uuid, 'cf-' || i || '@test.local'
  FROM generate_series(1, 4) i;

INSERT INTO public.profiles (id, tenant_id, display_name, slug, discoverable)
VALUES ('cf000000-0000-0000-0000-000000000001', 'cf000000-0000-0000-0000-0000000000a0', 'CF Admin', 'cf-admin', true),
       ('cf000000-0000-0000-0000-000000000002', 'cf000000-0000-0000-0000-0000000000a0', 'CF Członek', 'cf-czlonek', true),
       ('cf000000-0000-0000-0000-000000000003', 'cf000000-0000-0000-0000-0000000000a0', 'CF Obcy', 'cf-obcy', true),
       ('cf000000-0000-0000-0000-000000000004', 'cf000000-0000-0000-0000-0000000000b0', 'CF Admin B', 'cf-admin-b', true);

INSERT INTO public.user_roles (user_id, role, tenant_id)
VALUES ('cf000000-0000-0000-0000-000000000001', 'admin', 'cf000000-0000-0000-0000-0000000000a0'),
       ('cf000000-0000-0000-0000-000000000004', 'admin', 'cf000000-0000-0000-0000-0000000000b0');

CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', 'cf000000-0000-0000-0000-00000000000' || p_n,
                                'role', 'authenticated')::text END, true)
$$;
SELECT set_config('request.headers', '{"x-tenant-host":"anchor-a.example"}', true);

-- ----------------------------------------------------------------------------
-- 0. Cztery kluby (publiczny, członków, prywatny, tajny), w publicznym także
--    dział prywatny i dział, który zaraz trafi do archiwum
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT set_config('cf.c_' || v, public.admin_club_upsert(
         jsonb_build_object('slug', 'cf-' || v, 'name_pl', 'CF ' || v, 'name_en', 'CF ' || v, 'visibility', v,
                            'status', 'active', 'attribution_mode', 'anonymous_allowed', 'who_can_post', 'members'))::text, true)
  FROM unnest(ARRAY['public', 'members', 'private', 'secret']) v;
SELECT set_config('cf.g_' || g.key, public.admin_club_group_upsert(
         jsonb_build_object('club_id', current_setting('cf.c_' || g.club), 'slug', 'cf-' || g.key,
                            'name_pl', 'CF ' || g.key, 'name_en', 'CF ' || g.key, 'status', 'active') || g.extra)::text, true)
  FROM (VALUES ('public', 'public', '{}'::jsonb),
               ('members', 'members', '{}'::jsonb),
               ('private', 'private', '{}'::jsonb),
               ('secret', 'secret', '{}'::jsonb),
               ('closed', 'public', '{"visibility":"private"}'::jsonb),
               ('old', 'public', '{}'::jsonb)) AS g(key, club, extra);
SELECT public.admin_club_member_upsert(current_setting('cf.c_' || c)::uuid,
         'cf000000-0000-0000-0000-000000000002', 'member', 'active', NULL)
  FROM unnest(ARRAY['public', 'members', 'private', 'secret']) c;

-- Wątek na dział, tytuł = klucz. `anon` jest anonimowy, `hidden` i `pending`
-- dostają stan poniżej, `other` wisi pod innym artykułem.
SELECT set_config('cf.t_' || t.key, (SELECT id::text FROM public.club_create_thread(
         p_group_id => current_setting('cf.g_' || t.grp)::uuid, p_title => 'CF-' || t.key || ' wątek',
         p_body => 'Treść wątku przypiętego do artykułu.', p_anonymous => t.key = 'anon',
         p_anchor_type => 'post', p_anchor_id => t.anchor)), true)
  FROM (VALUES ('public', 'public', 'cf-artykul'),
               ('anon', 'public', 'cf-artykul'),
               ('hidden', 'public', 'cf-artykul'),
               ('pending', 'public', 'cf-artykul'),
               ('other', 'public', 'cf-inny'),
               ('members', 'members', 'cf-artykul'),
               ('private', 'private', 'cf-artykul'),
               ('secret', 'secret', 'cf-artykul'),
               ('closed', 'closed', 'cf-artykul'),
               ('old', 'old', 'cf-artykul')) AS t(key, grp, anchor);
UPDATE public.club_threads SET status = 'hidden' WHERE id = current_setting('cf.t_hidden')::uuid;
UPDATE public.club_threads SET status = 'pending' WHERE id = current_setting('cf.t_pending')::uuid;
UPDATE public.club_groups SET status = 'archived' WHERE id = current_setting('cf.g_old')::uuid;

CREATE FUNCTION pg_temp.seen(p_anchor text DEFAULT 'cf-artykul', p_type text DEFAULT 'post') RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(replace(split_part(l.title, ' ', 1), 'CF-', ''), ','
                             ORDER BY l.title COLLATE "C"), '-')
    FROM public.club_threads_for_anchor(p_type, p_anchor, 20) l
$$;

SELECT is((SELECT count(*)::int FROM public.club_threads WHERE anchor_id = 'cf-artykul'), 9,
  'kontrola: dziewięć wątków wisi pod artykułem');

-- ----------------------------------------------------------------------------
-- 1. Gość
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT is(pg_temp.seen(), 'anon,public', 'gość widzi tylko wątki działu publicznego');
SELECT is(pg_temp.seen('cf-inny'), 'other', 'inny artykuł ma własną listę');
SELECT is(pg_temp.seen('cf-artykul', 'event'), '-', 'ten sam identyfikator pod innym rodzajem kotwicy = pusto');
SELECT is(pg_temp.seen(NULL), '-', 'brak identyfikatora artykułu = pusto');
SELECT is((SELECT count(*)::int FROM public.club_threads_for_anchor('post', 'cf-artykul', 1)), 1, 'limit działa');
SELECT is((SELECT count(*)::int FROM public.club_threads_for_anchor('post', 'cf-artykul', -5)), 1,
  'limit poniżej zera daje jeden wiersz, a nie błąd');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 2. Zalogowani
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(3);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.seen(), 'anon,members,public', 'zalogowany spoza klubu widzi też klub członków, bez prywatnego i tajnego');
RESET ROLE;
SELECT pg_temp.act_as(2);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.seen(), 'anon,closed,members,private,public,secret',
  'członek widzi swoje kluby, bez wątku ukrytego, czekającego i z działu archiwalnego');
RESET ROLE;
UPDATE public.club_members SET status = 'banned'
 WHERE user_id = 'cf000000-0000-0000-0000-000000000002'
   AND club_id IN (current_setting('cf.c_private')::uuid, current_setting('cf.c_secret')::uuid);
SELECT pg_temp.act_as(2);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.seen(), 'anon,closed,members,public', 'zablokowany traci wątki klubu prywatnego i tajnego');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 3. Inny najemca
-- ----------------------------------------------------------------------------
SELECT pg_temp.act_as(4);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.seen(), '-', 'administrator innego najemcy nie widzi nic');
RESET ROLE;
SELECT set_config('request.headers', '{"x-tenant-host":"anchor-b.example"}', true);
SELECT pg_temp.act_as(NULL);
SET LOCAL ROLE anon;
SELECT is(pg_temp.seen(), '-', 'gość na domenie innego najemcy nie widzi nic');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 4. Kształt i uprawnienia
-- ----------------------------------------------------------------------------
SELECT is(
  (SELECT COALESCE(string_agg(a, ',' ORDER BY a), '-')
     FROM pg_proc p, unnest(p.proargnames) a
    WHERE p.oid = 'public.club_threads_for_anchor(text, text, integer)'::regprocedure
      AND a ~ 'author|alias|avatar|anonym|user'),
  '-', 'wynik nie niesie niczego o autorze');
SELECT ok(
  has_function_privilege('anon', 'public.club_threads_for_anchor(text, text, integer)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.club_threads_for_anchor(text, text, integer)', 'EXECUTE'),
  'listę czyta gość i zalogowany');
SELECT ok(
  (SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public, pg_temp']
     FROM pg_proc p WHERE p.oid = 'public.club_threads_for_anchor(text, text, integer)'::regprocedure),
  'SECURITY DEFINER z przypiętym search_path');

SELECT * FROM finish();
ROLLBACK;
