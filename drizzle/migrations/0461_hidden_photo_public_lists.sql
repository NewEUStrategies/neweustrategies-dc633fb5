-- migrations-mirror: supabase/migrations/20261223230700_hidden_photo_public_lists.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

--
-- Ukryte zdjęcie profilowe na publicznych listach osób.
--
-- DLACZEGO: ustawienie obiecuje, że zdjęcia nie ma na publicznych profilach,
-- a pięć list oddawało je każdemu, także niezalogowanym. Tu: prelegenci serwisu,
-- zespół programu i terminy spotkań; listy wydarzenia poprawia 20261223230800,
-- a listy osób dla zalogowanych 20261223230500. Zdjęcia dodane osobno jako
-- publiczne (karta eksperta, karta prelegenta) zostają.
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
