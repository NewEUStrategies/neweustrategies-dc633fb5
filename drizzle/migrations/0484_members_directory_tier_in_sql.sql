-- migrations-mirror: supabase/migrations/20261225103400_members_directory_tier_in_sql.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- KATALOG CZŁONKÓW: WARSTWA I FILTR LICZONE W BAZIE, TĄ SAMĄ FUNKCJĄ CO BRAMKI
--
-- PO CO. Ekran /admin/members liczył warstwę własnym kodem, który rozjechał się
-- z `_membership_tier_for_user` (źródłem bramek treści): subskrypcję `pending`
-- uznawał za aktywną, a miejsca w organizacji pomijał - członek firmy z planem
-- „Biznes" stał jako „konto bezpłatne". Filtr warstwy działał wyłącznie na
-- wczytanej stronie 25 osób, więc „Warstwa: X" pokazywała pustą listę i zły
-- licznik stron, choć takie osoby były dalej.
--
-- CO ROBI. Zwraca stronę osób najemcy z rozstrzygniętą warstwą, jej podstawą
-- (nadanie / subskrypcja / organizacja / domyślna) i wpłatami, a `total` liczy
-- osoby PO filtrze. Wpłaty mają definicję huba przychodu: `live`, operator
-- inny niż `mock`, statusy `paid`/`refunded`, minus zwroty.
--
-- WYDAJNOŚĆ. `_membership_tier_for_user` wołamy tylko dla osób, które mają
-- choć jedno źródło uprawnienia (reszta z definicji ma warstwę domyślną), a bez
-- filtra warstwy - tylko dla osób z bieżącej strony.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_members_directory(
  p_search text DEFAULT NULL,
  p_tier_key text DEFAULT NULL,
  p_limit integer DEFAULT 25,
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
  v_default text;
  v_tier text := NULLIF(btrim(COALESCE(p_tier_key, '')), '');
  v_pattern text := NULLIF(btrim(COALESCE(p_search, '')), '');
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_ids uuid[];
  v_total bigint;
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin'::app_role)
                           OR public.has_role(v_uid, 'super_admin'::app_role)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Warstwa domyślna jak w `current_membership_tier`: aktywna domyślna, a bez
  -- niej konto bezpłatne.
  SELECT mt.key INTO v_default FROM public.membership_tiers mt
   WHERE mt.tenant_id = v_tenant AND mt.is_default AND mt.active LIMIT 1;
  v_default := COALESCE(v_default, 'reader');

  -- Szukany tekst jest tekstem, nie wzorcem: `%` i `_` tracą specjalne znaczenie.
  IF v_pattern IS NOT NULL THEN
    v_pattern := '%' || replace(replace(replace(v_pattern, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;

  WITH found AS MATERIALIZED (
    SELECT p.id, p.created_at FROM public.profiles p
     WHERE p.tenant_id = v_tenant
       AND (v_pattern IS NULL OR p.email ILIKE v_pattern OR p.display_name ILIKE v_pattern
            OR p.current_company ILIKE v_pattern)
  ), matched AS (
    SELECT f.id, f.created_at FROM found f
     WHERE v_tier IS NULL
        OR COALESCE(CASE WHEN EXISTS (SELECT 1 FROM public.user_subscriptions us WHERE us.user_id = f.id)
                           OR EXISTS (SELECT 1 FROM public.membership_grants mg WHERE mg.user_id = f.id)
                           OR EXISTS (SELECT 1 FROM public.organization_seats os WHERE os.user_id = f.id)
                         THEN public._membership_tier_for_user(v_tenant, f.id) END, v_default) = v_tier
  )
  SELECT (SELECT count(*) FROM matched),
         ARRAY(SELECT m.id FROM matched m ORDER BY m.created_at DESC, m.id LIMIT v_limit OFFSET v_offset)
    INTO v_total, v_ids;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'user_id', p.id, 'email', p.email, 'display_name', p.display_name, 'job_title', p.job_title,
           'company', p.current_company, 'created_at', p.created_at,
           'tier_key', t.tier_key,
           'tier_source', CASE WHEN t.own_key IS NULL THEN 'default'
                               WHEN g.id IS NOT NULL THEN 'grant'
                               WHEN s.user_id IS NOT NULL THEN 'subscription'
                               ELSE 'organization' END,
           'grant_id', g.id, 'grant_source', g.source, 'grant_expires_at', g.expires_at,
           'subscription_status', sub.status, 'subscription_period_end', sub.current_period_end,
           'payments', COALESCE(pay.by_currency, '[]'::jsonb),
           'payments_count', COALESCE(pay.n, 0), 'last_payment_at', pay.last_at
         ) ORDER BY i.ord), '[]'::jsonb)
    INTO v_rows
    FROM unnest(v_ids) WITH ORDINALITY AS i(id, ord)
    JOIN public.profiles p ON p.id = i.id
    CROSS JOIN LATERAL (SELECT k.own_key, COALESCE(k.own_key, v_default) AS tier_key
                          FROM (SELECT public._membership_tier_for_user(v_tenant, p.id) AS own_key) k) t
    -- Podstawa warstwy: nadanie przed subskrypcją przed miejscem w organizacji
    -- (kolejność bez wpływu na wynik - wszystkie trzy dają TĘ SAMĄ warstwę).
    LEFT JOIN LATERAL (
      SELECT mg.id, mg.source, mg.expires_at FROM public.membership_grants mg
       WHERE mg.tenant_id = v_tenant AND mg.user_id = p.id AND mg.tier_key = t.own_key
         AND mg.revoked_at IS NULL AND mg.starts_at <= now()
         AND (mg.expires_at IS NULL OR mg.expires_at > now())
       ORDER BY mg.expires_at DESC NULLS FIRST, mg.created_at DESC, mg.id LIMIT 1) g ON true
    LEFT JOIN LATERAL (
      SELECT us.user_id FROM public.user_subscriptions us
        JOIN public.access_plans ap ON ap.id = us.plan_id AND ap.tenant_id = v_tenant
       WHERE us.user_id = p.id AND us.status = 'active' AND ap.tier_key = t.own_key
         AND (us.current_period_end IS NULL OR us.current_period_end > now()) LIMIT 1) s ON true
    -- Stan subskrypcji do wglądu (także `pending`) - informacja, nie uprawnienie.
    LEFT JOIN LATERAL (
      SELECT us.status, us.current_period_end FROM public.user_subscriptions us
       WHERE us.user_id = p.id AND us.tenant_id = v_tenant
       ORDER BY (us.status = 'active') DESC, us.started_at DESC NULLS LAST, us.id LIMIT 1) sub ON true
    LEFT JOIN LATERAL (
      -- Pierwsza pozycja = waluta OSTATNIEJ wpłaty (ta, w której członek płaci dziś).
      SELECT jsonb_agg(jsonb_build_object('currency', c.currency, 'net_minor', c.net)
                       ORDER BY c.last_at DESC NULLS LAST, c.currency) AS by_currency,
             sum(c.n)::integer AS n, max(c.last_at) AS last_at
        FROM (SELECT upper(btrim(o.currency)) AS currency, count(*) AS n, max(o.paid_at) AS last_at,
                     sum(o.amount_cents - LEAST(COALESCE(o.refunded_amount_cents, 0), o.amount_cents))::bigint AS net
                FROM public.payment_orders o
               WHERE o.tenant_id = v_tenant AND o.user_id = p.id AND o.environment = 'live'
                 AND o.provider <> 'mock' AND o.status IN ('paid', 'refunded')
               GROUP BY 1) c) pay ON true;

  RETURN jsonb_build_object('total', v_total, 'rows', v_rows);
END;
$$;

COMMENT ON FUNCTION public.admin_members_directory(text, text, integer, integer) IS
  'Strona katalogu członków najemcy z warstwą z `_membership_tier_for_user` (ta sama funkcja co bramki treści), filtrem warstwy w SQL i licznikiem po filtrze. Administrator najemcy.';
REVOKE ALL ON FUNCTION public.admin_members_directory(text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_members_directory(text, text, integer, integer) TO authenticated, service_role;
