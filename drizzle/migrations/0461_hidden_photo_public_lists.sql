-- migrations-mirror: supabase/migrations/20261223230700_hidden_photo_public_lists.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- pg-harness: exclude
-- (harness klubów nie ma prelegentów, programów ani spotkań; zachowanie
-- sprawdza pgTAP: hidden_photo_public_lists_test.sql)
--
-- Ukryte zdjęcie profilowe na publicznych listach osób.
--
-- DLACZEGO: ustawienie obiecuje, że zdjęcia nie ma na publicznych profilach,
-- a pięć list oddawało je każdemu, także niezalogowanym: prelegenci serwisu
-- i wydarzenia, agenda, zespół programu oraz terminy spotkań. Listy osób dla
-- zalogowanych poprawia 20261223230500. Zdjęcia dodane osobno jako publiczne
-- (karta eksperta, karta prelegenta) zostają.
--
-- Treść funkcji bez zmian poza zdjęciem. IDEMPOTENTNA, bez blokad tabel.

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.get_public_speakers(p_event_id uuid DEFAULT NULL::uuid, p_user_ids uuid[] DEFAULT NULL::uuid[], p_limit integer DEFAULT 100)
 RETURNS TABLE(user_id uuid, slug text, display_name text, avatar_url text, job_title text, company text, headline_pl text, headline_en text, bio_pl text, bio_en text, topics_pl text[], topics_en text[], languages text[], talks_count integer, rating numeric, reviews_count integer, is_expert boolean, has_speaker_profile boolean, sort_order integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH tenant AS (
    SELECT public.public_tenant_id() AS id
  ),
  base AS (
    -- Tryb wydarzenia: relacja event_speakers (kolejnosc = sort_order).
    SELECT es.user_id, es.sort_order
      FROM public.event_speakers es
      JOIN public.events e ON e.id = es.event_id
      JOIN tenant t ON t.id = e.tenant_id
     WHERE p_event_id IS NOT NULL
       AND es.event_id = p_event_id
       AND e.status = 'published'
    UNION ALL
    -- Tryb wskazanych profili (agenda): rozwiazujemy KAZDY profil tenanta,
    -- nie tylko te z nakladka speaker_profiles - nakladke doklada LEFT JOIN.
    SELECT ids.uid AS user_id, 0 AS sort_order
      FROM unnest(COALESCE(p_user_ids, ARRAY[]::uuid[])) AS ids(uid)
     WHERE p_event_id IS NULL
       AND p_user_ids IS NOT NULL
    UNION ALL
    -- Tryb katalogu: publiczne nakladki prelegentow tenanta.
    SELECT sp.user_id, 0 AS sort_order
      FROM public.speaker_profiles sp
      JOIN tenant t ON t.id = sp.tenant_id
     WHERE p_event_id IS NULL
       AND p_user_ids IS NULL
       AND sp.is_public
  )
  SELECT
    p.id AS user_id,
    p.slug,
    p.display_name,
    COALESCE(ap.avatar_url, CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END) AS avatar_url,
    ap.job_title,
    ap.company,
    sp.headline_pl,
    sp.headline_en,
    sp.bio_pl,
    sp.bio_en,
    COALESCE(sp.topics_pl, '{}') AS topics_pl,
    COALESCE(sp.topics_en, '{}') AS topics_en,
    COALESCE(sp.languages, '{}') AS languages,
    COALESCE(sp.talks_count, 0) AS talks_count,
    COALESCE(sp.rating, 0) AS rating,
    COALESCE(sp.reviews_count, 0) AS reviews_count,
    EXISTS (
      SELECT 1 FROM public.profile_badges pb
       WHERE pb.user_id = p.id
         AND pb.badge = 'expert'
         AND pb.tenant_id = (SELECT id FROM tenant)
    ) AS is_expert,
    (sp.id IS NOT NULL) AS has_speaker_profile,
    b.sort_order
  FROM base b
  JOIN public.profiles p
    ON p.id = b.user_id
   AND p.tenant_id = (SELECT id FROM tenant)
  LEFT JOIN public.speaker_profiles sp
    ON sp.user_id = b.user_id
   AND sp.tenant_id = (SELECT id FROM tenant)
   AND sp.is_public
  LEFT JOIN public.author_profiles ap
    ON ap.user_id = b.user_id
   AND ap.tenant_id = (SELECT id FROM tenant)
   AND ap.is_public
  WHERE (p_user_ids IS NULL OR b.user_id = ANY (p_user_ids))
  ORDER BY b.sort_order, lower(COALESCE(p.display_name, ''))
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 200);
$function$;

