-- migrations-mirror: supabase/migrations/20261224103200_admin_dashboard_live_revenue.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- KOKPIT /admin: PRZYCHÓD I DAROWIZNY BEZ PŁATNOŚCI TESTOWYCH, MINUS ZWROTY
--
-- PO CO. Kafel „Przychód" w kokpicie liczył każde zamówienie z datą zapłaty -
-- także z piaskownicy i operatora `mock` - więc pokazywał ponad trzy razy
-- więcej niż hub „Przychód i lejek" dla tych samych danych. Darowizny nie
-- odejmowały zwrotów i też liczyły piaskownicę.
--
-- CO SIĘ ZMIENIA. `orders`, `revenue` i `donations` (okno bieżące i poprzednie)
-- mają jedną definicję z hubem (`admin_revenue_realized`): `environment =
-- 'live'`, `provider <> 'mock'`, status `paid`/`refunded`, minus
-- `refunded_amount_cents` (nie więcej niż kwota). Reszta ciała bez zmian
-- względem 20261020162900.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_dashboard_marketing(p_since timestamp with time zone, p_until timestamp with time zone, p_prev_since timestamp with time zone, p_prev_until timestamp with time zone, p_bucket text DEFAULT 'day'::text, p_offset_minutes integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.admin_dashboard_tenant();
  v_bucket text := public.admin_dashboard_bucket(p_bucket);
  v_shift  interval := make_interval(mins => coalesce(p_offset_minutes, 0));
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Forbidden: admin or editor role required' USING ERRCODE = '42501';
  END IF;

  -- Z-I9c-05 / Z-S7-07 (I9): otwarcia i kliknięcia okna = zdarzenia surowe
  -- + dzienne zestawienie zdarzeń złożonych przez retencję (dzień liczy się,
  -- gdy jego początek UTC mieści się w oknie); tabela kampanii - surowe
  -- + archiwum kampanii.
  RETURN jsonb_build_object(
    'current', jsonb_build_object(
      'subscribed',   (SELECT count(*) FROM public.newsletter_subscribers s
                        WHERE s.tenant_id = v_tenant AND s.confirmed_at IS NOT NULL
                          AND s.confirmed_at >= p_since AND s.confirmed_at < p_until),
      'unsubscribed', (SELECT count(*) FROM public.newsletter_subscribers s
                        WHERE s.tenant_id = v_tenant AND s.unsubscribed_at IS NOT NULL
                          AND s.unsubscribed_at >= p_since AND s.unsubscribed_at < p_until),
      'sent',         (SELECT coalesce(sum(c.sent_count), 0) FROM public.newsletter_campaigns c
                        WHERE c.tenant_id = v_tenant AND c.finished_at IS NOT NULL
                          AND c.finished_at >= p_since AND c.finished_at < p_until),
      'opens',        (SELECT count(*) FROM public.newsletter_campaign_events e
                        WHERE e.tenant_id = v_tenant AND e.kind = 'open'
                          AND e.created_at >= p_since AND e.created_at < p_until)
                      + public._newsletter_engagement_daily_sum(v_tenant, 'open', p_since, p_until, false),
      'clicks',       (SELECT count(*) FROM public.newsletter_campaign_events e
                        WHERE e.tenant_id = v_tenant AND e.kind = 'click'
                          AND e.created_at >= p_since AND e.created_at < p_until)
                      + public._newsletter_engagement_daily_sum(v_tenant, 'click', p_since, p_until, false),
      'popupViews',   (SELECT count(*) FROM public.popup_events p
                        WHERE p.tenant_id = v_tenant AND p.kind = 'view'
                          AND p.created_at >= p_since AND p.created_at < p_until),
      'popupConversions', (SELECT count(*) FROM public.popup_events p
                        WHERE p.tenant_id = v_tenant AND p.kind = 'conversion'
                          AND p.created_at >= p_since AND p.created_at < p_until),
      'adImpressions',(SELECT count(*) FROM public.ad_events a
                        WHERE a.tenant_id = v_tenant AND a.kind = 'impression'
                          AND a.created_at >= p_since AND a.created_at < p_until),
      'adClicks',     (SELECT count(*) FROM public.ad_events a
                        WHERE a.tenant_id = v_tenant AND a.kind = 'click'
                          AND a.created_at >= p_since AND a.created_at < p_until),
      'orders',       (SELECT count(*) FROM public.payment_orders o
                        WHERE o.tenant_id = v_tenant AND o.environment = 'live' AND o.provider <> 'mock'
                          AND o.status IN ('paid', 'refunded')
                          AND o.paid_at >= p_since AND o.paid_at < p_until),
      -- PIENIĄDZE ROZBITE PO WALUCIE, nie zsumowane w jedną liczbę.
      -- `payment_orders.currency` jest per zamówienie, więc `sum(amount_cents)`
      -- po całej tabeli dodaje złotówki do euro i daje wielkość, która nie jest
      -- kwotą w żadnej walucie. Panel wybiera z tej listy walutę wiodącą
      -- i mówi wprost, gdy są inne.
      -- Ta sama definicja co hub (`admin_revenue_realized`): produkcja, bez
      -- operatora `mock`, statusy opłacone, minus zwroty (20261224103200).
      'revenue', coalesce((
        SELECT jsonb_agg(row_to_json(r) ORDER BY r.cents DESC, r.currency)
          FROM (
            SELECT upper(coalesce(nullif(trim(o.currency), ''), 'PLN')) AS currency,
                   sum(o.amount_cents - least(coalesce(o.refunded_amount_cents, 0), o.amount_cents)) AS cents,
                   count(*) AS orders
              FROM public.payment_orders o
             WHERE o.tenant_id = v_tenant AND o.environment = 'live' AND o.provider <> 'mock'
               AND o.status IN ('paid', 'refunded')
               AND o.paid_at >= p_since AND o.paid_at < p_until
             GROUP BY 1
          ) r
      ), '[]'::jsonb),
      'donations', coalesce((
        SELECT jsonb_agg(row_to_json(r) ORDER BY r.cents DESC, r.currency)
          FROM (
            SELECT upper(coalesce(nullif(trim(d.currency), ''), 'PLN')) AS currency,
                   sum(d.amount_cents - least(coalesce(d.refunded_amount_cents, 0), d.amount_cents)) AS cents,
                   count(*) AS orders
              FROM public.donations d
             WHERE d.tenant_id = v_tenant AND d.environment = 'live' AND d.provider <> 'mock'
               AND d.status IN ('paid', 'refunded')
               AND d.paid_at >= p_since AND d.paid_at < p_until
             GROUP BY 1
          ) r
      ), '[]'::jsonb),
      'leadForms',    (SELECT count(*) FROM public.contact_messages m
                        WHERE m.tenant_id = v_tenant
                          AND m.created_at >= p_since AND m.created_at < p_until)
    ),
    'previous', jsonb_build_object(
      'subscribed',   (SELECT count(*) FROM public.newsletter_subscribers s
                        WHERE s.tenant_id = v_tenant AND s.confirmed_at IS NOT NULL
                          AND s.confirmed_at >= p_prev_since AND s.confirmed_at < p_prev_until),
      'unsubscribed', (SELECT count(*) FROM public.newsletter_subscribers s
                        WHERE s.tenant_id = v_tenant AND s.unsubscribed_at IS NOT NULL
                          AND s.unsubscribed_at >= p_prev_since AND s.unsubscribed_at < p_prev_until),
      'sent',         (SELECT coalesce(sum(c.sent_count), 0) FROM public.newsletter_campaigns c
                        WHERE c.tenant_id = v_tenant AND c.finished_at IS NOT NULL
                          AND c.finished_at >= p_prev_since AND c.finished_at < p_prev_until),
      'opens',        (SELECT count(*) FROM public.newsletter_campaign_events e
                        WHERE e.tenant_id = v_tenant AND e.kind = 'open'
                          AND e.created_at >= p_prev_since AND e.created_at < p_prev_until)
                      + public._newsletter_engagement_daily_sum(v_tenant, 'open', p_prev_since, p_prev_until, false),
      'clicks',       (SELECT count(*) FROM public.newsletter_campaign_events e
                        WHERE e.tenant_id = v_tenant AND e.kind = 'click'
                          AND e.created_at >= p_prev_since AND e.created_at < p_prev_until)
                      + public._newsletter_engagement_daily_sum(v_tenant, 'click', p_prev_since, p_prev_until, false),
      'popupViews',   (SELECT count(*) FROM public.popup_events p
                        WHERE p.tenant_id = v_tenant AND p.kind = 'view'
                          AND p.created_at >= p_prev_since AND p.created_at < p_prev_until),
      'popupConversions', (SELECT count(*) FROM public.popup_events p
                        WHERE p.tenant_id = v_tenant AND p.kind = 'conversion'
                          AND p.created_at >= p_prev_since AND p.created_at < p_prev_until),
      'adImpressions',(SELECT count(*) FROM public.ad_events a
                        WHERE a.tenant_id = v_tenant AND a.kind = 'impression'
                          AND a.created_at >= p_prev_since AND a.created_at < p_prev_until),
      'adClicks',     (SELECT count(*) FROM public.ad_events a
                        WHERE a.tenant_id = v_tenant AND a.kind = 'click'
                          AND a.created_at >= p_prev_since AND a.created_at < p_prev_until),
      'orders',       (SELECT count(*) FROM public.payment_orders o
                        WHERE o.tenant_id = v_tenant AND o.environment = 'live' AND o.provider <> 'mock'
                          AND o.status IN ('paid', 'refunded')
                          AND o.paid_at >= p_prev_since AND o.paid_at < p_prev_until),
      -- PIENIĄDZE ROZBITE PO WALUCIE, nie zsumowane w jedną liczbę.
      -- `payment_orders.currency` jest per zamówienie, więc `sum(amount_cents)`
      -- po całej tabeli dodaje złotówki do euro i daje wielkość, która nie jest
      -- kwotą w żadnej walucie. Panel wybiera z tej listy walutę wiodącą
      -- i mówi wprost, gdy są inne.
      -- Ta sama definicja co hub (`admin_revenue_realized`): produkcja, bez
      -- operatora `mock`, statusy opłacone, minus zwroty (20261224103200).
      'revenue', coalesce((
        SELECT jsonb_agg(row_to_json(r) ORDER BY r.cents DESC, r.currency)
          FROM (
            SELECT upper(coalesce(nullif(trim(o.currency), ''), 'PLN')) AS currency,
                   sum(o.amount_cents - least(coalesce(o.refunded_amount_cents, 0), o.amount_cents)) AS cents,
                   count(*) AS orders
              FROM public.payment_orders o
             WHERE o.tenant_id = v_tenant AND o.environment = 'live' AND o.provider <> 'mock'
               AND o.status IN ('paid', 'refunded')
               AND o.paid_at >= p_prev_since AND o.paid_at < p_prev_until
             GROUP BY 1
          ) r
      ), '[]'::jsonb),
      'donations', coalesce((
        SELECT jsonb_agg(row_to_json(r) ORDER BY r.cents DESC, r.currency)
          FROM (
            SELECT upper(coalesce(nullif(trim(d.currency), ''), 'PLN')) AS currency,
                   sum(d.amount_cents - least(coalesce(d.refunded_amount_cents, 0), d.amount_cents)) AS cents,
                   count(*) AS orders
              FROM public.donations d
             WHERE d.tenant_id = v_tenant AND d.environment = 'live' AND d.provider <> 'mock'
               AND d.status IN ('paid', 'refunded')
               AND d.paid_at >= p_prev_since AND d.paid_at < p_prev_until
             GROUP BY 1
          ) r
      ), '[]'::jsonb),
      'leadForms',    (SELECT count(*) FROM public.contact_messages m
                        WHERE m.tenant_id = v_tenant
                          AND m.created_at >= p_prev_since AND m.created_at < p_prev_until)
    ),
    'series', coalesce((
      SELECT jsonb_agg(row_to_json(s) ORDER BY s.bucket)
        FROM (
          SELECT to_char(date_trunc(v_bucket, s.confirmed_at + v_shift), 'YYYY-MM-DD HH24:MI') AS bucket,
                 count(*) AS subscribed
            FROM public.newsletter_subscribers s
           WHERE s.tenant_id = v_tenant AND s.confirmed_at IS NOT NULL
             AND s.confirmed_at >= p_since AND s.confirmed_at < p_until
           GROUP BY 1
        ) s
    ), '[]'::jsonb),
    'campaigns', coalesce((
      SELECT jsonb_agg(row_to_json(c) ORDER BY c.finished_at DESC)
        FROM (
          SELECT c.name,
                 c.sent_count,
                 c.failed_count,
                 c.recipient_count,
                 to_char(c.finished_at + v_shift, 'YYYY-MM-DD HH24:MI') AS finished_at,
                 -- Z-I9c-05 / Z-S7-07 (I9): surowe + archiwum kampanii.
                 (SELECT count(*) FROM public.newsletter_campaign_events e
                   WHERE e.campaign_id = c.id AND e.kind = 'open')
                   + COALESCE((SELECT a.opens FROM public.newsletter_campaign_engagement_archive a
                                WHERE a.campaign_id = c.id AND a.tenant_id = v_tenant), 0) AS opens,
                 (SELECT count(*) FROM public.newsletter_campaign_events e
                   WHERE e.campaign_id = c.id AND e.kind = 'click')
                   + COALESCE((SELECT a.clicks FROM public.newsletter_campaign_engagement_archive a
                                WHERE a.campaign_id = c.id AND a.tenant_id = v_tenant), 0) AS clicks
            FROM public.newsletter_campaigns c
           WHERE c.tenant_id = v_tenant AND c.finished_at IS NOT NULL
             AND c.finished_at >= p_since AND c.finished_at < p_until
           ORDER BY c.finished_at DESC
           LIMIT 8
        ) c
    ), '[]'::jsonb),
    'totals', jsonb_build_object(
      'subscribers', (SELECT count(*) FROM public.newsletter_subscribers s
                       WHERE s.tenant_id = v_tenant AND s.status = 'subscribed'),
      'pending',     (SELECT count(*) FROM public.newsletter_subscribers s
                       WHERE s.tenant_id = v_tenant AND s.status = 'pending')
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_dashboard_marketing(timestamptz, timestamptz, timestamptz, timestamptz, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_marketing(timestamptz, timestamptz, timestamptz, timestamptz, text, integer) TO authenticated, service_role;
