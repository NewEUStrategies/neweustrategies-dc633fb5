-- pgTAP: liczby powiadomien i sprzatanie push dla calej organizacji
-- (20261224102400_admin_notification_stats.sql). Bez migracji funkcji nie ma, a klient czytal
-- przez RLS tylko wlasne wiersze administratora - pierwszy punkt pokazuje te roznice.
BEGIN;
SELECT plan(9);

ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('e4900000-0000-0000-0000-0000000000aa', 'ans-a', 'ANS A', 'ans-a.example'),
  ('e4900000-0000-0000-0000-0000000000bb', 'ans-b', 'ANS B', 'ans-b.example');
INSERT INTO auth.users (id, email, email_confirmed_at)
SELECT ('e4900000-0000-0000-0000-0000000000' || k)::uuid, 'ans-' || k || '@example.org', now()
  FROM unnest(ARRAY['a1', 'a2', 'a3', 'b1']) k;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
SELECT ('e4900000-0000-0000-0000-0000000000' || k)::uuid, 'ans-' || k || '@example.org', k,
       CASE WHEN k LIKE 'a%' THEN 'e4900000-0000-0000-0000-0000000000aa'::uuid ELSE 'e4900000-0000-0000-0000-0000000000bb'::uuid END
  FROM unnest(ARRAY['a1', 'a2', 'a3', 'b1']) k;
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('e4900000-0000-0000-0000-0000000000a1', 'admin', 'e4900000-0000-0000-0000-0000000000aa'),
  ('e4900000-0000-0000-0000-0000000000a2', 'editor', 'e4900000-0000-0000-0000-0000000000aa');

DELETE FROM public.notifications WHERE tenant_id IN ('e4900000-0000-0000-0000-0000000000aa', 'e4900000-0000-0000-0000-0000000000bb');
INSERT INTO public.push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth, failed_at)
SELECT s.t::uuid, ('e4900000-0000-0000-0000-0000000000' || s.u)::uuid, 'https://push.example/' || s.k, repeat('x', 88), repeat('y', 24),
       CASE WHEN s.dead THEN now() END
  FROM (VALUES ('e4900000-0000-0000-0000-0000000000aa', 'a1', 1, false),
               ('e4900000-0000-0000-0000-0000000000aa', 'a3', 2, false),
               ('e4900000-0000-0000-0000-0000000000aa', 'a3', 3, true),
               ('e4900000-0000-0000-0000-0000000000aa', 'a2', 4, true),
               ('e4900000-0000-0000-0000-0000000000bb', 'b1', 5, true)) AS s(t, u, k, dead);
INSERT INTO public.notifications (tenant_id, user_id, kind, title_pl, read_at, created_at)
SELECT ('e4900000-0000-0000-0000-0000000000' || n.t)::uuid, ('e4900000-0000-0000-0000-0000000000' || n.u)::uuid,
       'system', 'x', CASE WHEN n.r THEN now() END, now() - n.age
  FROM (VALUES ('aa', 'a1', false, interval '1 hour'), ('aa', 'a3', true, interval '2 hours'),
               ('aa', 'a3', false, interval '3 days'), ('bb', 'b1', false, interval '1 hour')) AS n(t, u, r, age);
INSERT INTO public.notification_preferences (user_id, tenant_id, email_digest) VALUES
  ('e4900000-0000-0000-0000-0000000000a2', 'e4900000-0000-0000-0000-0000000000aa', 'daily'),
  ('e4900000-0000-0000-0000-0000000000a3', 'e4900000-0000-0000-0000-0000000000aa', 'weekly'),
  ('e4900000-0000-0000-0000-0000000000b1', 'e4900000-0000-0000-0000-0000000000bb', 'daily')
ON CONFLICT (user_id) DO UPDATE SET email_digest = EXCLUDED.email_digest;

CREATE FUNCTION pg_temp.as_user(_k text, _host text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.headers', jsonb_build_object('x-tenant-host', _host)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', 'e4900000-0000-0000-0000-0000000000' || _k, 'role', 'authenticated')::text, true);
$$;

SELECT pg_temp.as_user('a1', 'ans-a.example');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.push_subscriptions WHERE failed_at IS NOT NULL), 0,
  'przez RLS administrator widzi tylko wlasne subskrypcje - stad falszywe zero w panelu');
SELECT is(public.admin_notification_stats(),
  '{"push_subscriptions_active": 2, "push_subscriptions_failed": 2, "notifications_last_24h": 2,
    "notifications_unread": 2, "digest_daily_users": 1, "digest_weekly_users": 1}'::jsonb,
  'KRYTERIUM: liczby calej organizacji, bez obcego najemcy');
SELECT is(public.admin_cleanup_failed_push_subscriptions(), 2, 'KRYTERIUM: sprzatanie usuwa nieudane subskrypcje organizacji');
SELECT is(public.admin_cleanup_failed_push_subscriptions(), 0, 'drugie sprzatanie nie ma czego usunac');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.push_subscriptions WHERE endpoint LIKE 'https://push.example/%'), 3,
  'zostaly dzialajace subskrypcje i subskrypcja obcego najemcy');

SELECT pg_temp.as_user('a2', 'ans-a.example');
SET LOCAL ROLE authenticated;
SELECT throws_ok('SELECT public.admin_notification_stats()', '42501', NULL, 'redaktor nie dostaje statystyk');
SELECT throws_ok('SELECT public.admin_cleanup_failed_push_subscriptions()', '42501', NULL, 'redaktor nie sprzata');
RESET ROLE;
SELECT ok(NOT has_function_privilege('anon', 'public.admin_notification_stats()', 'EXECUTE')
          AND NOT has_function_privilege('anon', 'public.admin_cleanup_failed_push_subscriptions()', 'EXECUTE'),
  'gosc nie ma prawa wykonania');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE tablename IN ('push_subscriptions', 'notifications')
            AND qual ~ 'has_role'), 0, 'polityki tabel zostaja prywatne dla wlasciciela');

SELECT * FROM finish();
ROLLBACK;
