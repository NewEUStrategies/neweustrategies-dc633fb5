-- migrations-mirror: supabase/migrations/20261223230500_people_and_contacts_search.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- pg-harness: exclude
-- (harness klubów nie ma katalogu osób; zachowanie sprawdza pgTAP:
-- people_and_contacts_search_test.sql)
--
-- Wyszukiwanie osób: katalog, kontakty i wybór rozmówcy.
--
-- DLACZEGO:
--  1. „Kowalski Jan" nie znajdowało Jana Kowalskiego - fraza musiała wystąpić
--     dosłownie. Szukamy teraz po słowach, w dowolnej kolejności.
--  2. Trafienie w nazwisko ginęło pod trafieniami w opisach profili.
--  3. Zaakceptowany kontakt z ukrytym profilem nie dawał się znaleźć, więc nie
--     dało się do niego napisać. Ukrycie dotyczy katalogu, nie własnych
--     kontaktów; o pisaniu rozstrzyga ustawienie „kto może do mnie pisać".
--  4. Osoby z blokadą widziały się w katalogu, w filtrach i w kontaktach.
--  5. Ukryte zdjęcie profilowe wracało w katalogu, na liście kontaktów
--     i w każdym innym spisie osób: zaproszenia, sugestie, wspólne kontakty,
--     wprowadzenia, odwiedzający, rekomendacje, obserwujący dossier i ranking.
--     Ranking przy braku nazwy pokazywał też początek adresu e-mail.
--     Podpowiedzi wzmianek poprawia 20261223230600.
--  6. Lista kontaktów sprawdzała relację każdego profilu z osobna: 1,5 s przy
--     5 tys. profili. Wychodzi teraz od listy połączeń.
--
-- IDEMPOTENTNA, bez blokad tabel.

SET lock_timeout = '5s';

-- Słowa zapytania jako wzorce LIKE (najwyżej sześć; dłuższe zapytanie i tak nie
-- zawęża). Puste zapytanie daje pustą tablicę.
CREATE OR REPLACE FUNCTION public._people_search_patterns(p_query text)
RETURNS text[]
LANGUAGE sql
STABLE PARALLEL SAFE
SET search_path TO 'public', 'extensions'
AS $function$
  SELECT COALESCE(array_agg('%' || public.like_escape(t.word) || '%' ORDER BY length(t.word) DESC, t.word), '{}'::text[])
    FROM (SELECT DISTINCT w AS word
            FROM (SELECT w, n
                    FROM regexp_split_to_table(public.discovery_search_norm(left(COALESCE(p_query, ''), 200)), '\s+')
                         WITH ORDINALITY AS s(w, n)
                   WHERE w <> '' ORDER BY n LIMIT 6) first_words) t;
