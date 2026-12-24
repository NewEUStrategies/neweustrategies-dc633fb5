-- migrations-mirror: supabase/migrations/20261224103500_membership_grants_page.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- NADANIA CZŁONKOSTWA STRONAMI, z licznikami stanów z całej tabeli
--
-- PO CO. `admin_list_membership_grants()` obcina historię do 500 wierszy bez
-- słowa, a kafel „Aktywne nadania" liczył niecofnięte - także wygasłe
-- i zaplanowane. Warunki stanu = te same co w `_membership_tier_for_user`.
-- Stara funkcja zostaje (czyta ją poprzednia wersja panelu).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_membership_grants_page(
  p_status text DEFAULT NULL,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_tenant uuid;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_out jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('active', 'scheduled', 'expired', 'revoked') THEN
    RAISE EXCEPTION 'status_invalid' USING ERRCODE = '22023';
  END IF;

  WITH g AS MATERIALIZED (
    SELECT mg.id, mg.created_at,
           CASE WHEN mg.revoked_at IS NOT NULL THEN 'revoked'
                WHEN mg.starts_at > now() THEN 'scheduled'
                WHEN mg.expires_at IS NOT NULL AND mg.expires_at <= now() THEN 'expired'
                ELSE 'active' END AS status
      FROM public.membership_grants mg WHERE mg.tenant_id = v_tenant
  ), page AS (
    SELECT g.id, g.status, g.created_at FROM g
     WHERE p_status IS NULL OR g.status = p_status
     ORDER BY g.created_at DESC, g.id LIMIT v_limit OFFSET v_offset
  )
  SELECT jsonb_build_object(
    'counts', (SELECT jsonb_build_object(
                 'active', count(*) FILTER (WHERE status = 'active'),
                 'scheduled', count(*) FILTER (WHERE status = 'scheduled'),
                 'expired', count(*) FILTER (WHERE status = 'expired'),
                 'revoked', count(*) FILTER (WHERE status = 'revoked')) FROM g),
    'total', (SELECT count(*) FROM g WHERE p_status IS NULL OR status = p_status),
    'rows', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', mg.id, 'user_id', mg.user_id, 'email', COALESCE(u.email, pr.email), 'display_name', pr.display_name,
        'tier_key', mg.tier_key, 'source', mg.source, 'note', mg.note, 'status', page.status,
        'starts_at', mg.starts_at, 'expires_at', mg.expires_at, 'revoked_at', mg.revoked_at,
        'created_at', mg.created_at) ORDER BY page.created_at DESC, page.id)
        FROM page JOIN public.membership_grants mg ON mg.id = page.id
        LEFT JOIN auth.users u ON u.id = mg.user_id
        LEFT JOIN public.profiles pr ON pr.id = mg.user_id), '[]'::jsonb)
  ) INTO v_out;
  RETURN v_out;
END;
$$;

COMMENT ON FUNCTION public.admin_membership_grants_page(text, integer, integer) IS
  'Nadania członkostwa stronami, z licznikami aktywnych / zaplanowanych / wygasłych / cofniętych z całej tabeli najemcy. Administrator.';
REVOKE ALL ON FUNCTION public.admin_membership_grants_page(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_membership_grants_page(text, integer, integer) TO authenticated, service_role;
