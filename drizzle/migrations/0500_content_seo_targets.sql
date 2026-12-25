-- migrations-mirror: supabase/migrations/20261225112000_content_seo_targets.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Cele redakcyjne treści: na jaką frazę pracuje wpis albo strona, jakimi
-- synonimami, na jakim etapie lejka i z jakim zamiarem wyszukiwania.
--
-- PO CO. Analiza treści w edytorze (docs/CONTENT_ANALYSIS.md) ocenia tytuł,
-- nagłówki, wstęp i adres WZGLĘDEM frazy, a wagi i wymagania dobiera do etapu
-- lejka. Tych czterech rzeczy nie da się odczytać z treści - podaje je
-- redaktor, a muszą przeżyć zamknięcie karty. Ta sama tabela pozwala wykryć
-- dwie treści walczące o jedną frazę.
--
-- DLACZEGO OSOBNA TABELA, a nie kolumny `posts`/`pages`. Strategia redakcji to
-- wewnętrzny dokument roboczy: wiersze opublikowanych treści czyta każdy gość,
-- więc nowe kolumny wymagałyby pilnowania w każdym publicznym odczycie. Tu
-- odczyt ma wyłącznie personel obszaru roboczego.
--
-- UPRAWNIENIA. Zapis ma ta sama osoba, która może zapisać samą treść: wpis -
-- `can_edit_post` (lustro polityki UPDATE na `posts`), strona - admin, redaktor
-- albo autor własnej strony (lustro polityki UPDATE na `pages`).

CREATE TABLE IF NOT EXISTS public.content_seo_targets (
  tenant_id     uuid        NOT NULL DEFAULT public.current_tenant_id()
                            REFERENCES public.tenants(id) ON DELETE CASCADE,
  entity_type   text        NOT NULL CHECK (entity_type IN ('post', 'page')),
  entity_id     uuid        NOT NULL,
  keyphrase_pl  text        CHECK (char_length(keyphrase_pl) <= 120),
  keyphrase_en  text        CHECK (char_length(keyphrase_en) <= 120),
  synonyms_pl   text[]      NOT NULL DEFAULT '{}' CHECK (cardinality(synonyms_pl) <= 10),
  synonyms_en   text[]      NOT NULL DEFAULT '{}' CHECK (cardinality(synonyms_en) <= 10),
  funnel_stage  text        CHECK (funnel_stage IN ('awareness', 'consideration', 'decision', 'retention')),
  search_intent text        CHECK (search_intent IN ('informational', 'commercial', 'transactional', 'navigational')),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid        DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  PRIMARY KEY (entity_type, entity_id)
);

COMMENT ON TABLE public.content_seo_targets IS
  'Cele redakcyjne treści (fraza, synonimy, etap lejka, zamiar). Czyta personel obszaru roboczego, '
  'zapisuje osoba uprawniona do edycji danej treści. Nie jest treścią publiczną.';

-- Szukanie tej samej frazy w innych treściach obszaru roboczego.
CREATE INDEX IF NOT EXISTS content_seo_targets_tenant_keyphrase_pl_idx
  ON public.content_seo_targets (tenant_id, lower(keyphrase_pl)) WHERE keyphrase_pl IS NOT NULL;
CREATE INDEX IF NOT EXISTS content_seo_targets_tenant_keyphrase_en_idx
  ON public.content_seo_targets (tenant_id, lower(keyphrase_en)) WHERE keyphrase_en IS NOT NULL;

ALTER TABLE public.content_seo_targets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.content_seo_targets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.content_seo_targets TO authenticated;
GRANT ALL ON public.content_seo_targets TO service_role;

CREATE OR REPLACE FUNCTION public.can_edit_seo_targets(_entity_type text, _entity_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE _entity_type
    WHEN 'post' THEN public.can_edit_post(_entity_id)
    WHEN 'page' THEN EXISTS (
      SELECT 1
        FROM public.pages g
       WHERE g.id = _entity_id
         AND g.tenant_id = public.current_tenant_id()
         AND (
           public.has_role(auth.uid(), 'admin'::public.app_role)
           OR public.has_role(auth.uid(), 'editor'::public.app_role)
           OR (public.has_role(auth.uid(), 'author'::public.app_role) AND g.author_id = auth.uid())
         )
    )
    ELSE false
  END
$$;

REVOKE ALL ON FUNCTION public.can_edit_seo_targets(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_seo_targets(text, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.can_edit_seo_targets(text, uuid) IS
  'Czy zalogowany może ustawić cele redakcyjne tej treści - ta sama osoba, która może zapisać treść.';

DROP POLICY IF EXISTS "seo targets staff read" ON public.content_seo_targets;
CREATE POLICY "seo targets staff read" ON public.content_seo_targets
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()) AND (SELECT public.is_staff()));

DROP POLICY IF EXISTS "seo targets content editor insert" ON public.content_seo_targets;
CREATE POLICY "seo targets content editor insert" ON public.content_seo_targets
  FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  );

DROP POLICY IF EXISTS "seo targets content editor update" ON public.content_seo_targets;
CREATE POLICY "seo targets content editor update" ON public.content_seo_targets
  FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  );

DROP POLICY IF EXISTS "seo targets content editor delete" ON public.content_seo_targets;
CREATE POLICY "seo targets content editor delete" ON public.content_seo_targets
  FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  );

-- Kto i kiedy - ustala baza, nie przeglądarka.
CREATE OR REPLACE FUNCTION public.stamp_content_seo_targets()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.stamp_content_seo_targets() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS content_seo_targets_stamp ON public.content_seo_targets;
CREATE TRIGGER content_seo_targets_stamp
  BEFORE INSERT OR UPDATE ON public.content_seo_targets
  FOR EACH ROW EXECUTE FUNCTION public.stamp_content_seo_targets();

-- Klucz obcy do dwóch tabel nie istnieje, więc sprząta wyzwalacz: usunięta
-- treść nie może dalej blokować swojej frazy innym.
CREATE OR REPLACE FUNCTION public.drop_content_seo_targets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.content_seo_targets
   WHERE entity_type = TG_ARGV[0] AND entity_id = OLD.id;
  RETURN OLD;
END
$$;

REVOKE ALL ON FUNCTION public.drop_content_seo_targets() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS posts_drop_seo_targets ON public.posts;
CREATE TRIGGER posts_drop_seo_targets
  AFTER DELETE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.drop_content_seo_targets('post');

DROP TRIGGER IF EXISTS pages_drop_seo_targets ON public.pages;
CREATE TRIGGER pages_drop_seo_targets
  AFTER DELETE ON public.pages
  FOR EACH ROW EXECUTE FUNCTION public.drop_content_seo_targets('page');
