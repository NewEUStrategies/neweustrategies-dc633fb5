-- migrations-mirror: supabase/migrations/20261226150000_seo_digest.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Cotygodniowe podsumowanie SEO na e-mail: zapis i zajmowanie wysyłki.
--
-- PO CO. Ocena treści i mapa linków mówią prawdę tylko temu, kto na nie wejdzie.
-- Zepsuty link albo spadek oceny po poprawce potrafi czekać miesiącami.
-- W poniedziałek rano zapisana osoba dostaje listę tego, co wymaga ręki.
--
-- CO POWSTAJE
--   * `seo_digest_subscriptions`      - kto chce podsumowanie i w jakim języku;
--                                       wiersz istnieje = zgoda, usunięcie = wypis,
--   * `claim_seo_digests(...)`        - komu należy się wysyłka w tym tygodniu,
--   * `content_scores_since(...)`     - oceny z ostatnich dni i ocena sprzed nich.
--
-- KTO DOSTAJE. Tylko osoba, która w chwili wysyłki nadal należy do personelu
-- tego obszaru roboczego i ma potwierdzony adres. Odebranie roli kończy wysyłkę
-- bez żadnej dodatkowej czynności.

CREATE TABLE IF NOT EXISTS public.seo_digest_subscriptions (
  user_id    uuid        NOT NULL DEFAULT auth.uid()
                         REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id  uuid        NOT NULL DEFAULT public.current_tenant_id()
                         REFERENCES public.tenants(id) ON DELETE CASCADE,
  lang       text        NOT NULL CHECK (lang IN ('pl', 'en')),
  -- Poniedziałek ostatniego obsłużonego tygodnia. Wartość początkowa to bieżący
  -- tydzień, więc pierwsza wiadomość przychodzi w najbliższy poniedziałek.
  last_week  date        NOT NULL
                         DEFAULT date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw')::date,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Osoba przeniesiona do innego obszaru roboczego zapisuje się w nim od nowa.
  PRIMARY KEY (user_id, tenant_id)
);

COMMENT ON TABLE public.seo_digest_subscriptions IS
  'Zapisy na cotygodniowe podsumowanie SEO. Wiersz należy do osoby, która go założyła; '
  'usunięcie wiersza to wypis.';

ALTER TABLE public.seo_digest_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seo_digest_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.seo_digest_subscriptions TO authenticated;
-- Osobę, obszar roboczy i tydzień ustala baza, nie przeglądarka.
GRANT INSERT (lang) ON public.seo_digest_subscriptions TO authenticated;
GRANT ALL ON public.seo_digest_subscriptions TO service_role;

DROP POLICY IF EXISTS "seo digest own read" ON public.seo_digest_subscriptions;
CREATE POLICY "seo digest own read" ON public.seo_digest_subscriptions
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND tenant_id = (SELECT public.current_tenant_id())
  );

DROP POLICY IF EXISTS "seo digest staff subscribe" ON public.seo_digest_subscriptions;
CREATE POLICY "seo digest staff subscribe" ON public.seo_digest_subscriptions
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND tenant_id = (SELECT public.current_tenant_id())
    AND (SELECT public.is_staff())
  );

DROP POLICY IF EXISTS "seo digest own unsubscribe" ON public.seo_digest_subscriptions;
CREATE POLICY "seo digest own unsubscribe" ON public.seo_digest_subscriptions
  FOR DELETE TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND tenant_id = (SELECT public.current_tenant_id())
  );

-- ── Kolejka wysyłki ─────────────────────────────────────────────────────────
-- Od poniedziałku 7:00 czasu polskiego do końca tygodnia: awaria w poniedziałek
-- rano opóźnia wiadomość, a nie kasuje jej. `week` jest kluczem jednej wysyłki.
CREATE OR REPLACE FUNCTION public.claim_seo_digests(p_limit integer DEFAULT 20)
RETURNS TABLE (user_id uuid, tenant_id uuid, lang text, email text, display_name text, week date)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH moment AS (
    SELECT date_trunc('week', now() AT TIME ZONE 'Europe/Warsaw' - interval '7 hours')::date AS week
  ),
  due AS (
    SELECT s.user_id, s.tenant_id
      FROM public.seo_digest_subscriptions s
      JOIN auth.users u ON u.id = s.user_id
      JOIN public.profiles p ON p.id = s.user_id AND p.tenant_id = s.tenant_id
     WHERE s.last_week < (SELECT m.week FROM moment m)
       AND u.email_confirmed_at IS NOT NULL
       AND coalesce(u.email, '') <> ''
       AND (u.banned_until IS NULL OR u.banned_until < now())
       AND EXISTS (
         SELECT 1 FROM public.user_roles r
          WHERE r.user_id = s.user_id
            AND r.tenant_id = s.tenant_id
            AND r.role IN ('admin', 'editor', 'author')
       )
     ORDER BY s.tenant_id, s.user_id
     LIMIT LEAST(GREATEST(coalesce(p_limit, 20), 1), 100)
       FOR UPDATE OF s SKIP LOCKED
  )
  UPDATE public.seo_digest_subscriptions s
     SET last_week = m.week
    FROM due d, moment m, auth.users u, public.profiles p
   WHERE s.user_id = d.user_id AND s.tenant_id = d.tenant_id
     AND u.id = s.user_id AND p.id = s.user_id
  RETURNING s.user_id, s.tenant_id, s.lang, u.email::text, p.display_name, s.last_week
$$;

COMMENT ON FUNCTION public.claim_seo_digests(integer) IS
  'Zajmuje cotygodniowe podsumowania SEO należne od poniedziałku 7:00 czasu polskiego. Oddaje tylko '
  'osoby nadal należące do personelu, z potwierdzonym adresem. Wyłącznie dla serwera.';

REVOKE ALL ON FUNCTION public.claim_seo_digests(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_seo_digests(integer) TO service_role;

-- ── Oceny z ostatnich dni ───────────────────────────────────────────────────
-- `previous` to ostatnia ocena sprzed `p_since` wystawiona TĄ SAMĄ wersją
-- silnika: zmiana reguł nie może wyglądać jak pogorszenie tekstu.
CREATE OR REPLACE FUNCTION public.content_scores_since(p_tenant_id uuid, p_since date)
RETURNS TABLE (entity_type text, entity_id uuid, lang text, score smallint, previous smallint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT l.entity_type, l.entity_id, l.lang, l.score, b.score
    FROM (
      SELECT DISTINCT ON (s.entity_type, s.entity_id, s.lang) s.*
        FROM public.content_scores s
       WHERE s.tenant_id = p_tenant_id
       ORDER BY s.entity_type, s.entity_id, s.lang, s.scored_on DESC
    ) l
    LEFT JOIN LATERAL (
      SELECT o.score
        FROM public.content_scores o
       WHERE o.entity_type = l.entity_type AND o.entity_id = l.entity_id AND o.lang = l.lang
         AND o.engine_version = l.engine_version
         AND o.scored_on < p_since
       ORDER BY o.scored_on DESC
       LIMIT 1
    ) b ON true
   WHERE l.scored_on >= p_since AND l.score IS NOT NULL
$$;

COMMENT ON FUNCTION public.content_scores_since(uuid, date) IS
  'Najnowsza ocena każdej treści ocenionej od p_since i ostatnia wcześniejsza ocena tej samej wersji '
  'silnika. Wyłącznie dla serwera.';

REVOKE ALL ON FUNCTION public.content_scores_since(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.content_scores_since(uuid, date) TO service_role;
