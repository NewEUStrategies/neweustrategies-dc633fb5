-- ============================================================================
-- Kluby: sygnaly posrednie przy nazwisku i przekroj klubu (cz. 2 z 2)
--
-- Czesc 1 (20261221120000) chowa nazwisko przy wpisie. Ta czesc zamyka drogi
-- okrezne: znacznik "juz tu jest", dorobek i data ostatniego wpisu eksperta,
-- kropka obecnosci oraz ranking autorow liczyly takze wpisy z aliasem, a
-- przekroj klubu oddawal nazwe i ruch dzialu, ktorego czytelnik nie widzi.
-- Osobny plik, bo lustro drizzle ma limit 46080 B na migracje.
--
-- Bez zmian schematu tabel i sygnatur. Idempotentna.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Przekroj klubu: ranking tylko z wpisow podpisanych, dzialy wedlug prawa czytania
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.club_workspace_stats(
  p_club_id uuid,
  p_days    integer DEFAULT 30
)
RETURNS TABLE (
  threads_total       integer,
  threads_window      integer,
  replies_total       integer,
  replies_window      integer,
  active_participants integer,
  unanswered          integer,
  median_first_reply_hours numeric,
  documents_count     integer,
  upcoming_events     integer,
  open_milestones     integer,
  kind_breakdown      jsonb,
  group_breakdown     jsonb,
  top_contributors    jsonb
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH caps AS (
    SELECT * FROM public.club_capabilities(p_club_id, NULL, auth.uid())
  ),
  -- Dzial z wlasna widocznoscia liczy sie wylacznie temu, kto go czyta.
  -- Inaczej przekroj oddawal gosciowi nazwe i ruch dzialu zamknietego.
  gcap AS MATERIALIZED (
    SELECT g.id AS gid, g.attribution_mode, cc.can_read
      FROM public.club_groups g
      CROSS JOIN LATERAL public.club_capabilities(p_club_id, g.id, auth.uid()) cc
     WHERE g.club_id = p_club_id
  ),
  win AS (
    SELECT (now() - GREATEST(1, LEAST(COALESCE(p_days, 30), 365)) * interval '1 day') AS since
  ),
  th AS (
    SELECT t.*
      FROM public.club_threads t
      JOIN gcap gc ON gc.gid = t.group_id AND gc.can_read
      CROSS JOIN caps
     WHERE t.club_id = p_club_id AND caps.can_read
       AND t.status IN ('open', 'resolved', 'dormant', 'locked')
  ),
  rp AS (
    SELECT r.*,
           -- Tryb NAJBLIZSZY wpisowi: watek, dzial, klub - jak w club_replies_list.
           COALESCE(t.attribution_mode, gc.attribution_mode, c.attribution_mode) AS attribution
      FROM public.club_replies r
      JOIN public.club_threads t ON t.id = r.thread_id
      JOIN gcap gc ON gc.gid = t.group_id AND gc.can_read
      JOIN public.clubs c ON c.id = t.club_id
      CROSS JOIN caps
     WHERE r.club_id = p_club_id AND caps.can_read
       AND r.status = 'visible'
  ),
  -- Mediana czasu do PIERWSZEJ odpowiedzi. Srednia klamalaby na jednym watku
  -- odkopanym po roku - dlatego percentyl, nie avg.
  first_reply AS (
    SELECT t.id,
           (SELECT min(r.created_at) FROM rp r WHERE r.thread_id = t.id) AS first_at,
           t.created_at
      FROM th t
  )
  SELECT
    (SELECT count(*)::int FROM th),
    (SELECT count(*)::int FROM th, win WHERE th.created_at >= win.since),
    (SELECT count(*)::int FROM rp),
    (SELECT count(*)::int FROM rp, win WHERE rp.created_at >= win.since),
    (SELECT count(DISTINCT author_id)::int FROM rp, win WHERE rp.created_at >= win.since),
    (SELECT count(*)::int FROM th WHERE th.reply_count = 0),
    (SELECT round(
              percentile_cont(0.5) WITHIN GROUP (
                ORDER BY EXTRACT(epoch FROM (f.first_at - f.created_at)) / 3600.0
              )::numeric, 1)
       FROM first_reply f WHERE f.first_at IS NOT NULL),
    (SELECT count(*)::int FROM public.club_documents d CROSS JOIN caps
      WHERE d.club_id = p_club_id AND caps.can_read
        AND (d.visibility = 'club' OR caps.can_moderate)
        AND (d.status = 'published' OR caps.can_moderate)),
    (SELECT count(*)::int FROM public.club_events e CROSS JOIN caps
      WHERE e.club_id = p_club_id AND caps.can_read
        AND e.status = 'scheduled' AND e.starts_at >= now()),
    (SELECT count(*)::int FROM public.club_milestones m CROSS JOIN caps
      WHERE m.club_id = p_club_id AND caps.can_read
        AND m.state IN ('planned', 'active', 'blocked')),
    -- Przekroje ida jako jsonb, bo maja ZMIENNA liczbe wierszy, a kolumna
    -- na kazdy rodzaj watku rozjechalaby sie przy pierwszym nowym rodzaju.
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('key', k.kind, 'count', k.n) ORDER BY k.n DESC)
        FROM (SELECT th.kind, count(*)::int AS n FROM th GROUP BY th.kind) k
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', g.id, 'name_pl', g.name_pl, 'name_en', g.name_en, 'count', gg.n
             ) ORDER BY gg.n DESC)
        FROM (SELECT th.group_id, count(*)::int AS n FROM th GROUP BY th.group_id) gg
        JOIN public.club_groups g ON g.id = gg.group_id
    ), '[]'::jsonb),
    -- Ranking WYLACZNIE dla klubu atrybuowanego. W trybie Chatham House
    -- "kto najwiecej pisze" jest dokladnie ta informacja, ktorej ten tryb
    -- obiecuje nie ujawniac - a lista dziesieciu nazwisk deanonimizuje
    -- rozmowe skuteczniej niz podpis pod pojedynczym wpisem.
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'name', x.name, 'slug', x.slug, 'avatar_url', x.avatar_url, 'count', x.n
             ) ORDER BY x.n DESC)
        FROM (
          SELECT COALESCE(NULLIF(btrim(p.display_name), ''), 'User') AS name,
                 p.slug, CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END AS avatar_url,
                 count(*)::int AS n
            FROM rp
            JOIN win ON true
            JOIN public.clubs c ON c.id = p_club_id
            JOIN public.profiles p ON p.id = rp.author_id
           WHERE rp.created_at >= win.since
             AND rp.is_anonymous IS FALSE
             AND c.attribution_mode = 'attributed'
             -- Dzial albo watek poufny w klubie atrybuowanym: autor nie wchodzi
             -- do rankingu, bo ranking powiedzialby, ze tam pisal.
             AND rp.attribution = 'attributed'
           GROUP BY p.display_name, p.slug, p.avatar_url, p.hide_avatar
           ORDER BY n DESC
           LIMIT 8
        ) x
    ), '[]'::jsonb)
  WHERE EXISTS (SELECT 1 FROM caps WHERE caps.can_read)
