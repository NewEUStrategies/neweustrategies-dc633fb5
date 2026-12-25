-- migrations-mirror: supabase/migrations/20261225102200_event_list_counts_registrations.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- supabase/migrations/20261225102200_event_list_counts_registrations.sql
--
-- LICZNIKI WYDARZEN Z OBU ZRODEL ZAPISU.
--
-- Lista wydarzen w panelu i przeglad zaangazowania liczyly zapisanych tylko z `event_rsvps`,
-- a prelegentow tylko z `event_speakers`. Modul wydarzen zapisuje jednak do `event_registrations`
-- i `event_speaker_entries`, wiec pelna sala wygladala na liscie jak „-" i „Wolne miejsca: 50".
--
-- ZASADY (jedno miejsce: `_event_attendance_counts`):
--   * zapisani = zgloszenia trzymajace miejsce (approved, attended, no_show - te same statusy co
--     `_event_seats_left` i statystyki na miejscu) plus RSVP „going" tych kont, ktore takiego
--     zgloszenia na to wydarzenie nie maja; osoba zapisana obiema drogami liczy sie raz,
--   * lista rezerwowa tak samo,
--   * wolne miejsca z `_event_page_seats_left` - tej samej liczby uzywa strona wydarzenia,
--   * prelegenci = rejestr plus starsze wpisy kont, ktorych w rejestrze nie ma (regula
--     `admin_event_speakers_list`).
-- Lista liczy to tylko dla wierszy strony, nie dla wszystkich wydarzen najemcy.
--
-- Sygnatury i dostep bez zmian. Tylko odczyt.