CREATE OR REPLACE FUNCTION public.event_speakers_public(p_payload jsonb)
 RETURNS TABLE(speaker_profile_id uuid, user_id uuid, person_id uuid, slug text, display_name text, avatar_url text, job_title text, company text, headline_pl text, headline_en text, bio_pl text, bio_en text, topics_pl text[], topics_en text[], languages text[], talks_count integer, rating numeric, reviews_count integer, is_expert boolean, has_speaker_profile boolean, sort_order integer, card_photo_url text, card_cta_label_pl text, card_cta_label_en text, card_cta_url text, card_cta_color text, tracks jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant   uuid := public.public_tenant_id();
  v_event_id uuid := NULLIF(p_payload->>'event_id', '')::uuid;
  v_slug     text := NULLIF(btrim(p_payload->>'slug'), '');
  v_limit    integer := LEAST(GREATEST(COALESCE((p_payload->>'limit')::integer, 100), 1), 200);
BEGIN
  IF v_tenant IS NULL THEN
    RETURN;
  END IF;

  SELECT e.id INTO v_event_id
    FROM public.events e
   WHERE e.tenant_id = v_tenant
     AND e.status = 'published'
     AND (
       (v_event_id IS NOT NULL AND e.id = v_event_id)
       OR (v_event_id IS NULL AND v_slug IS NOT NULL AND e.slug = v_slug)
     );

  IF v_event_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH base AS (
    SELECT
      sp.id AS speaker_profile_id,
      sp.user_id,
      sp.person_id,
      en.sort_order
    FROM public.event_speaker_entries en
    JOIN public.speaker_profiles sp
      ON sp.id = en.speaker_profile_id AND sp.tenant_id = en.tenant_id
    WHERE en.tenant_id = v_tenant
      AND en.event_id = v_event_id
    UNION ALL
    SELECT
      sp.id AS speaker_profile_id,
      es.user_id,
      NULL::uuid AS person_id,
      es.sort_order
    FROM public.event_speakers es
    LEFT JOIN public.speaker_profiles sp
      ON sp.user_id = es.user_id AND sp.tenant_id = v_tenant
    WHERE es.event_id = v_event_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.event_speaker_entries en2
        JOIN public.speaker_profiles sp2
          ON sp2.id = en2.speaker_profile_id AND sp2.tenant_id = en2.tenant_id
        WHERE en2.tenant_id = v_tenant
          AND en2.event_id = v_event_id
          AND sp2.user_id = es.user_id
      )
  )
  SELECT
    b.speaker_profile_id,
    b.user_id,
    b.person_id,
    p.slug,
    COALESCE(
      p.display_name,
      NULLIF(btrim(COALESCE(pe.first_name, '') || ' ' || COALESCE(pe.last_name, '')), '')
    ) AS display_name,
    COALESCE(ap.avatar_url, CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END, pe.photo_url) AS avatar_url,
    COALESCE(ap.job_title, pe.job_title) AS job_title,
    COALESCE(ap.company, pe.company_text) AS company,
    sp.headline_pl,
    sp.headline_en,
    CASE WHEN sp.id IS NOT NULL THEN COALESCE(sp.bio_pl, pe.bio_pl) END AS bio_pl,
    CASE WHEN sp.id IS NOT NULL THEN COALESCE(sp.bio_en, pe.bio_en) END AS bio_en,
    COALESCE(sp.topics_pl, '{}') AS topics_pl,
    COALESCE(sp.topics_en, '{}') AS topics_en,
    COALESCE(sp.languages, '{}') AS languages,
    COALESCE(sp.talks_count, 0) AS talks_count,
    COALESCE(sp.rating, 0) AS rating,
    COALESCE(sp.reviews_count, 0) AS reviews_count,
    EXISTS (
      SELECT 1 FROM public.profile_badges pb
       WHERE pb.user_id = b.user_id
         AND pb.badge = 'expert'
         AND pb.tenant_id = v_tenant
    ) AS is_expert,
    (b.speaker_profile_id IS NOT NULL) AS has_speaker_profile,
    b.sort_order,
    sp.card_photo_url,
    sp.card_cta_label_pl,
    sp.card_cta_label_en,
    sp.card_cta_url,
    sp.card_cta_color,
    CASE
      WHEN sp.id IS NOT NULL
        THEN public._event_speaker_tracks(v_tenant, v_event_id, sp.id, true)
      ELSE '[]'::jsonb
    END AS tracks
  FROM base b
  LEFT JOIN public.profiles p
    ON p.id = b.user_id AND p.tenant_id = v_tenant
  LEFT JOIN public.event_people pe
    ON pe.id = b.person_id AND pe.tenant_id = v_tenant
  LEFT JOIN public.speaker_profiles sp
    ON sp.id = b.speaker_profile_id AND sp.tenant_id = v_tenant AND sp.is_public
  LEFT JOIN public.author_profiles ap
    ON ap.user_id = b.user_id AND ap.tenant_id = v_tenant AND ap.is_public
  WHERE p.id IS NOT NULL OR pe.id IS NOT NULL
  ORDER BY b.sort_order, lower(COALESCE(p.display_name, pe.last_name, ''))
  LIMIT v_limit;
