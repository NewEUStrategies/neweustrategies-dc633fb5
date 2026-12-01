-- migrations-mirror: supabase/migrations/20261130230200_search_headlines_public_only.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Fragmenty wyników wyszukiwarki nie cytują treści chronionej (skan bezpieczeństwa 2026-11-30).
--
-- Defekt. search_posts (STABLE SECURITY DEFINER, EXECUTE dla anon) liczy dla
-- każdego trafienia headline_pl/en przez ts_headline z zajawki ORAZ z treści
-- (content_pl/en, do 4000 znaków), niezależnie od trybu dostępu wpisu. Fragment
-- ma do 28 słów dosłownego tekstu wokół szukanej frazy, a /search i /publications
-- pokazują go każdemu. Kolejne zapytania pozwalały więc anonimowi wydobyć
-- znaczną część treści na hasło, płatnej i członkowskiej z pominięciem
-- has_content_access i hasła. Poprzednia migracja odbiera bezpośredni odczyt
-- kolumn treści; ta zamyka drogę przez wyszukiwarkę.
--
-- Naprawa. Fragment bierze tekst treści wyłącznie z wpisów publicznych
-- (eff_access = 'public'); dla members/paid/password powstaje z samej zajawki,
-- którą czytelnik i tak widzi na karcie wpisu. Dopasowanie i ranking bez zmian
-- (search_vector nadal indeksuje treść, a odczyt tej kolumny klient traci
-- w 20261130230100) - wyszukiwarka dalej znajduje wpisy chronione, tylko ich nie cytuje.
--
-- Ciało = ostatnia definicja z 20261003100100_search_posts_offset.sql, zmienione
-- są WYŁĄCZNIE dwa wyrażenia źródła headline'u i komentarz funkcji. Sygnatura
-- i typ zwracany bez zmian, więc CREATE OR REPLACE nie zakłada przeciążenia
-- (PGRST203) i zachowuje ACL; REVOKE/GRANT powtórzone bez założeń o stanie.
-- Bezpieczne do ponownego wykonania.

