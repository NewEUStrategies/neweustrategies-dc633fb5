-- ============================================================================
-- pgTAP: grupa w linku zaproszenia nalezy do TEGO klubu i najemcy
-- (migracja 20261130230400_club_invite_link_group_scope.sql, skan bezpieczenstwa 2026-11-30).
--
-- Defekt. admin_club_invite_link_create przyjmowal dowolny p_group_id, a wejscie
-- przez link liczy prog jako COALESCE(g.min_tier_rank, c.min_tier_rank)
-- z club_groups zlaczonej tylko po g.id - link klubu A z grupa klubu B (albo
-- innego najemcy) o nizszym progu omijal bramke planu klubu A. Nieistniejaca
-- grupa dawala blad klucza obcego, wiec odmowa zdradzala, czy cudza grupa
-- istnieje.
--
--   1. schemat: UNIQUE club_groups(id, club_id) i zlozony klucz obcy
--      club_invite_links(group_id, club_id) -> club_groups(id, club_id)
--      ON DELETE SET NULL (group_id); granty funkcji bez zmian;
--   2. funkcja: grupa innego klubu, klubu innego najemcy i nieistniejaca ->
--      ten sam blad 'clubs: not found' (42501), bez zapisanego linku; wlasna
--      grupa i brak grupy -> link z tokenem;
--   3. regula dla KAZDEGO zapisu: service_role z niezgodna para
--      (group_id, club_id) -> 23503;
--   4. usuniecie grupy zeruje tylko group_id linku (club_id zostaje).
--
-- ROLA BAZY W FIKSTURACH: adminowe RPC (`admin_club_*`) wolamy rola
-- WLASCICIELA z tozsamoscia w JWT, jak w discussion_clubs_a2_invitations_test.sql
-- - sa SECURITY DEFINER i rozstrzygaja tenanta oraz tozsamosc z claims.
-- ============================================================================
BEGIN;
SELECT plan(15);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ----------------------------------------------------------------------------
-- 1. Schemat i granty (1-4)
-- ----------------------------------------------------------------------------
SELECT is(
  (SELECT format('(%s) unique', string_agg(a.attname::text, ',' ORDER BY k.ord))
     FROM pg_constraint c
     JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
     JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
    WHERE c.conrelid = 'public.club_groups'::regclass
      AND c.conname = 'club_groups_id_club_id_key' AND c.contype = 'u'),
  '(id,club_id) unique',
  'club_groups_id_club_id_key: UNIQUE (id, club_id) - cel zlozonego klucza obcego'
);

SELECT is(
  (SELECT format('(%s) -> %s(%s) on delete %s (%s)',
            (SELECT string_agg(a.attname::text, ',' ORDER BY k.ord)
               FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum),
            (SELECT r.relname::text FROM pg_class r WHERE r.oid = c.confrelid),
            (SELECT string_agg(a.attname::text, ',' ORDER BY k.ord)
               FROM unnest(c.confkey) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum),
            c.confdeltype,
            (SELECT string_agg(a.attname::text, ',')
               FROM unnest(c.confdelsetcols) AS k(attnum)
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum))
     FROM pg_constraint c
    WHERE c.conrelid = 'public.club_invite_links'::regclass
      AND c.conname = 'club_invite_links_group_same_club_fkey' AND c.contype = 'f'),
  '(group_id,club_id) -> club_groups(id,club_id) on delete n (group_id)',
  'club_invite_links_group_same_club_fkey: (group_id, club_id) -> club_groups(id, club_id) ON DELETE SET NULL (group_id)'
);

