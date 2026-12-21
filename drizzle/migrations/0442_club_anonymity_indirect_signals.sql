-- migrations-mirror: supabase/migrations/20261221120100_club_anonymity_indirect_signals.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- Kluby: sygnaly posrednie przy nazwisku i przekroj klubu (cz. 2 z 2)
--
-- Czesc 1 (20261221120000) chowa nazwisko przy wpisie. Ta czesc zamyka drogi
-- okrezne: znacznik "juz tu jest", dorobek i data ostatniego wpisu eksperta,
-- kropka obecnosci oraz ranking autorow liczyly takze wpisy z aliasem, a
-- przekroj klubu oddawal nazwe i ruch dzialu, ktorego czytelnik nie widzi.
-- Dalej: liczniki osob (sekcja 3), zgloszenie wpisu (4), automatyczne
-- dolaczenie autora (5) i poluzowanie trybu juz napisanych watkow (6).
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
    -- Tyle osob, ile czytelnik widzi PODPISOW: nazwiska oraz aliasy per watek.
    -- Liczba kont zdradzala, ze alias i nazwisko to jedna osoba (sekcja 3).
    (SELECT count(DISTINCT CASE WHEN rp.is_anonymous OR rp.attribution = 'chatham'
                                THEN rp.thread_id::text || rp.author_id::text
                                ELSE rp.author_id::text END)::int
       FROM rp, win WHERE rp.created_at >= win.since),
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
  -- `named` = wpis stoi w klubie pod nazwiskiem. Kropka przy twarzy, kolejnosc
  -- twarzy ORAZ liczniki aktywnych licza tylko wpisy podpisane. Swiezy wpis
  -- z aliasem zapalal kropke przy nazwisku autora, a licznik z calego ruchu
  -- mowil to samo inaczej: jedna kropka i "aktywni: 1" przy dwoch swiezych
  -- wpisach znaczyly, ze alias nalezy do osoby z kropka.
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
    SELECT author_id, max(created_at) AS last_named_at
      FROM acts
     WHERE named
     GROUP BY author_id
  ),
  roster AS (
    SELECT m.user_id, m.joined_at,
           public.club_effective_member_role(m.role, m.role_expires_at) AS club_role,
           l.last_named_at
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
      count(*) FILTER (WHERE last_named_at > now() - interval '24 hours')::int AS active_24h,
      count(*) FILTER (WHERE last_named_at IS NOT NULL)::int AS active_7d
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

-- ----------------------------------------------------------------------------
-- 3. Liczniki osob: nazwiska i aliasy, nie konta
-- ----------------------------------------------------------------------------
-- Dwa wpisy w watku - jeden pod nazwiskiem, jeden z aliasem - i licznik
-- "1 uczestnik" mowily gosciowi wprost, czyj jest alias. Licznik podaje teraz
-- tyle osob, ile widac podpisow, wiec nie mowi nic ponad to, co juz widac. Alias
-- jest inny w kazdym watku, dlatego liczymy go per watek: inaczej suma
-- zdradzalaby, ze dwa aliasy z dwoch watkow to jedna osoba.
CREATE OR REPLACE FUNCTION public.club_replies_sync_thread()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_thread  uuid := COALESCE(NEW.thread_id, OLD.thread_id);
  v_chatham boolean;
BEGIN
  SELECT COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) = 'chatham'
    INTO v_chatham
    FROM public.club_threads t
    JOIN public.club_groups g ON g.id = t.group_id
    JOIN public.clubs c ON c.id = t.club_id
   WHERE t.id = v_thread;
  v_chatham := COALESCE(v_chatham, false);

  UPDATE public.club_threads t
     SET reply_count = sub.cnt,
         participant_count = sub.participants,
         last_reply_at = sub.last_at,
         hotness = public.club_thread_hotness(
           public.club_thread_quality_score(v_thread),
           sub.cnt::int, sub.participants::int,
           (SELECT count(*)::int FROM public.club_stances s WHERE s.thread_id = v_thread),
           t.created_at)
    FROM (
      SELECT count(*)::int AS cnt,
             -- Nazwiska + aliasy widoczne w tym watku, nie konta.
             (count(DISTINCT r.author_id) FILTER (WHERE NOT (r.is_anonymous OR v_chatham))
              + count(DISTINCT r.author_id) FILTER (WHERE r.is_anonymous OR v_chatham)
             )::int AS participants,
             max(r.created_at) AS last_at
        FROM public.club_replies r
       WHERE r.thread_id = v_thread AND r.status = 'visible'
    ) sub
   WHERE t.id = v_thread;

  UPDATE public.clubs c SET last_activity_at = now()
   WHERE c.id = (SELECT club_id FROM public.club_threads WHERE id = v_thread);
  UPDATE public.club_groups g SET last_activity_at = now()
   WHERE g.id = (SELECT group_id FROM public.club_threads WHERE id = v_thread);

  RETURN NULL;