CREATE OR REPLACE FUNCTION public._event_attendance_counts(_tenant uuid, _event_id uuid)
 RETURNS TABLE(registered integer, waitlisted integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH reg AS (
    SELECT r.person_id, p.user_id, r.status IN ('approved', 'attended', 'no_show') AS seated
      FROM public.event_registrations r
      JOIN public.event_people p ON p.id = r.person_id AND p.tenant_id = r.tenant_id
     WHERE r.tenant_id = _tenant AND r.event_id = _event_id
       AND r.status IN ('approved', 'attended', 'no_show', 'waitlist')
  ),
  rsvp AS (
    SELECT s.status,
           EXISTS (SELECT 1 FROM reg WHERE reg.user_id = s.user_id AND reg.seated) AS seated_reg,
           EXISTS (SELECT 1 FROM reg WHERE reg.user_id = s.user_id) AS any_reg
      FROM public.event_rsvps s
     WHERE s.tenant_id = _tenant AND s.event_id = _event_id
       AND s.status IN ('going', 'waitlist')
  )
  SELECT
    ((SELECT count(DISTINCT person_id) FROM reg WHERE seated)
      + (SELECT count(*) FROM rsvp WHERE status = 'going' AND NOT seated_reg))::integer,
    ((SELECT count(DISTINCT w.person_id) FROM reg w WHERE NOT w.seated
         AND NOT EXISTS (SELECT 1 FROM reg s WHERE s.person_id = w.person_id AND s.seated))
      + (SELECT count(*) FROM rsvp WHERE status = 'waitlist' AND NOT any_reg))::integer;
$function$;
REVOKE ALL ON FUNCTION public._event_attendance_counts(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_attendance_counts(uuid, uuid) TO service_role;
COMMENT ON FUNCTION public._event_attendance_counts(uuid, uuid) IS
  'Zapisani i lista rezerwowa wydarzenia z obu zrodel (event_registrations i starsze event_rsvps), kazda osoba raz.';

CREATE OR REPLACE FUNCTION public.admin_events_list(p_status text DEFAULT NULL::text, p_type_id uuid DEFAULT NULL::uuid, p_format text DEFAULT NULL::text, p_q text DEFAULT NULL::text, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, slug text, title_pl text, title_en text, status text, starts_at timestamp with time zone, ends_at timestamp with time zone, timezone text, kind text, format text, registration_mode text, registration_flow text, guest_mode text, visibility text, min_tier_rank integer, chatham_house boolean, capacity integer, ticket_price_cents integer, ticket_currency text, cover_url text, location text, published_at timestamp with time zone, cancelled_at timestamp with time zone, event_type_id uuid, type_key text, type_name_pl text, type_name_en text, type_icon text, type_accent_color text, going_count integer, interested_count integer, waitlist_count integer, seats_left integer, speakers_count integer, has_stream boolean, has_recording boolean, total_count integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.assert_event_staff_tenant();
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 200);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_q text := NULLIF(btrim(COALESCE(p_q, '')), '');
BEGIN
  RETURN QUERY
  WITH page AS (
    SELECT e.*, count(*) OVER ()::integer AS matched
      FROM public.events e
     WHERE e.tenant_id = v_tenant
      AND (p_status IS NULL OR p_status = 'all' OR e.status = p_status)
      -- Filtr rodzaju obejmuje wydarzenia sprzed katalogu: trzymaja rodzaj
      -- w legacy `kind`, wiec bez drugiego czlonu znikalyby z wlasnego rodzaju.
      AND (
        p_type_id IS NULL
        OR e.event_type_id = p_type_id
        OR (e.event_type_id IS NULL AND e.kind = (
          SELECT t2.key FROM public.event_types t2
          WHERE t2.id = p_type_id AND t2.tenant_id = v_tenant
        ))
      )
      AND (p_format IS NULL OR p_format = 'all' OR e.format = p_format)
      AND (p_from IS NULL OR e.starts_at >= p_from)
      AND (p_to IS NULL OR e.starts_at <= p_to)
      AND (
        v_q IS NULL
        OR e.title_pl ILIKE '%' || v_q || '%'
        OR e.title_en ILIKE '%' || v_q || '%'
        OR e.slug ILIKE '%' || v_q || '%'
        OR e.location ILIKE '%' || v_q || '%'
      )
     ORDER BY e.starts_at DESC, e.id DESC
     LIMIT v_limit OFFSET v_offset
  )
  SELECT
    e.id, e.slug, e.title_pl, e.title_en, e.status,
    e.starts_at, e.ends_at, e.timezone, e.kind, e.format,
    e.registration_mode, e.registration_flow, e.guest_mode,
    e.visibility, e.min_tier_rank, e.chatham_house, e.capacity,
    e.ticket_price_cents, e.ticket_currency, e.cover_url, e.location,
    e.published_at, e.cancelled_at,
    e.event_type_id,
    et.key, et.name_pl, et.name_en, et.icon, et.accent_color,
    COALESCE(a.registered, 0)::integer,
    COALESCE(r.interested, 0)::integer,
    COALESCE(a.waitlisted, 0)::integer,
    -- Brak limitu miejsc to NULL, nie zero: "bez limitu" i "brak wolnych" to
    -- dwie rozne odpowiedzi, a zero na liscie czyta sie jako drugie z nich.
    public._event_page_seats_left(v_tenant, e.id),
    COALESCE(s.cnt, 0)::integer,
    (e.join_url IS NOT NULL),
    (e.recording_url IS NOT NULL),
    e.matched
  FROM page e
  LEFT JOIN public.event_types et
    ON et.id = e.event_type_id AND et.tenant_id = v_tenant
  LEFT JOIN LATERAL public._event_attendance_counts(v_tenant, e.id) a ON true
  LEFT JOIN LATERAL (
    SELECT count(*)::integer AS interested
    FROM public.event_rsvps rs
    WHERE rs.event_id = e.id AND rs.status = 'interested'
  ) r ON true
  LEFT JOIN LATERAL (
    SELECT (
      (SELECT count(*) FROM public.event_speaker_entries en
        WHERE en.tenant_id = v_tenant AND en.event_id = e.id)
      + (SELECT count(*) FROM public.event_speakers sp
          WHERE sp.event_id = e.id
            AND NOT EXISTS (
              SELECT 1 FROM public.event_speaker_entries en2
                JOIN public.speaker_profiles sp2
                  ON sp2.id = en2.speaker_profile_id AND sp2.tenant_id = v_tenant
               WHERE en2.tenant_id = v_tenant AND en2.event_id = e.id
                 AND sp2.user_id = sp.user_id))
    )::integer AS cnt
  ) s ON true
  ORDER BY e.starts_at DESC, e.id DESC;
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_events_list(text, uuid, text, text, timestamptz, timestamptz, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_events_list(text, uuid, text, text, timestamptz, timestamptz, integer, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_engagement_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
  v_active_7 integer;
  v_active_30 integer;
  v_result jsonb;
BEGIN
  IF v_user IS NULL OR v_tenant IS NULL
     OR NOT (public.has_role(v_user, 'admin'::app_role)
             OR public.has_role(v_user, 'editor'::app_role)) THEN
    RAISE EXCEPTION 'engagement: staff only';
  END IF;

  WITH activity AS (
    SELECT m.sender_id AS user_id, m.created_at
      FROM public.messages m WHERE m.tenant_id = v_tenant
       AND m.created_at > now() - interval '30 days'
    UNION ALL
    SELECT c.user_id, c.created_at
      FROM public.comments c WHERE c.tenant_id = v_tenant
       AND c.created_at > now() - interval '30 days'
    UNION ALL
    SELECT r.user_id, r.updated_at
      FROM public.event_rsvps r WHERE r.tenant_id = v_tenant
       AND r.updated_at > now() - interval '30 days'
    UNION ALL
    SELECT pv.user_id, pv.updated_at
      FROM public.poll_votes pv WHERE pv.tenant_id = v_tenant
       AND pv.updated_at > now() - interval '30 days'
    UNION ALL
    SELECT q.user_id, q.created_at
      FROM public.qa_questions q WHERE q.tenant_id = v_tenant
       AND q.created_at > now() - interval '30 days'
    UNION ALL
    SELECT f.user_id, f.created_at
      FROM public.eu_policy_follows f WHERE f.tenant_id = v_tenant
       AND f.created_at > now() - interval '30 days'
  )
  SELECT count(DISTINCT user_id) FILTER (WHERE created_at > now() - interval '7 days'),
         count(DISTINCT user_id)
    INTO v_active_7, v_active_30
    FROM activity;

  SELECT jsonb_build_object(
    'members_total', (
      SELECT count(*) FROM public.profiles p WHERE p.tenant_id = v_tenant
    ),
    'members_new_30d', (
      SELECT count(*) FROM public.profiles p
       WHERE p.tenant_id = v_tenant AND p.created_at > now() - interval '30 days'
    ),
    'active_7d', COALESCE(v_active_7, 0),
    'active_30d', COALESCE(v_active_30, 0),
    'subscriptions_active', (
      SELECT count(*)
        FROM public.user_subscriptions us
        JOIN public.access_plans ap ON ap.id = us.plan_id
       WHERE ap.tenant_id = v_tenant
         AND us.status = 'active'
         AND (us.current_period_end IS NULL OR us.current_period_end > now())
    ),
    'tier_distribution', (
      SELECT COALESCE(jsonb_object_agg(t.key, t.cnt), '{}'::jsonb)
        FROM (
          SELECT COALESCE(ap.tier_key, 'member') AS key, count(DISTINCT us.user_id) AS cnt
            FROM public.user_subscriptions us
            JOIN public.access_plans ap ON ap.id = us.plan_id
           WHERE ap.tenant_id = v_tenant
             AND us.status = 'active'
             AND (us.current_period_end IS NULL OR us.current_period_end > now())
           GROUP BY COALESCE(ap.tier_key, 'member')
        ) t
    ),
    'push_optin', (
      SELECT count(DISTINCT ps.user_id)
        FROM public.push_subscriptions ps
        JOIN public.profiles p ON p.id = ps.user_id
       WHERE p.tenant_id = v_tenant AND ps.failed_at IS NULL
    ),
    'digest_optin', (
      SELECT count(*)
        FROM public.notification_preferences np
        JOIN public.profiles p ON p.id = np.user_id
       WHERE p.tenant_id = v_tenant AND np.email_digest <> 'off'
    ),
    'events_upcoming', (
      SELECT count(*) FROM public.events e
       WHERE e.tenant_id = v_tenant AND e.status = 'published'
         AND e.starts_at > now()
    ),
    'rsvps_upcoming', (
      SELECT COALESCE(sum(a.registered), 0)
        FROM public.events e
        CROSS JOIN LATERAL public._event_attendance_counts(v_tenant, e.id) a
       WHERE e.tenant_id = v_tenant AND e.status = 'published'
         AND e.starts_at > now()
    ),
    'qa_open_questions', (
      SELECT count(*) FROM public.qa_questions q
       WHERE q.tenant_id = v_tenant AND q.status = 'pending'
    ),
    'poll_votes_30d', (
      SELECT count(*) FROM public.poll_votes pv
       WHERE pv.tenant_id = v_tenant
         AND pv.updated_at > now() - interval '30 days'
    ),
    'submissions_pending', (
      SELECT count(*) FROM public.contributor_submissions cs
       WHERE cs.tenant_id = v_tenant AND cs.status IN ('submitted', 'in_review')
    ),
    'tracker_follows', (
      SELECT count(*) FROM public.eu_policy_follows f
       WHERE f.tenant_id = v_tenant
    ),
    'top_upcoming_events', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'slug', e.slug,
               'title_pl', e.title_pl,
               'title_en', e.title_en,
               'starts_at', e.starts_at,
               'going', COALESCE(g.registered, 0)
             ) ORDER BY e.starts_at ASC), '[]'::jsonb)
        FROM (
          SELECT * FROM public.events e
           WHERE e.tenant_id = v_tenant AND e.status = 'published'
             AND e.starts_at > now()
           ORDER BY e.starts_at ASC
           LIMIT 5
        ) e
        LEFT JOIN LATERAL public._event_attendance_counts(v_tenant, e.id) g ON true
    )
  ) INTO v_result;

  RETURN v_result;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_engagement_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_engagement_overview() TO authenticated, service_role;