$$;

REVOKE ALL ON FUNCTION public.club_workspace_stats(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_workspace_stats(uuid, integer) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Eksperci i sklad: sygnaly tylko z wpisow podpisanych
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.club_thread_experts(p_thread_id uuid, p_limit integer DEFAULT 6)
RETURNS TABLE (
  user_id uuid, display_name text, avatar_url text, profile_slug text,
  headline text, club_role text, topics text[],
  in_thread boolean, pinged_by_me boolean, topic text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH th AS (
    SELECT t.id, t.club_id, t.group_id, t.author_id, t.is_anonymous,
           COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) AS attribution,
           COALESCE(NULLIF(btrim(COALESCE(t.topic, '')), ''),
                    NULLIF(btrim(COALESCE(c.policy_area, '')), '')) AS topic
      FROM public.club_threads t
      JOIN public.clubs c ON c.id = t.club_id
      JOIN public.club_groups g ON g.id = t.group_id
     WHERE t.id = p_thread_id
  ),
  cap AS (
    SELECT c.* FROM th CROSS JOIN LATERAL public.club_capabilities(th.club_id, th.group_id, auth.uid()) c
  ),
  -- Obecnosc w watku liczy sie WYLACZNIE z wkladu podpisanego. Znacznik
  -- "juz tu jest" przy nazwisku mowilby inaczej, ze ta osoba stoi za ktoryms
  -- z aliasow widocznych w tym samym watku.
  spoke AS (
    SELECT DISTINCT r.author_id
      FROM th
      JOIN public.club_replies r ON r.thread_id = th.id
     WHERE th.attribution IS DISTINCT FROM 'chatham'
       AND NOT r.is_anonymous
       AND r.author_id IS NOT NULL
       AND r.status = 'visible'
    UNION
    SELECT th.author_id FROM th
     WHERE th.author_id IS NOT NULL
       AND th.attribution IS DISTINCT FROM 'chatham'
       AND NOT th.is_anonymous
  ),
  candidates AS (
    SELECT
      m.user_id,
      public.club_effective_member_role(m.role, m.role_expires_at) AS club_role,
      array_agg(DISTINCT e.topic ORDER BY e.topic) AS topics,
      bool_or(e.topic = th.topic) AS matches
      FROM th
      CROSS JOIN cap
      JOIN public.club_member_expertise e ON e.club_id = th.club_id
      JOIN public.club_members m
        ON m.club_id = th.club_id AND m.user_id = e.user_id AND m.status = 'active'
     WHERE th.topic IS NOT NULL
       AND cap.can_read
       AND cap.can_see_members
     GROUP BY m.user_id, m.role, m.role_expires_at, th.topic
  )
  SELECT
    c.user_id,
    COALESCE(NULLIF(btrim(p.display_name), ''),
             NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'User'),
    CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END,
    p.slug,
    NULLIF(btrim(concat_ws(' - ', NULLIF(btrim(p.job_title), ''),
                                  NULLIF(btrim(p.current_company), ''))), ''),
    c.club_role,
    c.topics,
    (s.author_id IS NOT NULL),
    (g.user_id IS NOT NULL),
    th.topic
  FROM candidates c
  CROSS JOIN th
  JOIN public.profiles p ON p.id = c.user_id
  LEFT JOIN spoke s ON s.author_id = c.user_id
  LEFT JOIN public.club_expert_pings g
    ON g.thread_id = p_thread_id AND g.user_id = c.user_id AND g.requested_by = auth.uid()
  WHERE c.matches
    AND c.user_id <> COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
    -- Ta sama regula widocznosci profilu, co w `club_members_list`, sygnale
    -- skladu i liscie obecnosci. Bez niej czlonek, ktory zadeklarowal obszar,
    -- a pozniej wylaczyl widocznosc w katalogu, byl NIEWIDOCZNY na trzech
    -- ekranach i WYPISANY Z NAZWISKA na czwartym - wystarczylo otworzyc watek
    -- z pasujacym obszarem. Deklaracja kompetencji nie jest zgoda na bycie
    -- wymienionym z nazwiska.
    AND p.discoverable
  -- Nieobecni w watku pierwsi, potem szerzej zadeklarowani, na koncu alfabet.
  ORDER BY (s.author_id IS NOT NULL) ASC,
           cardinality(c.topics) DESC,
           lower(COALESCE(p.display_name, '')) ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 6), 1), 20)
