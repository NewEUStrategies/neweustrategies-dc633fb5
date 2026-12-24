-- migrations-mirror: supabase/migrations/20261224102100_event_cancel_preview.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- supabase/migrations/20261224102100_event_cancel_preview.sql
--
-- CO ZROBI ODWOLANIE WYDARZENIA, ZANIM SIE STANIE.
--
-- Status „Odwolane" zamyka oplacone zgloszenia i zleca zwroty w tej samej transakcji
-- (`_event_cancelled_event_close_paid`), a menu statusu robilo to jednym kliknieciem. Okno
-- potwierdzenia potrzebuje liczby oplaconych zgloszen i pakietow oraz kwot osobno dla kazdej
-- waluty. Liczy je baza, bo panel nie zna wspolnych wplat grup, miejsc z pakietow ani tego,
-- co operator juz zwrocil.
--
-- ZGODNOSC Z WYKONANIEM. Te same reguly co `_event_registration_refund_assess` dla
-- `organizer_cancelled`, policzone dla calego wydarzenia naraz:
--   * jedno zamowienie = jeden zwrot, niezaleznie od liczby osob w grupie,
--   * automatycznie wraca tylko wplata przez operatora, ktorej nie dzieli ktos, kto zostaje
--     (obecny albo nieobecny), i tylko przed koncem wydarzenia,
--   * wszystko inne czeka w dzienniku zwrotow; kwote podajemy tylko wtedy, gdy ja znamy,
--   * miejsce pakietu bez wlasnej wplaty nie jest liczone drugi raz obok pakietu.
-- Zgodnosc pilnuje test: podglad porownany ze zleceniami, ktore zalozylo prawdziwe odwolanie.
--
-- Tylko odczyt.

CREATE OR REPLACE FUNCTION public.admin_event_cancel_preview(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.assert_event_admin_tenant();
  v_ended boolean;
  v_result jsonb;
BEGIN
  SELECT now() >= public._event_effective_end(e.starts_at, e.ends_at) INTO v_ended
    FROM public.events e
   WHERE e.id = p_event_id AND e.tenant_id = v_tenant;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found: event does not exist in this tenant';
  END IF;

  WITH closing AS (
    SELECT r.id, r.group_lead_registration_id, r.payment_order_id, r.paid_amount_cents,
           r.paid_amount_currency
      FROM public.event_registrations r
     WHERE r.tenant_id = v_tenant AND r.event_id = p_event_id
       AND r.status IN ('draft', 'pending', 'waitlist', 'approved')
       AND r.payment_status IN ('paid', 'partially_refunded')
  ),
  -- Goscie zamykani razem z prowadzacym - takze ci bez wlasnego statusu „oplacone".
  leaving AS (
    SELECT c.id FROM closing c
    UNION
    SELECT g.id FROM public.event_registrations g
      JOIN closing c ON c.id = g.group_lead_registration_id
     WHERE g.tenant_id = v_tenant AND g.status IN ('draft', 'pending', 'waitlist', 'approved')
  ),
  by_order AS (
    SELECT o.id, o.currency, (o.amount_cents - COALESCE(o.refunded_amount_cents, 0))::bigint AS cents,
           o.provider = 'stripe' AND o.status::text = 'paid' AS via_provider,
           EXISTS (
             SELECT 1 FROM public.event_registrations x
              WHERE x.tenant_id = v_tenant AND x.payment_order_id = o.id
                AND x.status NOT IN ('cancelled', 'rejected')
                AND NOT EXISTS (SELECT 1 FROM leaving l WHERE l.id = x.id)) AS shared
      FROM public.payment_orders o
     WHERE o.tenant_id = v_tenant
       AND o.id IN (SELECT c.payment_order_id FROM closing c)
       AND o.status::text <> 'refunded'
       AND o.amount_cents - COALESCE(o.refunded_amount_cents, 0) > 0
  ),
  by_transfer AS (
    SELECT c.id, c.paid_amount_currency AS currency, c.paid_amount_cents AS cents
      FROM closing c
     WHERE NOT EXISTS (SELECT 1 FROM public.payment_orders o
                        WHERE o.id = c.payment_order_id AND o.tenant_id = v_tenant)
       -- Bilet z puli planu: nic nie zaplacono.
       AND NOT EXISTS (
         SELECT 1 FROM public.plan_ticket_claims t
          WHERE t.registration_id = c.id
             OR (c.group_lead_registration_id IS NOT NULL
                 AND t.registration_id = c.group_lead_registration_id))
       -- Miejsce oplaconego pakietu bez wlasnej wplaty: pieniadze sa w wierszu pakietu.
       AND NOT (c.payment_order_id IS NULL AND c.paid_amount_cents IS NULL AND EXISTS (
         SELECT 1 FROM public.event_package_seats s
           JOIN public.event_package_orders po ON po.id = s.package_order_id AND po.tenant_id = s.tenant_id
          WHERE s.tenant_id = v_tenant AND s.registration_id = c.id AND s.revoked_at IS NULL
            AND po.status = 'paid' AND po.amount_cents > 0))
  ),
  packages AS (
    SELECT o.id, o.currency, o.amount_cents::bigint AS cents
      FROM public.event_package_orders o
     WHERE o.tenant_id = v_tenant AND o.event_id = p_event_id AND o.status = 'paid'
  ),
  refunds AS (
    SELECT b.currency, b.via_provider AND NOT b.shared AND NOT v_ended AS automatic,
           -- Zwrotu wspolnej wplaty nie znamy: czesc osob z niej zostaje.
           CASE WHEN NOT b.shared THEN b.cents END AS cents
      FROM by_order b
    UNION ALL
    SELECT m.currency, false, m.cents FROM by_transfer m
    UNION ALL
    SELECT p.currency, false, p.cents FROM packages p WHERE p.cents > 0
  )
  SELECT jsonb_build_object(
    'event_id', p_event_id,
    'event_ended', v_ended,
    'paid_registrations', (SELECT count(*) FROM closing),
    'paid_packages', (SELECT count(*) FROM packages),
    'refunds', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'currency', t.currency,
               'automatic_cents', t.automatic_cents, 'automatic_count', t.automatic_count,
               'review_cents', t.review_cents, 'review_count', t.review_count)
             ORDER BY t.currency)
        FROM (SELECT f.currency,
                     COALESCE(sum(f.cents) FILTER (WHERE f.automatic), 0) AS automatic_cents,
                     count(*) FILTER (WHERE f.automatic) AS automatic_count,
                     COALESCE(sum(f.cents) FILTER (WHERE NOT f.automatic), 0) AS review_cents,
                     count(*) FILTER (WHERE NOT f.automatic) AS review_count
                FROM refunds f
               WHERE f.cents IS NOT NULL AND f.currency IS NOT NULL
               GROUP BY f.currency) t), '[]'::jsonb),
    'review_without_amount', (SELECT count(*) FROM refunds f WHERE f.cents IS NULL OR f.currency IS NULL)
  ) INTO v_result;
  RETURN v_result;
END $function$;

REVOKE ALL ON FUNCTION public.admin_event_cancel_preview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_event_cancel_preview(uuid) TO authenticated, service_role;
COMMENT ON FUNCTION public.admin_event_cancel_preview(uuid) IS
  'Skutek odwolania wydarzenia przed potwierdzeniem: oplacone zgloszenia i pakiety oraz kwoty zwrotow osobno dla kazdej waluty (automatyczne i do decyzji). Tylko administrator.';
