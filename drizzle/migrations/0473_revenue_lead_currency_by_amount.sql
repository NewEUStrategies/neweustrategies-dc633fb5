-- migrations-mirror: supabase/migrations/20261224103300_revenue_lead_currency_by_amount.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- HUB PRZYCHODU: WALUTĄ GŁÓWNĄ JEST TA O NAJWIĘKSZEJ KWOCIE
--
-- PO CO. Pierwsza pozycja listy kwot to waluta wiodąca kafla („główna kwota",
-- reszta drobnym drukiem). MRR sortuje listę malejąco po kwocie, ale przychód
-- zrealizowany, przychód z zamówień, nowy MRR netto i saldo otwarcia szły
-- ALFABETYCZNIE - najemca z 41 000 zł i 200 EUR widział euro jako główną kwotę.
--
-- CO SIĘ ZMIENIA. Wyłącznie kolejność list: kwota malejąco, potem kod waluty
-- (tak jak MRR). Liczby i reszta ciała bez zmian względem 20261020110400.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_revenue_semantic_snapshot(p_since timestamp with time zone, p_until timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid;
  v_data_since timestamptz;
  v_has_live boolean;
  v_known boolean;
  v_lead text;
  v_end jsonb;
  v_start jsonb;
  v_mv jsonb;
  v_counts record;
  v_rates jsonb;
  v_mix jsonb;
  v_real jsonb;
  v_orders jsonb;
  v_now_window boolean := p_until >= now() - interval '1 day';
BEGIN
  IF NOT public.has_role((SELECT auth.uid()), 'admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_since IS NULL OR p_until IS NULL OR p_until <= p_since
     OR p_until - p_since > interval '400 days' THEN
    RAISE EXCEPTION 'window_invalid' USING ERRCODE = '22023';
  END IF;

  SELECT min(m.occurred_at) INTO v_data_since
    FROM public.mrr_movements m WHERE m.tenant_id = v_tenant AND m.environment = 'live';
  v_has_live := EXISTS (SELECT 1 FROM public.subscriptions s
                         WHERE s.tenant_id = v_tenant AND s.environment = 'live');
  -- Księga zna okno, gdy zaczęła się przed jego końcem; najemca bez żadnej
  -- subskrypcji produkcyjnej ma zmierzone zero, a nie „brak danych".
  v_known := (v_data_since IS NOT NULL AND v_data_since < p_until) OR NOT v_has_live;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', e.currency, 'amount_minor', e.mrr_minor,
                    'customers', e.active_customers, 'subscriptions', e.active_subscriptions,
                    'seats', e.seats) ORDER BY e.mrr_minor DESC, e.currency), '[]'::jsonb)
    INTO v_end FROM public._revenue_mrr_at(v_tenant, p_until) e;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', x.currency, 'amount_minor', x.amount)
                    ORDER BY x.amount DESC, x.currency), '[]'::jsonb)
    INTO v_start
    FROM (
      SELECT c.currency, sum(c.amount)::bigint AS amount
        FROM (SELECT s.currency, s.mrr_minor AS amount FROM public._revenue_mrr_at(v_tenant, p_since) s
              UNION ALL
              SELECT mv.currency, mv.amount_minor FROM public._revenue_movements(v_tenant, p_since, p_until) mv
               WHERE mv.kind = 'opening') c
       GROUP BY c.currency
    ) x;
  SELECT COALESCE(jsonb_object_agg(k.kind, k.amounts), '{}'::jsonb) INTO v_mv
    FROM (
      SELECT mv.kind, jsonb_agg(jsonb_build_object('currency', mv.currency, 'amount_minor', mv.amount_minor)
                                ORDER BY mv.currency) AS amounts
        FROM public._revenue_movements(v_tenant, p_since, p_until) mv
       WHERE mv.kind <> 'opening'
       GROUP BY mv.kind
    ) k;
  v_lead := (SELECT e->>'currency' FROM jsonb_array_elements(v_end) e LIMIT 1);
  IF v_lead IS NULL THEN
    v_lead := (SELECT s->>'currency' FROM jsonb_array_elements(v_start) s
                ORDER BY (s->>'amount_minor')::bigint DESC LIMIT 1);
  END IF;

  -- Saldo każdej subskrypcji na początku i na końcu okna (wszystkie waluty).
  WITH b AS (
    SELECT m.subscription_id, m.currency,
           COALESCE(sum(m.delta_minor) FILTER (WHERE m.occurred_at < p_since
                    OR (m.backfilled AND m.occurred_at < p_until)), 0) AS s_amt,
           COALESCE(sum(m.delta_minor) FILTER (WHERE m.occurred_at < p_until), 0) AS e_amt,
           (array_agg(COALESCE(m.user_id::text, 'sub:' || m.subscription_id::text)
                      ORDER BY m.occurred_at DESC, m.id DESC))[1] AS customer
      FROM public.mrr_movements m
     WHERE m.tenant_id = v_tenant AND m.environment = 'live' AND m.occurred_at < p_until
     GROUP BY m.subscription_id, m.currency
  ), cust AS (
    SELECT customer, bool_or(s_amt > 0) AS at_start, bool_or(e_amt > 0) AS at_end FROM b GROUP BY customer
  )
  SELECT
    (SELECT count(*) FROM cust WHERE at_start)::integer AS customers_start,
    (SELECT count(*) FROM cust WHERE at_start AND NOT at_end)::integer AS customers_churned,
    (SELECT sum(s_amt) FROM b WHERE currency = v_lead AND s_amt > 0) AS nrr_s,
    (SELECT sum(e_amt) FROM b WHERE currency = v_lead AND s_amt > 0) AS nrr_e,
    (SELECT sum(LEAST(e_amt, s_amt)) FROM b WHERE currency = v_lead AND s_amt > 0) AS grr_g
    INTO v_counts FROM (SELECT 1) one;

  WITH mv AS (
    SELECT * FROM public._revenue_movements(v_tenant, p_since, p_until) WHERE currency = v_lead
  ), sums AS (
    SELECT COALESCE(sum(amount_minor) FILTER (WHERE kind = 'new'), 0) AS n,
           COALESCE(sum(amount_minor) FILTER (WHERE kind = 'expansion'), 0) AS ex,
           COALESCE(sum(amount_minor) FILTER (WHERE kind = 'reactivation'), 0) AS re,
           COALESCE(sum(amount_minor) FILTER (WHERE kind = 'contraction'), 0) AS co,
           COALESCE(sum(amount_minor) FILTER (WHERE kind = 'churn'), 0) AS ch
      FROM mv
  ), lead_amounts AS (
    SELECT (SELECT (s->>'amount_minor')::numeric FROM jsonb_array_elements(v_start) s WHERE s->>'currency' = v_lead) AS st,
           (SELECT (e->>'amount_minor')::numeric FROM jsonb_array_elements(v_end) e WHERE e->>'currency' = v_lead) AS en
  ), churn_mv AS (
    SELECT m.reason, m.kind, m.subscription_id, m.user_id, m.occurred_at
      FROM public.mrr_movements m
     WHERE m.tenant_id = v_tenant AND m.environment = 'live' AND NOT m.backfilled
       AND m.occurred_at >= p_since AND m.occurred_at < p_until
  ), dun AS (
    SELECT count(*) FILTER (WHERE d.recovered_at >= p_since AND d.recovered_at < p_until) AS rec,
           count(*) FILTER (WHERE d.lost_at >= p_since AND d.lost_at < p_until) AS lost
      FROM public.dunning_cycles d WHERE d.tenant_id = v_tenant AND d.environment = 'live'
  ), winback AS (
    SELECT count(DISTINCT c.subscription_id) AS churned,
           count(DISTINCT c.subscription_id) FILTER (WHERE EXISTS (
             SELECT 1 FROM public.mrr_movements r
              WHERE r.tenant_id = v_tenant AND r.environment = 'live' AND r.kind = 'reactivation'
                AND r.occurred_at > c.occurred_at AND r.occurred_at < p_until
                AND (r.subscription_id = c.subscription_id OR r.user_id = c.user_id))) AS won
      FROM public.mrr_movements c
     WHERE c.tenant_id = v_tenant AND c.environment = 'live' AND c.kind = 'churn'
       AND c.reason <> 'currency_switch'
       AND c.occurred_at >= p_until - interval '12 months' AND c.occurred_at < p_until
  ), firsts AS (
    SELECT DISTINCT ON (m.subscription_id) m.subscription_id, m.kind, m.backfilled, m.occurred_at
      FROM public.mrr_movements m
     WHERE m.tenant_id = v_tenant AND m.environment = 'live' AND m.occurred_at < p_until
     ORDER BY m.subscription_id, m.occurred_at, m.id
  ), cohort AS (
    SELECT o.n_off,
           count(*) AS size,
           count(*) FILTER (WHERE EXISTS (
             SELECT 1 FROM public.mrr_movements x
              WHERE x.subscription_id = f.subscription_id AND x.environment = 'live' AND x.occurred_at < p_until
              GROUP BY x.currency HAVING sum(x.delta_minor) > 0)) AS kept
      FROM (VALUES (1), (3), (12)) o(n_off)
      JOIN firsts f ON f.kind = 'new' AND NOT f.backfilled
       AND f.occurred_at >= date_trunc('month', p_until - interval '1 microsecond') - make_interval(months => o.n_off)
       AND f.occurred_at < date_trunc('month', p_until - interval '1 microsecond') - make_interval(months => o.n_off - 1)
     GROUP BY o.n_off
  ), trials AS (
    SELECT count(*) AS ended,
           count(*) FILTER (WHERE h.status_after IN ('active', 'past_due')) AS converted
      FROM public.subscription_state_history h
     WHERE h.tenant_id = v_tenant AND h.environment = 'live' AND h.status_before = 'trialing'
       AND h.status_after <> 'trialing' AND h.occurred_at >= p_since AND h.occurred_at < p_until
  ), active_subs AS (
    SELECT DISTINCT ON (m.subscription_id) m.subscription_id, m.interval_after
      FROM public.mrr_movements m
     WHERE m.tenant_id = v_tenant AND m.environment = 'live' AND m.occurred_at < p_until
       AND m.subscription_id IN (
         SELECT y.subscription_id FROM public.mrr_movements y
          WHERE y.tenant_id = v_tenant AND y.environment = 'live' AND y.occurred_at < p_until
          GROUP BY y.subscription_id, y.currency HAVING sum(y.delta_minor) > 0)
     ORDER BY m.subscription_id, m.occurred_at DESC, m.id DESC
  ), current_price AS (
    SELECT sum(GREATEST(s.unit_amount_minor::numeric * GREATEST(s.quantity, 1), 0)) AS list_amt,
           sum(CASE WHEN s.discount_minor_per_period > 0
                     AND (s.discount_ends_at IS NULL OR s.discount_ends_at > now())
                    THEN s.discount_minor_per_period ELSE 0 END) AS disc_amt,
           sum(p.mrr_minor) AS provider_mrr,
           sum(c.mrr_minor) AS catalog_mrr
      FROM public.subscriptions s
      CROSS JOIN LATERAL public.subscription_mrr_minor(s.tenant_id, s.price_id, s.quantity,
        s.unit_amount_minor, s.currency, s.discount_minor_per_period, s.discount_ends_at, now()) p
      CROSS JOIN LATERAL public.subscription_mrr_minor(s.tenant_id, s.price_id, s.quantity,
        NULL, NULL, 0, NULL, now()) c
     WHERE s.tenant_id = v_tenant AND s.environment = 'live' AND s.status IN ('active', 'past_due')
       AND s.pause_collection_behavior IS NULL AND s.unit_amount_minor IS NOT NULL
       AND upper(s.currency) = v_lead AND p.basis = 'provider' AND c.basis = 'catalog'
       AND c.currency = v_lead
  )
  SELECT jsonb_build_object(
    'expansion_share_new_mrr', (SELECT CASE WHEN n + ex + re > 0 THEN round(ex::numeric / (n + ex + re), 4) END FROM sums),
    'saas_quick_ratio', (SELECT CASE WHEN co + ch < 0 THEN round((n + ex + re)::numeric / -(co + ch), 4) END FROM sums),
    'mrr_growth_mom', (SELECT CASE WHEN st > 0 THEN round((COALESCE(en, 0) - st) / st, 4) END FROM lead_amounts),
    'gross_revenue_churn', CASE WHEN v_counts.nrr_s > 0 THEN round(1 - v_counts.grr_g::numeric / v_counts.nrr_s, 4) END,
    'gross_revenue_retention', CASE WHEN v_counts.nrr_s > 0 THEN round(v_counts.grr_g::numeric / v_counts.nrr_s, 4) END,
    'net_revenue_retention', CASE WHEN v_counts.nrr_s > 0 THEN round(v_counts.nrr_e::numeric / v_counts.nrr_s, 4) END,
    'involuntary_churn_share', (SELECT CASE WHEN count(*) FILTER (WHERE kind = 'churn' AND reason <> 'currency_switch') > 0
        THEN round(count(*) FILTER (WHERE kind = 'churn' AND reason = 'unpaid')::numeric
                   / count(*) FILTER (WHERE kind = 'churn' AND reason <> 'currency_switch'), 4) END FROM churn_mv),
    'returning_subscriber_share', (SELECT CASE WHEN count(*) FILTER (WHERE kind IN ('new', 'reactivation')) > 0
        THEN round(count(*) FILTER (WHERE kind = 'reactivation')::numeric
                   / count(*) FILTER (WHERE kind IN ('new', 'reactivation')), 4) END FROM churn_mv),
    'dunning_recovery_rate', (SELECT CASE WHEN rec + lost > 0 THEN round(rec::numeric / (rec + lost), 4) END FROM dun),
    'winback_rate_12m', (SELECT CASE WHEN churned > 0 THEN round(won::numeric / churned, 4) END FROM winback),
    'cohort_retention_m1', (SELECT CASE WHEN size > 0 THEN round(kept::numeric / size, 4) END FROM cohort WHERE n_off = 1),
    'cohort_retention_m3', (SELECT CASE WHEN size > 0 THEN round(kept::numeric / size, 4) END FROM cohort WHERE n_off = 3),
    'cohort_retention_m12', (SELECT CASE WHEN size > 0 THEN round(kept::numeric / size, 4) END FROM cohort WHERE n_off = 12),
    'trial_to_paid_rate', (SELECT CASE WHEN ended > 0 THEN round(converted::numeric / ended, 4) END FROM trials),
    'annual_plan_share', (SELECT CASE WHEN count(*) > 0 THEN round(count(*) FILTER (WHERE interval_after = 'year')::numeric / count(*), 4) END FROM active_subs),
    'average_discount', (SELECT CASE WHEN v_now_window AND list_amt > 0 THEN round(LEAST(disc_amt / list_amt, 1), 4) END FROM current_price),
    'price_realization', (SELECT CASE WHEN v_now_window AND catalog_mrr > 0 THEN round(provider_mrr::numeric / catalog_mrr, 4) END FROM current_price)
  ) INTO v_rates;

  -- Podstawa kwot aktywnych subskrypcji: ostatnia historia przed końcem okna,
  -- a dla salda otwarcia bez historii - bieżąca migawka na wierszu.
  WITH act AS (
    SELECT DISTINCT y.subscription_id FROM public.mrr_movements y
     WHERE y.tenant_id = v_tenant AND y.environment = 'live' AND y.occurred_at < p_until
     GROUP BY y.subscription_id, y.currency HAVING sum(y.delta_minor) > 0
  ), basis AS (
    SELECT a.subscription_id,
           COALESCE((SELECT h.mrr_basis FROM public.subscription_state_history h
                      WHERE h.subscription_id = a.subscription_id AND h.occurred_at < p_until
                        AND h.mrr_basis IS NOT NULL
                      ORDER BY h.occurred_at DESC, h.id DESC LIMIT 1),
                    (SELECT CASE WHEN s.unit_amount_minor IS NOT NULL THEN 'provider' ELSE 'catalog' END
                       FROM public.subscriptions s WHERE s.id = a.subscription_id),
                    'catalog') AS b
      FROM act a
  )
  SELECT CASE WHEN count(*) > 0 THEN jsonb_build_object(
           'provider', round(count(*) FILTER (WHERE b = 'provider')::numeric / count(*), 4),
           'catalog', round(count(*) FILTER (WHERE b = 'catalog')::numeric / count(*), 4)) END
    INTO v_mix FROM basis;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', r.currency, 'amount_minor', r.net) ORDER BY r.net DESC, r.currency), '[]'::jsonb)
    INTO v_real
    FROM (SELECT currency, sum(net_minor)::bigint AS net
            FROM public._revenue_realized(v_tenant, p_since, p_until) GROUP BY currency) r;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', o.currency, 'amount_minor', o.net) ORDER BY o.net DESC, o.currency), '[]'::jsonb)
    INTO v_orders
    FROM (SELECT upper(po.currency) AS currency,
                 sum(po.amount_cents - LEAST(COALESCE(po.refunded_amount_cents, 0), po.amount_cents))::bigint AS net
            FROM public.payment_orders po
           WHERE po.tenant_id = v_tenant AND po.environment = 'live' AND po.provider <> 'mock'
             AND po.status IN ('paid', 'refunded') AND po.paid_at >= p_since AND po.paid_at < p_until
           GROUP BY upper(po.currency)) o;

  RETURN jsonb_build_object(
    'data_since', v_data_since,
    'computed_at', now(),
    'basis_mix', v_mix,
    'mrr', CASE WHEN v_known THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', e->>'currency', 'amount_minor', (e->>'amount_minor')::bigint)), '[]'::jsonb) FROM jsonb_array_elements(v_end) e) END,
    'arr', CASE WHEN v_known THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', e->>'currency', 'amount_minor', (e->>'amount_minor')::bigint * 12)), '[]'::jsonb) FROM jsonb_array_elements(v_end) e) END,
    'arpa', CASE WHEN v_known THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', e->>'currency', 'amount_minor', round((e->>'amount_minor')::numeric / (e->>'customers')::numeric)::bigint)), '[]'::jsonb) FROM jsonb_array_elements(v_end) e WHERE (e->>'customers')::integer > 0) END,
    'arpu', CASE WHEN v_known THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', e->>'currency', 'amount_minor', round((e->>'amount_minor')::numeric / (e->>'seats')::numeric)::bigint)), '[]'::jsonb) FROM jsonb_array_elements(v_end) e WHERE (e->>'seats')::integer > 0) END,
    'net_new_mrr', CASE WHEN v_known THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', x.currency, 'amount_minor', x.amount) ORDER BY x.amount DESC, x.currency), '[]'::jsonb)
                    FROM (SELECT currency, sum(amount_minor)::bigint AS amount FROM public._revenue_movements(v_tenant, p_since, p_until)
                           WHERE kind <> 'opening' GROUP BY currency) x) END,
    'mrr_start', CASE WHEN v_known THEN v_start END,
    'mrr_end', CASE WHEN v_known THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', e->>'currency', 'amount_minor', (e->>'amount_minor')::bigint)), '[]'::jsonb) FROM jsonb_array_elements(v_end) e) END,
    'revenue_realized', v_real,
    'revenue_realized_orders', v_orders,
    'movements', CASE WHEN v_known THEN jsonb_build_object(
      'new', COALESCE(v_mv->'new', '[]'::jsonb), 'expansion', COALESCE(v_mv->'expansion', '[]'::jsonb),
      'reactivation', COALESCE(v_mv->'reactivation', '[]'::jsonb), 'contraction', COALESCE(v_mv->'contraction', '[]'::jsonb),
      'churn', COALESCE(v_mv->'churn', '[]'::jsonb)) END,
    'active_subscriptions', CASE WHEN v_known THEN (SELECT COALESCE(sum((e->>'subscriptions')::integer), 0) FROM jsonb_array_elements(v_end) e) END,
    'active_customers', CASE WHEN v_known THEN (SELECT COALESCE(sum((e->>'customers')::integer), 0) FROM jsonb_array_elements(v_end) e) END,
    'customers_start', CASE WHEN v_known THEN v_counts.customers_start END,
    'customers_churned', CASE WHEN v_known THEN v_counts.customers_churned END
  ) || CASE WHEN v_known THEN v_rates ELSE (
    SELECT jsonb_object_agg(k, NULL::jsonb) FROM jsonb_object_keys(v_rates) k) END;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_revenue_semantic_snapshot(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_revenue_semantic_snapshot(timestamptz, timestamptz) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_revenue_realized(p_since timestamp with time zone, p_until timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid;
  v_result jsonb;
BEGIN
  IF NOT public.has_role((SELECT auth.uid()), 'admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_since IS NULL OR p_until IS NULL OR p_until <= p_since
     OR p_until - p_since > interval '400 days' THEN
    RAISE EXCEPTION 'window_invalid' USING ERRCODE = '22023';
  END IF;

  WITH r AS (
    SELECT * FROM public._revenue_realized(v_tenant, p_since, p_until)
  )
  SELECT jsonb_build_object(
    'since', p_since,
    'until', p_until,
    'categories', COALESCE((SELECT jsonb_agg(jsonb_build_object('category', category, 'currency', currency,
                     'gross_minor', gross_minor, 'refunds_minor', refunds_minor, 'net_minor', net_minor,
                     'documents', documents) ORDER BY category, currency) FROM r), '[]'::jsonb),
    'totals', COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', currency, 'gross_minor', g,
                 'refunds_minor', f, 'net_minor', n) ORDER BY n DESC, currency)
                 FROM (SELECT currency, sum(gross_minor)::bigint g, sum(refunds_minor)::bigint f,
                              sum(net_minor)::bigint n FROM r GROUP BY currency) t), '[]'::jsonb),
    'orders', COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', currency, 'amount_minor', net,
                 'orders', n) ORDER BY net DESC, currency)
                 FROM (SELECT upper(po.currency) AS currency,
                              sum(po.amount_cents - LEAST(COALESCE(po.refunded_amount_cents, 0), po.amount_cents))::bigint AS net,
                              count(*)::integer AS n
                         FROM public.payment_orders po
                        WHERE po.tenant_id = v_tenant AND po.environment = 'live' AND po.provider <> 'mock'
                          AND po.status IN ('paid', 'refunded') AND po.paid_at >= p_since AND po.paid_at < p_until
                        GROUP BY upper(po.currency)) o), '[]'::jsonb),
    'unknown_environment_documents', (
      SELECT count(*) FROM public.billing_documents d
        LEFT JOIN public.payment_orders o ON o.id = d.order_id
       WHERE d.tenant_id = v_tenant AND d.issued_at >= p_since AND d.issued_at < p_until
         AND COALESCE(d.environment, o.environment) IS NULL)
  ) INTO v_result;
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_revenue_realized(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_revenue_realized(timestamptz, timestamptz) TO authenticated, service_role;
