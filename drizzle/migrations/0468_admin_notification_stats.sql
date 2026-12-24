-- migrations-mirror: supabase/migrations/20261224102400_admin_notification_stats.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- supabase/migrations/20261224102400_admin_notification_stats.sql
--
-- STATYSTYKI POWIADOMIEN I SPRZATANIE MARTWYCH SUBSKRYPCJI PUSH DLA CALEJ ORGANIZACJI.
--
-- Panel /admin/community/notifications czytal `push_subscriptions`, `notifications`
-- i `notification_preferences` klientem, a polityki tych tabel oddaja wylacznie wlasne wiersze.
-- Administrator widzial wiec liczby dotyczace siebie, podpisane jako liczby organizacji,
-- a „Wyczysc nieudane" kasowalo tylko jego urzadzenia i mowilo, ile ich bylo.
--
-- Polityk nie luzujemy (to prywatne wiersze uzytkownikow): same liczby i jedno sprzatanie
-- przechodza przez funkcje z bramka administratora i najemca z sesji.

CREATE OR REPLACE FUNCTION public.admin_notification_stats()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
BEGIN
  IF v_uid IS NULL OR v_tenant IS NULL OR NOT (
       public.has_role(v_uid, 'admin'::public.app_role)
    OR public.has_role(v_uid, 'super_admin'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'forbidden: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'push_subscriptions_active', (SELECT count(*) FROM public.push_subscriptions s
                                   WHERE s.tenant_id = v_tenant AND s.failed_at IS NULL),
    'push_subscriptions_failed', (SELECT count(*) FROM public.push_subscriptions s
                                   WHERE s.tenant_id = v_tenant AND s.failed_at IS NOT NULL),
    'notifications_last_24h', (SELECT count(*) FROM public.notifications n
                                WHERE n.tenant_id = v_tenant AND n.created_at >= now() - interval '24 hours'),
    'notifications_unread', (SELECT count(*) FROM public.notifications n
                              WHERE n.tenant_id = v_tenant AND n.read_at IS NULL),
    'digest_daily_users', (SELECT count(*) FROM public.notification_preferences p
                            WHERE p.tenant_id = v_tenant AND p.email_digest = 'daily'),
    'digest_weekly_users', (SELECT count(*) FROM public.notification_preferences p
                             WHERE p.tenant_id = v_tenant AND p.email_digest = 'weekly')
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_notification_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_notification_stats() TO authenticated, service_role;
COMMENT ON FUNCTION public.admin_notification_stats() IS
  'Liczby powiadomien, subskrypcji push i digestow calej organizacji dla administratora. Same liczby, bez wierszy uzytkownikow.';

CREATE OR REPLACE FUNCTION public.admin_cleanup_failed_push_subscriptions()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
  v_deleted integer;
BEGIN
  IF v_uid IS NULL OR v_tenant IS NULL OR NOT (
       public.has_role(v_uid, 'admin'::public.app_role)
    OR public.has_role(v_uid, 'super_admin'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'forbidden: admin role required' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.push_subscriptions s
   WHERE s.tenant_id = v_tenant AND s.failed_at IS NOT NULL;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_cleanup_failed_push_subscriptions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cleanup_failed_push_subscriptions() TO authenticated, service_role;
COMMENT ON FUNCTION public.admin_cleanup_failed_push_subscriptions() IS
  'Kasuje subskrypcje push organizacji oznaczone jako nieudane (failed_at) i oddaje ich liczbe. Tylko administrator.';
