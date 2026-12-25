-- migrations-mirror: supabase/migrations/20261226130000_entity_seo.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Pola SEO wydarzeń, kategorii, programów i profili autorów: tytuł i opis do
-- wyników wyszukiwania oraz zakaz indeksowania - to, co wpisy i strony mają od
-- dawna we własnych kolumnach `seo_*`.
--
-- DLACZEGO OSOBNA TABELA, a nie kolumny czterech tabel. Kod wchodzi na
-- produkcję przed migracją, a odczyt nieistniejącej kolumny wywróciłby
-- publiczną stronę wydarzenia czy kategorii. Osobna tabela czytana osobną
-- funkcją może nie istnieć: strona pokazuje wtedy to, co dotychczas.
--
-- `entity_id` to klucz wiersza we WŁASNEJ tabeli encji; dla autora jest to
-- `author_profiles.id`, nie konto - uprawnienia i sprzątanie dotyczą wtedy
-- dokładnie tego wiersza, z którego bierze się treść profilu.
--
-- UPRAWNIENIA. Zapis ma ta sama osoba, która może zapisać samą encję (lustro
-- polityk UPDATE): wydarzenia, kategorie i programy - administracja i redakcja,
-- profil autora - administracja albo jego właściciel należący do personelu.
-- Gość nie czyta tabeli wcale: dostaje tylko pola strony, którą i tak widzi.

CREATE TABLE IF NOT EXISTS public.entity_seo (
  tenant_id          uuid        NOT NULL DEFAULT public.current_tenant_id()
                                 REFERENCES public.tenants(id) ON DELETE CASCADE,
  entity_type        text        NOT NULL
                                 CHECK (entity_type IN ('event', 'category', 'program', 'author')),
  entity_id          uuid        NOT NULL,
  -- Granice techniczne, te same co dla pól SEO wpisów (`src/lib/seo/limits.ts`).
  -- O długości widocznej w Google mówi miernik w panelu, nie baza.
  seo_title_pl       text        CHECK (char_length(seo_title_pl) <= 160),
  seo_title_en       text        CHECK (char_length(seo_title_en) <= 160),
  seo_description_pl text        CHECK (char_length(seo_description_pl) <= 320),
  seo_description_en text        CHECK (char_length(seo_description_en) <= 320),
  seo_noindex        boolean     NOT NULL DEFAULT false,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         uuid        DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  PRIMARY KEY (entity_type, entity_id)
);

COMMENT ON TABLE public.entity_seo IS
  'Tytuł, opis i zakaz indeksowania dla wydarzeń, kategorii, programów i profili autorów. '
  'Czyta personel obszaru roboczego, zapisuje osoba uprawniona do edycji danej encji; '
  'strona publiczna czyta przez public_entity_seo().';

-- Mapa witryny pyta o encje wyłączone z indeksu w jednym obszarze roboczym.
CREATE INDEX IF NOT EXISTS entity_seo_noindex_idx
  ON public.entity_seo (tenant_id, entity_type) WHERE seo_noindex;

ALTER TABLE public.entity_seo ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.entity_seo FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.entity_seo TO authenticated;
GRANT ALL ON public.entity_seo TO service_role;

-- Cele redakcyjne (fraza, etap lejka, zamiar) dostają te same cztery typy.
-- Historia ocen, dziennik zmian i skutki czytania zostają przy wpisach i stronach.
ALTER TABLE public.content_seo_targets
  DROP CONSTRAINT IF EXISTS content_seo_targets_entity_type_check;
ALTER TABLE public.content_seo_targets
  ADD CONSTRAINT content_seo_targets_entity_type_check
  CHECK (entity_type IN ('post', 'page', 'event', 'category', 'program', 'author'));

CREATE OR REPLACE FUNCTION public.can_edit_seo_targets(_entity_type text, _entity_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN _entity_type = 'post' THEN public.can_edit_post(_entity_id)
    WHEN _entity_type = 'page' THEN EXISTS (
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
    WHEN _entity_type IN ('event', 'category', 'program') THEN
      (
        public.has_role(auth.uid(), 'admin'::public.app_role)
        OR public.has_role(auth.uid(), 'editor'::public.app_role)
      )
      AND CASE _entity_type
        WHEN 'event' THEN EXISTS (
          SELECT 1 FROM public.events e
           WHERE e.id = _entity_id AND e.tenant_id = public.current_tenant_id())
        WHEN 'category' THEN EXISTS (
          SELECT 1 FROM public.categories c
           WHERE c.id = _entity_id AND c.tenant_id = public.current_tenant_id())
        ELSE EXISTS (
          SELECT 1 FROM public.programs p
           WHERE p.id = _entity_id AND p.tenant_id = public.current_tenant_id())
      END
    WHEN _entity_type = 'author' THEN EXISTS (
      SELECT 1
        FROM public.author_profiles ap
       WHERE ap.id = _entity_id
         AND ap.tenant_id = public.current_tenant_id()
         AND (
           public.has_role(auth.uid(), 'admin'::public.app_role)
           OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
           -- Polityka samego profilu nie wymaga od właściciela roli; tu wymagamy
           -- personelu, bo odczyt tej tabeli i całego narzędzia ma tylko on.
           OR (ap.user_id = auth.uid() AND public.is_staff())
         )
    )
    ELSE false
  END
$$;

REVOKE ALL ON FUNCTION public.can_edit_seo_targets(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_seo_targets(text, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.can_edit_seo_targets(text, uuid) IS
  'Czy zalogowany może ustawić pola SEO i cele redakcyjne tej treści albo encji - '
  'ta sama osoba, która może ją zapisać.';

DROP POLICY IF EXISTS "entity seo staff read" ON public.entity_seo;
CREATE POLICY "entity seo staff read" ON public.entity_seo
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()) AND (SELECT public.is_staff()));

DROP POLICY IF EXISTS "entity seo editor insert" ON public.entity_seo;
CREATE POLICY "entity seo editor insert" ON public.entity_seo
  FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  );

DROP POLICY IF EXISTS "entity seo editor update" ON public.entity_seo;
CREATE POLICY "entity seo editor update" ON public.entity_seo
  FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  );

