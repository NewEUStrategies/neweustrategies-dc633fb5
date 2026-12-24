-- migrations-mirror: supabase/migrations/20261224103100_monetization_dashboard_live_money.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- PULPIT MONETYZACJI: PRAWDZIWE PIENIĄDZE, WALUTY OSOBNO
--
-- PO CO. `monetization_dashboard` dodawał grosze wszystkich walut w jedną
-- liczbę (panel podpisywał ją „zł"), liczył płatności z piaskownicy i operatora
-- `mock` jak sprzedaż, a zwrotów nie odejmował. „Użycia kuponów" mieszały
-- opłacone z rezerwacjami.
--
-- CO SIĘ ZMIENIA. Przychód ma tę samą definicję co hub „Przychód i lejek"
-- (`admin_revenue_realized`): `live`, operator inny niż `mock`, statusy
-- `paid`/`refunded`, data zapłaty w oknie, minus zwroty - lista kwot per
-- waluta w `orders.revenue`. Kupony wg `_coupon_redemption_money`
-- (20261224103000): `redemptions.in_range` = opłacone, `reserved` osobno,
-- rabat per waluta w `discounts`. Pola `revenue_cents` i `discount_cents`
-- zostają dla starego panelu i niosą wyłącznie PLN.
--
-- Reszta ciała (liczniki czytelnictwa, retencja, checkout) bez zmian względem
-- 20261020161700.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.monetization_dashboard(_from timestamp with time zone DEFAULT (now() - '30 days'::interval), _to timestamp with time zone DEFAULT now(), _plan_id uuid DEFAULT NULL::uuid, _organization_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_tenant uuid := public.current_tenant_id(); v_out jsonb; -- FIX: był public_tenant_id()
  -- ZMIANA (I9c-X2): dni < granica retencji z `metering_events_daily`;
  -- (I9d) odczyty licznika - z `metered_views_daily`.
  v_cut timestamptz := public._data_retention_funnel_cut(public.current_tenant_id())::timestamp AT TIME ZONE 'UTC';
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'editor')) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  -- ZMIANA (I9d): odczyty licznika - część surowa od granicy, dni sprzed
  -- granicy z `metered_views_daily` (ten sam podział co zdarzenia niżej).
  WITH mv_rows AS (
    SELECT count(*) FILTER (WHERE user_id IS NOT NULL) AS members,
           count(*) FILTER (WHERE user_id IS NULL) AS anonymous
    FROM public.metered_views
    WHERE tenant_id = v_tenant AND created_at >= GREATEST(_from, COALESCE(v_cut, '-infinity'::timestamptz))
      AND created_at <= _to
    UNION ALL
    SELECT sum(d.members), sum(d.anonymous)
    FROM public.metered_views_daily d
    WHERE v_cut IS NOT NULL AND d.tenant_id = v_tenant
      AND d.day >= (_from AT TIME ZONE 'UTC')::date AND d.day <= (_to AT TIME ZONE 'UTC')::date
      AND d.day < (v_cut AT TIME ZONE 'UTC')::date
  ), mv AS (
    SELECT (COALESCE(sum(members), 0) + COALESCE(sum(anonymous), 0))::int AS total,
           COALESCE(sum(members), 0)::int AS members,
           COALESCE(sum(anonymous), 0)::int AS anonymous
    FROM mv_rows
  ), ev_rows AS (
    SELECT outcome, 1 AS n
    FROM public.metering_event_log
    WHERE tenant_id = v_tenant AND occurred_at >= GREATEST(_from, COALESCE(v_cut, '-infinity'::timestamptz))
      AND occurred_at <= _to
    UNION ALL
    SELECT d.outcome, d.events
    FROM public.metering_events_daily d
    WHERE v_cut IS NOT NULL AND d.tenant_id = v_tenant
      AND d.day >= (_from AT TIME ZONE 'UTC')::date AND d.day <= (_to AT TIME ZONE 'UTC')::date
      AND d.day < (v_cut AT TIME ZONE 'UTC')::date
  ), ev AS (
    SELECT
      COALESCE(sum(n) FILTER (WHERE outcome='consumed'), 0)::int AS consumed,
      COALESCE(sum(n) FILTER (WHERE outcome='denied'), 0)::int AS denied,
      COALESCE(sum(n) FILTER (WHERE outcome='requires_registration'), 0)::int AS reg_wall
    FROM ev_rows
  ), live_orders AS (
    -- ZMIANA (20261224103100): ta sama definicja przychodu co w hubie
    -- (`admin_revenue_realized`): produkcja, bez operatora `mock`.
    SELECT status, created_at, paid_at, upper(btrim(currency)) AS currency,
           amount_cents::bigint - LEAST(COALESCE(refunded_amount_cents, 0), amount_cents)::bigint AS net_cents,
           status IN ('paid', 'refunded') AND paid_at >= _from AND paid_at <= _to AS paid_in_range
    FROM public.payment_orders
    WHERE tenant_id = v_tenant AND environment = 'live' AND provider <> 'mock'
      AND (_plan_id IS NULL OR plan_id = _plan_id)
  ), revenue AS (
    SELECT currency, sum(net_cents)::bigint AS cents, count(*)::int AS orders
    FROM live_orders WHERE paid_in_range GROUP BY currency
  ), orders AS (
    SELECT (SELECT count(*) FROM live_orders WHERE created_at >= _from AND created_at <= _to)::int AS total,
           (SELECT count(*) FROM live_orders WHERE paid_in_range)::int AS paid,
           -- Zgodność ze starym panelem, który zna jedną liczbę i podpisuje ją PLN:
           -- wyłącznie złotówki, nigdy suma walut.
           COALESCE((SELECT cents FROM revenue WHERE currency = 'PLN'), 0)::bigint AS revenue_cents,
           COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', r.currency, 'cents', r.cents, 'orders', r.orders)
                                      ORDER BY r.cents DESC, r.currency) FROM revenue r), '[]'::jsonb) AS revenue
  ), coupons AS (
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE active)::int AS active,
           coalesce(sum(redemptions_count),0)::int AS redemptions
    FROM public.b2b_coupons
    WHERE tenant_id = v_tenant
      AND (_organization_id IS NULL OR organization_id = _organization_id)
  ), money AS (
    -- ZMIANA (20261224103100): użycia kuponów wg jednej definicji
    -- (`_coupon_redemption_money`): opłacone osobno, rezerwacje osobno.
    SELECT m.* FROM public._coupon_redemption_money(v_tenant, _from, _to) m
    WHERE _organization_id IS NULL
       OR EXISTS (SELECT 1 FROM public.b2b_coupons c
                   WHERE c.id = m.coupon_id AND c.tenant_id = v_tenant
                     AND c.organization_id = _organization_id)
  ), discounts AS (
    SELECT currency, sum(discount_minor)::bigint AS cents
    FROM money WHERE state = 'paid' GROUP BY currency
  ), redemptions AS (
    SELECT (SELECT count(*) FROM money WHERE state = 'paid')::int AS in_range,
           (SELECT count(*) FROM money WHERE state = 'reserved')::int AS reserved,
           COALESCE((SELECT cents FROM discounts WHERE currency = 'PLN'), 0)::bigint AS discount_cents,
           COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', d.currency, 'cents', d.cents)
                                      ORDER BY d.cents DESC, d.currency) FROM discounts d), '[]'::jsonb) AS discounts
  ), cs AS (
    SELECT to_jsonb(cs.*) AS settings
    FROM public.checkout_settings cs
    WHERE cs.tenant_id = v_tenant
    LIMIT 1
  )
  SELECT jsonb_build_object(
    'range', jsonb_build_object('from', _from, 'to', _to),
    -- ZMIANA (I9d): pierwszy dzień liczony z surowych (NULL = całe okno
    -- z surowych) - dymek panelu „okna starsze liczone z agregatu dobowego".
    'aggregate_before', (v_cut AT TIME ZONE 'UTC')::date,
    'metered_views', (SELECT to_jsonb(mv) FROM mv),
    'metering_events', (SELECT to_jsonb(ev) FROM ev),
    'orders', (SELECT to_jsonb(orders) FROM orders),
    'coupons', (SELECT to_jsonb(coupons) FROM coupons),
    'redemptions', (SELECT to_jsonb(redemptions) FROM redemptions),
    'checkout_settings', COALESCE((SELECT settings FROM cs), '{}'::jsonb)
  ) INTO v_out;
  RETURN v_out;
END $function$;

REVOKE ALL ON FUNCTION public.monetization_dashboard(timestamptz, timestamptz, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.monetization_dashboard(timestamptz, timestamptz, uuid, uuid) TO authenticated, service_role;