END; $$;

-- Przeliczenie zapisanych licznikow: wylacznie watki, w ktorych ktos pisal
-- i pod nazwiskiem, i z aliasem - tylko tam stary licznik byl inny.
UPDATE public.club_threads t
   SET participant_count = f.faces
  FROM (
    SELECT r.thread_id, count(DISTINCT (r.author_id, r.is_anonymous))::int AS faces,
           count(DISTINCT r.author_id)::int AS people
      FROM public.club_replies r
      JOIN public.club_threads tt ON tt.id = r.thread_id
      JOIN public.club_groups g ON g.id = tt.group_id
      JOIN public.clubs c ON c.id = tt.club_id
     WHERE r.status = 'visible' AND r.author_id IS NOT NULL
       AND COALESCE(tt.attribution_mode, g.attribution_mode, c.attribution_mode) <> 'chatham'
     GROUP BY r.thread_id
  ) f
 WHERE f.thread_id = t.id AND f.faces <> f.people
   AND t.participant_count IS DISTINCT FROM f.faces;

CREATE OR REPLACE FUNCTION public.club_activity_series(p_club_id uuid, p_days integer DEFAULT 90)
RETURNS TABLE(day date, threads integer, replies integer, participants integer)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH caps AS (
    SELECT * FROM public.club_capabilities(p_club_id, NULL, auth.uid())
  ),
  -- Dzial z wlasna widocznoscia liczy sie wylacznie temu, kto go czyta - tak
  -- samo jak w `club_workspace_stats`, ktory stoi obok na tym samym ekranie.
  gcap AS MATERIALIZED (
    SELECT g.id AS gid, g.attribution_mode, cc.can_read
      FROM public.club_groups g
      CROSS JOIN LATERAL public.club_capabilities(p_club_id, g.id, auth.uid()) cc
     WHERE g.club_id = p_club_id
  ),
  span AS (
    SELECT generate_series(
      (current_date - (GREATEST(1, LEAST(COALESCE(p_days, 90), 365)) - 1) * interval '1 day')::date,
      current_date,
      interval '1 day'
    )::date AS day
  ),
  th AS (
    SELECT t.created_at::date AS day, count(*)::int AS n
      FROM public.club_threads t
      JOIN gcap gc ON gc.gid = t.group_id AND gc.can_read
      CROSS JOIN caps
     WHERE t.club_id = p_club_id AND caps.can_read
       AND t.status IN ('open', 'resolved', 'dormant', 'locked')
       AND t.created_at >= current_date - (GREATEST(1, LEAST(COALESCE(p_days, 90), 365)) - 1) * interval '1 day'
     GROUP BY 1
  ),
  rp AS (
    SELECT r.created_at::date AS day,
           count(*)::int AS n,
           count(DISTINCT CASE
             WHEN r.is_anonymous
                  OR COALESCE(t.attribution_mode, gc.attribution_mode, c.attribution_mode) = 'chatham'
             THEN r.thread_id::text || r.author_id::text
             ELSE r.author_id::text END)::int AS people
      FROM public.club_replies r
      JOIN public.club_threads t ON t.id = r.thread_id
      JOIN gcap gc ON gc.gid = t.group_id AND gc.can_read
      JOIN public.clubs c ON c.id = r.club_id
      CROSS JOIN caps
     WHERE r.club_id = p_club_id AND caps.can_read
       AND r.status = 'visible'
       AND r.created_at >= current_date - (GREATEST(1, LEAST(COALESCE(p_days, 90), 365)) - 1) * interval '1 day'
     GROUP BY 1
  )
  SELECT s.day,
         COALESCE(th.n, 0),
         COALESCE(rp.n, 0),
         COALESCE(rp.people, 0)
    FROM span s
    LEFT JOIN th ON th.day = s.day
    LEFT JOIN rp ON rp.day = s.day
   WHERE EXISTS (SELECT 1 FROM caps WHERE caps.can_read)
   ORDER BY s.day ASC
