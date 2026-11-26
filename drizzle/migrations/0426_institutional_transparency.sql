-- migrations-mirror: supabase/migrations/20261125120000_institutional_transparency.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- MODUŁ PRZEJRZYSTOŚCI INSTYTUCJONALNEJ (K11)
--
-- Audyt pokrycia (docs/AUDYT_POKRYCIA_TESTAMI_MODULY_FUNKCJE_2026-08-18.md,
-- §18.11, pozycja 9) zostawił moduł jako „niewykonany": brak tabel, tras i pól
-- JSON-LD dla finansowania, rady programowej, raportu rocznego i polityki
-- korekt. Ta migracja daje warstwę danych; trasy i panel są w kodzie tego
-- samego PR.
--
-- CO ZMIENIA
--   1) Trzy tabele stron /finansowanie, /rada-programowa i /raport-roczny:
--      `transparency_funding_sources`, `transparency_people`,
--      `transparency_annual_reports`. Wzorzec RLS jak `glossary_terms`
--      (20260720134000): odczyt publiczny po tenancie hosta, zapis w tenancie
--      sesji, do tego wyłącznie wiersze opublikowane.
--   2) WIDOCZNOŚĆ SEKCJI (decyzja właściciela 2026-11-26). Finansowanie,
--      raporty roczne, polityka korekt i zasady wydawnicze są PRYWATNE:
--      widzi je wyłącznie administrator, a użytkownicy zewnętrzni nie mają
--      do nich dostępu - do czasu, aż administrator przełączy sekcję na
--      publiczną. Przełącznik mieszka w `site_settings`
--      (klucz `transparency_visibility`, obiekt sekcja -> boolean; zapis
--      wyłącznie admin - polityki „site_settings admin insert/update");
--      brak wiersza albo wartości = sekcja prywatna. Funkcja
--      `transparency_section_is_public(text)` czyta go w politykach RLS,
--      więc prywatność trzyma BAZA, a nie tylko trasa (404) w kodzie.
--      Zapis i odczyt szkiców finansowania i raportów: admin i super_admin,
--      bez redaktora. Skład organów (/rada-programowa) pozostaje publiczny
--      i edytowalny przez redakcję (admin, super_admin, editor).
--   3) Dwa nowe dokumenty wersjonowane w `legal_document_versions`:
--      'corrections_policy' (/polityka-korekt) i 'publishing_principles'
--      (/zasady-wydawnicze) - w CHECK `doc_key`. Polityka RESTRYKCYJNA
--      `ldv_transparency_private_docs` zamyka je dla wszystkich poza
--      administratorem, dopóki sekcja jest prywatna (permisywne polityki
--      tabeli pozostają nietknięte). Klucze CELOWO nie trafiają do
--      `_legal_assert_doc_key` (20261124103000): RPC `legal_current_version`
--      to SECURITY DEFINER bez RLS, więc dopisanie ich tam otworzyłoby
--      prywatny dokument przez RPC. Te dokumenty nie wymagają akceptacji.
--   4) Wyłączenie (nie usunięcie) reguły przekierowania /statut -> /o-nas.
--      Trasa /statut ma od pakietu zgodności 2026-09 własną stronę z danymi
--      rejestrowymi wydawcy (art. 5 ustawy o świadczeniu usług drogą
--      elektroniczną), a reguła z migracji 20260801152304 („legacy WP page")
--      kierowała czytelnika z powrotem na /o-nas. Middleware przekierowań
--      działa przed routerem, więc strona była nieosiągalna. Reguła zostaje
--      w tabeli jako wyłączona: redakcja może ją przywrócić w /admin/redirects.
--
-- BEZPIECZNE DO PONOWNEGO WYKONANIA: IF NOT EXISTS, DROP ... IF EXISTS przed
-- CREATE, więzy w blokach DO ... EXCEPTION, UPDATE z warunkiem na stan.
-- ============================================================================

SET lock_timeout = '5s';

-- ----------------------------------------------------------------------------
-- 2a) Źródła finansowania (/finansowanie)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transparency_funding_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT current_tenant_id(),
  fiscal_year smallint NOT NULL,
  source_type text NOT NULL,
  -- NULL wyłącznie dla wpłaty anonimowej (więz niżej). Strona publiczna
  -- pokazuje wtedy rodzaj źródła zamiast nazwy - bez kolumny „prawdziwej
  -- nazwy", której anon mógłby zażądać wprost przez PostgREST.
  funder_name text,
  is_anonymous boolean NOT NULL DEFAULT false,
  -- NULL = kwota nieujawniona (strona mówi to wprost, nie pokazuje zera).
  amount_pln numeric(14, 2),
  purpose_pl text NOT NULL DEFAULT '',
  purpose_en text,
  source_url text,
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  ALTER TABLE public.transparency_funding_sources
    ADD CONSTRAINT transparency_funding_year_range
    CHECK (fiscal_year BETWEEN 2000 AND 2100);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_funding_sources
    ADD CONSTRAINT transparency_funding_source_type_allowed
    CHECK (source_type IN (
      'founder', 'individual', 'foundation', 'company', 'public',
      'international', 'own_revenue', 'other'
    ));
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_funding_sources
    ADD CONSTRAINT transparency_funding_anonymity
    CHECK (
      (is_anonymous AND funder_name IS NULL)
      OR (NOT is_anonymous AND funder_name IS NOT NULL
          AND char_length(btrim(funder_name)) BETWEEN 1 AND 200)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_funding_sources
    ADD CONSTRAINT transparency_funding_amount_nonnegative
    CHECK (amount_pln IS NULL OR amount_pln >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_funding_sources
    ADD CONSTRAINT transparency_funding_text_limits
    CHECK (
      char_length(purpose_pl) <= 600
      AND (purpose_en IS NULL OR char_length(purpose_en) <= 600)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

-- Tylko https: adres trafia do atrybutu `href` na stronie publicznej, więc
-- `javascript:` albo `data:` byłyby wstrzyknięciem skryptu przez panel.
DO $$
BEGIN
  ALTER TABLE public.transparency_funding_sources
    ADD CONSTRAINT transparency_funding_url_https
    CHECK (source_url IS NULL OR (source_url ~ '^https://[^[:space:]]+$' AND char_length(source_url) <= 2048));
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

CREATE INDEX IF NOT EXISTS idx_transparency_funding_tenant_year
  ON public.transparency_funding_sources (tenant_id, fiscal_year DESC, sort_order);

-- ----------------------------------------------------------------------------
-- 2b) Osoby w organach i radzie programowej (/rada-programowa)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transparency_people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT current_tenant_id(),
  body text NOT NULL,
  full_name text NOT NULL,
  role_pl text NOT NULL DEFAULT '',
  role_en text,
  affiliation_pl text,
  affiliation_en text,
  bio_pl text,
  bio_en text,
  photo_url text,
  profile_url text,
  term_start date,
  term_end date,
  sort_order integer NOT NULL DEFAULT 0,
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  ALTER TABLE public.transparency_people
    ADD CONSTRAINT transparency_people_body_allowed
    CHECK (body IN ('program_council', 'management_board', 'foundation_council'));
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_people
    ADD CONSTRAINT transparency_people_text_limits
    CHECK (
      char_length(btrim(full_name)) BETWEEN 1 AND 160
      AND char_length(role_pl) <= 120
      AND (role_en IS NULL OR char_length(role_en) <= 120)
      AND (affiliation_pl IS NULL OR char_length(affiliation_pl) <= 240)
      AND (affiliation_en IS NULL OR char_length(affiliation_en) <= 240)
      AND (bio_pl IS NULL OR char_length(bio_pl) <= 1200)
      AND (bio_en IS NULL OR char_length(bio_en) <= 1200)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_people
    ADD CONSTRAINT transparency_people_urls_https
    CHECK (
      (photo_url IS NULL OR (photo_url ~ '^https://[^[:space:]]+$' AND char_length(photo_url) <= 2048))
      AND (profile_url IS NULL OR (profile_url ~ '^https://[^[:space:]]+$' AND char_length(profile_url) <= 2048))
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_people
    ADD CONSTRAINT transparency_people_term_order
    CHECK (term_start IS NULL OR term_end IS NULL OR term_end >= term_start);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

CREATE INDEX IF NOT EXISTS idx_transparency_people_tenant_body
  ON public.transparency_people (tenant_id, body, sort_order);

-- ----------------------------------------------------------------------------
-- 2c) Raporty roczne (/raport-roczny)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transparency_annual_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT current_tenant_id(),
  fiscal_year smallint NOT NULL,
  summary_pl text NOT NULL DEFAULT '',
  summary_en text,
  revenue_total_pln numeric(14, 2),
  expenses_total_pln numeric(14, 2),
  -- Data zatwierdzenia sprawozdania przez organ (art. 53 ust. 1 ustawy
  -- o rachunkowości: do 6 miesięcy po dniu bilansowym).
  approved_on date,
  financial_statement_url text,
  activity_report_url text,
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  ALTER TABLE public.transparency_annual_reports
    ADD CONSTRAINT transparency_annual_reports_tenant_year_key
    UNIQUE (tenant_id, fiscal_year);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_annual_reports
    ADD CONSTRAINT transparency_annual_reports_year_range
    CHECK (fiscal_year BETWEEN 2000 AND 2100);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_annual_reports
    ADD CONSTRAINT transparency_annual_reports_amounts_nonnegative
    CHECK (
      (revenue_total_pln IS NULL OR revenue_total_pln >= 0)
      AND (expenses_total_pln IS NULL OR expenses_total_pln >= 0)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_annual_reports
    ADD CONSTRAINT transparency_annual_reports_text_limits
    CHECK (
      char_length(summary_pl) <= 4000
      AND (summary_en IS NULL OR char_length(summary_en) <= 4000)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE public.transparency_annual_reports
    ADD CONSTRAINT transparency_annual_reports_urls_https
    CHECK (
      (financial_statement_url IS NULL
        OR (financial_statement_url ~ '^https://[^[:space:]]+$' AND char_length(financial_statement_url) <= 2048))
      AND (activity_report_url IS NULL
        OR (activity_report_url ~ '^https://[^[:space:]]+$' AND char_length(activity_report_url) <= 2048))
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

-- ----------------------------------------------------------------------------
-- 2d) updated_at, granty i RLS trzech tabel
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS transparency_funding_sources_set_updated ON public.transparency_funding_sources;
CREATE TRIGGER transparency_funding_sources_set_updated
  BEFORE UPDATE ON public.transparency_funding_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS transparency_people_set_updated ON public.transparency_people;
CREATE TRIGGER transparency_people_set_updated
  BEFORE UPDATE ON public.transparency_people
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS transparency_annual_reports_set_updated ON public.transparency_annual_reports;
CREATE TRIGGER transparency_annual_reports_set_updated
  BEFORE UPDATE ON public.transparency_annual_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

GRANT SELECT ON public.transparency_funding_sources TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.transparency_funding_sources TO authenticated;
GRANT ALL ON public.transparency_funding_sources TO service_role;

GRANT SELECT ON public.transparency_people TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.transparency_people TO authenticated;
GRANT ALL ON public.transparency_people TO service_role;

GRANT SELECT ON public.transparency_annual_reports TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.transparency_annual_reports TO authenticated;
GRANT ALL ON public.transparency_annual_reports TO service_role;

ALTER TABLE public.transparency_funding_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transparency_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transparency_annual_reports ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 2e) Widoczność sekcji (przełącznik administratora w `site_settings`)
-- ----------------------------------------------------------------------------
-- Czy sekcja jest publiczna u najemcy BIEŻĄCEGO HOSTA. SECURITY DEFINER, bo
-- polityki RLS wołają ją w imieniu anon; czyta wyłącznie jeden klucz
-- `site_settings`, który i tak jest publiczny („site_settings public read").
-- Wartość inna niż JSON-owe `true` (brak wiersza, brak klucza, napis, null)
-- znaczy PRYWATNA - zamknięcie jest domyślne.
CREATE OR REPLACE FUNCTION public.transparency_section_is_public(p_section text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT jsonb_typeof(s.value -> p_section) = 'boolean'
             AND (s.value -> p_section) = 'true'::jsonb
        FROM public.site_settings s
       WHERE s.tenant_id = public.public_tenant_id()
         AND s.key = 'transparency_visibility'
       LIMIT 1
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.transparency_section_is_public(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transparency_section_is_public(text)
  TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.transparency_section_is_public(text) IS
  'Przełącznik widoczności sekcji przejrzystości (site_settings.transparency_visibility). Sekcje: funding, annual_reports, corrections_policy, publishing_principles - lustro TRANSPARENCY_SECTIONS w src/lib/transparency/visibility.ts.';

-- Czytelnik: wyłącznie opublikowane wiersze tenanta bieżącego hosta, a dla
-- finansowania i raportów - dopiero gdy administrator upublicznił sekcję.
DROP POLICY IF EXISTS "transparency funding public read" ON public.transparency_funding_sources;
CREATE POLICY "transparency funding public read" ON public.transparency_funding_sources
  FOR SELECT USING (
    is_published
    AND tenant_id = public.public_tenant_id()
    AND public.transparency_section_is_public('funding')
  );

DROP POLICY IF EXISTS "transparency people public read" ON public.transparency_people;
CREATE POLICY "transparency people public read" ON public.transparency_people
  FOR SELECT USING (is_published AND tenant_id = public.public_tenant_id());

DROP POLICY IF EXISTS "transparency reports public read" ON public.transparency_annual_reports;
CREATE POLICY "transparency reports public read" ON public.transparency_annual_reports
  FOR SELECT USING (
    is_published
    AND tenant_id = public.public_tenant_id()
    AND public.transparency_section_is_public('annual_reports')
  );

-- Finansowanie i raporty: WYŁĄCZNIE administrator (admin, super_admin)
-- w tenancie sesji - całość, także szkice. Redaktor nie widzi tych danych.
DROP POLICY IF EXISTS "transparency funding editors manage" ON public.transparency_funding_sources;
DROP POLICY IF EXISTS "transparency funding admins manage" ON public.transparency_funding_sources;
CREATE POLICY "transparency funding admins manage" ON public.transparency_funding_sources
  FOR ALL TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role))
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role))
  );

DROP POLICY IF EXISTS "transparency reports editors manage" ON public.transparency_annual_reports;
DROP POLICY IF EXISTS "transparency reports admins manage" ON public.transparency_annual_reports;
CREATE POLICY "transparency reports admins manage" ON public.transparency_annual_reports
  FOR ALL TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role))
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role))
  );