SELECT ok(
  NOT has_function_privilege('anon',
    'public.admin_club_invite_link_create(uuid, text, text, integer, timestamptz, boolean, uuid)', 'EXECUTE')
  AND NOT EXISTS (
    SELECT 1 FROM pg_proc p,
           LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     WHERE p.oid = 'public.admin_club_invite_link_create(uuid, text, text, integer, timestamptz, boolean, uuid)'::regprocedure
       AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'),
  'admin_club_invite_link_create: bez EXECUTE dla anon i PUBLIC'
);
SELECT ok(
  has_function_privilege('authenticated',
    'public.admin_club_invite_link_create(uuid, text, text, integer, timestamptz, boolean, uuid)', 'EXECUTE')
  AND has_function_privilege('service_role',
    'public.admin_club_invite_link_create(uuid, text, text, integer, timestamptz, boolean, uuid)', 'EXECUTE'),
  'admin_club_invite_link_create: EXECUTE dla authenticated i service_role bez zmian (bramka is_club_admin w ciele)'
);

-- ----------------------------------------------------------------------------
-- Seed: dwoch najemcow, administrator w kazdym
-- ----------------------------------------------------------------------------
INSERT INTO public.tenants (id, slug, name) VALUES
  ('c1b00000-0000-0000-0000-0000000000aa', 'invite-scope-a', 'Invite Scope A'),
  ('c1b00000-0000-0000-0000-0000000000bb', 'invite-scope-b', 'Invite Scope B');

INSERT INTO auth.users (id, email) VALUES
  ('c1b00000-0000-0000-0000-000000000001', 'admin-a@invite-scope.test'),
  ('c1b00000-0000-0000-0000-000000000002', 'admin-b@invite-scope.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('c1b00000-0000-0000-0000-000000000001', 'admin-a@invite-scope.test', 'Admin A',
   'c1b00000-0000-0000-0000-0000000000aa'),
  ('c1b00000-0000-0000-0000-000000000002', 'admin-b@invite-scope.test', 'Admin B',
   'c1b00000-0000-0000-0000-0000000000bb');

-- Rola jest wazna W TENANCIE (has_role porownuje z current_tenant_id()).
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('c1b00000-0000-0000-0000-000000000001', 'admin', 'c1b00000-0000-0000-0000-0000000000aa'),
  ('c1b00000-0000-0000-0000-000000000002', 'admin', 'c1b00000-0000-0000-0000-0000000000bb');

-- Klub i grupa najemcy B (grupa z niskim progiem - wlasnie taka grupa
-- otwieralaby obcy klub z pominieciem jego bramki).
SELECT set_config('request.jwt.claims', '{"sub":"c1b00000-0000-0000-0000-000000000002"}', true);
SELECT set_config('test.kb', public.admin_club_upsert(
  '{"slug":"invite-scope-kb","name_pl":"Klub B","name_en":"Club B",
    "visibility":"members","join_policy":"invite","status":"active"}'::jsonb)::text, true);
SELECT set_config('test.gb', public.admin_club_group_upsert(jsonb_build_object(
  'club_id', current_setting('test.kb'), 'slug', 'invite-scope-gb', 'name_pl', 'Grupa B',
  'status', 'active', 'min_tier_rank', 0))::text, true);

-- Dwa kluby najemcy A, grupa G1 w klubie K1 i grupa G2 w klubie K2.
SELECT set_config('request.jwt.claims', '{"sub":"c1b00000-0000-0000-0000-000000000001"}', true);
SELECT set_config('test.k1', public.admin_club_upsert(
  '{"slug":"invite-scope-k1","name_pl":"Klub 1","name_en":"Club 1",
    "visibility":"members","join_policy":"invite","status":"active"}'::jsonb)::text, true);
SELECT set_config('test.k2', public.admin_club_upsert(
  '{"slug":"invite-scope-k2","name_pl":"Klub 2","name_en":"Club 2",
    "visibility":"members","join_policy":"invite","status":"active"}'::jsonb)::text, true);
SELECT set_config('test.g1', public.admin_club_group_upsert(jsonb_build_object(
  'club_id', current_setting('test.k1'), 'slug', 'invite-scope-g1', 'name_pl', 'Grupa 1',
  'status', 'active'))::text, true);
SELECT set_config('test.g2', public.admin_club_group_upsert(jsonb_build_object(
  'club_id', current_setting('test.k2'), 'slug', 'invite-scope-g2', 'name_pl', 'Grupa 2',
  'status', 'active', 'min_tier_rank', 0))::text, true);

-- ----------------------------------------------------------------------------
-- 2. Funkcja jako administrator najemcy A (5-11)
-- ----------------------------------------------------------------------------
SELECT throws_ok(
  format($$ SELECT * FROM public.admin_club_invite_link_create('%s', 'cudzy klub', 'member', NULL, NULL, false, '%s') $$,
    current_setting('test.k1'), current_setting('test.g2')),
  '42501', 'clubs: not found',
  'grupa innego klubu tego samego najemcy odrzucona'
);
SELECT throws_ok(
  format($$ SELECT * FROM public.admin_club_invite_link_create('%s', 'cudzy najemca', 'member', NULL, NULL, false, '%s') $$,
    current_setting('test.k1'), current_setting('test.gb')),
  '42501', 'clubs: not found',
  'grupa klubu innego najemcy odrzucona'
);
SELECT throws_ok(
  format($$ SELECT * FROM public.admin_club_invite_link_create('%s', 'nieznana', 'member', NULL, NULL, false, '%s') $$,
    current_setting('test.k1'), 'c1b00000-0000-0000-0000-00000000ffff'),
  '42501', 'clubs: not found',
  'nieistniejaca grupa odrzucona TYM SAMYM komunikatem (odmowa nie zdradza istnienia cudzej grupy)'
);
SELECT is(
  (SELECT count(*)::int FROM public.club_invite_links
    WHERE club_id IN (current_setting('test.k1')::uuid, current_setting('test.k2')::uuid)),
  0,
  'odrzucone wywolania nie zostawiaja linkow'
);

SELECT isnt(
  (SELECT token FROM public.admin_club_invite_link_create(current_setting('test.k1')::uuid,
     'wlasna grupa', 'member', NULL, NULL, false, current_setting('test.g1')::uuid)),
  NULL,
  'grupa tego samego klubu i najemcy: link powstaje z tokenem'
);
SELECT isnt(
  (SELECT token FROM public.admin_club_invite_link_create(current_setting('test.k2')::uuid,
     'bez grupy', 'member', NULL, NULL, false, NULL)),
  NULL,
  'regresja: link bez grupy (sciezka interfejsu) dziala'
);
SELECT is(
  (SELECT array_agg(format('%s:%s', label, coalesce(group_id::text, '-')) ORDER BY label)
     FROM public.club_invite_links
    WHERE club_id IN (current_setting('test.k1')::uuid, current_setting('test.k2')::uuid)
      AND tenant_id = 'c1b00000-0000-0000-0000-0000000000aa'),
  ARRAY['bez grupy:-', format('wlasna grupa:%s', current_setting('test.g1'))],
  'zapisane linki: wlasna grupa przy K1, brak grupy przy K2, oba w najemcy A'
);

-- ----------------------------------------------------------------------------
-- 3. Regula w schemacie dla kazdego zapisu (12-13)
-- ----------------------------------------------------------------------------
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT throws_ok(
  format($$ INSERT INTO public.club_invite_links (tenant_id, club_id, group_id, token)
            VALUES ('c1b00000-0000-0000-0000-0000000000aa', '%s', '%s', 'invite-scope-mismatch') $$,
    current_setting('test.k2'), current_setting('test.g1')),
  '23503', NULL,
  'service_role: link K2 z grupa K1 odrzucony przez zlozony klucz obcy'
);
SELECT throws_ok(
  format($$ UPDATE public.club_invite_links SET group_id = '%s' WHERE label = 'bez grupy' AND club_id = '%s' $$,
    current_setting('test.gb'), current_setting('test.k2')),
  '23503', NULL,
  'service_role: dopiecie grupy innego najemcy do istniejacego linku odrzucone'
);
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 4. Usuniecie grupy zeruje tylko group_id (14-15)
-- ----------------------------------------------------------------------------
DELETE FROM public.club_groups WHERE id = current_setting('test.g1')::uuid;
SELECT is(
  (SELECT format('%s|%s|%s', club_id, coalesce(group_id::text, '-'), revoked_at IS NULL)
     FROM public.club_invite_links WHERE label = 'wlasna grupa'
      AND tenant_id = 'c1b00000-0000-0000-0000-0000000000aa'),
  format('%s|-|t', current_setting('test.k1')),
  'usuniecie grupy: link zostaje przy klubie z group_id NULL (SET NULL (group_id), nie club_id)'
);
SELECT is(
  (SELECT count(*)::int FROM public.club_invite_links
    WHERE tenant_id = 'c1b00000-0000-0000-0000-0000000000aa'),
  2,
  'usuniecie grupy nie kasuje linkow'
);

SELECT * FROM finish();
ROLLBACK;
