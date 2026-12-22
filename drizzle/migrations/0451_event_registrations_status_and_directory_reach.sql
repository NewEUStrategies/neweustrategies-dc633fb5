-- migrations-mirror: supabase/migrations/20261222170200_event_registrations_status_and_directory_reach.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- events-harness: include
-- supabase/migrations/20261222170200_event_registrations_status_and_directory_reach.sql
--
-- Nowe pola w istniejących odpowiedziach (funkcje oddają jsonb, więc typy klienta bez zmian).
--
-- 1. `event_my_registrations.event_status`. Nieopłacone zgłoszenie na ODWOŁANE wydarzenie zostaje
--    otwarte (`_event_cancelled_event_close_paid` zamyka tylko opłacone), a profil uczestnika nie
--    miał skąd wiedzieć o odwołaniu i proponował płatność, którą kasa i tak odrzuca.
--    `closed_by_event`: zgłoszenie OPŁACONE zamyka samo odwołanie wydarzenia i dostaje ten sam
--    status, co rezygnacja. Uczestnik czytał „Anulowane” tak, jakby chodziło tylko o niego.
--    `source`: miejsce z pakietu firmy ma `payment_status = 'not_required'`, a nie jest bezpłatne.
-- 2. `admin_event_meeting_settings_get.directory_reach`. Od 20261222170000 giełda pokazuje tylko
--    osoby widoczne w koncie, więc organizator musi widzieć, ilu uczestników to obejmuje
--    i dlaczego reszty nie ma. Same liczby, bez nazwisk. `no_account` obejmuje też osobę
--    z niedowiązanym kontem i z kontem w innym najemcy: na liście nie stanie żadna z nich.
-- Danych nie zmienia. Bezpieczna do ponownego uruchomienia.

CREATE OR REPLACE FUNCTION public.event_my_registrations(p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.public_tenant_id();
  v_uid uuid := auth.uid();
  v_limit integer := LEAST(GREATEST(COALESCE(NULLIF(p_payload->>'limit','')::integer, 20), 1), 50);
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'auth_required: sign in to see your registrations';
  END IF;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'invalid_tenant: unknown host';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.created_at DESC), '[]'::jsonb)
    INTO v_rows
  FROM (
    SELECT
      r.id AS registration_id,
      r.event_id,
      r.ticket_type_id,
      r.status,
      r.payment_status,
      r.created_at,
      r.cancelled_at,
      r.paid_at,
      r.waitlist_position,
      r.promoted_at,
      r.notify_email,
      r.notify_sms,
      CASE WHEN r.status IN ('rejected', 'cancelled')
        THEN NULLIF(btrim(r.participant_reason), '')
      END AS participant_reason,
      r.decision_source,
      e.slug AS event_slug,
      e.status AS event_status,
      -- Odwolanie wydarzenia i zamkniecie jego zgloszen dziela transakcje, wiec i chwile;
      -- wczesniejsza rezygnacja jest starsza od odwolania. Wydarzenie odwolane, przywrocone
      -- i odwolane ponownie zostawia zgloszeniu stara date, wiec czyta sie jak zwykle
      -- anulowanie: przyczyny zamkniecia baza nigdzie trwale nie zapisuje.
      COALESCE(e.status = 'cancelled' AND r.status = 'cancelled'
               AND r.cancelled_at >= e.cancelled_at, false) AS closed_by_event,
      r.source,
      e.title_pl AS event_title_pl,
      e.title_en AS event_title_en,
      e.starts_at AS event_starts_at,
      e.ends_at AS event_ends_at,
      e.timezone AS event_timezone,
      -- ZMIANA 20261012 (R45): zamowienie TYLKO dla jego wlasciciela. Gosc
      -- grupy (zamowienie prowadzacego) widzi wlasny `payment_status`
      -- i flage `payment_shared`, nie kwote calej grupy ani identyfikatory
      -- operatora.
      own.id AS order_id,
      own.status AS order_status,
      COALESCE(own.amount_cents,
        -- Bez biletu nie ma ceny (NULL jak dotad), nie "0 zl do zaplaty".
        CASE WHEN r.payment_status = 'unpaid' AND r.cancelled_at IS NULL AND tt.id IS NOT NULL
          THEN (public._event_registration_unit_price(r, tt)->>'amount_cents')::integer
        END
      ) AS amount_cents,
      own.refunded_amount_cents,
      COALESCE(own.currency, tt.currency) AS currency,
      own.provider_session_id,
      own.provider_payment_intent_id,
      own.environment,
      (o.id IS NOT NULL AND own.id IS NULL) AS payment_shared,
      -- ZMIANA 20261012 (R45): stan zwrotu zamknietego zgloszenia (takze
      -- zamknietego odwolaniem calego wydarzenia) - ze zlecenia zamowienia
      -- wolajacego albo ze zlecenia recznego tego zgloszenia.
      CASE WHEN r.status IN ('cancelled', 'rejected') THEN (
        SELECT CASE j.state
                 WHEN 'pending' THEN 'queued'
                 WHEN 'failed' THEN 'queued'
                 WHEN 'processing' THEN 'processing'
                 WHEN 'submitted' THEN 'processing'
                 WHEN 'needs_review' THEN 'review'
                 WHEN 'completed' THEN 'refunded'
                 WHEN 'cancelled' THEN 'declined'
               END
          FROM public.event_registration_refund_jobs j
         WHERE j.tenant_id = r.tenant_id
           AND ((own.id IS NOT NULL AND j.payment_order_id = own.id)
                OR (j.payment_order_id IS NULL AND j.registration_id = r.id))
         ORDER BY j.updated_at DESC, j.id
         LIMIT 1)
      END AS refund_state,
      CASE WHEN o.id IS NULL OR own.id IS NOT NULL THEN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'id', w.id,
                 'event_type', w.event_type,
                 'status', w.status,
                 'occurred_at', w.occurred_at,
                 'processed_at', w.processed_at,
                 'retry_count', w.retry_count
               ) ORDER BY w.occurred_at DESC)
        FROM (
          SELECT w2.*
          FROM public.payment_webhook_events w2
          WHERE w2.tenant_id = r.tenant_id
            AND (
              (own.provider_customer_id IS NOT NULL AND w2.customer_id = own.provider_customer_id)
              OR w2.user_id = v_uid
            )
          ORDER BY w2.occurred_at DESC
          LIMIT 20
        ) w
      ), '[]'::jsonb) ELSE '[]'::jsonb END AS webhooks
    FROM public.event_registrations r
    JOIN public.event_people pe ON pe.id = r.person_id AND pe.tenant_id = r.tenant_id
    JOIN public.events e ON e.id = r.event_id AND e.tenant_id = r.tenant_id
    LEFT JOIN public.event_ticket_types tt ON tt.id = r.ticket_type_id AND tt.tenant_id = r.tenant_id
    LEFT JOIN public.payment_orders o ON o.id = r.payment_order_id
    LEFT JOIN public.payment_orders own ON own.id = o.id AND own.user_id = v_uid
    WHERE r.tenant_id = v_tenant
      AND pe.user_id = v_uid
    ORDER BY r.created_at DESC
    LIMIT v_limit
  ) x;

  RETURN jsonb_build_object('registrations', v_rows);
