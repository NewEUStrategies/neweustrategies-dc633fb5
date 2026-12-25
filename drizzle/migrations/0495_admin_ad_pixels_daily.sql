-- migrations-mirror: supabase/migrations/20261225110300_admin_ad_pixels_daily.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- „Piksele Ads": wizyty i konwersje zliczone w bazie, nie z próbki.
--
-- STAN WYJŚCIOWY. `getAdPixelsAnalytics` pobierał surowe zdarzenia z limitem
-- 20 000 i liczył w pamięci. API oddaje najwyżej 1000 wierszy, więc od
-- tysięcznego zdarzenia panel zaniżał wizyty i konwersje, a flaga przycięcia
-- (próg 20 000) milczała.
--
-- CO DAJE TA FUNKCJA. Liczniki zgrupowane po dniu (UTC), zdarzeniu, zapisanej
-- liście platform i rodzaju konwersji. Rozkodowanie platform i sumy zostają
-- w `aggregateAdPixelRows`, więc nowa platforma nie wymaga zmiany SQL.
--
-- BEZPIECZEŃSTWO. SECURITY DEFINER z bramką `assert_admin_tenant()`: rola
-- admina i najemca z sesji, bez parametru najemcy. Nazwy zdarzeń są stałą
-- w ciele. Idempotentna.
CREATE OR REPLACE FUNCTION public.admin_ad_pixels_daily(p_since timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant uuid := public.assert_admin_tenant();
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'day', g.day, 'event_name', g.event_name, 'platforms', g.platforms,
             'conversion', g.conversion, 'count', g.hits
           ) ORDER BY g.day, g.event_name, g.platforms, g.conversion)
      FROM (
        SELECT to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
               e.event_name,
               CASE WHEN jsonb_typeof(e.meta -> 'platforms') = 'string'
                    THEN e.meta ->> 'platforms' END AS platforms,
               CASE WHEN jsonb_typeof(e.meta -> 'conversion') = 'string'
                    THEN e.meta ->> 'conversion' END AS conversion,
               count(*) AS hits
          FROM public.analytics_events e
         WHERE e.tenant_id = v_tenant
           AND e.event_name IN ('ad_pixel_visit', 'ad_pixel_conversion')
           AND e.created_at >= p_since
         GROUP BY 1, 2, 3, 4
      ) g
  ), '[]'::jsonb);
END;
$$;

COMMENT ON FUNCTION public.admin_ad_pixels_daily(timestamptz) IS
  'Lustro pikseli reklamowych najemcy wolajacego od p_since: liczniki po dniu (UTC), zdarzeniu, liscie platform i rodzaju konwersji. Bramka assert_admin_tenant(); nazwy zdarzen na stale w ciele.';

REVOKE EXECUTE ON FUNCTION public.admin_ad_pixels_daily(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ad_pixels_daily(timestamptz) TO authenticated, service_role;
