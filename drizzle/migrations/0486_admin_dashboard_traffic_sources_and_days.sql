-- migrations-mirror: supabase/migrations/20261224110400_admin_dashboard_traffic_sources_and_days.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Pulpit „Ruch na stronie": własna domena wśród źródeł i dziury w szeregu.
--
-- STAN WYJŚCIOWY (20261003180000). `topReferrers` brał każdy niepusty odsyłacz,
-- choć komentarz w ciele obiecywał, że wewnętrzny odpada - przejście między
-- własnymi podstronami dawało więc własną domenę na pierwszym miejscu listy
-- źródeł. `series` grupował same zdarzenia, więc dni bez ruchu w ogóle nie było
-- w wyniku, a wykres łączył odległe dni prostą jak sąsiednie.
--
-- CO SIĘ ZMIENIA: wyłącznie te dwa pola wyniku. Sygnatura, bramka roli, najemca
-- z sesji, okna, pozostałe pola i uprawnienia są kopią poprzedniej definicji.
-- Dni liczone są w tej samej strefie co dotąd (`p_offset_minutes`).
--
-- Idempotentna: CREATE OR REPLACE i powtarzalne REVOKE/GRANT.
CREATE OR REPLACE FUNCTION public.admin_dashboard_traffic(
  p_since timestamptz,
  p_until timestamptz,
  p_prev_since timestamptz,
  p_prev_until timestamptz,
  p_bucket text DEFAULT 'day',
  p_offset_minutes integer DEFAULT 0,
  p_limit integer DEFAULT 12
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant  uuid := public.admin_dashboard_tenant();
  v_bucket  text := public.admin_dashboard_bucket(p_bucket);
  v_shift   interval := make_interval(mins => coalesce(p_offset_minutes, 0));
  v_limit   integer := least(greatest(coalesce(p_limit, 12), 1), 100);
  v_step    interval := ('1 ' || v_bucket)::interval;
  -- Godzina zapasu tylko dla kubełków od doby wzwyż: przesunięcie jest jedno na
  -- całe okno (z chwili „teraz"), więc po zmianie czasu północ początku okresu
  -- wypada w tej osi o 23:00 dnia poprzedniego i dokładałaby pusty dzień.
  v_first   timestamp := date_trunc(v_bucket, (p_since + v_shift
                 + CASE WHEN v_bucket IN ('day', 'week', 'month')
                        THEN interval '1 hour' ELSE interval '0' END) AT TIME ZONE 'UTC');
  v_last    timestamp := date_trunc(v_bucket,
                 (p_until + v_shift - interval '1 microsecond') AT TIME ZONE 'UTC');
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Forbidden: admin or editor role required' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'current', (
      SELECT jsonb_build_object(
               'pageViews',  count(*) FILTER (WHERE e.event_type = 'page_view'),
               'events',     count(*),
               'sessions',   count(DISTINCT e.session_id),
               'visitors',   count(DISTINCT e.anon_id),
               'members',    count(DISTINCT e.session_id) FILTER (WHERE e.signed_in),
               'countries',  count(DISTINCT e.country) FILTER (WHERE e.country IS NOT NULL)
             )
        FROM public.analytics_events e
       WHERE e.tenant_id = v_tenant
         AND e.created_at >= p_since AND e.created_at < p_until
    ),
    'previous', (
      SELECT jsonb_build_object(
               'pageViews',  count(*) FILTER (WHERE e.event_type = 'page_view'),
               'events',     count(*),
               'sessions',   count(DISTINCT e.session_id),
               'visitors',   count(DISTINCT e.anon_id),
               'members',    count(DISTINCT e.session_id) FILTER (WHERE e.signed_in),
               'countries',  count(DISTINCT e.country) FILTER (WHERE e.country IS NOT NULL)
             )
        FROM public.analytics_events e
       WHERE e.tenant_id = v_tenant
         AND e.created_at >= p_prev_since AND e.created_at < p_prev_until
    ),
    -- KAŻDY kubełek okna, także bez zdarzeń: wykres łączy sąsiednie punkty, więc
    -- pominięty dzień wyglądał jak ciągły ruch między odległymi datami. Okres
    -- bez ani jednego zdarzenia zostaje pusty (ekran mówi „brak danych"),
    -- a okno dłuższe niż 2000 kubełków oddaje tylko te ze zdarzeniami.
    'series', coalesce((
      WITH hits AS (
        SELECT greatest(date_trunc(v_bucket, (e.created_at + v_shift) AT TIME ZONE 'UTC'),
                        v_first)                               AS slot,
               count(*) FILTER (WHERE e.event_type = 'page_view') AS page_views,
               count(DISTINCT e.session_id)                    AS sessions,
               count(DISTINCT e.anon_id)                       AS visitors
          FROM public.analytics_events e
         WHERE e.tenant_id = v_tenant
           AND e.created_at >= p_since AND e.created_at < p_until
         GROUP BY 1
      ),
      slots AS (
        SELECT h.slot FROM hits h
        UNION
        SELECT g.slot
          FROM generate_series(v_first, v_last, v_step) AS g(slot)
         WHERE v_last <= v_first + 2000 * v_step
           AND EXISTS (SELECT 1 FROM hits)
      )
      SELECT jsonb_agg(row_to_json(s) ORDER BY s.bucket)
        FROM (
          SELECT to_char(sl.slot, 'YYYY-MM-DD HH24:MI') AS bucket,
                 coalesce(h.page_views, 0)              AS page_views,
                 coalesce(h.sessions, 0)                AS sessions,
                 coalesce(h.visitors, 0)                AS visitors
            FROM slots sl
            LEFT JOIN hits h ON h.slot = sl.slot
        ) s
    ), '[]'::jsonb),
    'countries', coalesce((
      SELECT jsonb_agg(row_to_json(c) ORDER BY c.sessions DESC, c.code)
        FROM (
          SELECT upper(e.country)          AS code,
                 count(DISTINCT e.session_id) AS sessions,
                 count(*) FILTER (WHERE e.event_type = 'page_view') AS page_views
            FROM public.analytics_events e
           WHERE e.tenant_id = v_tenant
             AND e.country IS NOT NULL
             AND e.created_at >= p_since AND e.created_at < p_until
           GROUP BY 1
        ) c
    ), '[]'::jsonb),
    'topPaths', coalesce((
      SELECT jsonb_agg(row_to_json(t) ORDER BY t.views DESC, t.path)
        FROM (
          SELECT e.path,
                 count(*) AS views,
                 count(DISTINCT e.session_id) AS sessions
            FROM public.analytics_events e
           WHERE e.tenant_id = v_tenant
             AND e.event_type = 'page_view'
             AND e.path IS NOT NULL
             AND e.created_at >= p_since AND e.created_at < p_until
           GROUP BY e.path
           ORDER BY count(*) DESC, e.path
           LIMIT v_limit
        ) t
    ), '[]'::jsonb),
    -- ŹRÓDŁO RUCHU LICZONE PO HOŚCIE, nie po pełnym adresie: pięćdziesiąt
    -- adresów z jednego portalu to jedno źródło, a nie pięćdziesiąt wierszy
    -- tabeli. Odsyłacz wewnętrzny odpada - nawigacja po własnej stronie nie
    -- jest pozyskaniem. Własne hosty rozpoznaje ta sama funkcja, która wiąże
    -- host żądania z najemcą (domena, wariant www, aliasy).
    'topReferrers', coalesce((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.sessions DESC, r.host)
        FROM (
          SELECT h.host, h.sessions
            FROM (
              SELECT split_part(split_part(regexp_replace(e.referrer, '^https?://', ''), '/', 1), ':', 1) AS host,
                     count(DISTINCT e.session_id) AS sessions
                FROM public.analytics_events e
               WHERE e.tenant_id = v_tenant
                 AND e.referrer IS NOT NULL AND e.referrer <> ''
                 AND e.created_at >= p_since AND e.created_at < p_until
               GROUP BY 1
            ) h
           WHERE h.host <> ''
             AND public.tenant_id_for_public_host(h.host) IS DISTINCT FROM v_tenant
           ORDER BY h.sessions DESC, h.host
           LIMIT v_limit
        ) r
    ), '[]'::jsonb),
    'languages', coalesce((
      SELECT jsonb_agg(row_to_json(l) ORDER BY l.sessions DESC, l.lang)
        FROM (
          SELECT coalesce(nullif(split_part(e.lang, '-', 1), ''), 'xx') AS lang,
                 count(DISTINCT e.session_id) AS sessions
            FROM public.analytics_events e
           WHERE e.tenant_id = v_tenant
             AND e.created_at >= p_since AND e.created_at < p_until
           GROUP BY 1
           ORDER BY count(DISTINCT e.session_id) DESC, 1
           LIMIT 8
        ) l
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_dashboard_traffic(timestamptz, timestamptz, timestamptz, timestamptz, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_traffic(timestamptz, timestamptz, timestamptz, timestamptz, text, integer, integer) TO authenticated, service_role;