$$;

REVOKE ALL ON FUNCTION public.club_thread_experts(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_thread_experts(uuid, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_experts_list(
  p_club_id uuid,
  p_topic   text    DEFAULT NULL,
  p_search  text    DEFAULT NULL,
  p_limit   integer DEFAULT 24,
  p_offset  integer DEFAULT 0
)
RETURNS TABLE (
  user_id uuid, display_name text, avatar_url text, profile_slug text,
  headline text, club_role text, topics text[],
  joined_at timestamptz, last_active_at timestamptz,
  thread_count integer, reply_count integer, total_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH cap AS (
    SELECT * FROM public.club_capabilities(p_club_id, NULL, auth.uid())
  ),
  declared AS (
    SELECT
      m.user_id,
      m.joined_at,
      public.club_effective_member_role(m.role, m.role_expires_at) AS club_role,
      array_agg(DISTINCT e.topic ORDER BY e.topic) AS topics
      FROM public.club_member_expertise e
      CROSS JOIN cap
      JOIN public.club_members m
        ON m.club_id = e.club_id AND m.user_id = e.user_id AND m.status = 'active'
      JOIN public.profiles p ON p.id = m.user_id
     WHERE e.club_id = p_club_id
       AND cap.can_read
       AND cap.can_see_members
       AND (p.discoverable OR m.user_id = auth.uid())
       -- Zawezenie po obszarze musi patrzec na CALY zbior deklaracji tej
       -- osoby, a nie na wiersz po agregacji - stad EXISTS, nie filtr na `e`.
       AND (p_topic IS NULL OR EXISTS (
         SELECT 1 FROM public.club_member_expertise e2
          WHERE e2.club_id = p_club_id AND e2.user_id = m.user_id AND e2.topic = p_topic
       ))
       AND (
         NULLIF(btrim(COALESCE(p_search, '')), '') IS NULL
         OR COALESCE(p.display_name, '') ILIKE '%' || btrim(p_search) || '%'
         OR COALESCE(p.job_title, '') ILIKE '%' || btrim(p_search) || '%'
         OR COALESCE(p.current_company, '') ILIKE '%' || btrim(p_search) || '%'
       )
     GROUP BY m.user_id, m.joined_at, m.role, m.role_expires_at
  ),
  -- Dorobek liczy sie WYLACZNIE z wpisow podpisanych. Liczba i data ostatniego
  -- wpisu przy nazwisku wskazywaly inaczej, ktory wpis z aliasem jest czyj:
  -- `last_active_at` rownalo sie co do mikrosekundy `created_at` odpowiedzi.
  signed AS (
    SELECT th.author_id AS uid, true AS is_thread, th.created_at
      FROM public.club_threads th
      JOIN public.club_groups g ON g.id = th.group_id
      JOIN public.clubs c ON c.id = th.club_id
     WHERE th.club_id = p_club_id
       AND th.author_id IN (SELECT d.user_id FROM declared d)
       AND NOT th.is_anonymous
       AND COALESCE(th.attribution_mode, g.attribution_mode, c.attribution_mode)
             IS DISTINCT FROM 'chatham'
    UNION ALL
    SELECT rp.author_id, false, rp.created_at
      FROM public.club_replies rp
      JOIN public.club_threads th ON th.id = rp.thread_id
      JOIN public.club_groups g ON g.id = th.group_id
      JOIN public.clubs c ON c.id = th.club_id
     WHERE rp.club_id = p_club_id
       AND rp.author_id IN (SELECT d.user_id FROM declared d)
       AND rp.status = 'visible'
       AND NOT rp.is_anonymous
       AND COALESCE(th.attribution_mode, g.attribution_mode, c.attribution_mode)
             IS DISTINCT FROM 'chatham'
  ),
  work AS (
    SELECT
      d.user_id,
      (count(*) FILTER (WHERE s.is_thread))::int AS thread_count,
      (count(*) FILTER (WHERE NOT s.is_thread))::int AS reply_count,
      max(s.created_at) AS last_active_at
    FROM declared d
    LEFT JOIN signed s ON s.uid = d.user_id
    GROUP BY d.user_id
  )
  SELECT
    d.user_id,
    COALESCE(NULLIF(btrim(p.display_name), ''),
             NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'User'),
    CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END,
    p.slug,
    NULLIF(btrim(concat_ws(' - ', NULLIF(btrim(p.job_title), ''),
                                  NULLIF(btrim(p.current_company), ''))), ''),
    d.club_role, d.topics, d.joined_at,
    w.last_active_at, w.thread_count, w.reply_count,
    count(*) OVER ()
  FROM declared d
  JOIN work w ON w.user_id = d.user_id
  JOIN public.profiles p ON p.id = d.user_id
  -- Dorobek przed deklaracja: kto realnie pisal w tym klubie, stoi wyzej niz
  -- kto tylko zaznaczyl obszary.
  ORDER BY (w.thread_count + w.reply_count) DESC,
           cardinality(d.topics) DESC,
           lower(COALESCE(p.display_name, '')) ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 24), 1), 100)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$$;

