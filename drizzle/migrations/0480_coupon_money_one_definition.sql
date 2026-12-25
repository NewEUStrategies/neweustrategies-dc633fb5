-- migrations-mirror: supabase/migrations/20261225103000_coupon_money_one_definition.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- KUPONY B2B: JEDNA DEFINICJA PIENIĘDZY I LICZNIKI Z BAZY
--
-- PO CO. Ten sam podpis „Przychód netto" miał dwie wartości: zakładka
-- Realizacje dodawała też rezerwacje, za które nikt nie zapłacił, zakładka
-- Analityka tylko opłacone, a żadna nie odejmowała zwrotów. Lista kuponów
-- liczyła kafle z pierwszego 1000 wierszy (sufit PostgREST).
--
-- DEFINICJA - ta sama, którą hub przychodu stosuje do zamówień
-- (`admin_revenue_realized`): zamówienie `live`, operator inny niż `mock`,
-- status `paid`/`refunded`, minus `refunded_amount_cents`. Kwota realizacji =
-- cena przed rabatem - rabat; zwrot nie może zejść poniżej zera.
--
-- STAN REALIZACJI:
--   paid     - zamówienie opłacone (także pakiet wydarzenia opłacony przelewem,
--              bez zamówienia u operatora),
--   reserved - kod zajęty, płatności jeszcze nie ma,
--   void     - płatność nieudana albo anulowana,
--   test     - piaskownica albo operator `mock`,
--   unlinked - efekty kuponu zastosowane, ale zamówienie skasowano: środowiska
--              nie da się już ustalić, więc wiersz nie wchodzi do żadnej sumy.
-- ============================================================================

CREATE OR REPLACE FUNCTION public._coupon_redemption_money(
  p_tenant uuid,
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL
)
RETURNS TABLE(
  redemption_id uuid,
  coupon_id uuid,
  created_at timestamptz,
  currency text,
  state text,
  original_minor bigint,
  discount_minor bigint,
  refunds_minor bigint,
  net_minor bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  WITH base AS (
    SELECT r.id, r.coupon_id, r.created_at,
           upper(btrim(r.currency)) AS currency,
           r.original_cents::bigint AS original_minor,
           r.applied_cents::bigint AS discount_minor,
           GREATEST(r.original_cents - r.applied_cents, 0)::bigint AS price_minor,
           CASE
             WHEN o.id IS NOT NULL AND (o.environment <> 'live' OR o.provider = 'mock') THEN 'test'
             WHEN o.id IS NOT NULL AND o.status IN ('paid', 'refunded') THEN 'paid'
             WHEN o.id IS NOT NULL AND o.status IN ('failed', 'canceled') THEN 'void'
             WHEN o.id IS NULL AND p.status IN ('paid', 'refunded') THEN 'paid'
             WHEN p.status = 'cancelled' THEN 'void'
             WHEN o.id IS NULL AND p.id IS NULL AND r.effects_applied_at IS NOT NULL THEN 'unlinked'
             ELSE 'reserved'
           END AS state,
           CASE
             WHEN o.id IS NOT NULL THEN GREATEST(COALESCE(o.refunded_amount_cents, 0), 0)::bigint
             -- Pakiet opłacony poza operatorem nie ma kolumny zwrotu: status
             -- `refunded` oznacza zwrot całości.
             WHEN p.status = 'refunded' THEN GREATEST(r.original_cents - r.applied_cents, 0)::bigint
             ELSE 0::bigint
           END AS refunded_minor
      FROM public.b2b_coupon_redemptions r
      LEFT JOIN public.event_package_orders p
        ON p.id = r.package_order_id AND p.tenant_id = r.tenant_id
      LEFT JOIN public.payment_orders o
        ON o.id = COALESCE(r.order_id, p.payment_order_id) AND o.tenant_id = r.tenant_id
     WHERE r.tenant_id = p_tenant
       AND (p_from IS NULL OR r.created_at >= p_from)
       AND (p_to IS NULL OR r.created_at <= p_to)
  )
  SELECT b.id, b.coupon_id, b.created_at, b.currency, b.state, b.original_minor, b.discount_minor,
         CASE WHEN b.state = 'paid' THEN LEAST(b.refunded_minor, b.price_minor) ELSE 0 END,
         CASE WHEN b.state = 'paid' THEN b.price_minor - LEAST(b.refunded_minor, b.price_minor) ELSE 0 END
    FROM base b
$$;

COMMENT ON FUNCTION public._coupon_redemption_money(uuid, timestamptz, timestamptz) IS
  'Stan i kwoty realizacji kuponów: jedyna definicja „opłacone / rezerwacja / przychód netto" (live, bez mock, minus zwroty). Wołają ją wyłącznie funkcje SECURITY DEFINER, które same ustalają najemcę z sesji.';
REVOKE ALL ON FUNCTION public._coupon_redemption_money(uuid, timestamptz, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Podsumowanie okna - wspólne dla zakładek Realizacje i Analityka.
-- Kwoty zamówień czyta wyłącznie administrator (tak samo jak RLS zamówień).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_coupon_money(
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_tenant uuid;
  v_out jsonb;
BEGIN
  IF NOT public.has_role((SELECT auth.uid()), 'admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  WITH m AS (
    SELECT * FROM public._coupon_redemption_money(v_tenant, p_from, p_to)
  ), issued AS (
    SELECT c.id FROM public.b2b_coupons c
     WHERE c.tenant_id = v_tenant
       AND (p_from IS NULL OR c.created_at >= p_from)
       AND (p_to IS NULL OR c.created_at <= p_to)
  ), paid_ever AS (
    SELECT DISTINCT x.coupon_id FROM public._coupon_redemption_money(v_tenant) x WHERE x.state = 'paid'
  )
  SELECT jsonb_build_object(
    'issued', (SELECT count(*) FROM issued),
    'issued_converted', (SELECT count(*) FROM issued i JOIN paid_ever e ON e.coupon_id = i.id),
    'paid', (SELECT count(*) FROM m WHERE state = 'paid'),
    'reserved', (SELECT count(*) FROM m WHERE state = 'reserved'),
    'void', (SELECT count(*) FROM m WHERE state = 'void'),
    'test', (SELECT count(*) FROM m WHERE state = 'test'),
    'unlinked', (SELECT count(*) FROM m WHERE state = 'unlinked'),
    -- Waluty osobno, od największej kwoty netto - nigdy jedna suma.
    'currencies', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'currency', g.currency, 'paid', g.paid, 'discount_minor', g.discount_minor,
               'refunds_minor', g.refunds_minor, 'net_minor', g.net_minor,
               'reserved', g.reserved, 'reserved_minor', g.reserved_minor)
             ORDER BY g.net_minor DESC, g.currency)
        FROM (SELECT currency,
                     count(*) FILTER (WHERE state = 'paid') AS paid,
                     COALESCE(sum(discount_minor) FILTER (WHERE state = 'paid'), 0)::bigint AS discount_minor,
                     COALESCE(sum(refunds_minor), 0)::bigint AS refunds_minor,
                     COALESCE(sum(net_minor), 0)::bigint AS net_minor,
                     count(*) FILTER (WHERE state = 'reserved') AS reserved,
                     COALESCE(sum(original_minor - discount_minor) FILTER (WHERE state = 'reserved'), 0)::bigint AS reserved_minor
                FROM m WHERE state IN ('paid', 'reserved') GROUP BY currency) g), '[]'::jsonb)
  ) INTO v_out;
  RETURN v_out;