-- Skład organów: strona publiczna, redakcja (admin, super_admin, editor).
-- `is_staff()` obejmuje autorów, a skład organów nie jest ich materią.
DROP POLICY IF EXISTS "transparency people editors manage" ON public.transparency_people;
CREATE POLICY "transparency people editors manage" ON public.transparency_people
  FOR ALL TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role)
         OR public.has_role(auth.uid(), 'editor'::app_role))
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role)
         OR public.has_role(auth.uid(), 'editor'::app_role))
  );

-- ----------------------------------------------------------------------------
-- 3) Nowe klucze dokumentów wersjonowanych
-- ----------------------------------------------------------------------------
-- Więz ma nazwę nadaną w 20260915090000, więc zdejmujemy go po nazwie.
ALTER TABLE public.legal_document_versions
  DROP CONSTRAINT IF EXISTS legal_document_versions_doc_key_allowed;

ALTER TABLE public.legal_document_versions
  ADD CONSTRAINT legal_document_versions_doc_key_allowed
  CHECK (
    doc_key IN (
      'terms',
      'privacy',
      'refunds',
      'subscriptions',
      'rodo',
      'privacy_governance',
      'data_processing',
      'communications',
      'clubs',
      'moderation',
      'events',
      'ai_transparency',
      'statute',
      -- Moduł przejrzystości instytucjonalnej 2026-11.
      'corrections_policy',
      'publishing_principles'
    )
  );

