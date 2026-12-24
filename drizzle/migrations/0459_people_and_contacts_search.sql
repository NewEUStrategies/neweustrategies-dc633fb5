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
--  5. Ukryte zdjęcie profilowe wracało w katalogu i na liście kontaktów.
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

RESET lock_timeout;