DROP POLICY IF EXISTS "entity seo editor delete" ON public.entity_seo;
CREATE POLICY "entity seo editor delete" ON public.entity_seo
  FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND public.can_edit_seo_targets(entity_type, entity_id)
  );

-- Kto i kiedy - ustala baza, tym samym wyzwalaczem co cele redakcyjne.
DROP TRIGGER IF EXISTS entity_seo_stamp ON public.entity_seo;
CREATE TRIGGER entity_seo_stamp
  BEFORE INSERT OR UPDATE ON public.entity_seo
  FOR EACH ROW EXECUTE FUNCTION public.stamp_content_seo_targets();

-- Sprzątanie po usuniętej encji: klucz obcy do czterech tabel nie istnieje.
CREATE OR REPLACE FUNCTION public.drop_entity_seo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.entity_seo
   WHERE entity_type = TG_ARGV[0] AND entity_id = OLD.id;
  DELETE FROM public.content_seo_targets
   WHERE entity_type = TG_ARGV[0] AND entity_id = OLD.id;
  RETURN OLD;
END
$$;

REVOKE ALL ON FUNCTION public.drop_entity_seo() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS events_drop_entity_seo ON public.events;
CREATE TRIGGER events_drop_entity_seo
  AFTER DELETE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.drop_entity_seo('event');

DROP TRIGGER IF EXISTS categories_drop_entity_seo ON public.categories;
CREATE TRIGGER categories_drop_entity_seo
  AFTER DELETE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.drop_entity_seo('category');

DROP TRIGGER IF EXISTS programs_drop_entity_seo ON public.programs;
CREATE TRIGGER programs_drop_entity_seo
  AFTER DELETE ON public.programs
  FOR EACH ROW EXECUTE FUNCTION public.drop_entity_seo('program');

DROP TRIGGER IF EXISTS author_profiles_drop_entity_seo ON public.author_profiles;
CREATE TRIGGER author_profiles_drop_entity_seo
  AFTER DELETE ON public.author_profiles
  FOR EACH ROW EXECUTE FUNCTION public.drop_entity_seo('author');

-- ── Odczyt publiczny ────────────────────────────────────────────────────────
-- Po adresie, nie po identyfikatorze: strona woła to RÓWNOLEGLE ze swoim głównym
-- odczytem, więc identyfikatora jeszcze nie zna. Warunki widoczności powtarzają
-- te, pod którymi strona oddaje treść gościowi (`event_page_header`,
-- `profiles_public`, polityki odczytu kategorii i programów).
CREATE OR REPLACE FUNCTION public.public_entity_seo(_entity_type text, _slug text)
RETURNS TABLE (
  seo_title_pl       text,
  seo_title_en       text,
  seo_description_pl text,
  seo_description_en text,
  seo_noindex        boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH host AS MATERIALIZED (SELECT public.public_tenant_id() AS id),
  entity AS (
    SELECT e.id FROM public.events e, host
     WHERE _entity_type = 'event' AND e.tenant_id = host.id AND e.slug = _slug
       AND e.status = 'published'
    UNION ALL
    SELECT c.id FROM public.categories c, host
     WHERE _entity_type = 'category' AND c.tenant_id = host.id AND c.slug = _slug
    UNION ALL
    SELECT p.id FROM public.programs p, host
     WHERE _entity_type = 'program' AND p.tenant_id = host.id AND p.slug = _slug
       AND p.status = 'published'
    UNION ALL
    -- `/author/<id>` pokazuje ten sam profil co `/author/<slug>`.
    SELECT ap.id
      FROM host
      JOIN public.profiles u ON u.tenant_id = host.id
      JOIN public.author_profiles ap ON ap.user_id = u.id AND ap.tenant_id = u.tenant_id
     WHERE _entity_type = 'author'
       AND (
         u.slug = _slug
         OR u.id = CASE
           WHEN _slug ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           THEN _slug::uuid
         END
       )
       AND public.profile_has_public_presence(u.id, u.tenant_id)
  )
  SELECT s.seo_title_pl, s.seo_title_en, s.seo_description_pl, s.seo_description_en, s.seo_noindex
    FROM entity
    JOIN public.entity_seo s ON s.entity_type = _entity_type AND s.entity_id = entity.id
   LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.public_entity_seo(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_entity_seo(text, text) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.public_entity_seo(text, text) IS
  'Pola SEO encji publicznie widocznej pod tym adresem u najemcy hosta; brak wiersza = strona '
  'bez nadpisań albo encja niewidoczna dla gościa.';