$function$;
REVOKE ALL ON FUNCTION public._people_search_patterns(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._people_search_patterns(text) TO service_role;

CREATE OR REPLACE FUNCTION public.search_people(p_query text DEFAULT ''::text, p_specialization text DEFAULT NULL::text, p_company text DEFAULT NULL::text, p_location text DEFAULT NULL::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_job_title text DEFAULT NULL::text, p_verified_only boolean DEFAULT false, p_open_to text[] DEFAULT NULL::text[], p_embedding double precision[] DEFAULT NULL::double precision[])
RETURNS TABLE(id uuid, display_name text, avatar_url text, job_title text, current_company text, specialization text, location text, slug text, verified boolean, open_to text[], seeking_pl text, seeking_en text, completeness_score smallint, match_score real, total_count bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
  -- MATERIALIZED: jednokrotnie użyty CTE jest wplatany w zapytanie i wzorce
  -- liczyłyby się od nowa przy każdym profilu (0,4 s przy 5 tys. profili).
  WITH q AS MATERIALIZED (
    SELECT public.discovery_search_norm(p_query) AS raw,
           public._people_search_patterns(p_query) AS pats
  ),
  me AS MATERIALIZED (
    SELECT pr.id, pr.tenant_id, public.is_super_admin() AS sees_hidden
      FROM public.profiles pr WHERE pr.id = auth.uid()
  ),
  blocked AS MATERIALIZED (
    SELECT CASE WHEN b.blocker_id = me.id THEN b.blocked_id ELSE b.blocker_id END AS id
      FROM me JOIN public.user_blocks b ON me.id IN (b.blocker_id, b.blocked_id)
  ),
  qv AS (
    SELECT CASE
             WHEN p_embedding IS NOT NULL AND cardinality(p_embedding) = 768
               THEN p_embedding::extensions.vector
           END AS v
  ),
  intents AS (
    SELECT NULLIF(ARRAY(
             SELECT c FROM unnest(COALESCE(p_open_to, '{}'::text[])) AS c
              WHERE c = ANY (public.nes_profile_open_to_catalog())
           ), '{}'::text[]) AS codes
  )
  SELECT
    p.id,
    COALESCE(
      NULLIF(btrim(p.display_name), ''),
      NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
      'User'
    ) AS display_name,
    CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END AS avatar_url,
    p.job_title,
    p.current_company,
    p.specialization,
    p.location,
    p.slug,
    (p.verified_at IS NOT NULL) AS verified,
    p.open_to,
    p.seeking_pl,
    p.seeking_en,
    p.completeness_score,
    (
      CASE WHEN q.raw <> '' THEN similarity(p.discovery_search, q.raw) ELSE 0 END
      + COALESCE((1 - (pe.embedding <=> qv.v))::real, 0) * 1.5
      + (COALESCE(p.completeness_score, 0)::real / 500)
    )::real AS match_score,
    count(*) OVER () AS total_count
  FROM public.profiles p
  CROSS JOIN me
  CROSS JOIN q
  CROSS JOIN qv
  CROSS JOIN intents
  -- Samo imię i nazwisko: trafienie w nazwisko idzie przed trafieniem
  -- w opis profilu, niezależnie od podobieństwa całego tekstu.
  CROSS JOIN LATERAL (
    SELECT CASE WHEN cardinality(q.pats) = 0 THEN ''
                ELSE public.discovery_search_norm(concat_ws(' ', p.display_name, p.first_name, p.last_name)) END AS name
  ) n
  LEFT JOIN public.profile_embeddings pe
    ON qv.v IS NOT NULL AND pe.profile_id = p.id
  WHERE (p.discoverable OR me.sees_hidden)
    AND p.id <> me.id
    AND p.tenant_id = me.tenant_id
    AND NOT EXISTS (SELECT 1 FROM blocked b WHERE b.id = p.id)
    AND (
      cardinality(q.pats) = 0
      OR p.discovery_search LIKE ALL (q.pats)
      OR (qv.v IS NOT NULL AND pe.profile_id IS NOT NULL AND (1 - (pe.embedding <=> qv.v)) >= 0.62)
    )
    AND (COALESCE(btrim(p_specialization), '') = ''
         OR lower(btrim(p.specialization)) = lower(btrim(p_specialization)))
    AND (COALESCE(btrim(p_company), '') = ''
         OR lower(btrim(p.current_company)) = lower(btrim(p_company)))
    AND (COALESCE(btrim(p_location), '') = ''
         OR lower(btrim(p.location)) = lower(btrim(p_location)))
    AND (COALESCE(btrim(p_job_title), '') = ''
         OR lower(btrim(p.job_title)) = lower(btrim(p_job_title)))
    AND (NOT COALESCE(p_verified_only, false) OR p.verified_at IS NOT NULL)
    AND (intents.codes IS NULL OR p.open_to && intents.codes)
  ORDER BY
    (cardinality(q.pats) > 0 AND n.name LIKE ALL (q.pats)) DESC,
    (q.raw <> '' AND starts_with(n.name, q.raw)) DESC,
    (
      CASE WHEN q.raw <> '' THEN similarity(p.discovery_search, q.raw) ELSE 0 END
      + COALESCE((1 - (pe.embedding <=> qv.v))::real, 0) * 1.5
      + (COALESCE(p.completeness_score, 0)::real / 500)
    ) DESC,
    lower(COALESCE(
      NULLIF(btrim(p.display_name), ''),
      concat_ws(' ', p.first_name, p.last_name)
    )) ASC,
    p.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$function$;

CREATE OR REPLACE FUNCTION public.search_chat_contacts(p_query text DEFAULT NULL::text, p_limit integer DEFAULT 24)
RETURNS TABLE(id uuid, display_name text, avatar_url text, job_title text, current_company text, specialization text, location text, slug text, verified boolean, total_count bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH me AS (
    SELECT p.id, p.tenant_id, public.is_super_admin(p.id) AS is_admin
      FROM public.profiles p WHERE p.id = auth.uid()
  ),
  q AS (
    SELECT public.discovery_search_norm(p_query) AS raw,
           public._people_search_patterns(p_query) AS pats
  ),
  reachable AS (
    SELECT CASE WHEN c.requester_id = me.id THEN c.addressee_id ELSE c.requester_id END AS id
      FROM me JOIN public.user_connections c
        ON c.status = 'accepted' AND me.id IN (c.requester_id, c.addressee_id)
    UNION
    SELECT p.id FROM me JOIN public.profiles p
        ON me.is_admin AND p.tenant_id = me.tenant_id AND p.discoverable AND p.id <> me.id
  ),
  base AS (
    SELECT p.id,
           COALESCE(NULLIF(btrim(p.display_name), ''),
                    NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
                    'User') AS display_name,
           CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END AS avatar_url,
           p.job_title, p.current_company, p.specialization, p.location, p.slug,
           (p.verified_at IS NOT NULL) AS verified,
           p.discovery_search,
           public.discovery_search_norm(concat_ws(' ', p.display_name, p.first_name, p.last_name)) AS name
      FROM reachable r
      JOIN me ON true
      JOIN public.profiles p ON p.id = r.id AND p.tenant_id = me.tenant_id
     CROSS JOIN q
     WHERE (cardinality(q.pats) = 0 OR p.discovery_search LIKE ALL (q.pats))
       AND NOT public.is_blocked_pair(me.id, p.id)
  )
  SELECT b.id, b.display_name, b.avatar_url, b.job_title, b.current_company,
         b.specialization, b.location, b.slug, b.verified, count(*) OVER ()
    FROM base b CROSS JOIN q
   ORDER BY
     (cardinality(q.pats) > 0 AND b.name LIKE ALL (q.pats)) DESC,
     (q.raw <> '' AND starts_with(b.name, q.raw)) DESC,
     CASE WHEN q.raw <> '' THEN similarity(b.discovery_search, q.raw) ELSE 0 END DESC,
     lower(b.display_name), b.id
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 24), 1), 100);
$function$;

CREATE OR REPLACE FUNCTION public.my_connections(p_query text DEFAULT ''::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
RETURNS TABLE(connection_id uuid, user_id uuid, display_name text, avatar_url text, job_title text, current_company text, specialization text, location text, slug text, verified boolean, connected_at timestamp with time zone, total_count bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH q AS MATERIALIZED (
    SELECT
      public.discovery_search_norm(p_query) AS raw,
      public._people_search_patterns(p_query) AS pats
  )
  SELECT
    c.id, p.id,
    COALESCE(NULLIF(btrim(p.display_name), ''),
      NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'User'),
    CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END, p.job_title, p.current_company, p.specialization,
    p.location, p.slug, (p.verified_at IS NOT NULL), c.responded_at,
    count(*) OVER ()
  FROM public.user_connections c
  JOIN public.profiles p
    ON p.id = CASE WHEN c.requester_id = auth.uid() THEN c.addressee_id ELSE c.requester_id END,
    q
  WHERE auth.uid() IS NOT NULL AND c.status = 'accepted'
    AND auth.uid() IN (c.requester_id, c.addressee_id)
    AND p.tenant_id = (SELECT me.tenant_id FROM public.profiles me WHERE me.id = auth.uid())
    AND NOT public.is_blocked_pair(auth.uid(), p.id)
    AND (cardinality(q.pats) = 0 OR COALESCE(p.discovery_search, '') LIKE ALL (q.pats))
  ORDER BY
    CASE WHEN q.raw <> '' THEN similarity(COALESCE(p.discovery_search, ''), q.raw) ELSE 0 END DESC,
    lower(COALESCE(NULLIF(btrim(p.display_name), ''),
                   concat_ws(' ', p.first_name, p.last_name))) ASC,
    p.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 24), 1), 50)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$function$;