CREATE OR REPLACE FUNCTION public.search_posts(
  _q text DEFAULT NULL, _limit int DEFAULT 80, _author uuid DEFAULT NULL,
  _date_from timestamptz DEFAULT NULL, _date_to timestamptz DEFAULT NULL,
  _category uuid DEFAULT NULL, _terms uuid[] DEFAULT NULL,
  _format text DEFAULT NULL, _lang text DEFAULT NULL, _access text DEFAULT NULL,
  _sort text DEFAULT 'relevance', _match text DEFAULT 'all', _in text DEFAULT 'all',
  _term_groups jsonb DEFAULT NULL,
  _offset int DEFAULT 0
) RETURNS TABLE (
  id uuid, slug text, title_pl text, title_en text,
  excerpt_pl text, excerpt_en text, cover_image_url text,
  published_at timestamptz, parent_page_id uuid, author_id uuid, rank real,
  headline_pl text, headline_en text,
  post_format text, access_mode text, fuzzy boolean, total_count bigint
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
  WITH RECURSIVE ctx AS (
    SELECT coalesce(public.current_tenant_id(), public.public_tenant_id()) AS tid
  ),
  tq AS (SELECT public.nes_search_tsquery_adv(_q, _match) AS q),
  nq AS (SELECT public.nes_search_positive_rest(_q) AS q),
  term_tree AS (
    SELECT t.term_id AS root, t.term_id AS match_id, 0 AS depth
      FROM unnest(coalesce(_terms, '{}'::uuid[])) AS t(term_id)
    UNION ALL
    SELECT tt.root, c.id, tt.depth + 1
      FROM public.categories c
      JOIN term_tree tt ON c.parent_id = tt.match_id
     WHERE tt.depth < 10
  ),
  base AS (
    SELECT p.id, p.slug, p.title_pl, p.title_en, p.excerpt_pl, p.excerpt_en,
           p.cover_image_url, p.published_at, p.parent_page_id, p.author_id,
           p.post_format, p.search_vector,
           coalesce(ca.mode::text, 'public') AS eff_access
      FROM public.posts p
      JOIN ctx ON p.tenant_id = ctx.tid
      LEFT JOIN public.content_access ca
        ON ca.entity_type = 'post' AND ca.entity_id = p.id
     WHERE p.status = 'published' AND p.deleted_at IS NULL
       AND (_author IS NULL OR p.author_id = _author)
       AND (_date_from IS NULL OR p.published_at >= _date_from)
       AND (_date_to IS NULL OR p.published_at <= _date_to)
       AND (_category IS NULL OR EXISTS (
             SELECT 1 FROM public.post_categories pc
              WHERE pc.post_id = p.id AND pc.category_id = _category))
       AND (_format IS NULL OR p.post_format = _format)
       AND (_lang IS NULL
            OR (_lang = 'pl' AND btrim(p.title_pl) <> '')
            OR (_lang = 'en' AND btrim(p.title_en) <> ''))
       AND (_access IS NULL OR coalesce(ca.mode::text, 'public') = _access)
       AND (_terms IS NULL OR NOT EXISTS (
             SELECT 1 FROM unnest(_terms) AS req(term_id)
              WHERE NOT EXISTS (
                SELECT 1 FROM public.post_categories pc
                JOIN term_tree tt
                  ON tt.match_id = pc.category_id AND tt.root = req.term_id
                WHERE pc.post_id = p.id)))
       AND (_term_groups IS NULL OR (
             public.nes_post_matches_term_group(p.id, _term_groups->>'category')
         AND public.nes_post_matches_term_group(p.id, _term_groups->>'pub_type')
         AND public.nes_post_matches_term_group(p.id, _term_groups->>'region')
         AND public.nes_post_matches_term_group(p.id, _term_groups->>'topic')
         AND public.nes_post_matches_term_group(p.id, _term_groups->>'project')
         AND public.nes_post_matches_term_group(p.id, _term_groups->>'series')
         AND public.nes_post_matches_term_group(p.id, _term_groups->>'organization')))
  ),
  fts AS (
    SELECT b.*, ts_rank_cd(b.search_vector, tq.q)::real AS rank, false AS fuzzy
      FROM base b, tq
     WHERE tq.q IS NOT NULL AND b.search_vector @@ tq.q
       AND (_in IS DISTINCT FROM 'title'
            OR to_tsvector('simple', unaccent(
                 coalesce(b.title_pl, '') || ' ' || coalesce(b.title_en, ''))) @@ tq.q)
  ),
  trgm AS (
    SELECT b.*,
           GREATEST(
             word_similarity(nq.q, unaccent(lower(coalesce(b.title_pl, '')))),
             word_similarity(nq.q, unaccent(lower(coalesce(b.title_en, ''))))
           )::real AS rank, true AS fuzzy
      FROM base b, nq
     WHERE length(nq.q) >= 4 AND NOT EXISTS (SELECT 1 FROM fts)
       AND GREATEST(
             word_similarity(nq.q, unaccent(lower(coalesce(b.title_pl, '')))),
             word_similarity(nq.q, unaccent(lower(coalesce(b.title_en, ''))))
           ) > 0.3
  ),
  browse AS (
    SELECT b.*, 0::real AS rank, false AS fuzzy FROM base b, nq WHERE nq.q = ''
  ),
  hits AS (
    SELECT * FROM fts UNION ALL SELECT * FROM trgm UNION ALL SELECT * FROM browse
  ),
  pop AS (
    SELECT v.post_id, count(*) AS views FROM public.post_views v
     WHERE _sort = 'popular' AND v.viewed_at > now() - interval '90 days'
     GROUP BY v.post_id
  ),
  ranked AS (
    SELECT h.id, h.slug, h.title_pl, h.title_en, h.excerpt_pl, h.excerpt_en,
           h.cover_image_url, h.published_at, h.parent_page_id, h.author_id,
           h.post_format, h.eff_access, h.rank, h.fuzzy,
           (count(*) OVER ())::bigint AS total_count,
           row_number() OVER (ORDER BY
             CASE WHEN _sort = 'popular' THEN coalesce(pop.views, 0) END DESC NULLS LAST,
             CASE WHEN coalesce(_sort, 'relevance') NOT IN ('newest','popular') THEN h.rank END DESC NULLS LAST,
             h.published_at DESC NULLS LAST, h.id
           ) AS rn
      FROM hits h LEFT JOIN pop ON pop.post_id = h.id
  ),
  -- Widełki okna: limit jak dotąd (1..200), offset 0..10000 (ujemny i NULL = 0).
  bounds AS (
    SELECT GREATEST(LEAST(_limit, 200), 1) AS lim,
           GREATEST(0, LEAST(coalesce(_offset, 0), 10000)) AS off
  ),
  page AS (
    SELECT r.* FROM ranked r, bounds b
     WHERE r.rn > b.off AND r.rn <= b.off + b.lim
  )
  SELECT pg.id, pg.slug, pg.title_pl, pg.title_en, pg.excerpt_pl, pg.excerpt_en,
         pg.cover_image_url, pg.published_at, pg.parent_page_id, pg.author_id,
         pg.rank,
         CASE WHEN tq.q IS NOT NULL AND NOT pg.fuzzy THEN ts_headline(
           'simple',
           left(coalesce(pg.excerpt_pl, '') || ' ' ||
                CASE WHEN pg.eff_access = 'public'
                     THEN regexp_replace(coalesce(p.content_pl, ''), '<[^>]+>', ' ', 'g')
                     ELSE '' END, 4000),
           tq.q,
           'StartSel=[[[, StopSel=]]], MaxWords=28, MinWords=12, ShortWord=2, MaxFragments=1'
         ) END AS headline_pl,
         CASE WHEN tq.q IS NOT NULL AND NOT pg.fuzzy THEN ts_headline(
           'simple',
           left(coalesce(pg.excerpt_en, '') || ' ' ||
                CASE WHEN pg.eff_access = 'public'
                     THEN regexp_replace(coalesce(p.content_en, ''), '<[^>]+>', ' ', 'g')
                     ELSE '' END, 4000),
           tq.q,
           'StartSel=[[[, StopSel=]]], MaxWords=28, MinWords=12, ShortWord=2, MaxFragments=1'
         ) END AS headline_en,
         pg.post_format, pg.eff_access AS access_mode, pg.fuzzy, pg.total_count
    FROM page pg JOIN public.posts p ON p.id = pg.id CROSS JOIN tq
   ORDER BY pg.rn;
$$;

REVOKE ALL ON FUNCTION public.search_posts(
  text, int, uuid, timestamptz, timestamptz, uuid, uuid[], text, text, text, text, text, text, jsonb,
  int
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_posts(
  text, int, uuid, timestamptz, timestamptz, uuid, uuid[], text, text, text, text, text, text, jsonb,
  int
) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.search_posts(
  text, int, uuid, timestamptz, timestamptz, uuid, uuid[], text, text, text, text, text, text, jsonb,
  int
) IS
  'Fasetowe wyszukiwanie archiwum v8: jak v7 (_offset 0..10000, okno rn > _offset AND '
  'rn <= _offset + _limit (1..200), total_count = liczność CAŁEGO zbioru trafień przed cięciem '
  'strony), a headline_pl/en bierze tekst treści WYŁĄCZNIE z wpisów publicznych - dla trybów '
  'members/paid/password fragment powstaje z samej zajawki.';