END;
$$;

COMMENT ON FUNCTION public.admin_coupon_money(timestamptz, timestamptz) IS
  'Kupony B2B w oknie (data realizacji): wydane, opłacone, rezerwacje i kwoty per waluta wg `_coupon_redemption_money`. Tylko administrator najemcy.';
REVOKE ALL ON FUNCTION public.admin_coupon_money(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_coupon_money(timestamptz, timestamptz) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Lista realizacji stronami, ze stanem płatności przy każdym wierszu.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_coupon_redemptions(
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL,
  p_limit integer DEFAULT 100,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_tenant uuid;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 1000);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_out jsonb;
BEGIN
  IF NOT (public.has_role((SELECT auth.uid()), 'admin'::app_role)
          OR public.has_role((SELECT auth.uid()), 'editor'::app_role)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM public.b2b_coupon_redemptions r
               WHERE r.tenant_id = v_tenant
                 AND (p_from IS NULL OR r.created_at >= p_from)
                 AND (p_to IS NULL OR r.created_at <= p_to)),
    'rows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', x.id, 'coupon_id', x.coupon_id, 'user_id', x.user_id, 'order_id', x.order_id,
               'created_at', x.created_at, 'effects_applied_at', x.effects_applied_at,
               'code', x.code, 'name', x.name, 'grants_tier_key', x.grants_tier_key,
               'currency', x.currency, 'state', x.state,
               'original_minor', x.original_minor, 'discount_minor', x.discount_minor,
               'refunds_minor', x.refunds_minor, 'net_minor', x.net_minor)
             ORDER BY x.created_at DESC, x.id)
        FROM (SELECT r.id, r.coupon_id, r.user_id, COALESCE(r.order_id, r.package_order_id) AS order_id,
                     r.created_at, r.effects_applied_at, c.code, c.name, c.grants_tier_key,
                     m.currency, m.state, m.original_minor, m.discount_minor, m.refunds_minor, m.net_minor
                FROM public._coupon_redemption_money(v_tenant, p_from, p_to) m
                JOIN public.b2b_coupon_redemptions r ON r.id = m.redemption_id
                LEFT JOIN public.b2b_coupons c ON c.id = r.coupon_id AND c.tenant_id = v_tenant
               ORDER BY r.created_at DESC, r.id
               LIMIT v_limit OFFSET v_offset) x), '[]'::jsonb)
  ) INTO v_out;
  RETURN v_out;
END;
$$;

COMMENT ON FUNCTION public.admin_coupon_redemptions(timestamptz, timestamptz, integer, integer) IS
  'Realizacje kuponów stronami (najnowsze pierwsze, stała kolejność po id) ze stanem płatności z `_coupon_redemption_money`. Administrator i redaktor najemcy.';
REVOKE ALL ON FUNCTION public.admin_coupon_redemptions(timestamptz, timestamptz, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_coupon_redemptions(timestamptz, timestamptz, integer, integer)
  TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Kafle listy kuponów - z całej tabeli, nie z wczytanej strony.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_coupon_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_tenant uuid;
BEGIN
  IF NOT (public.has_role((SELECT auth.uid()), 'admin'::app_role)
          OR public.has_role((SELECT auth.uid()), 'editor'::app_role)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'total', count(*),
      'active', count(*) FILTER (WHERE c.active),
      'expired', count(*) FILTER (WHERE c.valid_until < now()),
      'redemptions', COALESCE(sum(c.redemptions_count), 0))
      FROM public.b2b_coupons c WHERE c.tenant_id = v_tenant);
END;
$$;

COMMENT ON FUNCTION public.admin_coupon_stats() IS
  'Kafle /admin/coupons (wszystkie, aktywne, wygasłe, użycia) z całej tabeli najemcy - lista w panelu jest stronicowana.';
REVOKE ALL ON FUNCTION public.admin_coupon_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_coupon_stats() TO authenticated, service_role;
