-- migrations-mirror: supabase/migrations/20261222170100_event_meeting_contact_rules.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- events-harness: include
-- supabase/migrations/20261222170100_event_meeting_contact_rules.sql
--
-- Giełda spotkań: zaproszenie szanuje blokadę i widoczność uczestnika.
--
-- PRZYCZYNA. Zaproszenie, przełożenie, wolne terminy i przyjęcie zaproszenia nie sprawdzały
--   `user_blocks`. Osoba zablokowana mogła wysłać zaproszenie z wiadomością temu, kto ją
--   zablokował; sieć kontaktów i czat taką parę odrzucają. Znając identyfikator zgłoszenia, dało
--   się też zaprosić osobę, która wypisała się z listy.
-- ROZWIĄZANIE. `_event_meeting_contact_open`: kontakt wolno zacząć, gdy między osobami nie ma
--   blokady, a zapraszany stoi na imiennej liście (`_event_registration_listed`). Para, która ma
--   ważne zaproszenie albo przyjęte spotkanie przed sobą, może je dalej prowadzić bez obecności
--   na liście; blokada obowiązuje zawsze.
-- WŁASNE ZAPROSZENIE BEZ ODPOWIEDZI nie otwiera drogi do kolejnych. Inaczej wystarczyłoby raz
--   zaprosić wszystkich, żeby omijać późniejsze wypisanie się i ukrycie konta. Przełożyć je wolno.
-- ODMOWA NIE ZDRADZA BLOKADY. Zablokowany dostaje dokładnie ten sam klucz i zdanie, co przy
--   rozmówcy bez okna dostępności (`invitee_unavailable`), i w tej samej kolejności warunków.
--   Wolne terminy są po prostu puste. Wszystkie pola ładunku są rzutowane PRZED tym warunkiem:
--   błąd rzutowania po nim odróżniałby jednych od drugich.
-- ZAŁOŻENIE BLOKADY zamyka otwarte zaproszenia między tymi osobami w obie strony. PRZYJĘTYCH
--   spotkań nie odwołuje: to decyzja osoby, a unieważnienie jej po cichu zwolniłoby stolik bez
--   wiedzy obu stron. Każda strona nadal może takie spotkanie odwołać sama. Zamknięcie widać jako
--   zwykłe odwołanie, a kilka zaproszeń zamyka się w tej samej chwili - tego śladu nie ukrywamy.
-- ORGANIZATOR (`admin_event_meeting_arrange`) bez zmian: układa spotkania ręcznie.
-- Istniejących danych nie zmienia: otwarte zaproszenia par zablokowanych przed wdrożeniem
--   wygasają same, a do tego czasu można je tylko odrzucić. Bezpieczna do ponownego uruchomienia.

-- ---------------------------------------------------------------------------
-- 1. Pomocnicy
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._event_meeting_pair_blocked(
  _tenant uuid,
  _registration_a uuid,
  _registration_b uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.event_registrations ra
    JOIN public.event_people pa
      ON pa.id = ra.person_id AND pa.tenant_id = ra.tenant_id
    JOIN public.event_registrations rb
      ON rb.tenant_id = ra.tenant_id AND rb.id = _registration_b
    JOIN public.event_people pb
      ON pb.id = rb.person_id AND pb.tenant_id = rb.tenant_id
    WHERE ra.tenant_id = _tenant
      AND ra.id = _registration_a
      AND public.is_blocked_pair(pa.user_id, pb.user_id)
  );
$function$;