-- ---------------------------------------------------------------------------
-- Ukryte zdjęcie w pozostałych spisach osób. Treść funkcji bez zmian poza nim.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_connection_requests(p_direction text DEFAULT 'in'::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
RETURNS TABLE(connection_id uuid, user_id uuid, display_name text, avatar_url text, job_title text, current_company text, specialization text, location text, slug text, verified boolean, message text, requested_at timestamp with time zone, total_count bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    c.id, p.id,
    COALESCE(NULLIF(btrim(p.display_name), ''),
      NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'User'),
    CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END, p.job_title, p.current_company, p.specialization,
    p.location, p.slug, (p.verified_at IS NOT NULL),
    c.message, c.created_at, count(*) OVER ()
  FROM public.user_connections c
  JOIN public.profiles p
    ON p.id = CASE WHEN p_direction = 'in' THEN c.requester_id ELSE c.addressee_id END
  WHERE auth.uid() IS NOT NULL
    AND (
      (p_direction = 'in'  AND c.addressee_id = auth.uid() AND c.status = 'pending')
      OR
      (p_direction = 'out' AND c.requester_id = auth.uid() AND c.status IN ('pending', 'declined'))
    )
  ORDER BY c.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 24), 1), 50)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$function$;

CREATE OR REPLACE FUNCTION public.mutual_connections(p_user_id uuid, p_limit integer DEFAULT 48, p_offset integer DEFAULT 0)
RETURNS TABLE(user_id uuid, display_name text, avatar_url text, job_title text, current_company text, location text, slug text, verified boolean, total_count bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH me AS (
    SELECT p.id AS uid, p.tenant_id
      FROM public.profiles p
     WHERE p.id = auth.uid()
  ),
  mine AS (
    SELECT CASE WHEN c.requester_id = me.uid THEN c.addressee_id
                ELSE c.requester_id END AS peer
      FROM public.user_connections c, me
     WHERE c.status = 'accepted'
       AND me.uid IN (c.requester_id, c.addressee_id)
  ),
  theirs AS (
    SELECT CASE WHEN c.requester_id = p_user_id THEN c.addressee_id
                ELSE c.requester_id END AS peer
      FROM public.user_connections c
     WHERE c.status = 'accepted'
       AND p_user_id IN (c.requester_id, c.addressee_id)
  ),
  shared AS (
    SELECT m.peer AS uid
      FROM mine m
      JOIN theirs t ON t.peer = m.peer
     WHERE m.peer <> p_user_id
  )
  SELECT
    p.id,
    COALESCE(NULLIF(btrim(p.display_name), ''),
             NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
             'User') AS display_name,
    CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END AS avatar_url,
    p.job_title,
    p.current_company,
    p.location,
    p.slug,
    (p.verified_at IS NOT NULL) AS verified,
    count(*) OVER () AS total_count
  FROM shared s
  JOIN public.profiles p ON p.id = s.uid
  CROSS JOIN me
  WHERE auth.uid() IS NOT NULL
    AND p.tenant_id = me.tenant_id
    AND p.discoverable = true
  ORDER BY COALESCE(NULLIF(btrim(p.display_name), ''),
             NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
             'User') ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 48), 1), 100)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$function$;

