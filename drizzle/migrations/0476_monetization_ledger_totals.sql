-- migrations-mirror: supabase/migrations/20261224103600_monetization_ledger_totals.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- REJESTR MONETYZACJI I ZAMÓWIENIA BILETOWE: SUMY Z CAŁEJ TABELI, STRONY
--
-- PO CO. Kafle rejestru monetyzacji (`/admin/monetization-ledger`) sumowały
-- 50 ostatnio wczytanych wierszy i nie odejmowały zwrotów, a statystyka
-- zamówień biletowych liczyła się z 200 wierszy, razem z piaskownicą. Obie
-- liczby wyglądały jak wynik całego najemcy.
--
-- CO ROBI. Rejestr zwraca jedną stronę wybranej sekcji oraz podsumowanie
-- z CAŁEJ tabeli. Środowisko nadania dziedziczy się po darowiźnie w SQL -
-- wcześniej tylko wtedy, gdy darowizna trafiła na wczytaną pięćdziesiątkę.
-- Kwoty „wpłacone": statusy `paid`/`refunded` minus zwroty, waluty osobno,
-- bez płatności testowych (chyba że wybrano piaskownicę).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_monetization_ledger(
  p_environment text DEFAULT 'live',
  p_section text DEFAULT 'donations',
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
  v_env text := CASE WHEN p_environment IN ('live', 'sandbox') THEN p_environment END;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
  v_summary jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_environment IS NULL OR p_environment NOT IN ('all', 'live', 'sandbox') THEN
    RAISE EXCEPTION 'environment_invalid' USING ERRCODE = '22023';
  END IF;

  IF p_section = 'donations' THEN
    SELECT count(*) INTO v_total FROM public.donations d
     WHERE d.tenant_id = v_tenant AND (v_env IS NULL OR d.environment = v_env);
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'id', x.id, 'amount_minor', x.amount_cents, 'refunded_minor', x.refunded_amount_cents,
             'currency', upper(btrim(x.currency)), 'status', x.status, 'recurring', x.recurring,
             'donor_email', x.donor_email, 'environment', x.environment, 'provider', x.provider,
             'created_at', x.created_at, 'paid_at', x.paid_at) ORDER BY x.created_at DESC, x.id), '[]'::jsonb)
      INTO v_rows
      FROM (SELECT d.* FROM public.donations d
             WHERE d.tenant_id = v_tenant AND (v_env IS NULL OR d.environment = v_env)
             ORDER BY d.created_at DESC, d.id LIMIT v_limit OFFSET v_offset) x;
  ELSIF p_section = 'grants' THEN
    SELECT count(*) INTO v_total
      FROM public.membership_grants g
      LEFT JOIN public.donations d ON d.id = g.source_donation_id AND d.tenant_id = v_tenant
     WHERE g.tenant_id = v_tenant AND (v_env IS NULL OR d.environment IS NULL OR d.environment = v_env);
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'id', x.id, 'user_id', x.user_id, 'tier_key', x.tier_key, 'source', x.source, 'note', x.note,
             'environment', x.environment, 'starts_at', x.starts_at, 'expires_at', x.expires_at,
             'revoked_at', x.revoked_at, 'created_at', x.created_at) ORDER BY x.created_at DESC, x.id), '[]'::jsonb)
      INTO v_rows
      FROM (SELECT g.id, g.user_id, g.tier_key, g.source, g.note, d.environment, g.starts_at, g.expires_at,
                   g.revoked_at, g.created_at
              FROM public.membership_grants g
              LEFT JOIN public.donations d ON d.id = g.source_donation_id AND d.tenant_id = v_tenant
             WHERE g.tenant_id = v_tenant
               -- Nadanie ręczne i kuponowe nie należy do żadnego środowiska -
               -- filtr zawęża, ale nie ukrywa wierszy bez pochodzenia.
               AND (v_env IS NULL OR d.environment IS NULL OR d.environment = v_env)
             ORDER BY g.created_at DESC, g.id LIMIT v_limit OFFSET v_offset) x;
  ELSIF p_section = 'giftLinks' THEN
    SELECT count(*) INTO v_total FROM public.post_gift_links l WHERE l.tenant_id = v_tenant;
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'id', x.id, 'code', x.code, 'post_id', x.post_id, 'created_at', x.created_at,
             'expires_at', x.expires_at, 'revoked_at', x.revoked_at, 'redemption_count', x.redemption_count,
             'max_redemptions', x.max_redemptions) ORDER BY x.created_at DESC, x.id), '[]'::jsonb)
      INTO v_rows
      FROM (SELECT l.* FROM public.post_gift_links l WHERE l.tenant_id = v_tenant
             ORDER BY l.created_at DESC, l.id LIMIT v_limit OFFSET v_offset) x;
  ELSE
    RAISE EXCEPTION 'section_invalid' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_build_object(
    'paid_totals', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('currency', t.currency, 'net_minor', t.net, 'refunds_minor', t.refunds,
                                          'count', t.n) ORDER BY t.net DESC, t.currency)
        FROM (SELECT upper(btrim(d.currency)) AS currency, count(*) AS n,
                     sum(LEAST(COALESCE(d.refunded_amount_cents, 0), d.amount_cents))::bigint AS refunds,
                     sum(d.amount_cents - LEAST(COALESCE(d.refunded_amount_cents, 0), d.amount_cents))::bigint AS net
                FROM public.donations d
               WHERE d.tenant_id = v_tenant AND d.status IN ('paid', 'refunded')
                 AND d.environment = COALESCE(v_env, 'live')
                 AND (v_env = 'sandbox' OR d.provider <> 'mock')
               GROUP BY 1) t), '[]'::jsonb),
    'donation_count', (SELECT count(*) FROM public.donations d
                        WHERE d.tenant_id = v_tenant AND (v_env IS NULL OR d.environment = v_env)),
    'pending_count', (SELECT count(*) FROM public.donations d
                       WHERE d.tenant_id = v_tenant AND d.status = 'pending' AND (v_env IS NULL OR d.environment = v_env)),
    -- Warunki aktywności jak w `_membership_tier_for_user`.
    'active_grants', (SELECT count(*) FROM public.membership_grants g
                        LEFT JOIN public.donations d ON d.id = g.source_donation_id AND d.tenant_id = v_tenant
                       WHERE g.tenant_id = v_tenant AND g.revoked_at IS NULL AND g.starts_at <= now()
                         AND (g.expires_at IS NULL OR g.expires_at > now())
                         AND (v_env IS NULL OR d.environment IS NULL OR d.environment = v_env)),
    'active_gift_links', (SELECT count(*) FROM public.post_gift_links l
                           WHERE l.tenant_id = v_tenant AND l.revoked_at IS NULL
                             AND (l.expires_at IS NULL OR l.expires_at > now())
                             AND (l.max_redemptions <= 0 OR l.redemption_count < l.max_redemptions))
  ) INTO v_summary;

  RETURN jsonb_build_object('section', p_section, 'total', v_total, 'rows', v_rows, 'summary', v_summary);
