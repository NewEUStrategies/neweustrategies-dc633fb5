-- migrations-mirror: supabase/migrations/20261225101000_admin_users_directory.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- LISTA UŻYTKOWNIKÓW PANELU: strony, szukanie, filtry i liczniki z bazy
--
-- PO CO. `admin_list_users()` oddaje wszystkie profile najemcy bez ORDER BY,
-- a PostgREST ucina odpowiedź na 1000 wierszy. Przy 1218 kontach /admin/users
-- pokazywało 1000 przypadkowych: redaktor i autor znikali z listy
-- i z wyszukiwarki, a liczniki ról liczyły ten wycinek.
--
-- CO ROBI. Jedno zapytanie oddaje stronę wierszy, `total` (po filtrach),
-- `all_total` (wszystkie konta najemcy), liczniki grup z całego wyniku
-- i listę planów do filtra. Porządek kończy się kluczem `id`, więc strony
-- ani nie gubią, ani nie powtarzają osób.
--
-- BRAMKA jak w `admin_list_users()`: administrator najemcy albo super admin,
-- najemca z sesji. Odmowa jest wyjątkiem 42501, a nie pustą listą.
-- `admin_list_users()` zostaje bez zmian (czytają ją inne ekrany).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_users_directory(
  p_search text DEFAULT NULL,
  p_role text DEFAULT NULL,
  p_plan text DEFAULT NULL,
  p_sub_status text DEFAULT NULL,
  p_group_by text DEFAULT 'none',
  p_sort text DEFAULT 'created_at',
  p_descending boolean DEFAULT true,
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
  v_tenant uuid := public.current_tenant_id();
  v_search text := lower(left(btrim(COALESCE(p_search, '')), 200));
  v_group text := COALESCE(p_group_by, 'none');
  v_sort text := COALESCE(p_sort, 'created_at');
  v_desc boolean := COALESCE(p_descending, true);
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_out jsonb;
BEGIN
  IF v_uid IS NULL OR v_tenant IS NULL
     OR NOT (public.has_role(v_uid, 'admin'::public.app_role) OR public.is_super_admin(v_uid)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF (p_role IS NOT NULL AND p_role NOT IN ('super_admin', 'admin', 'editor', 'author', 'user', 'none'))
     OR (p_sub_status IS NOT NULL AND p_sub_status NOT IN ('active', 'pending', 'refunded', 'canceled', 'none'))
     OR v_group NOT IN ('none', 'role', 'sub_plan', 'sub_status')
     OR v_sort NOT IN ('display_name', 'email', 'role', 'created_at') THEN
    RAISE EXCEPTION 'filter_invalid' USING ERRCODE = '22023';
  END IF;

  WITH roles AS (
    SELECT ur.user_id, array_agg(ur.role ORDER BY ur.role) AS roles
      FROM public.user_roles ur
     WHERE ur.tenant_id = v_tenant
     GROUP BY ur.user_id
  ), subs AS (
    -- Jedna subskrypcja na osobę: aktywna przed oczekującą, anulowaną
    -- i zwróconą, a w tym samym stanie najnowsza.
    SELECT DISTINCT ON (us.user_id) us.user_id, us.plan_id, us.status::text AS status
      FROM public.user_subscriptions us
     WHERE us.tenant_id = v_tenant
     ORDER BY us.user_id,
              CASE us.status::text WHEN 'active' THEN 1 WHEN 'pending' THEN 2 WHEN 'canceled' THEN 3 ELSE 4 END,
              us.started_at DESC, us.id
  ), plans AS MATERIALIZED (
    SELECT ap.id, ap.name_pl, ap.name_en,
           row_number() OVER (ORDER BY ap.sort_order, ap.name_pl, ap.id)::integer AS pos
      FROM public.access_plans ap
     WHERE ap.id IN (SELECT s.plan_id FROM subs s)
  ), base AS MATERIALIZED (
    SELECT p.id, p.display_name, p.email, p.avatar_url, p.slug, p.created_at,
           COALESCE(r.roles, '{}'::public.app_role[]) AS roles,
           CASE WHEN 'super_admin' = ANY (r.roles) THEN 1
                WHEN 'admin' = ANY (r.roles) THEN 2
                WHEN 'editor' = ANY (r.roles) THEN 3
                WHEN 'author' = ANY (r.roles) THEN 4
                ELSE 5 END AS role_rank,
           s.plan_id, s.status AS sub_status,
           pl.name_pl AS plan_pl, pl.name_en AS plan_en, pl.pos AS plan_pos
      FROM public.profiles p
      LEFT JOIN roles r ON r.user_id = p.id
      LEFT JOIN subs s ON s.user_id = p.id
      LEFT JOIN plans pl ON pl.id = s.plan_id
     WHERE p.tenant_id = v_tenant
  ), hits AS MATERIALIZED (
    SELECT b.*,
           CASE v_group
             WHEN 'role' THEN b.role_rank
             WHEN 'sub_plan' THEN COALESCE(b.plan_pos, 2147483647)
             WHEN 'sub_status' THEN
               CASE b.sub_status WHEN 'active' THEN 1 WHEN 'pending' THEN 2
                                 WHEN 'refunded' THEN 3 WHEN 'canceled' THEN 4 ELSE 5 END
             ELSE 0 END AS group_rank,
           CASE v_group
             WHEN 'role' THEN
               (ARRAY['super_admin', 'admin', 'editor', 'author', 'user'])[b.role_rank]
             WHEN 'sub_plan' THEN COALESCE(b.plan_id::text, 'none')
             WHEN 'sub_status' THEN COALESCE(b.sub_status, 'none')
             ELSE 'all' END AS group_key
      FROM base b
     WHERE (v_search = ''
            OR position(v_search IN lower(concat_ws(' ', b.display_name, b.email, b.slug))) > 0)
       AND (p_role IS NULL
            OR (p_role = 'none' AND cardinality(b.roles) = 0)
            OR p_role = ANY (b.roles::text[]))
       AND (p_plan IS NULL
            OR (p_plan = 'none' AND b.plan_id IS NULL)
            OR b.plan_id::text = p_plan)
       AND (p_sub_status IS NULL
            OR (p_sub_status = 'none' AND b.sub_status IS NULL)
            OR b.sub_status = p_sub_status)
  ), ordered AS (
    SELECT h.*,
           row_number() OVER (
             ORDER BY h.group_rank,
               CASE WHEN v_sort = 'display_name' AND NOT v_desc THEN lower(COALESCE(h.display_name, '')) END ASC,
               CASE WHEN v_sort = 'display_name' AND v_desc THEN lower(COALESCE(h.display_name, '')) END DESC,
               CASE WHEN v_sort = 'email' AND NOT v_desc THEN lower(COALESCE(h.email, '')) END ASC,
               CASE WHEN v_sort = 'email' AND v_desc THEN lower(COALESCE(h.email, '')) END DESC,
               CASE WHEN v_sort = 'role' AND NOT v_desc THEN h.role_rank END ASC,
               CASE WHEN v_sort = 'role' AND v_desc THEN h.role_rank END DESC,
               CASE WHEN v_sort = 'created_at' AND NOT v_desc THEN h.created_at END ASC,
               CASE WHEN v_sort = 'created_at' AND v_desc THEN h.created_at END DESC,
               h.id
           ) AS pos
      FROM hits h
  )
  SELECT jsonb_build_object(
    'all_total', (SELECT count(*) FROM base),
    'total', (SELECT count(*) FROM hits),
    'groups', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('key', g.group_key, 'count', g.n) ORDER BY g.group_rank)
        FROM (SELECT h.group_key, h.group_rank, count(*) AS n FROM hits h
               GROUP BY h.group_key, h.group_rank) g), '[]'::jsonb),
    'plans', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', pl.id, 'name_pl', pl.name_pl, 'name_en', pl.name_en)
                       ORDER BY pl.pos) FROM plans pl), '[]'::jsonb),
    'rows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', o.id, 'display_name', o.display_name, 'email', o.email,
               'avatar_url', o.avatar_url, 'slug', o.slug, 'created_at', o.created_at,
               'roles', to_jsonb(o.roles), 'group_key', o.group_key,
               'subscription', CASE WHEN o.plan_id IS NULL THEN NULL ELSE jsonb_build_object(
                 'plan_id', o.plan_id, 'name_pl', o.plan_pl, 'name_en', o.plan_en,
                 'status', o.sub_status) END) ORDER BY o.pos)
        FROM ordered o
       WHERE o.pos > v_offset AND o.pos <= v_offset::bigint + v_limit), '[]'::jsonb)
  ) INTO v_out;
  RETURN v_out;
END;
$$;

COMMENT ON FUNCTION public.admin_users_directory(text, text, text, text, text, text, boolean, integer, integer) IS
  'Lista kont najemcy dla /admin/users: strona wierszy, liczniki (po filtrach, wszystkie, na grupę) i plany do filtra. Administrator albo super admin.';
REVOKE ALL ON FUNCTION public.admin_users_directory(text, text, text, text, text, text, boolean, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_users_directory(text, text, text, text, text, text, boolean, integer, integer) TO authenticated, service_role;
