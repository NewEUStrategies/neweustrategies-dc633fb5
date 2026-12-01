-- migrations-mirror: supabase/migrations/20261130230100_content_body_column_acl.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Treść wpisów i stron czytelna wyłącznie bramkowanymi funkcjami (ACL kolumnowy).
--
-- Defekt (zastany, opisany w 20260817090000_post_organization_and_sponsored_disclosure.sql §4).
-- 20260702200000_gate_content_body_columns.sql odebrała tabelaryczny SELECT na
-- posts/pages i przywróciła go listą kolumn BEZ treści, ale 20260709101942
-- i 20260709151903 nadały go z powrotem tabelarycznie (`GRANT SELECT ON
-- public.posts TO anon`) i nikt tego nie cofnął. Uprawnienie tabelaryczne
-- spełnia kontrolę dostępu dla KAŻDEJ kolumny, więc pod polityką RLS „Public
-- reads published posts/pages" każdy - także anon - czyta wprost przez PostgREST
-- content_pl/content_en/builder_data/blocks_data opublikowanych wpisów i stron
-- swojego najemcy: płatnych, członkowskich i na hasło. has_content_access,
-- limit darmowych artykułów i hasło były tylko „uprzejmą" ścieżką.
-- Do tego search_vector (tsvector treści z pozycjami słów, z którego da się
-- odtworzyć tekst) i trzy kolumny rozliczalności treści sponsorowanej, których
-- 20260817090000 celowo nie nadała czytelnikom.
--
-- Naprawa. Odbieramy SELECT tabelaryczny anon i authenticated i nadajemy go
-- z powrotem na wszystkie kolumny OPRÓCZ listy niżej. Lista kolumn powstaje
-- z bieżącego schematu (jak w 20260702200000), więc produkcja w dryfie nie traci
-- żadnej kolumny prezentacyjnej, a kolumna dodana później NIE jest nadawana
-- automatycznie (fail-closed - nową kolumnę dla czytelnika nadaje się jawnie).
-- REVOKE tabelaryczny zdejmuje też istniejące granty kolumnowe, stąd ponowne
-- nadanie. INSERT/UPDATE/DELETE dla authenticated zostają bez zmian (pilnuje ich
-- RLS), service_role bez zmian.
--
-- Ścieżki treści po zmianie:
--   * czytelnik / SSR / MCP -> get_entity_content()           (has_content_access)
--   * hasło                 -> verify_content_password_for_tenant (service_role)
--   * limit artykułów       -> consume_metered_view(_visitor)
--   * edytor po slugu       -> get_post_for_edit() / get_page_for_edit()
--   * narzędzia redakcji    -> get_entity_bodies_for_edit()   (NOWA, niżej)
--   * funkcje serwera       -> service_role z najemcą przypiętym na serwerze
--
-- Kolejność z frontem: migracja PRZED publikacją, publikacja zaraz po niej.
-- Do publikacji pięć narzędzi redakcji czytających treść sesją użytkownika
-- (audyt tłumaczeń widżetów, podgląd strony wydarzenia, import zespołu
-- z widżetu, import WordPress i WXR) zwraca błąd uprawnień; czytelnicy nie są
-- dotknięci, bo czytają treść wyłącznie funkcjami wyżej.
--
-- Bezpieczne do ponownego wykonania: lista kolumn liczona przy każdym
-- wykonaniu, REVOKE/GRANT idempotentne, CREATE OR REPLACE.

DO $$
DECLARE
  v_cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
    INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name   = 'posts'
     AND column_name NOT IN (
       'content_pl', 'content_en', 'builder_data', 'blocks_data', 'search_vector',
       'sponsored_order_ref', 'sponsored_marked_by', 'sponsored_marked_at');
  REVOKE SELECT ON public.posts FROM anon, authenticated;
  EXECUTE format('GRANT SELECT (%s) ON public.posts TO anon, authenticated', v_cols);

  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
    INTO v_cols
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name   = 'pages'
     AND column_name NOT IN ('content_pl', 'content_en', 'builder_data', 'search_vector');
  REVOKE SELECT ON public.pages FROM anon, authenticated;
  EXECUTE format('GRANT SELECT (%s) ON public.pages TO anon, authenticated', v_cols);
END $$;

-- ---------------------------------------------------------------------------
-- Odczyt treści dla narzędzi redakcji (po identyfikatorach, wsadowo).
-- ---------------------------------------------------------------------------
-- Ten sam kształt kolumn co get_entity_content (czytelnik), ale bramką jest
-- rola redakcyjna, a nie uprawnienie do treści: zwraca także szkice i treść na
-- hasło, wyłącznie członkowi redakcji (is_staff: admin/editor/author) i wyłącznie
-- wiersze JEGO najemcy (current_tenant_id z profilu, nigdy z ładunku) - tak samo
-- jak get_post_for_edit/get_page_for_edit, tylko po id i dla wielu wierszy naraz.
-- Brak uprawnień to błąd 42501, a nie pusty wynik: narzędzie audytu pokazałoby
-- inaczej „brak braków" zamiast błędu. Strony nie mają blocks_data (NULL).
CREATE OR REPLACE FUNCTION public.get_entity_bodies_for_edit(
  _entity_type public.access_entity_type,
  _entity_ids uuid[]
) RETURNS TABLE (
  entity_id uuid,
  content_pl text,
  content_en text,
  builder_data jsonb,
  blocks_data jsonb
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant uuid := public.current_tenant_id();
BEGIN
  IF auth.uid() IS NULL OR v_tenant IS NULL OR NOT public.is_staff() THEN
    RAISE EXCEPTION 'content: forbidden' USING ERRCODE = '42501';
  END IF;
  IF _entity_ids IS NULL OR cardinality(_entity_ids) = 0 THEN
    RETURN;
  END IF;
  IF cardinality(_entity_ids) > 1000 THEN
    RAISE EXCEPTION 'content: too many ids (max 1000)' USING ERRCODE = '22023';
  END IF;

  IF _entity_type = 'post' THEN
    RETURN QUERY
      SELECT p.id, p.content_pl, p.content_en, p.builder_data, p.blocks_data
        FROM public.posts p
       WHERE p.id = ANY (_entity_ids)
         AND p.tenant_id = v_tenant;
  ELSIF _entity_type = 'page' THEN
    RETURN QUERY
      SELECT pg.id, pg.content_pl, pg.content_en, pg.builder_data, NULL::jsonb
        FROM public.pages pg
       WHERE pg.id = ANY (_entity_ids)
         AND pg.tenant_id = v_tenant;
  ELSE
    RAISE EXCEPTION 'content: unsupported entity type %', _entity_type USING ERRCODE = '22023';
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.get_entity_bodies_for_edit(public.access_entity_type, uuid[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_entity_bodies_for_edit(public.access_entity_type, uuid[])
  TO authenticated, service_role;

COMMENT ON FUNCTION public.get_entity_bodies_for_edit(public.access_entity_type, uuid[]) IS
  'Treść (content_pl/en, builder_data, blocks_data) wpisów albo stron po id - TYLKO redakcja '
  '(is_staff) i TYLKO najemca wołającego (current_tenant_id). Szkice i treść na hasło też. '
  'Bez uprawnień: 42501. Maks. 1000 id. Czytelnik używa get_entity_content.';