REVOKE ALL ON FUNCTION public._event_meeting_pair_blocked(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_meeting_pair_blocked(uuid, uuid, uuid) TO service_role;

COMMENT ON FUNCTION public._event_meeting_pair_blocked(uuid, uuid, uuid) IS
  'Czy konta dwoch zgloszen dzieli blokada (user_blocks) w dowolna strone. Osoba bez konta nie ma blokad. Pomocnik wewnetrzny.';

CREATE OR REPLACE FUNCTION public._event_meeting_contact_open(
  _tenant uuid,
  _event_id uuid,
  _from_registration_id uuid,
  _to_registration_id uuid,
  _own_invitation_counts boolean
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT NOT public._event_meeting_pair_blocked(_tenant, _from_registration_id, _to_registration_id)
     AND (
       public._event_registration_listed(_tenant, _event_id, _to_registration_id)
       OR EXISTS (
         SELECT 1
         FROM public.event_meetings m
         WHERE m.tenant_id = _tenant
           AND m.event_id = _event_id
           AND m.pair_low = LEAST(_from_registration_id, _to_registration_id)
           AND m.pair_high = GREATEST(_from_registration_id, _to_registration_id)
           AND (
             (m.status = 'accepted' AND m.ends_at > now())
             -- Wygasle zaproszenie zachowuje status 'invited', wiec liczy sie termin.
             OR (m.status = 'invited' AND m.expires_at > now()
                 AND (_own_invitation_counts
                      OR m.requester_registration_id = _to_registration_id))
           )
       )
     );
$function$;

REVOKE ALL ON FUNCTION public._event_meeting_contact_open(uuid, uuid, uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_meeting_contact_open(uuid, uuid, uuid, uuid, boolean)
  TO service_role;

COMMENT ON FUNCTION public._event_meeting_contact_open(uuid, uuid, uuid, uuid, boolean) IS
  'Czy uczestnik moze zaproponowac termin drugiej osobie: brak blokady ORAZ (osoba na imiennej liscie ALBO wazne zaproszenie lub przyjete spotkanie tej pary przed nimi). _own_invitation_counts = false pomija wlasne zaproszenie wolajacego bez odpowiedzi. Pomocnik wewnetrzny.';

-- Kolejność i treść odmów jest taka jak w `tg_event_meetings_validate`: siatka, okno
-- zapraszającego, okno zapraszanego. Gdyby odmowa padała wcześniej albo innym zdaniem,
-- zablokowany rozpoznałby blokadę po samym komunikacie.
CREATE OR REPLACE FUNCTION public._event_meeting_assert_contact_open(
  _tenant uuid,
  _event_id uuid,
  _from_registration_id uuid,
  _to_registration_id uuid,
  _starts_at timestamptz,
  _ends_at timestamptz,
  _own_invitation_counts boolean
)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public._event_meeting_contact_open(
    _tenant, _event_id, _from_registration_id, _to_registration_id, _own_invitation_counts
  ) THEN
    RETURN;
  END IF;

  IF NOT public._event_meeting_slot_valid(_tenant, _event_id, _starts_at, _ends_at) THEN
    RAISE EXCEPTION 'slot_not_in_grid: the slot does not belong to the meeting grid';
  END IF;

  IF NOT public._event_meeting_available(
    _tenant, _event_id, _from_registration_id, _starts_at, _ends_at
  ) THEN
    RAISE EXCEPTION 'requester_unavailable: the requester has no open availability window for this slot';
  END IF;

  RAISE EXCEPTION 'invitee_unavailable: the invitee has no open availability window for this slot';
END;
$function$;

REVOKE ALL ON FUNCTION public._event_meeting_assert_contact_open(uuid, uuid, uuid, uuid, timestamptz, timestamptz, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_meeting_assert_contact_open(uuid, uuid, uuid, uuid, timestamptz, timestamptz, boolean)
  TO service_role;

COMMENT ON FUNCTION public._event_meeting_assert_contact_open(uuid, uuid, uuid, uuid, timestamptz, timestamptz, boolean) IS
  'Odmawia zaproszenia, gdy _event_meeting_contact_open = false, kluczami i zdaniami tg_event_meetings_validate, zeby odmowa nie zdradzala blokady ani ukrycia. Pomocnik wewnetrzny.';

-- ---------------------------------------------------------------------------
-- 2. Wolne terminy
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.event_meeting_free_slots(p_payload jsonb)
 RETURNS TABLE(starts_at timestamp with time zone, ends_at timestamp with time zone, table_id uuid, table_label text, table_zone text, table_seat integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.public_tenant_id();
  v_uid uuid := auth.uid();
  v_slug text := NULLIF(btrim(COALESCE(p_payload->>'event_slug', '')), '');
  v_event_id uuid := NULLIF(p_payload->>'event_id', '')::uuid;
  v_other uuid := NULLIF(p_payload->>'counterpart_registration_id', '')::uuid;
  v_from timestamptz := NULLIF(p_payload->>'from', '')::timestamptz;
  v_to timestamptz := NULLIF(p_payload->>'to', '')::timestamptz;
  v_limit integer := NULLIF(p_payload->>'limit', '')::integer;
  v_me uuid;
  v_reason text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'forbidden: authentication required';
  END IF;

  IF v_tenant IS NULL OR v_other IS NULL THEN
    RAISE EXCEPTION 'invalid_payload: counterpart_registration_id is required';
  END IF;

  SELECT e.id INTO v_event_id
  FROM public.events e
  WHERE e.tenant_id = v_tenant
    AND e.status = 'published'
    AND ((v_event_id IS NOT NULL AND e.id = v_event_id) OR (v_slug IS NOT NULL AND e.slug = v_slug));

  IF v_event_id IS NULL THEN
    RAISE EXCEPTION 'not_found: event does not exist';
  END IF;

  v_me := public._event_meeting_caller_registration(v_tenant, v_event_id);
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'not_registered: only a participant of this event can use the meeting exchange';
  END IF;

  v_reason := public._event_meeting_can_invite(v_tenant, v_event_id, v_me, v_other);
  IF v_reason IS NOT NULL THEN
    RAISE EXCEPTION '%: meeting between these two is not allowed', v_reason;
  END IF;

  -- Pusta lista, nie odmowa: tak samo wyglada osoba, ktora nie zglosila zadnego okna.
  IF NOT public._event_meeting_contact_open(v_tenant, v_event_id, v_me, v_other, true) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT f.starts_at, f.ends_at, f.table_id, f.table_label, f.table_zone, f.table_seat
  FROM public._event_meeting_free_slots(
    v_tenant, v_event_id, v_me, v_other, v_from, v_to, v_limit
  ) f;
END;
$function$;

REVOKE ALL ON FUNCTION public.event_meeting_free_slots(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_meeting_free_slots(jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Zaproszenie
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.event_meeting_invite(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.public_tenant_id();
  v_uid uuid := auth.uid();
  v_slug text := NULLIF(btrim(COALESCE(p_payload->>'event_slug', '')), '');
  v_event_id uuid := NULLIF(p_payload->>'event_id', '')::uuid;
  v_other uuid := NULLIF(p_payload->>'counterpart_registration_id', '')::uuid;
  v_starts timestamptz := (NULLIF(p_payload->>'starts_at', ''))::timestamptz;
  v_settings public.event_meeting_settings;
  v_me uuid;
  v_reason text;
  v_ends timestamptz;
  v_used integer;
  v_day date;
  v_taken integer;
  v_expires timestamptz;
  v_id uuid;
  v_rate record;
  v_sponsor uuid := NULLIF(p_payload->>'sponsor_id', '')::uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'forbidden: authentication required';
  END IF;

  IF v_tenant IS NULL OR v_other IS NULL OR v_starts IS NULL THEN
    RAISE EXCEPTION 'invalid_payload: counterpart_registration_id and starts_at are required';
  END IF;

  SELECT e.id INTO v_event_id
  FROM public.events e
  WHERE e.tenant_id = v_tenant
    AND e.status = 'published'
    AND ((v_event_id IS NOT NULL AND e.id = v_event_id) OR (v_slug IS NOT NULL AND e.slug = v_slug));

  IF v_event_id IS NULL THEN
    RAISE EXCEPTION 'not_found: event does not exist';
  END IF;

  v_me := public._event_meeting_caller_registration(v_tenant, v_event_id);
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'not_registered: only a participant of this event can send invitations';
  END IF;

  SELECT * INTO v_settings
  FROM public.event_meeting_settings s
  WHERE s.tenant_id = v_tenant AND s.event_id = v_event_id;

  IF v_settings.id IS NULL OR NOT v_settings.is_enabled THEN
    RAISE EXCEPTION 'meetings_disabled: the meeting exchange is not enabled for this event';
  END IF;

  IF (v_settings.invites_open_at IS NOT NULL AND v_settings.invites_open_at > now())
     OR (v_settings.invites_close_at IS NOT NULL AND v_settings.invites_close_at <= now()) THEN
    RAISE EXCEPTION 'exchange_closed: the meeting exchange is not open for invitations right now';
  END IF;

  SELECT * INTO v_rate
  FROM public.rate_limit_hit('event_meeting_invite', v_tenant::text || ':' || v_uid::text, 30, 10);
  IF NOT v_rate.allowed THEN
    RAISE EXCEPTION 'rate_limited: too many invitations sent, try again in a few minutes';
  END IF;

  v_reason := public._event_meeting_can_invite(v_tenant, v_event_id, v_me, v_other);
  IF v_reason IS NOT NULL THEN
    RAISE EXCEPTION '%: meeting between these two is not allowed', v_reason;
  END IF;

  IF v_settings.max_invites_per_person IS NOT NULL THEN
    SELECT count(*)::integer INTO v_used
    FROM public.event_meetings m
    WHERE m.tenant_id = v_tenant
      AND m.event_id = v_event_id
      AND m.requester_registration_id = v_me
      AND m.status IN ('invited', 'accepted');

    IF v_used >= v_settings.max_invites_per_person THEN
      RAISE EXCEPTION 'invite_limit_reached: you already have % active invitation(s)', v_used;
    END IF;
  END IF;

  v_ends := v_starts + make_interval(mins => v_settings.slot_minutes);
  v_day := (v_starts AT TIME ZONE v_settings.timezone)::date;

  IF v_settings.max_meetings_per_day IS NOT NULL THEN
    SELECT max(x.taken)::integer INTO v_taken
    FROM (
      SELECT count(*)::integer AS taken
      FROM public.event_meeting_attendees a
      WHERE a.tenant_id = v_tenant
        AND a.event_id = v_event_id
        AND a.registration_id IN (v_me, v_other)
        AND a.status IN ('accepted', 'held', 'no_show')
        AND (a.starts_at AT TIME ZONE v_settings.timezone)::date = v_day
      GROUP BY a.registration_id
    ) x;

    IF COALESCE(v_taken, 0) >= v_settings.max_meetings_per_day THEN
      RAISE EXCEPTION 'daily_limit_reached: one of you already has % meeting(s) that day', v_taken;
    END IF;
  END IF;

  v_expires := LEAST(
    now() + make_interval(hours => v_settings.invite_expires_after_hours),
    v_starts
  );

  PERFORM public._event_meeting_assert_contact_open(
    v_tenant, v_event_id, v_me, v_other, v_starts, v_ends, false
  );

  -- OPS-10: sponsor z ladunku tylko wtedy, gdy ktoras strona jest z nim
  -- powiazana; inaczej spotkanie powstaje bez przypiecia (uzasadnienie
  -- w naglowku migracji 20261013111500).
  IF v_sponsor IS NOT NULL
     AND NOT public._event_meeting_sponsor_allowed(v_tenant, v_event_id, v_sponsor, v_me, v_other) THEN
    v_sponsor := NULL;
  END IF;

  INSERT INTO public.event_meetings (
    tenant_id, event_id, requester_registration_id, invitee_registration_id,
    starts_at, ends_at, status, topic, sponsor_id, invitation_message,
    expires_at, invited_by
  ) VALUES (
    v_tenant, v_event_id, v_me, v_other,
    v_starts, v_ends, 'invited',
    NULLIF(btrim(COALESCE(p_payload->>'topic', '')), ''),
    v_sponsor,
    NULLIF(btrim(COALESCE(p_payload->>'message', '')), ''),
    v_expires, v_uid
  )
  RETURNING id INTO v_id;

  PERFORM public.emit_domain_event(
    v_tenant,
    'event_meeting',
    v_id::text,
    'event_meeting.invited.v1',
    jsonb_build_object(
      'event_id', v_event_id,
      'meeting_id', v_id,
      'requester_registration_id', v_me,
      'invitee_registration_id', v_other,
      'starts_at', v_starts,
      'expires_at', v_expires
    ),
    v_uid
  );

  RETURN jsonb_build_object(
    'meeting_id', v_id,
    'status', 'invited',
    'starts_at', v_starts,
    'ends_at', v_ends,
    'expires_at', v_expires,
    'sponsor_id', v_sponsor
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'duplicate_invitation: you already have an active invitation with this person in this slot';
  WHEN exclusion_violation THEN
    DECLARE
      v_constraint text;
    BEGIN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint = 'event_meetings_table_no_overlap' THEN
        RAISE EXCEPTION 'table_busy: the seat at this table is already taken in this slot';
      END IF;
      RAISE EXCEPTION 'participant_busy: one of you already has a meeting in this slot';
    END;
END;
$function$;

REVOKE ALL ON FUNCTION public.event_meeting_invite(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_meeting_invite(jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Przełożenie
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.event_meeting_reschedule(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.public_tenant_id();
  v_uid uuid := auth.uid();
  v_meeting_id uuid := NULLIF(p_payload->>'meeting_id', '')::uuid;
  v_starts timestamptz := (NULLIF(p_payload->>'starts_at', ''))::timestamptz;
  v_row public.event_meetings;
  v_settings public.event_meeting_settings;
  v_me uuid;
  v_other uuid;
  v_reason text;
  v_ends timestamptz;
  v_expires timestamptz;
  v_new_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'forbidden: authentication required';
  END IF;

  IF v_tenant IS NULL OR v_meeting_id IS NULL OR v_starts IS NULL THEN
    RAISE EXCEPTION 'invalid_payload: meeting_id and starts_at are required';
  END IF;

  SELECT * INTO v_row
  FROM public.event_meetings m
  WHERE m.id = v_meeting_id AND m.tenant_id = v_tenant
  FOR UPDATE;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'not_found: meeting does not exist';
  END IF;

  v_me := public._event_meeting_caller_registration(v_tenant, v_row.event_id);

  v_other := CASE
    WHEN v_me = v_row.requester_registration_id THEN v_row.invitee_registration_id
    WHEN v_me = v_row.invitee_registration_id THEN v_row.requester_registration_id
  END;

  IF v_me IS NULL OR v_other IS NULL THEN
    RAISE EXCEPTION 'not_a_party: only a party of this meeting can reschedule it';
  END IF;

  IF v_row.status NOT IN ('invited', 'accepted') THEN
    RAISE EXCEPTION 'meeting_not_active: only an open invitation or an accepted meeting can be rescheduled';
  END IF;

  IF v_starts = v_row.starts_at THEN
    RAISE EXCEPTION 'same_slot: the new slot is the same as the current one';
  END IF;

  SELECT * INTO v_settings
  FROM public.event_meeting_settings s
  WHERE s.tenant_id = v_tenant AND s.event_id = v_row.event_id;

  IF v_settings.id IS NULL OR NOT v_settings.is_enabled THEN
    RAISE EXCEPTION 'meetings_disabled: the meeting exchange is not enabled for this event';
  END IF;

  v_reason := public._event_meeting_can_invite(v_tenant, v_row.event_id, v_me, v_other);
  IF v_reason IS NOT NULL THEN
    RAISE EXCEPTION '%: meeting between these two is not allowed', v_reason;
  END IF;

  v_ends := v_starts + make_interval(mins => v_settings.slot_minutes);
  v_expires := LEAST(
    now() + make_interval(hours => v_settings.invite_expires_after_hours),
    v_starts
  );

  PERFORM public._event_meeting_assert_contact_open(
    v_tenant, v_row.event_id, v_me, v_other, v_starts, v_ends, true
  );

  UPDATE public.event_meetings
  SET status = 'rescheduled',
      responded_at = now(),
      responded_by = v_uid
  WHERE id = v_meeting_id AND tenant_id = v_tenant;

  INSERT INTO public.event_meetings (
    tenant_id, event_id, requester_registration_id, invitee_registration_id,
    starts_at, ends_at, status, topic, sponsor_id, invitation_message,
    expires_at, invited_by, rescheduled_from_id
  ) VALUES (
    v_tenant, v_row.event_id, v_me, v_other,
    v_starts, v_ends, 'invited',
    v_row.topic, v_row.sponsor_id,
    COALESCE(NULLIF(btrim(COALESCE(p_payload->>'message', '')), ''), v_row.invitation_message),
    v_expires, v_uid, v_meeting_id
  )
  RETURNING id INTO v_new_id;

  PERFORM public.emit_domain_event(
    v_tenant,
    'event_meeting',
    v_new_id::text,
    'event_meeting.rescheduled.v1',
    jsonb_build_object(
      'event_id', v_row.event_id,
      'meeting_id', v_new_id,
      'rescheduled_from_id', v_meeting_id,
      'previous_starts_at', v_row.starts_at,
      'starts_at', v_starts
    ),
    v_uid
  );

  RETURN jsonb_build_object(
    'meeting_id', v_new_id,
    'rescheduled_from_id', v_meeting_id,
    'status', 'invited',
    'starts_at', v_starts,
    'ends_at', v_ends,
    'expires_at', v_expires
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'duplicate_invitation: you already have an active invitation with this person in this slot';
  WHEN exclusion_violation THEN
    DECLARE
      v_constraint text;
    BEGIN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint = 'event_meetings_table_no_overlap' THEN
        RAISE EXCEPTION 'table_busy: the seat at this table is already taken in this slot';
      END IF;
      RAISE EXCEPTION 'participant_busy: one of you already has a meeting in this slot';
    END;
END;
$function$;

REVOKE ALL ON FUNCTION public.event_meeting_reschedule(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_meeting_reschedule(jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Odpowiedź na zaproszenie
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.event_meeting_respond(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.public_tenant_id();
  v_uid uuid := auth.uid();
  v_meeting_id uuid := NULLIF(p_payload->>'meeting_id', '')::uuid;
  v_decision text := lower(NULLIF(btrim(COALESCE(p_payload->>'decision', '')), ''));
  v_reason text := NULLIF(btrim(COALESCE(p_payload->>'decline_reason', '')), '');
  v_preferred_table uuid := NULLIF(p_payload->>'table_id', '')::uuid;
  v_row public.event_meetings;
  v_settings public.event_meeting_settings;
  v_me uuid;
  v_seat record;
  v_has_tables boolean;
  v_day date;
  v_taken integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'forbidden: authentication required';
  END IF;

  IF v_tenant IS NULL OR v_meeting_id IS NULL THEN
    RAISE EXCEPTION 'invalid_payload: meeting_id is required';
  END IF;

  IF v_decision NOT IN ('accept', 'decline') THEN
    RAISE EXCEPTION 'invalid_decision: decision must be accept or decline';
  END IF;

  SELECT * INTO v_row
  FROM public.event_meetings m
  WHERE m.id = v_meeting_id AND m.tenant_id = v_tenant
  FOR UPDATE;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'not_found: meeting does not exist';
  END IF;

  v_me := public._event_meeting_caller_registration(v_tenant, v_row.event_id);

  IF v_me IS NULL OR v_me <> v_row.invitee_registration_id THEN
    RAISE EXCEPTION 'not_invitee: only the invited person can answer this invitation';
  END IF;

  IF v_row.status <> 'invited' THEN
    RAISE EXCEPTION 'invitation_not_open: this invitation has already been answered';
  END IF;

  IF v_row.expires_at < now() THEN
    RAISE EXCEPTION 'invitation_expired: this invitation expired on %', v_row.expires_at;
  END IF;

  IF v_decision = 'decline' THEN
    IF v_reason IS NULL OR char_length(v_reason) < 3 THEN
      RAISE EXCEPTION 'decline_reason_required: a short reason is required when declining';
    END IF;

    UPDATE public.event_meetings
    SET status = 'declined',
        decline_reason = v_reason,
        responded_at = now(),
        responded_by = v_uid
    WHERE id = v_meeting_id AND tenant_id = v_tenant;

    PERFORM public.emit_domain_event(
      v_tenant,
      'event_meeting',
      v_meeting_id::text,
      'event_meeting.declined.v1',
      jsonb_build_object(
        'event_id', v_row.event_id,
        'meeting_id', v_meeting_id,
        'starts_at', v_row.starts_at
      ),
      v_uid
    );

    RETURN jsonb_build_object('meeting_id', v_meeting_id, 'status', 'declined');
  END IF;

  -- Blokada zalozona po wyslaniu zaproszenia zamyka je (wyzwalacz na `user_blocks`). Ten
  -- warunek obejmuje blokady sprzed tej migracji i wyscig dwoch transakcji. Odrzucic
  -- zaproszenie wolno zawsze.
  IF public._event_meeting_pair_blocked(
    v_tenant, v_row.requester_registration_id, v_row.invitee_registration_id
  ) THEN
    RAISE EXCEPTION 'invitation_not_open: this invitation has already been answered';
  END IF;

  SELECT * INTO v_settings
  FROM public.event_meeting_settings s
  WHERE s.tenant_id = v_tenant AND s.event_id = v_row.event_id;

  IF v_settings.id IS NULL OR NOT v_settings.is_enabled THEN
    RAISE EXCEPTION 'meetings_disabled: the meeting exchange is not enabled for this event';
  END IF;

  IF v_settings.max_meetings_per_day IS NOT NULL THEN
    v_day := (v_row.starts_at AT TIME ZONE v_settings.timezone)::date;

    SELECT max(x.taken)::integer INTO v_taken
    FROM (
      SELECT count(*)::integer AS taken
      FROM public.event_meeting_attendees a
      WHERE a.tenant_id = v_tenant
        AND a.event_id = v_row.event_id
        AND a.registration_id IN (
          v_row.requester_registration_id, v_row.invitee_registration_id
        )
        AND a.status IN ('accepted', 'held', 'no_show')
        AND (a.starts_at AT TIME ZONE v_settings.timezone)::date = v_day
      GROUP BY a.registration_id
    ) x;

    IF COALESCE(v_taken, 0) >= v_settings.max_meetings_per_day THEN
      RAISE EXCEPTION 'daily_limit_reached: one of you already has % meeting(s) that day', v_taken;
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.event_meeting_tables t
    WHERE t.tenant_id = v_tenant AND t.event_id = v_row.event_id AND t.is_active
  ) INTO v_has_tables;

  SELECT s.out_table_id, s.out_table_seat INTO v_seat
  FROM public._event_meeting_take_seat(
    v_tenant, v_row.event_id, v_row.starts_at, v_row.ends_at, v_preferred_table, v_meeting_id
  ) s;

  IF v_has_tables AND v_seat.out_table_id IS NULL THEN
    RAISE EXCEPTION 'no_free_table: every table is taken in this slot, pick another time';
  END IF;

  UPDATE public.event_meetings
  SET status = 'accepted',
      table_id = v_seat.out_table_id,
      table_seat = v_seat.out_table_seat,
      responded_at = now(),
      responded_by = v_uid
  WHERE id = v_meeting_id AND tenant_id = v_tenant;

  PERFORM public.emit_domain_event(
    v_tenant,
    'event_meeting',
    v_meeting_id::text,
    'event_meeting.accepted.v1',
    jsonb_build_object(
      'event_id', v_row.event_id,
      'meeting_id', v_meeting_id,
      'starts_at', v_row.starts_at,
      'table_id', v_seat.out_table_id,
      'table_seat', v_seat.out_table_seat
    ),
    v_uid
  );

  RETURN jsonb_build_object(
    'meeting_id', v_meeting_id,
    'status', 'accepted',
    'starts_at', v_row.starts_at,
    'ends_at', v_row.ends_at,
    'table_id', v_seat.out_table_id,
    'table_seat', v_seat.out_table_seat
  );
EXCEPTION
  WHEN exclusion_violation THEN
    DECLARE
      v_constraint text;
    BEGIN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint = 'event_meeting_attendees_no_overlap' THEN
        RAISE EXCEPTION 'participant_busy: one of you already has a meeting in this slot';
      END IF;
      RAISE EXCEPTION 'table_busy: the seat at this table was taken a moment ago, pick another time';
    END;
END;
$function$;

REVOKE ALL ON FUNCTION public.event_meeting_respond(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_meeting_respond(jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Założenie blokady zamyka otwarte zaproszenia
-- ---------------------------------------------------------------------------
-- Zaproszenia, które już wygasły, zostają bez zmian: nikt nie może ich przyjąć, a przepisanie
-- ich na „odwołane” fałszowałoby historię. Zdarzenie domenowe ma ten sam kształt, co ręczne
-- odwołanie (`event_meeting_cancel`), i nie mówi o blokadzie: czytają je zespół najemcy i jego
-- webhooki.
CREATE OR REPLACE FUNCTION public.tg_user_blocks_close_event_invitations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row record;
BEGIN
  FOR v_row IN
    UPDATE public.event_meetings m
    SET status = 'cancelled',
        cancelled_at = now(),
        cancelled_by = NEW.blocker_id,
        cancelled_side = CASE WHEN pr.user_id = NEW.blocker_id THEN 'requester' ELSE 'invitee' END
    FROM public.event_registrations rr
    JOIN public.event_people pr
      ON pr.id = rr.person_id AND pr.tenant_id = rr.tenant_id
    CROSS JOIN public.event_registrations ri
    JOIN public.event_people pi
      ON pi.id = ri.person_id AND pi.tenant_id = ri.tenant_id
    WHERE m.status = 'invited'
      AND m.expires_at > now()
      AND rr.id = m.requester_registration_id AND rr.tenant_id = m.tenant_id
      AND ri.id = m.invitee_registration_id AND ri.tenant_id = m.tenant_id
      AND (
        (pr.user_id = NEW.blocker_id AND pi.user_id = NEW.blocked_id)
        OR (pr.user_id = NEW.blocked_id AND pi.user_id = NEW.blocker_id)
      )
    RETURNING m.id, m.tenant_id, m.event_id, m.starts_at, m.cancelled_side
  LOOP
    PERFORM public.emit_domain_event(
      v_row.tenant_id,
      'event_meeting',
      v_row.id::text,
      'event_meeting.cancelled.v1',
      jsonb_build_object(
        'event_id', v_row.event_id,
        'meeting_id', v_row.id,
        'by', v_row.cancelled_side,
        'starts_at', v_row.starts_at
      ),
      NEW.blocker_id
    );
  END LOOP;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.tg_user_blocks_close_event_invitations()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tg_user_blocks_close_event_invitations() TO service_role;

-- `CREATE TRIGGER` bierze SHARE ROW EXCLUSIVE, a `DROP TRIGGER` przy ponownym uruchomieniu -
-- ACCESS EXCLUSIVE. Bez limitu migracja czekałaby za dowolnie długą transakcją, a za nią każda
-- nowa blokada (RUNBOOK_MIGRACJE_LOVABLE, par. 6.2).
SET lock_timeout = '5s';
DROP TRIGGER IF EXISTS user_blocks_close_event_invitations_trg ON public.user_blocks;
CREATE TRIGGER user_blocks_close_event_invitations_trg
  AFTER INSERT ON public.user_blocks
  FOR EACH ROW EXECUTE FUNCTION public.tg_user_blocks_close_event_invitations();
RESET lock_timeout;
