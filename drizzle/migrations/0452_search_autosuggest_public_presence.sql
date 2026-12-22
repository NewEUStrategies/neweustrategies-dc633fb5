-- migrations-mirror: supabase/migrations/20261222170300_search_autosuggest_public_presence.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Podpowiedzi wyszukiwarki: niezalogowany widzi tylko osoby z publiczną obecnością.
--
-- PRZYCZYNA. `search_autosuggest` podpowiada osoby według samego `profiles.discoverable`, a może ją
--   wołać każdy, także bez logowania. Włączenie widoczności konta oddawało więc imię, nazwisko
--   i adres profilu zwykłego uczestnika anonimowym odwiedzającym, choć `profiles_public` tej osoby
--   im nie pokazuje, a zdanie przy zgodzie mówi o zalogowanych użytkownikach. Od 20261222170000
--   tę zgodę można włączyć jednym kliknięciem na stronie wydarzenia, więc zdanie musi być prawdą.
-- ROZWIĄZANIE. Bez logowania osoba wraca tylko z publiczną obecnością
--   (`profile_has_public_presence`: rola redakcyjna, odznaka eksperta, publiczny profil autorski
--   lub prelegenta, publikacje, prowadzone wydarzenia). Zalogowani widzą to samo, co dotąd.
--   Warunek działa po dopasowaniu nazwiska, bo ta funkcja jest droga (COST 400), a podpowiedzi
--   liczą się przy każdym znaku.
-- Danych nie zmienia. Bezpieczna do ponownego uruchomienia.

CREATE OR REPLACE FUNCTION public.search_autosuggest(_q text, _limit integer DEFAULT 8)
 RETURNS TABLE(kind text, id uuid, slug text, label_pl text, label_en text, parent_page_id uuid, score real)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH ctx AS (
    SELECT coalesce(public.current_tenant_id(), public.public_tenant_id()) AS tid
  ),
  nq AS (
    SELECT
      unaccent(lower(btrim(coalesce(_q, '')))) AS q,
      length(unaccent(lower(btrim(coalesce(_q, ''))))) AS qlen
  ),
  scored AS (
    SELECT
      coalesce(c.kind, 'category')::text AS kind,
      c.id, c.slug, c.name_pl AS label_pl, c.name_en AS label_en,
      NULL::uuid AS parent_page_id,
      public._suggest_score(nq.q, c.name_pl, c.name_en) AS score
    FROM public.categories c, ctx, nq
    WHERE nq.qlen >= 2 AND c.tenant_id = ctx.tid

    UNION ALL
    SELECT 'author'::text, pr.id, pr.slug,
      coalesce(pr.display_name, 'Autor'),
      coalesce(pr.display_name, 'Author'),
      NULL::uuid,
      public._suggest_score(nq.q, pr.display_name, pr.display_name)
    FROM public.profiles pr, ctx, nq
    WHERE nq.qlen >= 2
      AND pr.discoverable = true
      AND pr.tenant_id = ctx.tid

    UNION ALL
    SELECT 'post'::text, p.id, p.slug, p.title_pl, p.title_en, p.parent_page_id,
      public._suggest_score(nq.q, p.title_pl, p.title_en)
    FROM public.posts p, ctx, nq
    WHERE nq.qlen >= 2
      AND p.tenant_id = ctx.tid
      AND p.status = 'published'
      AND p.deleted_at IS NULL

    UNION ALL
    SELECT 'page'::text, pg.id, pg.slug,
      coalesce(pg.title_pl, pg.title_en, pg.slug),
      coalesce(pg.title_en, pg.title_pl, pg.slug),
      NULL::uuid,
      public._suggest_score(nq.q, pg.title_pl, pg.title_en)
    FROM public.pages pg, ctx, nq
    WHERE nq.qlen >= 2
      AND pg.tenant_id = ctx.tid
      AND pg.status = 'published'

    UNION ALL
    SELECT 'company'::text, mo.id, mo.slug,
      mo.name, mo.name,
      NULL::uuid,
      public._suggest_score(nq.q, mo.name, mo.name)
    FROM public.member_organizations mo, ctx, nq
    WHERE nq.qlen >= 2
      AND mo.tenant_id = ctx.tid
      AND coalesce(mo.status, 'active') <> 'archived'
  )
  SELECT kind, id, slug, label_pl, label_en, parent_page_id, score::real
  FROM scored
  WHERE score > 0
    AND (
      kind <> 'author'
      OR auth.uid() IS NOT NULL
      OR public.profile_has_public_presence(id, (SELECT tid FROM ctx))
    )
  ORDER BY score DESC, label_pl
  LIMIT GREATEST(LEAST(_limit, 20), 1);
$function$;

REVOKE ALL ON FUNCTION public.search_autosuggest(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_autosuggest(text, integer) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.search_autosuggest(text, integer) IS
  'Podpowiedzi wyszukiwarki: kategorie, osoby, wpisy, strony, organizacje. Osoba wymaga discoverable = true, a dla niezalogowanego takze publicznej obecnosci (profile_has_public_presence).';