REVOKE ALL ON FUNCTION public.club_experts_list(uuid, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_experts_list(uuid, text, text, integer, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_roster_signal(p_club_id uuid, p_limit integer DEFAULT 24)
RETURNS TABLE (
  members_total integer,
  new_7d integer,
  active_24h integer,
  active_7d integer,
  faces jsonb
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH cap AS (
    SELECT * FROM public.club_capabilities(p_club_id, NULL, auth.uid())
  ),
  -- Jedno okno, 7 dni: tyle, ile potrzebuja liczniki i kropka obecnosci.
  -- Okno 14-dniowe zywilo iskre, ktorej juz nie ma.
  -- `named` = wpis stoi w klubie pod nazwiskiem. Liczniki (same liczby) biora
  -- caly ruch, a kropka przy twarzy i kolejnosc twarzy - tylko wpisy podpisane.
  -- Inaczej swiezy wpis z aliasem zapalal kropke przy nazwisku autora.
  acts AS (
    SELECT t.author_id, t.created_at,
           (NOT t.is_anonymous
            AND COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode)
                  IS DISTINCT FROM 'chatham') AS named
      FROM public.club_threads t
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE t.club_id = p_club_id AND t.author_id IS NOT NULL
       AND t.created_at > now() - interval '7 days'
    UNION ALL
    SELECT r.author_id, r.created_at,
           (NOT r.is_anonymous
            AND COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode)
                  IS DISTINCT FROM 'chatham')
      FROM public.club_replies r
      JOIN public.club_threads t ON t.id = r.thread_id
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE r.club_id = p_club_id AND r.author_id IS NOT NULL AND r.status = 'visible'
       AND r.created_at > now() - interval '7 days'
    UNION ALL
    SELECT po.author_id, po.created_at, true
      FROM public.club_posts po
     WHERE po.club_id = p_club_id AND po.author_id IS NOT NULL AND po.status = 'published'
       AND po.created_at > now() - interval '7 days'
  ),
  last_seen AS (
    SELECT author_id, max(created_at) AS last_at,
           max(created_at) FILTER (WHERE named) AS last_named_at
      FROM acts
     GROUP BY author_id
  ),
  roster AS (
    SELECT m.user_id, m.joined_at,
           public.club_effective_member_role(m.role, m.role_expires_at) AS club_role,
           l.last_at, l.last_named_at
      FROM public.club_members m
      CROSS JOIN cap
      LEFT JOIN last_seen l ON l.author_id = m.user_id
     WHERE m.club_id = p_club_id
       AND m.status = 'active'
       AND cap.can_read
  ),
  counts AS (
    SELECT
      count(*)::int AS members_total,
      count(*) FILTER (WHERE joined_at > now() - interval '7 days')::int AS new_7d,
      count(*) FILTER (WHERE last_at > now() - interval '24 hours')::int AS active_24h,
      count(*) FILTER (WHERE last_at IS NOT NULL)::int AS active_7d
    FROM roster
  ),
  visible AS (
    -- Pozycja jedzie JAWNA kolumna, bo `ORDER BY` w podzapytaniu nie jest
    -- obietnica dla agregatu ponizej - jest tylko wyborem wierszy do limitu.
    SELECT r.*,
           row_number() OVER (
             ORDER BY (r.last_named_at IS NOT NULL) DESC, r.last_named_at DESC NULLS LAST,
                      r.joined_at DESC, r.user_id
           ) AS pos
      FROM roster r
      CROSS JOIN cap
      JOIN public.profiles p ON p.id = r.user_id
     WHERE cap.can_see_members
       AND (p.discoverable OR r.user_id = auth.uid())
     ORDER BY pos
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 24), 1), 60)
  )
  SELECT
    counts.members_total, counts.new_7d, counts.active_24h, counts.active_7d,
    COALESCE(
      (SELECT jsonb_agg(
                jsonb_build_object(
                  'user_id',    v.user_id,
                  'name',       COALESCE(NULLIF(btrim(p.display_name), ''),
                                         NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
                                         'User'),
                  'avatar_url', CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END,
                  'slug',       p.slug,
                  -- Ta sama sklejka stanowiska, co w tablicy ogloszen
                  -- i w katalogu ekspertow: "Dyrektor - MSZ". Trzeci wariant
                  -- tego samego napisu rozjechalby sie przy pierwszej zmianie.
                  'headline',   NULLIF(btrim(concat_ws(' - ', NULLIF(btrim(p.job_title), ''),
                                                              NULLIF(btrim(p.current_company), ''))), ''),
                  'role',       v.club_role,
                  'joined_at',  v.joined_at,
                  'is_new',     v.joined_at > now() - interval '7 days',
                  'is_active',  COALESCE(v.last_named_at > now() - interval '24 hours', false),
                  'topics',     COALESCE(
                                  (SELECT array_agg(e.topic ORDER BY e.topic)
                                     FROM public.club_member_expertise e
                                    WHERE e.club_id = p_club_id AND e.user_id = v.user_id),
                                  ARRAY[]::text[])
                ) ORDER BY v.pos)
         FROM visible v
         JOIN public.profiles p ON p.id = v.user_id),
      '[]'::jsonb)
  FROM counts
$$;

REVOKE ALL ON FUNCTION public.club_roster_signal(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_roster_signal(uuid, integer) TO authenticated, service_role;