END;
$function$;

REVOKE ALL ON FUNCTION public.event_my_registrations(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_my_registrations(jsonb) TO authenticated, service_role;

COMMENT ON FUNCTION public.event_my_registrations(jsonb) IS
  'Zgloszenia zalogowanego uczestnika (konto -> osoba najemcy z public_tenant_id()). REG-06: nigdy nie zwraca decision_note ani cancel_reason; participant_reason tylko dla rejected/cancelled. Kwota nieoplaconego z _event_registration_unit_price (REG-16). R45: pola zamowienia i webhooki tylko dla wlasciciela zamowienia (payment_shared = oplacone cudzym zamowieniem); refund_state (queued|processing|review|refunded|declined) dla zgloszen zamknietych. event_status = status wydarzenia (odwolane nie przyjmuje platnosci); closed_by_event = zgloszenie zamknelo odwolanie wydarzenia, nie decyzja o tej osobie; source = event_registrations.source.';

CREATE OR REPLACE FUNCTION public.admin_event_meeting_settings_get(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.assert_editor_tenant();
  v_settings public.event_meeting_settings;
  v_event public.events;
  v_out jsonb;
BEGIN
  SELECT * INTO v_event
  FROM public.events e
  WHERE e.id = p_event_id AND e.tenant_id = v_tenant;

  IF v_event.id IS NULL THEN
    RAISE EXCEPTION 'not_found: event does not exist in this tenant';
  END IF;

  SELECT * INTO v_settings
  FROM public.event_meeting_settings s
  WHERE s.tenant_id = v_tenant AND s.event_id = p_event_id;

  v_out := jsonb_build_object(
    'configured', v_settings.id IS NOT NULL,
    'event_id', p_event_id,
    'event_timezone', v_event.timezone,
    'is_enabled', COALESCE(v_settings.is_enabled, false),
    'slot_minutes', COALESCE(v_settings.slot_minutes, 20),
    'break_minutes', COALESCE(v_settings.break_minutes, 5),
    'day_start_time', COALESCE(v_settings.day_start_time, '09:00'::time),
    'day_end_time', COALESCE(v_settings.day_end_time, '17:00'::time),
    'meeting_days', COALESCE(to_jsonb(v_settings.meeting_days), '[]'::jsonb),
    'timezone', COALESCE(v_settings.timezone, v_event.timezone, 'Europe/Warsaw'),
    'invites_open_at', v_settings.invites_open_at,
    'invites_close_at', v_settings.invites_close_at,
    'max_invites_per_person', v_settings.max_invites_per_person,
    'max_meetings_per_day', v_settings.max_meetings_per_day,
    'invite_expires_after_hours', COALESCE(v_settings.invite_expires_after_hours, 72),
    'visibility', COALESCE(v_settings.visibility, 'everyone'),
    'intro_pl', COALESCE(v_settings.intro_pl, ''),
    'intro_en', COALESCE(v_settings.intro_en, ''),
    'updated_at', v_settings.updated_at
  );

  v_out := v_out || jsonb_build_object(
    'requester_groups', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'group_id', g.id, 'key', g.key, 'name_pl', g.name_pl, 'name_en', g.name_en,
        'can_meet', g.can_meet, 'can_lead_retrieval', g.can_lead_retrieval
      ) ORDER BY g.sort_order, g.key)
      FROM public.event_meeting_rule_groups rg
      JOIN public.event_groups g
        ON g.id = rg.group_id AND g.tenant_id = rg.tenant_id
      WHERE rg.tenant_id = v_tenant AND rg.event_id = p_event_id AND rg.side = 'requester'
    ), '[]'::jsonb),
    'invitee_groups', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'group_id', g.id, 'key', g.key, 'name_pl', g.name_pl, 'name_en', g.name_en,
        'can_meet', g.can_meet, 'can_lead_retrieval', g.can_lead_retrieval
      ) ORDER BY g.sort_order, g.key)
      FROM public.event_meeting_rule_groups rg
      JOIN public.event_groups g
        ON g.id = rg.group_id AND g.tenant_id = rg.tenant_id
      WHERE rg.tenant_id = v_tenant AND rg.event_id = p_event_id AND rg.side = 'invitee'
    ), '[]'::jsonb),
    'available_groups', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'group_id', g.id, 'key', g.key, 'name_pl', g.name_pl, 'name_en', g.name_en,
        'can_meet', g.can_meet, 'can_lead_retrieval', g.can_lead_retrieval
      ) ORDER BY g.sort_order, g.key)
      FROM public.event_groups g
      WHERE g.tenant_id = v_tenant AND g.event_id = p_event_id
    ), '[]'::jsonb)
  );

  v_out := v_out || (
    SELECT jsonb_build_object(
      'tables_count', (
        SELECT count(*)::integer FROM public.event_meeting_tables t
        WHERE t.tenant_id = v_tenant AND t.event_id = p_event_id AND t.is_active
      ),
      'seats_count', (
        SELECT COALESCE(sum(t.capacity), 0)::integer FROM public.event_meeting_tables t
        WHERE t.tenant_id = v_tenant AND t.event_id = p_event_id AND t.is_active
      ),
      'participants_count', (
        SELECT count(*)::integer FROM public.event_registrations r
        WHERE r.tenant_id = v_tenant AND r.event_id = p_event_id
          AND r.status IN ('approved', 'attended')
      ),
      'with_availability_count', (
        SELECT count(DISTINCT a.registration_id)::integer
        FROM public.event_meeting_availability a
        WHERE a.tenant_id = v_tenant AND a.event_id = p_event_id AND a.is_open
      ),
      -- Zasieg imiennych list. Kazdy uczestnik trafia do dokladnie jednej kategorii,
      -- wiec cztery liczby sumuja sie do `eligible`.
      'directory_reach', (
        SELECT jsonb_build_object(
          'eligible', count(*)::integer,
          'listed', (count(*) FILTER (WHERE x.reach = 'listed'))::integer,
          'account_hidden', (count(*) FILTER (WHERE x.reach = 'account_hidden'))::integer,
          'opted_out', (count(*) FILTER (WHERE x.reach = 'opted_out'))::integer,
          'no_account', (count(*) FILTER (WHERE x.reach = 'no_account'))::integer
        )
        FROM (
          SELECT CASE
                   WHEN pr.id IS NULL THEN 'no_account'
                   WHEN NOT pr.discoverable THEN 'account_hidden'
                   WHEN r.directory_opt_out THEN 'opted_out'
                   ELSE 'listed'
                 END AS reach
          FROM public.event_registrations r
          JOIN public.event_people pe
            ON pe.id = r.person_id AND pe.tenant_id = r.tenant_id
          LEFT JOIN public.profiles pr
            ON pr.id = pe.user_id AND pr.tenant_id = r.tenant_id
          WHERE r.tenant_id = v_tenant AND r.event_id = p_event_id
            AND r.status IN ('approved', 'attended')
        ) x
      )
    )
  );

  RETURN v_out;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_event_meeting_settings_get(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_event_meeting_settings_get(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.admin_event_meeting_settings_get(uuid) IS
  'Konfiguracja gieldy jednym wywolaniem: siatka, limity, regula z nazwami grup, katalog grup do wyboru, liczby gotowosci i zasieg imiennych list (directory_reach: eligible = listed + account_hidden + opted_out + no_account). Brak wiersza zwraca configured=false i domysly. Bramka: assert_editor_tenant().';