END;
$$;

COMMENT ON FUNCTION public.admin_monetization_ledger(text, text, integer, integer) IS
  'Rejestr monetyzacji: strona sekcji (donations | grants | giftLinks) i podsumowanie z całej tabeli najemcy; kwoty netto po zwrotach, per waluta. Administrator.';
REVOKE ALL ON FUNCTION public.admin_monetization_ledger(text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_monetization_ledger(text, text, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Zamówienia biletowe (`one_time` z `metadata.event_id`): statystyka środowiska.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_ticket_order_stats(p_environment text DEFAULT 'live')
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_tenant uuid;
  v_out jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_environment IS NULL OR p_environment NOT IN ('live', 'sandbox') THEN
    RAISE EXCEPTION 'environment_invalid' USING ERRCODE = '22023';
  END IF;

  WITH o AS (
    SELECT po.status, po.provider, upper(btrim(po.currency)) AS currency, po.amount_cents,
           LEAST(COALESCE(po.refunded_amount_cents, 0), po.amount_cents) AS refunded,
           CASE WHEN po.metadata->>'quantity' ~ '^[0-9]{1,6}$'
                THEN GREATEST((po.metadata->>'quantity')::integer, 1) ELSE 1 END AS tickets
      FROM public.payment_orders po
     WHERE po.tenant_id = v_tenant AND po.kind = 'one_time' AND po.metadata->>'event_id' IS NOT NULL
       AND po.environment = p_environment
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM o),
    'paid', (SELECT count(*) FROM o WHERE status = 'paid'),
    'pending', (SELECT count(*) FROM o WHERE status = 'pending'),
    'tickets', (SELECT COALESCE(sum(tickets), 0) FROM o WHERE status = 'paid'),
    'revenue', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('currency', r.currency, 'net_minor', r.net, 'refunds_minor', r.refunds)
                       ORDER BY r.net DESC, r.currency)
        FROM (SELECT currency, sum(amount_cents - refunded)::bigint AS net, sum(refunded)::bigint AS refunds
                FROM o WHERE status IN ('paid', 'refunded') AND (p_environment = 'sandbox' OR provider <> 'mock')
               GROUP BY currency) r), '[]'::jsonb)
  ) INTO v_out;
  RETURN v_out;
END;
$$;

COMMENT ON FUNCTION public.admin_ticket_order_stats(text) IS
  'Statystyka zamówień biletowych najemcy w wybranym środowisku: liczby, bilety i kwoty netto per waluta z całej tabeli. Administrator.';
REVOKE ALL ON FUNCTION public.admin_ticket_order_stats(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ticket_order_stats(text) TO authenticated, service_role;