COMMENT ON CONSTRAINT legal_document_versions_doc_key_allowed
  ON public.legal_document_versions IS
  'Lustro LEGAL_DOC_KEYS z src/lib/legal/types.ts. Nowy dokument prawny = wpis tutaj ORAZ w rejestrze w kodzie; dokument wymagający akceptacji także w _legal_assert_doc_key.';

-- Dokumenty sekcji prywatnych: polityka RESTRYKCYJNA (AND z permisywnymi).
-- Dopóki sekcja jest prywatna, wiersze tych dwóch kluczy - także wersje
-- opublikowane - widzi i zmienia wyłącznie administrator; anon i redaktor
-- nie dostają ich ani odczytem, ani zapisem. Po upublicznieniu sekcji
-- dokument wraca do zwykłego modelu dokumentów prawnych (odczyt publiczny
-- wersji opublikowanej, edycja jak pozostałe dokumenty). Pozostałe klucze
-- przechodzą przez pierwszy człon bez zmian.
DROP POLICY IF EXISTS "ldv_transparency_private_docs" ON public.legal_document_versions;
CREATE POLICY "ldv_transparency_private_docs"
  ON public.legal_document_versions
  AS RESTRICTIVE
  FOR ALL TO anon, authenticated
  USING (
    doc_key NOT IN ('corrections_policy', 'publishing_principles')
    OR public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.transparency_section_is_public(doc_key)
  )
  WITH CHECK (
    doc_key NOT IN ('corrections_policy', 'publishing_principles')
    OR public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.transparency_section_is_public(doc_key)
  );

-- ----------------------------------------------------------------------------
-- 4) Reguła /statut -> /o-nas: wyłączona, nie usunięta
-- ----------------------------------------------------------------------------
-- Dotyka WYŁĄCZNIE dokładnie tej pary (źródło znormalizowane przez panel:
-- małe litery, bez końcowego ukośnika) i tylko gdy reguła jest włączona,
-- więc ponowne wykonanie niczego nie zmienia. Inne reguły tenantów - bez zmian.
UPDATE public.redirects
   SET is_enabled = false,
       note = left(
         concat_ws(
           ' | ',
           NULLIF(btrim(note), ''),
           'Wyłączona 2026-11-25: /statut ma własną stronę z danymi rejestrowymi wydawcy (moduł przejrzystości).'
         ),
         1000
       ),
       updated_at = now()
 WHERE is_enabled
   AND source_path = '/statut'
   AND target_path IN ('/o-nas', '/o-nas/');