$$;

REVOKE ALL ON FUNCTION public.club_activity_series(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_activity_series(uuid, integer) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Zgloszenie wpisu nie jest wyrocznia autora
-- ----------------------------------------------------------------------------
-- Kazdy czytajacy mogl zglosic wpis z aliasem, a potem odczytac jego autora
-- z eksportu wlasnych danych. Sam zwrocony identyfikator tez zdradzal: dwa
-- zgloszenia tej samej osoby oddawaly TO SAMO id, wiec wystarczylo porownac
-- alias z dowolnym podpisanym wpisem.
--
-- Zgloszenia zapisane przed ta migracja niosa autora takze dla wpisow z aliasem.
-- Danych nie ruszamy (kolejka staffu je zna), ale zglaszajacy juz go nie odczyta.
-- Slad w dzienniku klubu powstal w tej samej transakcji, wiec ma ten sam
-- `created_at`. Gdy celu juz nie ma, przyjmujemy, ze byl chroniony.
CREATE OR REPLACE FUNCTION public.club_report_hides_author(p_reporter_id uuid, p_created_at timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.club_moderation_log l
      LEFT JOIN public.club_replies r ON l.target_type = 'reply' AND r.id = l.target_id
      LEFT JOIN public.club_threads t
             ON t.id = CASE WHEN l.target_type = 'thread' THEN l.target_id ELSE r.thread_id END
      LEFT JOIN public.club_groups g ON g.id = t.group_id
      LEFT JOIN public.clubs c ON c.id = t.club_id
     WHERE l.action = 'report'
       AND l.moderator_id = p_reporter_id
       AND l.created_at = p_created_at
       AND COALESCE(
             COALESCE(r.is_anonymous, t.is_anonymous)
             OR COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) = 'chatham',
             true)
  )
$$;

