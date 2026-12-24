-- pgTAP: liczniki rozmow dla moderacji czatu (20261224102500_admin_conversation_counts.sql).
-- Bez migracji panel liczyl uczestnikow przez RLS (zero w cudzej rozmowie), a wiadomosci
-- z odpowiedzi ucietej na tysiacu wierszy.
BEGIN;
SELECT plan(7);

ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('e4a00000-0000-0000-0000-0000000000aa', 'acc-a', 'ACC A', 'acc-a.example'),
  ('e4a00000-0000-0000-0000-0000000000bb', 'acc-b', 'ACC B', 'acc-b.example');
INSERT INTO auth.users (id, email, email_confirmed_at)
SELECT ('e4a00000-0000-0000-0000-0000000000' || k)::uuid, 'acc-' || k || '@example.org', now()
  FROM unnest(ARRAY['a1', 'a2', 'a3', 'a4', 'b1', 'b2']) k;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
SELECT ('e4a00000-0000-0000-0000-0000000000' || k)::uuid, 'acc-' || k || '@example.org', k,
       CASE WHEN k LIKE 'a%' THEN 'e4a00000-0000-0000-0000-0000000000aa'::uuid ELSE 'e4a00000-0000-0000-0000-0000000000bb'::uuid END
  FROM unnest(ARRAY['a1', 'a2', 'a3', 'a4', 'b1', 'b2']) k;
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('e4a00000-0000-0000-0000-0000000000a1', 'admin', 'e4a00000-0000-0000-0000-0000000000aa'),
  ('e4a00000-0000-0000-0000-0000000000a2', 'editor', 'e4a00000-0000-0000-0000-0000000000aa');

ALTER TABLE public.messages DISABLE TRIGGER USER;
ALTER TABLE public.conversations DISABLE TRIGGER USER;
ALTER TABLE public.conversation_participants DISABLE TRIGGER USER;
INSERT INTO public.conversations (id, tenant_id, kind, created_by) VALUES
  ('e4a10000-0000-0000-0000-000000000001', 'e4a00000-0000-0000-0000-0000000000aa', 'direct', 'e4a00000-0000-0000-0000-0000000000a3'),
  ('e4a10000-0000-0000-0000-000000000002', 'e4a00000-0000-0000-0000-0000000000aa', 'direct', 'e4a00000-0000-0000-0000-0000000000a3'),
  ('e4a10000-0000-0000-0000-00000000000b', 'e4a00000-0000-0000-0000-0000000000bb', 'direct', 'e4a00000-0000-0000-0000-0000000000b1');
INSERT INTO public.conversation_participants (conversation_id, user_id, tenant_id) VALUES
  ('e4a10000-0000-0000-0000-000000000001', 'e4a00000-0000-0000-0000-0000000000a3', 'e4a00000-0000-0000-0000-0000000000aa'),
  ('e4a10000-0000-0000-0000-000000000001', 'e4a00000-0000-0000-0000-0000000000a4', 'e4a00000-0000-0000-0000-0000000000aa'),
  ('e4a10000-0000-0000-0000-00000000000b', 'e4a00000-0000-0000-0000-0000000000b1', 'e4a00000-0000-0000-0000-0000000000bb');
INSERT INTO public.messages (conversation_id, tenant_id, sender_id, body, deleted_at)
SELECT 'e4a10000-0000-0000-0000-000000000001', 'e4a00000-0000-0000-0000-0000000000aa',
       'e4a00000-0000-0000-0000-0000000000a3', 'x', CASE WHEN n > 1200 THEN now() END
  FROM generate_series(1, 1205) n;

CREATE FUNCTION pg_temp.as_user(_k text, _host text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.headers', jsonb_build_object('x-tenant-host', _host)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', 'e4a00000-0000-0000-0000-0000000000' || _k, 'role', 'authenticated')::text, true);
$$;

SELECT pg_temp.as_user('a1', 'acc-a.example');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.conversation_participants
            WHERE conversation_id = 'e4a10000-0000-0000-0000-000000000001'), 0,
  'przez RLS administrator spoza rozmowy nie widzi uczestnikow - stad „Uczestn.: 0"');
SELECT results_eq(
  $$SELECT right(conversation_id::text, 1), participants_count, messages_count
      FROM public.admin_conversation_counts(ARRAY['e4a10000-0000-0000-0000-000000000001',
        'e4a10000-0000-0000-0000-000000000002', 'e4a10000-0000-0000-0000-00000000000b']::uuid[]) ORDER BY 1$$,
  $$VALUES ('1', 2, 1200), ('2', 0, 0)$$,
  'KRYTERIUM: uczestnicy i wszystkie nieusuniete wiadomosci (ponad 1000), bez rozmow obcego najemcy');
WITH gone AS (DELETE FROM public.conversations WHERE id = 'e4a10000-0000-0000-0000-000000000002' RETURNING id)
SELECT is((SELECT count(*)::int FROM gone), 1, 'administrator usuwa rozmowe i dostaje jej identyfikator');
RESET ROLE;

SELECT pg_temp.as_user('a2', 'acc-a.example');
SET LOCAL ROLE authenticated;
SELECT is((SELECT messages_count FROM public.admin_conversation_counts(ARRAY['e4a10000-0000-0000-0000-000000000001']::uuid[])),
  1200, 'redaktor tez moderuje, wiec widzi liczby');
WITH gone AS (DELETE FROM public.conversations WHERE id = 'e4a10000-0000-0000-0000-000000000001' RETURNING id)
SELECT is((SELECT count(*)::int FROM gone), 0,
  'usuniecie przez redaktora nie usuwa nic i nie zglasza bledu - dlatego klient sprawdza liczbe wierszy');
RESET ROLE;

SELECT pg_temp.as_user('a4', 'acc-a.example');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT * FROM public.admin_conversation_counts(ARRAY[]::uuid[])$$, '42501', NULL,
  'zwykly czlonek nie dostaje licznikow');
RESET ROLE;
SELECT ok(NOT has_function_privilege('anon', 'public.admin_conversation_counts(uuid[])', 'EXECUTE'), 'gosc nie ma prawa wykonania');

SELECT * FROM finish();
ROLLBACK;
