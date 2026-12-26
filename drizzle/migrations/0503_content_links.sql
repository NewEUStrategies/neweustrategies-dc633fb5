-- migrations-mirror: supabase/migrations/20261226110000_content_links.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Mapa linków w treści, kolejka oceniania na serwerze i oznaczenie treści filarowych.
--
-- PO CO. Google odkrywa strony po linkach i zaleca, żeby do każdej ważnej
-- prowadził link przynajmniej z jednej innej. Do tej pory nie było z czego
-- policzyć, które treści nie mają żadnego, ani które linki w tekstach
-- prowadzą donikąd: linki siedzą w trzech modelach zapisu (HTML, bloki,
-- kreator). Zadanie `contentScan.server.ts` czyta opublikowaną treść raz,
-- zapisuje jej linki wewnętrzne i od razu ją ocenia.
--
-- CO POWSTAJE
--   * `content_links`        - linki wewnętrzne w tekście: skąd, w jakim języku,
--                              dokąd, z jakim tekstem,
--   * `content_scans`        - którą wersję treści i silnika już przeczytano,
--   * `content_scan_due(...)`- co czeka na przeczytanie,
--   * `content_seo_targets.pillar` - treść filarowa: najważniejsze teksty
--                              obszaru roboczego, pilnowane osobno,
--   * wyższa granica liczby synonimów.
--
-- CZY LINK DZIAŁA, NIE JEST ZAPISANE. Zależy od innych treści, przekierowań
-- i tras kodu, więc rozstrzyga się przy odczycie (`lib/seo/linkMap.ts`) -
-- zapisana odpowiedź zestarzałaby się po pierwszej zmianie adresu.

ALTER TABLE public.content_seo_targets
  ADD COLUMN IF NOT EXISTS pillar boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.content_seo_targets.pillar IS
  'Treść filarowa: jeden z najważniejszych tekstów obszaru roboczego.';

-- Dziesięć synonimów było granicą produktową. Zostaje sama ochrona przed
-- wklejeniem w pole całego dokumentu.
ALTER TABLE public.content_seo_targets
  DROP CONSTRAINT IF EXISTS content_seo_targets_synonyms_pl_check,
  DROP CONSTRAINT IF EXISTS content_seo_targets_synonyms_en_check;
ALTER TABLE public.content_seo_targets
  ADD CONSTRAINT content_seo_targets_synonyms_pl_check CHECK (cardinality(synonyms_pl) <= 200),
  ADD CONSTRAINT content_seo_targets_synonyms_en_check CHECK (cardinality(synonyms_en) <= 200);

-- ── Linki ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.content_links (
  tenant_id   uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('post', 'page')),
  source_id   uuid NOT NULL,
  lang        text NOT NULL CHECK (lang IN ('pl', 'en')),
  -- Ścieżka bez języka, zapytania i kotwicy, zawsze od `/`.
  target_path text NOT NULL CHECK (target_path LIKE '/%' AND char_length(target_path) <= 600),
  anchor      text NOT NULL DEFAULT '' CHECK (char_length(anchor) <= 200),
  PRIMARY KEY (source_type, source_id, lang, target_path)
);

COMMENT ON TABLE public.content_links IS
  'Linki wewnętrzne w treści opublikowanych wpisów i stron. Pisze wyłącznie serwer, czyta personel '
  'obszaru roboczego.';

CREATE INDEX IF NOT EXISTS content_links_target_idx
  ON public.content_links (tenant_id, target_path);

ALTER TABLE public.content_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.content_links FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.content_links TO authenticated;
GRANT ALL ON public.content_links TO service_role;

DROP POLICY IF EXISTS "content links staff read" ON public.content_links;
CREATE POLICY "content links staff read" ON public.content_links
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()) AND (SELECT public.is_staff()));

-- ── Stan czytania ───────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.content_scans (
  tenant_id          uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  entity_type        text        NOT NULL CHECK (entity_type IN ('post', 'page')),
  entity_id          uuid        NOT NULL,
  engine_version     smallint    NOT NULL CHECK (engine_version > 0),
  content_updated_at timestamptz NOT NULL,
  scanned_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id)
);

COMMENT ON TABLE public.content_scans IS
  'Ostatnie przeczytanie treści przez serwer: wersja treści i silnika. Pisze wyłącznie serwer, czyta '
  'personel obszaru roboczego.';

CREATE INDEX IF NOT EXISTS content_scans_tenant_idx ON public.content_scans (tenant_id);

ALTER TABLE public.content_scans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.content_scans FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.content_scans TO authenticated;
GRANT ALL ON public.content_scans TO service_role;

DROP POLICY IF EXISTS "content scans staff read" ON public.content_scans;
CREATE POLICY "content scans staff read" ON public.content_scans
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()) AND (SELECT public.is_staff()));

-- Co przeczytać: opublikowane treści bez stanu albo ze stanem starszej wersji
-- treści, celów lub silnika. Najpierw zmienione najpóźniej - na ich ocenę ktoś
-- właśnie czeka. `total` liczy całą kolejkę, żeby ekran pokazał postęp.
CREATE OR REPLACE FUNCTION public.content_scan_due(
  p_engine_version integer,
  p_tenant_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 20
)
RETURNS TABLE (tenant_id uuid, entity_type text, entity_id uuid, total bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT c.tenant_id, c.entity_type, c.id, count(*) OVER ()
    FROM (
      SELECT p.tenant_id, 'post'::text AS entity_type, p.id, p.updated_at
        FROM public.posts p
       WHERE p.status = 'published' AND p.deleted_at IS NULL
      UNION ALL
      SELECT g.tenant_id, 'page', g.id, g.updated_at
        FROM public.pages g
       WHERE g.status = 'published' AND g.deleted_at IS NULL
    ) c
    LEFT JOIN public.content_scans s
           ON s.entity_type = c.entity_type AND s.entity_id = c.id
    LEFT JOIN public.content_seo_targets t
           ON t.entity_type = c.entity_type AND t.entity_id = c.id
   WHERE (p_tenant_id IS NULL OR c.tenant_id = p_tenant_id)
     AND (s.entity_id IS NULL
          OR s.engine_version <> p_engine_version
          OR s.content_updated_at < c.updated_at
          OR t.updated_at > s.scanned_at)
   ORDER BY c.updated_at DESC, c.id
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 200)
$$;

COMMENT ON FUNCTION public.content_scan_due(integer, uuid, integer) IS
  'Opublikowane treści czekające na przeczytanie i ocenę przez serwer. Tylko service_role.';

REVOKE ALL ON FUNCTION public.content_scan_due(integer, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.content_scan_due(integer, uuid, integer) TO service_role;

-- Usunięta treść zabiera także swoje linki i stan czytania.
CREATE OR REPLACE FUNCTION public.drop_content_seo_targets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.content_seo_targets
   WHERE entity_type = TG_ARGV[0] AND entity_id = OLD.id;
  DELETE FROM public.content_scores
   WHERE entity_type = TG_ARGV[0] AND entity_id = OLD.id;
  DELETE FROM public.content_changes
   WHERE entity_type = TG_ARGV[0] AND entity_id = OLD.id;
  DELETE FROM public.content_links
   WHERE source_type = TG_ARGV[0] AND source_id = OLD.id;
  DELETE FROM public.content_scans
   WHERE entity_type = TG_ARGV[0] AND entity_id = OLD.id;
  RETURN OLD;
END
$$;

REVOKE ALL ON FUNCTION public.drop_content_seo_targets() FROM PUBLIC, anon, authenticated;