REVOKE ALL ON FUNCTION public.club_report_hides_author(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_report_hides_author(uuid, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.club_report_content(p_target_type text, p_target_id uuid, p_reason text, p_details text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_tenant   uuid;
  v_club     uuid;
  v_group    uuid;
  v_author   uuid;
  v_caps     record;
  v_report   uuid;
  v_hidden   boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'clubs: authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_target_type NOT IN ('thread', 'reply') THEN
    RAISE EXCEPTION 'clubs: invalid target' USING ERRCODE = '22023';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN
     ('spam', 'harassment', 'impersonation', 'inappropriate', 'other') THEN
    RAISE EXCEPTION 'clubs: invalid reason' USING ERRCODE = '22023';
  END IF;

  IF p_target_type = 'thread' THEN
    SELECT t.tenant_id, t.club_id, t.group_id, t.author_id,
           t.is_anonymous
           OR COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) = 'chatham'
      INTO v_tenant, v_club, v_group, v_author, v_hidden
      FROM public.club_threads t
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE t.id = p_target_id;
  ELSE
    SELECT r.tenant_id, r.club_id, t.group_id, r.author_id,
           r.is_anonymous
           OR COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) = 'chatham'
      INTO v_tenant, v_club, v_group, v_author, v_hidden
      FROM public.club_replies r
      JOIN public.club_threads t ON t.id = r.thread_id
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE r.id = p_target_id;
  END IF;

  IF v_club IS NULL THEN
    RAISE EXCEPTION 'clubs: forbidden' USING ERRCODE = '42501';
  END IF;

  -- Zglaszac moze wylacznie ktos, kto ma prawo TO PRZECZYTAC. Bez tego
  -- zgloszenie bylo by wyrocznia istnienia tresci w klubie zamknietym.
  SELECT * INTO v_caps FROM public.club_capabilities(v_club, v_group, v_uid);
  IF NOT COALESCE(v_caps.can_read, false) THEN
    RAISE EXCEPTION 'clubs: forbidden' USING ERRCODE = '42501';
  END IF;

  -- Zgloszenie wlasnego wpisu nie jest zgloszeniem.
  IF v_author IS NOT NULL AND v_author = v_uid THEN
    RAISE EXCEPTION 'clubs: invalid target' USING ERRCODE = '22023';
  END IF;

  -- Kolejka staffu. Wpis osierocony (autor usunal konto) nie ma kogo zglosic,
  -- ale nadal ma byc widoczny dla prowadzacych - dlatego dziennik nizej jest
  -- bezwarunkowy, a ten INSERT nie.
  -- Tak samo wpis z CHRONIONYM autorem: `user_reports` wiaze zgloszenie z osoba
  -- (`reported_id`), a zglaszajacy czyta swoje zgloszenia w eksporcie danych.
  -- Prowadzacy maja wpis w dzienniku klubu, a nazwisko - jak zawsze - wylacznie
  -- przez `club_moderator_reveal_author`, ktore zostawia slad.
  IF v_author IS NOT NULL AND NOT v_hidden THEN
    SELECT ur.id INTO v_report FROM public.user_reports ur
     WHERE ur.reporter_id = v_uid AND ur.reported_id = v_author AND ur.status = 'open'
       AND NOT public.club_report_hides_author(ur.reporter_id, ur.created_at)
     LIMIT 1;
    IF v_report IS NULL THEN
      INSERT INTO public.user_reports (tenant_id, reporter_id, reported_id, reason, details)
      VALUES (v_tenant, v_uid, v_author, p_reason,
              NULLIF(btrim(COALESCE(p_details, '')), ''))
      RETURNING id INTO v_report;
    END IF;
  END IF;

  INSERT INTO public.club_moderation_log (
    tenant_id, club_id, moderator_id, action, target_type, target_id, reason
  ) VALUES (
    v_tenant, v_club, v_uid, 'report', p_target_type, p_target_id,
    p_reason || COALESCE(': ' || NULLIF(btrim(COALESCE(p_details, '')), ''), '')
  );

  RETURN v_report;
END;
$$;

REVOKE ALL ON FUNCTION public.club_report_content(text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_report_content(text, uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.user_reports_export_my_data(p_limit integer DEFAULT 2000)
RETURNS TABLE(id uuid, reported_id uuid, reason text, details text, status text, created_at timestamp with time zone, resolved_at timestamp with time zone)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_limit integer := greatest(1, least(COALESCE(p_limit, 2000), 5000));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'auth_required: sign in to export your data';
  END IF;
  SELECT p.tenant_id INTO v_tenant FROM public.profiles p WHERE p.id = v_uid;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'not_found: profile does not exist';
  END IF;

  RETURN QUERY
    SELECT r.id,
           CASE WHEN public.club_report_hides_author(r.reporter_id, r.created_at)
                THEN NULL ELSE r.reported_id END,
           r.reason, r.details, r.status, r.created_at, r.resolved_at
      FROM public.user_reports r
     WHERE r.reporter_id = v_uid
       AND r.tenant_id = v_tenant
     ORDER BY r.created_at DESC, r.id DESC
     LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.user_reports_export_my_data(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_reports_export_my_data(integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Automatyczne dolaczenie autora: tylko od wpisu podpisanego
-- ----------------------------------------------------------------------------
-- Redakcja i administracja moga pisac bez czlonkostwa, a pierwszy wpis dopisywal
-- je do skladu z `joined_at` rownym `created_at` wpisu co do mikrosekundy.
-- Lista czlonkow obok wpisu z aliasem dawala wiec nazwisko. Dolaczenie nastapi
-- przy pierwszym wpisie podpisanym. Wpis na scianie jest podpisany zawsze.
CREATE OR REPLACE FUNCTION public.club_autojoin_author()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_hidden boolean := false;
BEGIN
  IF NEW.author_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'club_threads' THEN
    SELECT x.hide_actor INTO v_hidden FROM public.club_thread_seam_context(NEW.id) x;
  ELSIF TG_TABLE_NAME = 'club_replies' THEN
    SELECT NEW.is_anonymous
           OR COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) = 'chatham'
      INTO v_hidden
      FROM public.club_threads t
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE t.id = NEW.thread_id;
  ELSIF TG_TABLE_NAME = 'club_post_comments' THEN
    SELECT x.hide_actor INTO v_hidden FROM public.club_post_seam_context(NEW.post_id) x;
  END IF;
  -- Brak kontekstu = nie wiemy, czy wpis jest chroniony, wiec nie dolaczamy.
  IF v_hidden IS DISTINCT FROM false THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.club_members (club_id, user_id, tenant_id, role, status, invite_source)
  SELECT NEW.club_id, NEW.author_id, c.tenant_id, 'member', 'active', 'auto'
    FROM public.clubs c
   WHERE c.id = NEW.club_id
  ON CONFLICT (club_id, user_id) DO NOTHING;

  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Skladu nie ma prawa zabraknac tak, zeby wpis nie powstal.
  RETURN NULL;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Obietnica dziala wstecz: watek napisany jako poufny zostaje poufny
-- ----------------------------------------------------------------------------
-- Watek zwykle DZIEDZICZY tryb. Przeniesienie do jawnego dzialu, usuniecie dzialu
-- z przeniesieniem watkow albo poluzowanie trybu dzialu lub klubu podpisywalo
-- nazwiskiem wszystkie wpisy zlozone wczesniej pod regula Chatham House.
-- Teraz taki watek dostaje wlasny tryb 'chatham', a nowe watki biora juz tryb
-- nowy. Wyzwalacze, a nie poprawka w trzech RPC: kazda nastepna droga zmiany
-- dzialu lub trybu jest objeta od razu.
CREATE OR REPLACE FUNCTION public.club_threads_keep_chatham()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_was  text;
  v_will text;
BEGIN
  SELECT COALESCE(OLD.attribution_mode, g.attribution_mode, c.attribution_mode) INTO v_was
    FROM public.club_groups g JOIN public.clubs c ON c.id = g.club_id WHERE g.id = OLD.group_id;
  SELECT COALESCE(NEW.attribution_mode, g.attribution_mode, c.attribution_mode) INTO v_will
    FROM public.club_groups g JOIN public.clubs c ON c.id = g.club_id WHERE g.id = NEW.group_id;
  IF v_was = 'chatham' AND v_will IS DISTINCT FROM 'chatham' THEN
    NEW.attribution_mode := 'chatham';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.club_mode_keep_chatham()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_club_mode text;
BEGIN
  IF TG_TABLE_NAME = 'clubs' THEN
    IF OLD.attribution_mode = 'chatham' AND NEW.attribution_mode IS DISTINCT FROM 'chatham' THEN
      UPDATE public.club_threads t SET attribution_mode = 'chatham'
        FROM public.club_groups g
       WHERE g.id = t.group_id AND t.club_id = NEW.id
         AND t.attribution_mode IS NULL AND g.attribution_mode IS NULL;
    END IF;
  ELSE
    SELECT c.attribution_mode INTO v_club_mode FROM public.clubs c WHERE c.id = NEW.club_id;
    IF COALESCE(OLD.attribution_mode, v_club_mode) = 'chatham'
       AND COALESCE(NEW.attribution_mode, v_club_mode) IS DISTINCT FROM 'chatham' THEN
      UPDATE public.club_threads t SET attribution_mode = 'chatham'
       WHERE t.group_id = NEW.id AND t.attribution_mode IS NULL;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.club_threads_keep_chatham() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.club_mode_keep_chatham() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS club_threads_keep_chatham_tg ON public.club_threads;
CREATE TRIGGER club_threads_keep_chatham_tg
  BEFORE UPDATE OF group_id ON public.club_threads
  FOR EACH ROW EXECUTE FUNCTION public.club_threads_keep_chatham();

DROP TRIGGER IF EXISTS club_groups_keep_chatham_tg ON public.club_groups;
CREATE TRIGGER club_groups_keep_chatham_tg
  AFTER UPDATE OF attribution_mode ON public.club_groups
  FOR EACH ROW EXECUTE FUNCTION public.club_mode_keep_chatham();

DROP TRIGGER IF EXISTS clubs_keep_chatham_tg ON public.clubs;
CREATE TRIGGER clubs_keep_chatham_tg
  AFTER UPDATE OF attribution_mode ON public.clubs
  FOR EACH ROW EXECUTE FUNCTION public.club_mode_keep_chatham();