CREATE OR REPLACE FUNCTION public.connection_statuses(p_user_ids uuid[])
RETURNS TABLE(user_id uuid, connection_id uuid, status text, mutual_count bigint, mutual_visible_count bigint, can_invite boolean, degree smallint, bridge_id uuid, bridge_name text, bridge_avatar text, bridge_slug text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH me AS (
    SELECT p.id AS uid, p.tenant_id
      FROM public.profiles p
     WHERE p.id = auth.uid()
  ),
  ids AS (
    SELECT DISTINCT other.id
      FROM unnest(p_user_ids[1:200]) AS other(id), me
     WHERE other.id IS NOT NULL AND other.id <> me.uid
  ),
  mine AS (  -- moi zaakceptowani rozmówcy (1. stopień) + „od kiedy"
    SELECT CASE WHEN c.requester_id = me.uid THEN c.addressee_id
                ELSE c.requester_id END AS peer,
           c.responded_at AS since
      FROM public.user_connections c, me
     WHERE c.status = 'accepted' AND me.uid IN (c.requester_id, c.addressee_id)
  ),
  peer_edges AS (  -- krawędzie osób PYTANYCH (partia z jednej strony listy)
    SELECT i.id AS uid,
           CASE WHEN c.requester_id = i.id THEN c.addressee_id
                ELSE c.requester_id END AS other
      FROM ids i
      JOIN public.user_connections c
        ON c.status = 'accepted' AND i.id IN (c.requester_id, c.addressee_id)
  ),
  second_pairs AS (  -- (osoba w 2. stopniu, mój kontakt-most, od kiedy)
    SELECT CASE WHEN c.requester_id = m.peer THEN c.addressee_id
                ELSE c.requester_id END AS uid,
           m.peer AS via,
           m.since AS via_since
      FROM mine m
      JOIN public.user_connections c
        ON c.status = 'accepted' AND m.peer IN (c.requester_id, c.addressee_id)
  ),
  -- `cnt` to fakt grafu (stopień, ranking), `visible_cnt` - osoby, które wołający
  -- zobaczy po kliknięciu (warunki z `mutual_connections`). Jeden przebieg, bo
  -- funkcja jest wołana dla każdej partii kart. `LEFT JOIN`: osoba z profilem,
  -- którego nie da się złączyć, nadal liczy się do `cnt`.
  mutual AS (
    SELECT i.id AS uid,
           count(*) AS cnt,
           count(*) FILTER (
             WHERE pm.discoverable AND pm.tenant_id = me.tenant_id
           ) AS visible_cnt
      FROM ids i
      CROSS JOIN me
      JOIN public.user_connections c
        ON c.status = 'accepted' AND i.id IN (c.requester_id, c.addressee_id)
      JOIN mine m
        ON m.peer = CASE WHEN c.requester_id = i.id
                         THEN c.addressee_id ELSE c.requester_id END
      LEFT JOIN public.profiles pm ON pm.id = m.peer
     GROUP BY i.id
  ),
  rel AS (  -- istniejący wiersz relacji ze mną (o ile jest)
    SELECT i.id AS uid, c.id AS connection_id, c.status, c.requester_id, c.addressee_id
      FROM ids i
      CROSS JOIN me
      JOIN public.user_connections c
        ON LEAST(c.requester_id, c.addressee_id) = LEAST(me.uid, i.id)
       AND GREATEST(c.requester_id, c.addressee_id) = GREATEST(me.uid, i.id)
  )
  SELECT
    i.id AS user_id,
    CASE
      -- Odmowa, którą JA wydałem, prezentuje się jak brak relacji.
      WHEN r.status = 'declined' AND r.addressee_id = me.uid THEN NULL
      ELSE r.connection_id
    END AS connection_id,
    CASE
      WHEN r.status = 'accepted' THEN 'connected'
      WHEN r.status = 'declined' AND r.addressee_id = me.uid THEN 'none'
      WHEN r.status IS NOT NULL AND r.requester_id = me.uid THEN 'pending_out'
      WHEN r.status = 'pending' THEN 'pending_in'
      ELSE 'none'
    END AS status,
    COALESCE(mu.cnt, 0) AS mutual_count,
    COALESCE(mu.visible_cnt, 0) AS mutual_visible_count,
    -- can_invite: czy świeże zaproszenie ma sens (UI chowa przycisk zamiast
    -- serwować odmowę). Dla istniejącej relacji (poza moją cichą odmową)
    -- decyduje maszyna stanów, nie ten test.
    CASE
      WHEN r.status IS NOT NULL
           AND NOT (r.status = 'declined' AND r.addressee_id = me.uid)
        THEN false
      WHEN r.status = 'declined' AND r.addressee_id = me.uid
        THEN true    -- moja cicha odmowa: mogę sam zainicjować (auto-akceptacja)
      ELSE (
        SELECT p.discoverable
               AND p.tenant_id = me.tenant_id
               AND NOT public.is_blocked_pair(me.uid, i.id)
               AND public.connections_allowed_from(i.id, me.uid)
          FROM public.profiles p WHERE p.id = i.id
      )
    END AS can_invite,
    -- Stopień: 1 połączeni, 2 wspólny kontakt, 3 dwa skoki od mojej sieci,
    -- 0 poza zasięgiem. Zero jest osobną wartością, bo interfejs pokazuje
    -- odznakę WYŁĄCZNIE dla 1/2/3 - „3+" dla obcej osoby byłoby twierdzeniem
    -- o sieci, którego graf nie potwierdza.
    (CASE
      WHEN r.status = 'accepted' THEN 1
      WHEN COALESCE(mu.cnt, 0) > 0 THEN 2
      WHEN b3.reachable THEN 3
      ELSE 0
    END)::smallint AS degree,
    -- Most: wyłącznie MÓJ kontakt 1. stopnia z opt-inem discoverable.
    -- 1. stopień nie ma mostu (nie ma czego mostkować), 0. też nie.
    CASE WHEN r.status = 'accepted' THEN NULL
         WHEN COALESCE(mu.cnt, 0) > 0 THEN b2.via_id
         WHEN b3.reachable THEN b3.via_id END AS bridge_id,
    CASE WHEN r.status = 'accepted' THEN NULL
         WHEN COALESCE(mu.cnt, 0) > 0 THEN b2.via_name
         WHEN b3.reachable THEN b3.via_name END AS bridge_name,
    CASE WHEN r.status = 'accepted' THEN NULL
         WHEN COALESCE(mu.cnt, 0) > 0 THEN b2.via_avatar
         WHEN b3.reachable THEN b3.via_avatar END AS bridge_avatar,
    CASE WHEN r.status = 'accepted' THEN NULL
         WHEN COALESCE(mu.cnt, 0) > 0 THEN b2.via_slug
         WHEN b3.reachable THEN b3.via_slug END AS bridge_slug
  FROM ids i
  CROSS JOIN me
  LEFT JOIN rel r ON r.uid = i.id
  LEFT JOIN mutual mu ON mu.uid = i.id
  -- Most 2. stopnia: wspólny kontakt. Kolejność deterministyczna i sensowna
  -- produktowo - najpierw ten, kogo znam NAJDŁUŻEJ (największa szansa, że
  -- realnie zrobi wprowadzenie), potem alfabetycznie.
  LEFT JOIN LATERAL (
    SELECT pb.id AS via_id,
           COALESCE(NULLIF(btrim(pb.display_name), ''),
                    NULLIF(btrim(concat_ws(' ', pb.first_name, pb.last_name)), ''),
                    'User') AS via_name,
           CASE WHEN pb.hide_avatar THEN NULL ELSE pb.avatar_url END AS via_avatar,
           pb.slug AS via_slug
      FROM second_pairs sp
      JOIN public.profiles pb ON pb.id = sp.via
     WHERE sp.uid = i.id
       AND pb.discoverable
       AND pb.tenant_id = me.tenant_id
     ORDER BY sp.via_since ASC NULLS LAST,
              lower(COALESCE(NULLIF(btrim(pb.display_name), ''),
                             concat_ws(' ', pb.first_name, pb.last_name))) ASC,
              pb.id ASC
     LIMIT 1
  ) b2 ON true
  -- 3. stopień: mój kontakt -> jego kontakt (spoza mojej sieci) -> pytany.
  -- `reachable` jest niezależne od discoverable (dystans to fakt grafu),
  -- ale NAZWA mostu już nie - stąd sortowanie „discoverable najpierw"
  -- i wyzerowanie pól tożsamości, gdy najlepszy most jest ukryty.
  LEFT JOIN LATERAL (
    SELECT true AS reachable,
           CASE WHEN pb.discoverable THEN pb.id END AS via_id,
           CASE WHEN pb.discoverable THEN
             COALESCE(NULLIF(btrim(pb.display_name), ''),
                      NULLIF(btrim(concat_ws(' ', pb.first_name, pb.last_name)), ''),
                      'User') END AS via_name,
           CASE WHEN pb.discoverable AND NOT pb.hide_avatar THEN pb.avatar_url END AS via_avatar,
           CASE WHEN pb.discoverable THEN pb.slug END AS via_slug
      FROM peer_edges pe
      JOIN second_pairs sp ON sp.uid = pe.other
      JOIN public.profiles pb ON pb.id = sp.via
     WHERE pe.uid = i.id
       AND pe.other <> me.uid
       AND NOT EXISTS (SELECT 1 FROM mine m WHERE m.peer = pe.other)
       AND pb.tenant_id = me.tenant_id
     ORDER BY (pb.discoverable) DESC,
              sp.via_since ASC NULLS LAST,
              pb.id ASC
     LIMIT 1
  ) b3 ON true
  WHERE auth.uid() IS NOT NULL
$function$;

CREATE OR REPLACE FUNCTION public.connection_suggestions(p_limit integer DEFAULT 12)
RETURNS TABLE(user_id uuid, display_name text, avatar_url text, job_title text, current_company text, specialization text, location text, slug text, verified boolean, mutual_count bigint, mutual_visible_count bigint, shared_follows bigint, shared_events bigint, degree smallint, bridge_id uuid, bridge_name text, bridge_avatar text, bridge_slug text, open_to text[], completeness_score smallint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH me AS (
    SELECT p.id, p.tenant_id, p.current_company, p.specialization, p.location, p.open_to
      FROM public.profiles p
     WHERE p.id = auth.uid()
  ),
  mine AS (  -- moi zaakceptowani rozmówcy + „od kiedy"
    SELECT CASE WHEN c.requester_id = me.id THEN c.addressee_id
                ELSE c.requester_id END AS peer,
           c.responded_at AS since
      FROM public.user_connections c, me
     WHERE c.status = 'accepted' AND me.id IN (c.requester_id, c.addressee_id)
  ),
  related AS (  -- ktokolwiek z JAKĄKOLWIEK relacją ze mną (odpada z sugestii)
    SELECT CASE WHEN c.requester_id = me.id THEN c.addressee_id
                ELSE c.requester_id END AS uid
      FROM public.user_connections c, me
     WHERE me.id IN (c.requester_id, c.addressee_id)
  ),
  dismissed AS (  -- decyzja „nie, dziękuję" - odpada do czasu przywrócenia
    SELECT d.dismissed_user_id AS uid
      FROM public.connection_suggestion_dismissals d, me
     WHERE d.user_id = me.id
  ),
  second_pairs AS (  -- (osoba w 2. stopniu, mój kontakt-most, od kiedy)
    SELECT CASE WHEN c.requester_id = m.peer THEN c.addressee_id
                ELSE c.requester_id END AS uid,
           m.peer AS via,
           m.since AS via_since
      FROM mine m
      JOIN public.user_connections c
        ON c.status = 'accepted' AND m.peer IN (c.requester_id, c.addressee_id)
  ),
  -- Drugi stopień: kontakty moich kontaktów, policzone jedną agregacją.
  -- Ranking liczy `cnt` (fakt grafu), karta pokazuje `visible_cnt`.
  mutual AS (
    SELECT sp.uid,
           count(*) AS cnt,
           count(*) FILTER (
             WHERE pm.discoverable AND pm.tenant_id = me.tenant_id
           ) AS visible_cnt
      FROM second_pairs sp
      CROSS JOIN me
      LEFT JOIN public.profiles pm ON pm.id = sp.via
     WHERE sp.uid <> me.id
     GROUP BY sp.uid
  ),
  -- Most 2. stopnia (jeden na osobę, deterministycznie: najdłużej znany).
  bridge2 AS (
    SELECT DISTINCT ON (sp.uid)
           sp.uid,
           pb.id AS via_id,
           COALESCE(NULLIF(btrim(pb.display_name), ''),
                    NULLIF(btrim(concat_ws(' ', pb.first_name, pb.last_name)), ''),
                    'User') AS via_name,
           CASE WHEN pb.hide_avatar THEN NULL ELSE pb.avatar_url END AS via_avatar,
           pb.slug AS via_slug
      FROM second_pairs sp
      JOIN public.profiles pb ON pb.id = sp.via
      CROSS JOIN me
     WHERE pb.discoverable
       AND pb.tenant_id = me.tenant_id
     ORDER BY sp.uid,
              sp.via_since ASC NULLS LAST,
              lower(COALESCE(NULLIF(btrim(pb.display_name), ''),
                             concat_ws(' ', pb.first_name, pb.last_name))) ASC,
              pb.id ASC
  ),
  -- Trzeci stopień: jeszcze jeden przeskok z węzłów RZECZYWIŚCIE drugiego
  -- stopnia (bez mnie i bez moich kontaktów - tam droga jest krótsza).
  third_pairs AS (
    SELECT CASE WHEN c.requester_id = sp.uid THEN c.addressee_id
                ELSE c.requester_id END AS uid,
           sp.via,
           sp.via_since
      FROM second_pairs sp
      CROSS JOIN me
      JOIN public.user_connections c
        ON c.status = 'accepted' AND sp.uid IN (c.requester_id, c.addressee_id)
     WHERE sp.uid <> me.id
       AND NOT EXISTS (SELECT 1 FROM mine m WHERE m.peer = sp.uid)
  ),
  third_reach AS (
    SELECT DISTINCT tp.uid FROM third_pairs tp
  ),
  bridge3 AS (
    SELECT DISTINCT ON (tp.uid)
           tp.uid,
           pb.id AS via_id,
           COALESCE(NULLIF(btrim(pb.display_name), ''),
                    NULLIF(btrim(concat_ws(' ', pb.first_name, pb.last_name)), ''),
                    'User') AS via_name,
           CASE WHEN pb.hide_avatar THEN NULL ELSE pb.avatar_url END AS via_avatar,
           pb.slug AS via_slug
      FROM third_pairs tp
      JOIN public.profiles pb ON pb.id = tp.via
      CROSS JOIN me
     WHERE pb.discoverable
       AND pb.tenant_id = me.tenant_id
     ORDER BY tp.uid,
              tp.via_since ASC NULLS LAST,
              pb.id ASC
  ),
  -- Wspólne dossier trackera: rytuał „żywego dossier" jako sygnał sieci.
  shared_follows AS (
    SELECT f2.user_id AS uid, count(*) AS cnt
      FROM public.eu_policy_follows f1
      JOIN public.eu_policy_follows f2
        ON f2.item_id = f1.item_id AND f2.user_id <> f1.user_id, me
     WHERE f1.user_id = me.id
     GROUP BY f2.user_id
  ),
  -- Wspólne wydarzenia (going/interested): „byliście w tym samym pokoju".
  shared_events AS (
    SELECT r2.user_id AS uid, count(*) AS cnt
      FROM public.event_rsvps r1
      JOIN public.event_rsvps r2
        ON r2.event_id = r1.event_id AND r2.user_id <> r1.user_id, me
     WHERE r1.user_id = me.id
       AND r1.status IN ('going', 'interested')
       AND r2.status IN ('going', 'interested')
     GROUP BY r2.user_id
  ),
  cand AS (
    SELECT p.*, me.id AS my_id, me.current_company AS my_company,
           me.specialization AS my_specialization, me.location AS my_location,
           me.open_to AS my_open_to
      FROM public.profiles p, me
     WHERE p.tenant_id = me.tenant_id
       AND p.discoverable
       AND p.id <> me.id
       AND NOT EXISTS (SELECT 1 FROM related r WHERE r.uid = p.id)
       AND NOT EXISTS (SELECT 1 FROM dismissed x WHERE x.uid = p.id)
       AND NOT public.is_blocked_pair(me.id, p.id)
       AND public.connections_allowed_from(p.id, me.id)
  )
  SELECT
    c.id AS user_id,
    COALESCE(
      NULLIF(btrim(c.display_name), ''),
      NULLIF(btrim(concat_ws(' ', c.first_name, c.last_name)), ''),
      'User'
    ) AS display_name,
    CASE WHEN c.hide_avatar THEN NULL ELSE c.avatar_url END AS avatar_url,
    c.job_title,
    c.current_company,
    c.specialization,
    c.location,
    c.slug,
    (c.verified_at IS NOT NULL) AS verified,
    COALESCE(mu.cnt, 0) AS mutual_count,
    COALESCE(mu.visible_cnt, 0) AS mutual_visible_count,
    COALESCE(sf.cnt, 0) AS shared_follows,
    COALESCE(se.cnt, 0) AS shared_events,
    -- Sugestia nigdy nie jest 1. stopniem (relacje odpadają w `related`);
    -- 0 zostaje dla osoby, do której nie ma ścieżki w zasięgu trzech skoków.
    (CASE
      WHEN COALESCE(mu.cnt, 0) > 0 THEN 2
      WHEN t3.uid IS NOT NULL THEN 3
      ELSE 0
    END)::smallint AS degree,
    CASE WHEN COALESCE(mu.cnt, 0) > 0 THEN b2.via_id
         WHEN t3.uid IS NOT NULL THEN b3.via_id END AS bridge_id,
    CASE WHEN COALESCE(mu.cnt, 0) > 0 THEN b2.via_name
         WHEN t3.uid IS NOT NULL THEN b3.via_name END AS bridge_name,
    CASE WHEN COALESCE(mu.cnt, 0) > 0 THEN b2.via_avatar
         WHEN t3.uid IS NOT NULL THEN b3.via_avatar END AS bridge_avatar,
    CASE WHEN COALESCE(mu.cnt, 0) > 0 THEN b2.via_slug
         WHEN t3.uid IS NOT NULL THEN b3.via_slug END AS bridge_slug,
    c.open_to,
    c.completeness_score
  FROM cand c
  LEFT JOIN mutual mu ON mu.uid = c.id
  LEFT JOIN shared_follows sf ON sf.uid = c.id
  LEFT JOIN shared_events se ON se.uid = c.id
  LEFT JOIN third_reach t3 ON t3.uid = c.id
  LEFT JOIN bridge2 b2 ON b2.uid = c.id
  LEFT JOIN bridge3 b3 ON b3.uid = c.id
  WHERE auth.uid() IS NOT NULL
  ORDER BY
    -- Wspólne kontakty ważą najmocniej; sygnały treściowe z sufitem (LEAST),
    -- żeby jeden „power-follower" nie zdominował rankingu. Trzeci stopień
    -- dokłada jeden punkt: bliżej niż nieznajomy, dalej niż wspólny kontakt.
    -- Zbieżność intencji waży jak wspólna firma (powód rozmowy), a
    -- kompletność profilu jest tiebreakerem (0-4 punkty).
    (COALESCE(mu.cnt, 0) * 3
     + LEAST(COALESCE(sf.cnt, 0), 5) * 2
     + LEAST(COALESCE(se.cnt, 0), 5) * 2
     + CASE WHEN t3.uid IS NOT NULL AND COALESCE(mu.cnt, 0) = 0 THEN 1 ELSE 0 END
     + CASE WHEN COALESCE(btrim(c.current_company), '') <> ''
            AND lower(btrim(c.current_company))
                = lower(btrim(COALESCE(c.my_company, ''))) THEN 2 ELSE 0 END
     + CASE WHEN COALESCE(btrim(c.specialization), '') <> ''
            AND lower(btrim(c.specialization))
                = lower(btrim(COALESCE(c.my_specialization, ''))) THEN 2 ELSE 0 END
     + CASE WHEN COALESCE(btrim(c.location), '') <> ''
            AND lower(btrim(c.location))
                = lower(btrim(COALESCE(c.my_location, ''))) THEN 1 ELSE 0 END
     + CASE WHEN c.open_to && COALESCE(c.my_open_to, '{}'::text[]) THEN 2 ELSE 0 END
     + (COALESCE(c.completeness_score, 0) / 25)
    ) DESC,
    COALESCE(mu.cnt, 0) DESC,
    lower(COALESCE(NULLIF(btrim(c.display_name), ''),
                   concat_ws(' ', c.first_name, c.last_name))) ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 24)
$function$;

CREATE OR REPLACE FUNCTION public.my_introduction_requests(p_role text DEFAULT 'bridge'::text)
RETURNS TABLE(id uuid, requester_id uuid, requester_name text, requester_avatar text, target_id uuid, target_name text, target_avatar text, bridge_id uuid, bridge_name text, bridge_avatar text, message text, status text, created_at timestamp with time zone, requester_slug text, requester_route text, target_slug text, target_route text, bridge_slug text, bridge_route text)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  -- Rola spoza trzech nie ma znaczenia: wpadala w `ELSE FALSE` i dawala pusta
  -- liste bez sygnalu. Teraz odmowa - wolajacy widzi blad, nie "brak danych".
  IF p_role IS NULL OR p_role NOT IN ('bridge', 'requester', 'target') THEN
    RAISE EXCEPTION 'invalid introduction role: %', COALESCE(p_role, 'NULL')
      USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT i.id, i.requester_id, pr.display_name, CASE WHEN pr.hide_avatar THEN NULL ELSE pr.avatar_url END,
           i.target_id, pt.display_name, CASE WHEN pt.hide_avatar THEN NULL ELSE pt.avatar_url END,
           i.bridge_id, pb.display_name, CASE WHEN pb.hide_avatar THEN NULL ELSE pb.avatar_url END,
           i.message, i.status, i.created_at,
           CASE WHEN lr.route IS NOT NULL THEN pr.slug END, lr.route,
           CASE WHEN lt.route IS NOT NULL THEN pt.slug END, lt.route,
           CASE WHEN lb.route IS NOT NULL THEN pb.slug END, lb.route
      FROM public.introduction_requests i
      JOIN public.profiles pr ON pr.id = i.requester_id
      JOIN public.profiles pt ON pt.id = i.target_id
      JOIN public.profiles pb ON pb.id = i.bridge_id
      -- OFFSET 0: bez niego planer wciaga podzapytanie do zapytania i wola
      -- helper osobno dla sluga i dla trasy (dwa razy na osobe).
      CROSS JOIN LATERAL (SELECT public._profile_link_route(pr.id) AS route OFFSET 0) lr
      CROSS JOIN LATERAL (SELECT public._profile_link_route(pt.id) AS route OFFSET 0) lt
      CROSS JOIN LATERAL (SELECT public._profile_link_route(pb.id) AS route OFFSET 0) lb
     WHERE CASE p_role
             WHEN 'bridge'    THEN i.bridge_id = auth.uid()
             WHEN 'requester' THEN i.requester_id = auth.uid()
             WHEN 'target'    THEN i.target_id = auth.uid() AND i.status = 'forwarded'
             ELSE FALSE END
     ORDER BY i.created_at DESC;
END; $function$;

CREATE OR REPLACE FUNCTION public.my_profile_viewers(p_limit integer DEFAULT 20)
RETURNS TABLE(viewed_at timestamp with time zone, viewer_mode text, viewer_id uuid, display_name text, avatar_url text, job_title text, company text, viewer_slug text, viewer_route text)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  RETURN QUERY
    SELECT v.viewed_at, v.viewer_mode, v.viewer_id,
           v.display_name, CASE WHEN p.hide_avatar THEN NULL ELSE v.avatar_url END, v.job_title, v.company,
           CASE WHEN lv.route IS NOT NULL THEN p.slug END,
           lv.route
      FROM (
        -- Maskowanie i LIMIT najpierw: trasa liczona tylko dla zwracanych
        -- wierszy i tylko dla widza publicznego (zamaskowany viewer_id = NULL
        -- nie dolacza profilu).
        SELECT e.viewed_at, e.viewer_mode,
               CASE WHEN e.viewer_mode = 'public' THEN e.viewer_id END AS viewer_id,
               CASE WHEN e.viewer_mode = 'public' THEN (e.viewer_snapshot->>'display_name') END AS display_name,
               CASE WHEN e.viewer_mode = 'public' THEN (e.viewer_snapshot->>'avatar_url') END AS avatar_url,
               CASE WHEN e.viewer_mode = 'public' THEN (e.viewer_snapshot->>'job_title') END AS job_title,
               CASE WHEN e.viewer_mode = 'public' THEN (e.viewer_snapshot->>'company') END AS company
          FROM public.profile_view_events e
         WHERE e.profile_id = auth.uid()
           AND e.viewer_mode <> 'private'   -- wiersze historyczne (20260913170000)
         ORDER BY e.viewed_at DESC
         LIMIT LEAST(GREATEST(p_limit, 1), 100)
      ) v
      LEFT JOIN public.profiles p ON p.id = v.viewer_id
      LEFT JOIN LATERAL (SELECT public._profile_link_route(p.id) AS route OFFSET 0) lv ON p.id IS NOT NULL
     ORDER BY v.viewed_at DESC;
END; $function$;

CREATE OR REPLACE FUNCTION public.list_recommendations(p_recipient uuid)
RETURNS TABLE(id uuid, author_id uuid, author_name text, author_avatar text, author_headline text, relationship text, body text, status text, created_at timestamp with time zone, author_slug text, author_route text)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid           UUID := auth.uid();
  v_owner_tenant  UUID;
  v_caller_tenant UUID;
BEGIN
  IF p_recipient IS NULL THEN RETURN; END IF;

  -- Skalowanie tenantem WLASCICIELA profilu: sekcja jest publiczna, wiec
  -- anonimowy czytelnik (bez wiersza w profiles) tez musi zobaczyc
  -- opublikowane rekomendacje.
  SELECT p.tenant_id INTO v_owner_tenant FROM public.profiles p WHERE p.id = p_recipient;
  IF v_owner_tenant IS NULL THEN RETURN; END IF;

  -- Zalogowany czytelnik widzi tylko profile ze swojego tenanta.
  IF v_uid IS NOT NULL THEN
    SELECT p.tenant_id INTO v_caller_tenant FROM public.profiles p WHERE p.id = v_uid;
    IF v_caller_tenant IS DISTINCT FROM v_owner_tenant THEN RETURN; END IF;
  END IF;

  RETURN QUERY
    SELECT r.id, r.author_id, p.display_name, CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END,
           p.job_title, r.relationship, r.body,
           -- Prywatnosc moderacji: autor nie dowiaduje sie o odmowie/ukryciu -
           -- w jego widoku rekomendacja zostaje "pending".
           CASE
             WHEN r.recipient_id = v_uid THEN r.status
             WHEN r.author_id = v_uid AND r.status IN ('hidden', 'declined') THEN 'pending'
             ELSE r.status
           END AS status,
           r.created_at,
           CASE WHEN la.route IS NOT NULL THEN p.slug END,
           la.route
      FROM public.profile_recommendations r
      JOIN public.profiles p ON p.id = r.author_id
      CROSS JOIN LATERAL (SELECT public._profile_link_route(p.id) AS route OFFSET 0) la
     WHERE r.recipient_id = p_recipient
       AND r.tenant_id = v_owner_tenant
       AND (r.status = 'published' OR r.recipient_id = v_uid OR r.author_id = v_uid)
     ORDER BY r.created_at DESC;
END; $function$;

CREATE OR REPLACE FUNCTION public.policy_item_followers(p_item_id uuid, p_limit integer DEFAULT 12)
RETURNS TABLE(user_id uuid, display_name text, avatar_url text, job_title text, current_company text, slug text, verified boolean, total_count bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Tylko zarejestrowani, tylko opublikowane dossier we własnym tenancie,
  -- tylko profile z opt-in discoverable (ta sama zasada co katalog osób).
  SELECT
    p.id AS user_id,
    COALESCE(
      NULLIF(btrim(p.display_name), ''),
      NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
      'User'
    ) AS display_name,
    CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END AS avatar_url,
    p.job_title,
    p.current_company,
    p.slug,
    (p.verified_at IS NOT NULL) AS verified,
    count(*) OVER () AS total_count
  FROM public.eu_policy_follows f
  JOIN public.eu_policy_items i ON i.id = f.item_id
  JOIN public.profiles p ON p.id = f.user_id
  WHERE auth.uid() IS NOT NULL
    AND f.item_id = p_item_id
    AND i.status = 'published'
    AND i.tenant_id = (SELECT pr.tenant_id FROM public.profiles pr WHERE pr.id = auth.uid())
    AND p.discoverable
    AND p.id <> auth.uid()
    AND p.tenant_id = i.tenant_id
  ORDER BY f.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 24)
$function$;

CREATE OR REPLACE FUNCTION public.get_contributor_leaderboard(p_days integer DEFAULT 90, p_limit integer DEFAULT 20)
RETURNS TABLE(board_position integer, user_id uuid, display_name text, avatar_url text, slug text, points integer, breakdown jsonb)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 90), 7), 365);
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'reputation: authentication required';
  END IF;

  RETURN QUERY
  SELECT row_number() OVER (ORDER BY s.points DESC, p.display_name ASC NULLS LAST)::integer,
         s.user_id,
         COALESCE(NULLIF(btrim(p.display_name), ''),
           NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'User'),
         CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END,
         p.slug,
         s.points,
         s.breakdown
    FROM public.contribution_scores(now() - make_interval(days => v_days)) s
    JOIN public.profiles p
      ON p.id = s.user_id
     AND p.tenant_id = public.public_tenant_id()
   WHERE p.discoverable = true
     AND NOT public.user_is_editorial(s.user_id)
     AND s.points > 0
   ORDER BY s.points DESC, p.display_name ASC NULLS LAST
   LIMIT v_limit;
