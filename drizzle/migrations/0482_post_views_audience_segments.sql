-- migrations-mirror: supabase/migrations/20261224110000_post_views_audience_segments.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Audytorium (zalogowani / anonimowi) liczone w bazie, nie z próbki.
--
-- STAN WYJŚCIOWY. `getAudienceSegments` pobierał surowe `post_views` z limitem
-- 50 000 i liczył w pamięci. API oddaje najwyżej 1000 wierszy, więc przy 3005
-- odsłonach panel pokazywał 1000, a flaga przycięcia (próg 50 000) milczała.
--
-- CO DAJE TA FUNKCJA. Jeden wiersz wyniku (jsonb): liczniki, unikalni,
-- rozkład dzienny w UTC i dziesięć najczytelniejszych wpisów w każdym segmencie.
-- Miary jak dotąd: zalogowany = `user_id` niepuste (unikalni po `user_id`),
-- anonimowy unikalny po `viewer_hash`, a „uniques" wpisu po `viewer_hash`.
-- Remis w rankingu rozstrzyga najświeższa odsłona, potem identyfikator wpisu.
--
-- BEZPIECZEŃSTWO. Najemca przychodzi z parametru, więc EXECUTE ma wyłącznie
-- service_role (serwer podaje najemcę z profilu wołającego, po bramce roli).
-- Bez SECURITY DEFINER. Idempotentna.
CREATE OR REPLACE FUNCTION public.post_views_audience_segments(
  p_tenant uuid,
  p_since timestamptz
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH v AS MATERIALIZED (
    SELECT pv.post_id, pv.user_id, pv.viewer_hash, pv.viewed_at
      FROM public.post_views pv
     WHERE pv.tenant_id = p_tenant
       AND pv.viewed_at >= p_since
  ),
  daily AS (
    SELECT to_char(v.viewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
           count(*) FILTER (WHERE v.user_id IS NOT NULL) AS logged,
           count(*) FILTER (WHERE v.user_id IS NULL)     AS anon
      FROM v
     GROUP BY 1
  ),
  ranked AS (
    SELECT p.*,
           row_number() OVER (PARTITION BY p.logged
                              ORDER BY p.views DESC, p.last_at DESC, p.post_id) AS place
      FROM (
        SELECT v.user_id IS NOT NULL         AS logged,
               v.post_id,
               count(*)                      AS views,
               count(DISTINCT v.viewer_hash) AS uniques,
               max(v.viewed_at)              AS last_at
          FROM v
         GROUP BY 1, 2
      ) p
  )
  SELECT jsonb_build_object(
    'views_logged',  (SELECT count(*) FROM v WHERE user_id IS NOT NULL),
    'views_anon',    (SELECT count(*) FROM v WHERE user_id IS NULL),
    'unique_logged', (SELECT count(DISTINCT user_id) FROM v),
    'unique_anon',   (SELECT count(DISTINCT viewer_hash) FROM v WHERE user_id IS NULL),
    'daily', coalesce((
      SELECT jsonb_agg(jsonb_build_object('day', d.day, 'logged', d.logged, 'anon', d.anon)
                       ORDER BY d.day)
        FROM daily d
    ), '[]'::jsonb),
    'top_logged', coalesce((
      SELECT jsonb_agg(jsonb_build_object('post_id', r.post_id, 'views', r.views, 'uniques', r.uniques)
                       ORDER BY r.place)
        FROM ranked r WHERE r.logged AND r.place <= 10
    ), '[]'::jsonb),
    'top_anon', coalesce((
      SELECT jsonb_agg(jsonb_build_object('post_id', r.post_id, 'views', r.views, 'uniques', r.uniques)
                       ORDER BY r.place)
        FROM ranked r WHERE NOT r.logged AND r.place <= 10
    ), '[]'::jsonb)
  );
$$;

COMMENT ON FUNCTION public.post_views_audience_segments(uuid, timestamptz) IS
  'Audytorium wpisow najemcy od p_since: odslony i unikalni zalogowani/anonimowi, rozklad dzienny (UTC) i top 10 wpisow kazdego segmentu. Tylko service_role - najemce ustala getAudienceSegments z profilu wolajacego.';

REVOKE ALL ON FUNCTION public.post_views_audience_segments(uuid, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.post_views_audience_segments(uuid, timestamptz)
  TO service_role;
