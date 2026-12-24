-- migrations-mirror: supabase/migrations/20261224110100_web_vitals_report.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Core Web Vitals: percentyle, oceny, ścieżki i trend liczone w bazie.
--
-- STAN WYJŚCIOWY. `getVitalsSummary` pobierał próbki z limitem 20 000 i liczył
-- p75 w pamięci. API oddaje najwyżej 1000 wierszy, więc p75 opisywał 1000
-- najnowszych próbek: przy prawdziwym LCP 6000 ms ekran pokazywał 1,00 s i ocenę
-- „dobrze". Trend z `web_vitals_daily_p75` (wiersz na dzień i metrykę) ucinał
-- ten sam limit od końca okna przy długich zakresach.
--
-- CO DAJE TA FUNKCJA. Jeden wiersz wyniku (jsonb) dla okna domkniętego
-- [p_since, p_until], z tą samą matematyką co `aggregate.ts`: percentyl NEAREST
-- RANK (percentile_disc), ocena zapisana przy próbce, a gdy jej brak - z progów
-- `p_thresholds` ({"LCP":[2500,4000],...}). Progi podaje serwer z
-- `vitalsThresholds.ts`, żeby nie było ich drugiej kopii w SQL; klucze tego
-- obiektu są zarazem listą znanych metryk. Zaokrąglenia i ocena p75 zostają
-- w TypeScripcie.
--
-- BEZPIECZEŃSTWO. Najemca przychodzi z parametru, więc EXECUTE ma wyłącznie
-- service_role (jak web_vitals_daily_p75). Bez SECURITY DEFINER. Idempotentna.
CREATE OR REPLACE FUNCTION public.web_vitals_report(
  p_tenant uuid,
  p_since timestamptz,
  p_until timestamptz,
  p_thresholds jsonb,
  p_top_paths integer DEFAULT 8
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH w AS MATERIALIZED (
    SELECT v.metric,
           v.value,
           CASE WHEN v.path ~ '\S' THEN v.path ELSE '(unknown)' END AS path,
           (v.created_at AT TIME ZONE 'UTC')::date                  AS day,
           CASE
             WHEN v.rating IN ('good', 'needs-improvement', 'poor') THEN v.rating
             WHEN v.value <= (p_thresholds -> v.metric ->> 0)::double precision THEN 'good'
             WHEN v.value <= (p_thresholds -> v.metric ->> 1)::double precision THEN 'needs-improvement'
             ELSE 'poor'
           END AS rating
      FROM public.web_vitals v
     WHERE v.tenant_id = p_tenant
       AND v.created_at >= p_since
       AND v.created_at <= p_until
       AND jsonb_exists(p_thresholds, v.metric)
       AND v.value NOT IN ('NaN'::double precision,
                           'Infinity'::double precision,
                           '-Infinity'::double precision)
  ),
  metrics AS (
    SELECT w.metric,
           count(*)                                              AS samples,
           percentile_disc(0.75) WITHIN GROUP (ORDER BY w.value) AS p75,
           percentile_disc(0.5)  WITHIN GROUP (ORDER BY w.value) AS p50,
           min(w.value)                                          AS min,
           max(w.value)                                          AS max,
           count(*) FILTER (WHERE w.rating = 'good')              AS good,
           count(*) FILTER (WHERE w.rating = 'needs-improvement') AS needs_improvement,
           count(*) FILTER (WHERE w.rating = 'poor')              AS poor
      FROM w
     GROUP BY w.metric
  ),
  top_paths AS (
    SELECT w.path, count(*) AS total
      FROM w
     GROUP BY w.path
     ORDER BY count(*) DESC, w.path
     LIMIT least(greatest(coalesce(p_top_paths, 8), 1), 50)
  ),
  path_metrics AS (
    SELECT w.path, w.metric,
           count(*)                                              AS samples,
           percentile_disc(0.75) WITHIN GROUP (ORDER BY w.value) AS p75
      FROM w
      JOIN top_paths t ON t.path = w.path
     GROUP BY w.path, w.metric
  ),
  days AS (
    SELECT w.day, w.metric,
           percentile_disc(0.75) WITHIN GROUP (ORDER BY w.value) AS p75
      FROM w
     GROUP BY w.day, w.metric
  )
  SELECT jsonb_build_object(
    -- Wszystkie próbki okna, także metryk spoza listy - ta sama liczba co COUNT.
    'window_total', (
      SELECT count(*) FROM public.web_vitals v
       WHERE v.tenant_id = p_tenant
         AND v.created_at >= p_since AND v.created_at <= p_until
    ),
    'metrics', coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.metric) FROM metrics m), '[]'::jsonb),
    'paths', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'path', t.path,
               'total', t.total,
               'metrics', (SELECT jsonb_agg(jsonb_build_object(
                                    'metric', pm.metric, 'samples', pm.samples, 'p75', pm.p75))
                             FROM path_metrics pm WHERE pm.path = t.path)
             ) ORDER BY t.total DESC, t.path)
        FROM top_paths t
    ), '[]'::jsonb),
    'days', coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.day, d.metric) FROM days d), '[]'::jsonb)
  );
$$;

COMMENT ON FUNCTION public.web_vitals_report(uuid, timestamptz, timestamptz, jsonb, integer) IS
  'Raport Core Web Vitals najemcy dla okna [p_since, p_until]: percentyle NEAREST RANK, liczniki ocen, najczestsze sciezki i dzienny p75 (UTC). Progi i lista metryk przychodza w p_thresholds z vitalsThresholds.ts. Tylko service_role - najemce ustala getVitalsSummary z profilu wolajacego.';

REVOKE ALL ON FUNCTION public.web_vitals_report(uuid, timestamptz, timestamptz, jsonb, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.web_vitals_report(uuid, timestamptz, timestamptz, jsonb, integer)
  TO service_role;