END;
$function$;

CREATE OR REPLACE FUNCTION public.people_filter_options()
RETURNS TABLE(field text, value text, cnt bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH me AS MATERIALIZED (
    SELECT pr.id, pr.tenant_id FROM public.profiles pr WHERE pr.id = auth.uid()
  ),
  blocked AS MATERIALIZED (
    SELECT CASE WHEN b.blocker_id = me.id THEN b.blocked_id ELSE b.blocker_id END AS id
      FROM me JOIN public.user_blocks b ON me.id IN (b.blocker_id, b.blocked_id)
  ),
  base AS (
    SELECT p.specialization, p.current_company, p.location, p.job_title, p.open_to
      FROM me JOIN public.profiles p
        ON p.tenant_id = me.tenant_id AND p.discoverable AND p.id <> me.id
     WHERE NOT EXISTS (SELECT 1 FROM blocked b WHERE b.id = p.id)
  ),
  spec AS (
    SELECT 'specialization'::text AS field, btrim(b.specialization) AS value, count(*) AS cnt
      FROM base b WHERE COALESCE(btrim(b.specialization), '') <> ''
     GROUP BY 2
  ),
  comp AS (
    SELECT 'company'::text AS field, btrim(b.current_company) AS value, count(*) AS cnt
      FROM base b WHERE COALESCE(btrim(b.current_company), '') <> ''
     GROUP BY 2
  ),
  loc AS (
    SELECT 'location'::text AS field, btrim(b.location) AS value, count(*) AS cnt
      FROM base b WHERE COALESCE(btrim(b.location), '') <> ''
     GROUP BY 2
  ),
  job_titles AS (
    SELECT 'job_title'::text AS field, btrim(b.job_title) AS value, count(*) AS cnt
      FROM base b WHERE COALESCE(btrim(b.job_title), '') <> ''
     GROUP BY 2
  ),
  intents AS (
    SELECT 'open_to'::text AS field, x.code AS value, count(*) AS cnt
      FROM base b
      CROSS JOIN LATERAL unnest(b.open_to) AS x(code)
     WHERE x.code = ANY (public.nes_profile_open_to_catalog())
     GROUP BY 2
  )
  SELECT * FROM (
    SELECT * FROM spec
    UNION ALL SELECT * FROM comp
    UNION ALL SELECT * FROM loc
    UNION ALL SELECT * FROM job_titles
    UNION ALL SELECT * FROM intents
  ) all_options
  ORDER BY field ASC, cnt DESC, value ASC
$function$;

-- `by_request`: profil osoby, do której dociera się przez zapytanie, dostaje przycisk.
CREATE OR REPLACE FUNCTION public.get_member_profile(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public._caller_tenant();
  r public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_tenant IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO r FROM public.profiles
   WHERE slug = p_slug AND tenant_id = v_tenant LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF r.id <> v_uid AND NOT COALESCE(r.discoverable, false)
     AND NOT public._are_connected(v_uid, r.id) THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'id', r.id,
    'slug', r.slug,
    'display_name', COALESCE(NULLIF(trim(r.display_name), ''),
                             NULLIF(trim(concat_ws(' ', r.first_name, r.last_name)), ''), r.slug),
    'avatar_url', CASE WHEN COALESCE(r.hide_avatar, false) THEN NULL ELSE r.avatar_url END,
    'cover_url', r.cover_url,
    'job_title', r.job_title,
    'company', r.current_company,
    'location', r.location,
    'bio_pl', COALESCE(r.bio_pl, r.bio),
    'bio_en', COALESCE(r.bio_en, r.bio),
    'specialization', r.specialization,
    'linkedin_url', r.linkedin_url,
    'website_url', r.website_url,
    'verified', r.verified_at IS NOT NULL,
    'is_self', r.id = v_uid,
    'is_author', public.is_platform_author(r.id),
    'by_request', r.expert_requests_enabled AND public.is_gated_recipient(r.id, v_tenant)
  );
END;
$function$;

RESET lock_timeout;
