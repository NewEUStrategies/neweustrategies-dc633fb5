-- migrations-mirror: supabase/migrations/20261225110200_admin_footer_analytics.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Kliknięcia i zapisy w stopce liczone w bazie, nie z próbki.
--
-- STAN WYJŚCIOWY. `getFooterAnalytics` pobierał surowe zdarzenia z limitem
-- 10 000 i liczył w pamięci. API oddaje najwyżej 1000 wierszy, więc rozbicia
-- pokazywały 667 kliknięć linków zamiast 2000 i 333 zapisy zamiast 1000, choć
-- suma okna nad nimi (osobny COUNT) była prawdziwa.
--
-- CO DAJE TA FUNKCJA. Jeden wiersz wyniku (jsonb): liczniki czterech zdarzeń
-- stopki, sto najczęstszych par zdarzenie + adres i rozkład dzienny w UTC.
-- Adres = `meta.href`, a bez niego `entity_id`; etykieta i grupa pochodzą
-- z najnowszego zdarzenia pary - jak w dotychczasowej agregacji.
--
-- BEZPIECZEŃSTWO. SECURITY DEFINER z bramką `assert_admin_tenant()`: rola
-- admina i najemca z sesji, bez parametru najemcy. Nazwy zdarzeń są stałą
-- w ciele, więc funkcja nie otwiera innych zdarzeń analityki. Idempotentna.
CREATE OR REPLACE FUNCTION public.admin_footer_analytics(p_since timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant uuid := public.assert_admin_tenant();
BEGIN
  RETURN (
    WITH named AS MATERIALIZED (
      SELECT e.id, e.event_name, e.created_at, e.meta,
             coalesce(
               CASE WHEN jsonb_typeof(e.meta -> 'href') = 'string'
                    THEN nullif(e.meta ->> 'href', '') END,
               nullif(e.entity_id, ''),
               '-'
             ) AS href
        FROM public.analytics_events e
       WHERE e.tenant_id = v_tenant
         AND e.event_name IN ('footer_link_click', 'footer_legal_click',
                              'footer_newsletter_click', 'footer_newsletter_signup')
         AND e.created_at >= p_since
    ),
    links AS (
      SELECT n.event_name, n.href, count(*) AS clicks, max(n.created_at) AS last_at,
             (array_agg(n.meta ORDER BY n.created_at DESC, n.id DESC))[1] AS meta
        FROM named n
       GROUP BY n.event_name, n.href
       ORDER BY count(*) DESC, max(n.created_at) DESC, n.event_name, n.href
       LIMIT 100
    ),
    daily AS (
      SELECT to_char(n.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
             count(*) FILTER (WHERE n.event_name <> 'footer_newsletter_signup') AS clicks,
             count(*) FILTER (WHERE n.event_name =  'footer_newsletter_signup') AS signups
        FROM named n
       GROUP BY 1
    )
    SELECT jsonb_build_object(
      'totals', (
        SELECT jsonb_build_object(
                 'total',              count(*),
                 'link_clicks',        count(*) FILTER (WHERE event_name = 'footer_link_click'),
                 'legal_clicks',       count(*) FILTER (WHERE event_name = 'footer_legal_click'),
                 'newsletter_clicks',  count(*) FILTER (WHERE event_name = 'footer_newsletter_click'),
                 'newsletter_signups', count(*) FILTER (WHERE event_name = 'footer_newsletter_signup')
               )
          FROM named
      ),
      'rows', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
                 'event_name', l.event_name,
                 'href', l.href,
                 'label', coalesce(CASE WHEN jsonb_typeof(l.meta -> 'label') = 'string'
                                        THEN nullif(l.meta ->> 'label', '') END, l.href),
                 'group', coalesce(CASE WHEN jsonb_typeof(l.meta -> 'group') = 'string'
                                        THEN nullif(l.meta ->> 'group', '') END, 'unknown'),
                 'clicks', l.clicks,
                 'last_at', l.last_at
               ) ORDER BY l.clicks DESC, l.last_at DESC, l.event_name, l.href)
          FROM links l
      ), '[]'::jsonb),
      'daily', coalesce((
        SELECT jsonb_agg(jsonb_build_object('date', d.date, 'clicks', d.clicks, 'signups', d.signups)
                         ORDER BY d.date)
          FROM daily d
      ), '[]'::jsonb)
    )
  );
END;
$$;

COMMENT ON FUNCTION public.admin_footer_analytics(timestamptz) IS
  'Zdarzenia stopki najemcy wolajacego od p_since: liczniki, top 100 linkow i rozklad dzienny (UTC). Bramka assert_admin_tenant(); nazwy zdarzen na stale w ciele.';

REVOKE EXECUTE ON FUNCTION public.admin_footer_analytics(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_footer_analytics(timestamptz) TO authenticated, service_role;