END;
$function$;

CREATE OR REPLACE FUNCTION public.event_agenda(p_slug text)
 RETURNS TABLE(id uuid, event_id uuid, parent_session_id uuid, title_pl text, title_en text, description_pl text, description_en text, affiliation_pl text, affiliation_en text, starts_at timestamp with time zone, ends_at timestamp with time zone, timezone text, format text, status text, sort_order integer, chatham_house boolean, min_tier_rank integer, requires_signup boolean, capacity integer, registered_count integer, seats_left integer, track_id uuid, track_key text, track_name_pl text, track_name_en text, track_accent_color text, track_sponsor_id uuid, track_sponsor_name text, track_sponsor_logo_url text, track_sponsor_role text, room_id uuid, room_name text, room_floor text, session_sponsor_id uuid, session_sponsor_name text, session_sponsor_logo_url text, session_sponsor_role text, has_stream boolean, has_recording boolean, my_signup_status text, access_state text, speakers jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.public_tenant_id();
  v_uid uuid := auth.uid();
  v_rank integer := public.current_tier_rank();
  v_event_id uuid;
  v_timezone text;
BEGIN
  IF v_tenant IS NULL THEN RETURN; END IF;
  SELECT e.id, e.timezone INTO v_event_id, v_timezone
  FROM public.events e
  WHERE e.tenant_id = v_tenant AND e.slug = p_slug AND e.status = 'published';
  IF v_event_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  WITH mine AS (
    SELECT g.session_id, g.status
    FROM public.event_session_signups g
    WHERE v_uid IS NOT NULL AND g.tenant_id = v_tenant
      AND g.event_id = v_event_id AND g.user_id = v_uid
  )
  SELECT
    s.id, s.event_id, s.parent_session_id,
    s.title_pl, s.title_en, s.description_pl, s.description_en,
    s.affiliation_pl, s.affiliation_en,
    s.starts_at, s.ends_at, v_timezone,
    s.format, s.status, s.sort_order, s.chatham_house, s.min_tier_rank,
    s.requires_signup, s.capacity,
    CASE WHEN s.requires_signup THEN COALESCE(c.registered, 0) ELSE 0 END::integer,
    CASE WHEN s.capacity IS NULL THEN NULL
      ELSE GREATEST(s.capacity - COALESCE(c.registered, 0), 0) END::integer,
    s.track_id, t.key, t.name_pl, t.name_en, t.accent_color,
    ts.id, ts.snapshot_name, ts.snapshot_logo_url, ts.role,
    s.room_id, r.name, r.floor,
    ss.id, ss.snapshot_name, ss.snapshot_logo_url, ss.role,
    (s.stream_url IS NOT NULL), (s.recording_url IS NOT NULL), m.status,
    CASE
      WHEN s.status = 'cancelled' THEN 'cancelled'
      WHEN m.status = 'registered' THEN 'signed_up'
      WHEN m.status = 'waitlist' THEN 'waitlisted'
      WHEN s.min_tier_rank > 0 AND v_rank < s.min_tier_rank THEN 'tier_required'
      WHEN NOT s.requires_signup THEN 'open'
      WHEN s.capacity IS NOT NULL AND COALESCE(c.registered, 0) >= s.capacity THEN 'full'
      ELSE 'signup_required'
    END::text,
    COALESCE(sp.items, '[]'::jsonb)
  FROM public.event_sessions s
  LEFT JOIN mine m ON m.session_id = s.id AND m.status <> 'cancelled'
  LEFT JOIN public.event_tracks t ON t.id = s.track_id AND t.tenant_id = v_tenant
  LEFT JOIN public.event_rooms r ON r.id = s.room_id AND r.tenant_id = v_tenant
  LEFT JOIN public.event_sponsors ts ON ts.tenant_id = t.tenant_id AND ts.event_id = t.event_id AND ts.id = t.sponsor_id AND ts.is_published
  LEFT JOIN public.event_sponsors ss ON ss.tenant_id = s.tenant_id AND ss.event_id = s.event_id AND ss.id = s.sponsor_id AND ss.is_published
  LEFT JOIN LATERAL (
    SELECT count(*)::integer AS registered
    FROM public.event_session_signups g0
    WHERE g0.tenant_id = v_tenant AND g0.session_id = s.id AND g0.status = 'registered'
  ) c ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(
      jsonb_build_object(
        'user_id', COALESCE(pr.id, pe.id),
        'slug', pr.slug,
        'display_name', COALESCE(pr.display_name, NULLIF(btrim(concat_ws(' ', pe.first_name, pe.last_name)), '')),
        'avatar_url', COALESCE(CASE WHEN pr.hide_avatar THEN NULL ELSE pr.avatar_url END, pe.photo_url),
        'headline_pl', COALESCE(spf.headline_pl, pe.job_title),
        'headline_en', COALESCE(spf.headline_en, pe.job_title),
        'role', es.role,
        'sort_order', es.sort_order
      ) ORDER BY es.sort_order, COALESCE(pr.display_name, pe.last_name, pe.first_name)
    ) AS items
    FROM public.event_session_speakers es
    JOIN public.speaker_profiles spf
      ON spf.id = es.speaker_profile_id AND spf.tenant_id = v_tenant AND spf.is_public
    LEFT JOIN public.profiles pr
      ON pr.id = spf.user_id AND pr.tenant_id = v_tenant
    LEFT JOIN public.event_people pe
      ON pe.id = spf.person_id AND pe.tenant_id = v_tenant
    WHERE es.tenant_id = v_tenant AND es.session_id = s.id
      AND (pr.id IS NOT NULL OR pe.id IS NOT NULL)
  ) sp ON true
  WHERE s.tenant_id = v_tenant AND s.event_id = v_event_id
    AND s.status IN ('published', 'cancelled')
    AND (s.is_private = false OR m.status IS NOT NULL)
  ORDER BY s.starts_at, s.sort_order, s.title_pl;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_program_members(p_program_ids uuid[])
 RETURNS TABLE(program_id uuid, profile_id uuid, display_name text, avatar_url text, job_title text, profile_slug text, member_role_pl text, member_role_en text, is_lead boolean, sort_order integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT m.program_id,m.profile_id,COALESCE(NULLIF(btrim(pr.display_name),''),NULLIF(btrim(concat_ws(' ',pr.first_name,pr.last_name)),''),'NES'),CASE WHEN pr.hide_avatar THEN NULL ELSE pr.avatar_url END,pr.job_title,pr.slug,m.member_role_pl,m.member_role_en,m.is_lead,m.sort_order
 FROM public.research_program_members m JOIN public.programs p ON p.id=m.program_id JOIN public.profiles pr ON pr.id=m.profile_id
 WHERE m.program_id=ANY(p_program_ids) AND p.tenant_id=public.public_tenant_id() AND p.status='published'
 ORDER BY m.is_lead DESC,m.sort_order,m.created_at;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_meeting_slots(p_host_user_id uuid DEFAULT NULL::uuid, p_event_id uuid DEFAULT NULL::uuid, p_days integer DEFAULT 14, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, host_user_id uuid, host_name text, host_avatar_url text, host_slug text, event_id uuid, starts_at timestamp with time zone, ends_at timestamp with time zone, location text, is_booked boolean, booked_by_me boolean, is_mine boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    ms.id,
    ms.host_user_id,
    p.display_name AS host_name,
    CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END AS host_avatar_url,
    p.slug AS host_slug,
    ms.event_id,
    ms.starts_at,
    ms.ends_at,
    ms.location,
    EXISTS (
      SELECT 1 FROM public.meeting_bookings b
       WHERE b.slot_id = ms.id AND b.status = 'confirmed'
    ) AS is_booked,
    EXISTS (
      SELECT 1 FROM public.meeting_bookings b
       WHERE b.slot_id = ms.id
         AND b.status = 'confirmed'
         AND b.attendee_user_id = auth.uid()
    ) AS booked_by_me,
    (ms.host_user_id = auth.uid()) AS is_mine
  FROM public.meeting_slots ms
  JOIN public.profiles p
    ON p.id = ms.host_user_id
   AND p.tenant_id = (SELECT public.public_tenant_id())
  WHERE ms.tenant_id = (SELECT public.public_tenant_id())
    AND (ms.is_public OR ms.host_user_id = auth.uid())
    AND (p_host_user_id IS NULL OR ms.host_user_id = p_host_user_id)
    AND (p_event_id IS NULL OR ms.event_id = p_event_id)
    AND ms.starts_at >= now() - interval '1 hour'
    AND ms.starts_at < now()
      + make_interval(days => LEAST(GREATEST(COALESCE(p_days, 14), 1), 90))
  ORDER BY ms.starts_at
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
$function$;

RESET lock_timeout;
