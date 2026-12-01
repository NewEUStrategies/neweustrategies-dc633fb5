-- migrations-mirror: supabase/migrations/20261130230500_internal_link_candidates.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Kandydaci linków wewnętrznych z FTS treści - tylko dla redakcji, bez odczytu
-- search_vector przez klienta.
--
-- Kontekst. 20261130230100_content_body_column_acl.sql odebrała anon
-- i authenticated SELECT na posts.search_vector (tsvector treści z pozycjami
-- słów - da się z niego odtworzyć tekst, także treści na hasło i płatnej).
-- Funkcja serwera suggestInternalLinks (src/lib/seo/linkSuggestions.functions.ts)
-- filtrowała jednak po tej kolumnie sesją użytkownika (`.textSearch(...)`):
-- filtr PostgREST też wymaga SELECT na kolumnie, więc po 0430 podpowiedzi
-- linków w edytorze kończyłyby się 42501. Przywrócenie grantu nie wchodzi
-- w grę - funkcja serwera wymaga tylko zalogowania, a filtr FTS po treści to
-- wyrocznia „czy to słowo jest w treści na hasło" dla każdego konta.
--
-- Rozwiązanie. Dopasowanie FTS liczy funkcja SECURITY DEFINER, która:
--   * wpuszcza wyłącznie redakcję (is_staff: admin/editor/author) - jak
--     get_entity_bodies_for_edit; reszta dostaje 42501, nie pusty wynik;
--   * bierze najemcę z profilu wołającego (current_tenant_id), nigdy z ładunku;
--   * buduje tsquery z tokenów przez plainto_tsquery (operatory tsquery
--     w tokenie nie mają znaczenia) i łączy je OR - ten sam wynik co dotąd
--     `to_tsquery('simple', 'a | b')` z tokenami \p{L}\p{N};
--   * zwraca same identyfikatory opublikowanych wpisów najemcy (metadane klient
--     czyta jak dotąd, kolumnami z grantu).
-- Limity jak w kliencie: do 12 tokenów, wynik 1..100 (domyślnie 40).
--
-- Bezpieczne do ponownego wykonania: CREATE OR REPLACE, REVOKE/GRANT idempotentne.

CREATE OR REPLACE FUNCTION public.suggest_internal_link_post_ids(
  _tokens text[],
  _limit integer DEFAULT 40
) RETURNS TABLE (post_id uuid)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant uuid := public.current_tenant_id();
  v_query  tsquery;
  v_part   tsquery;
  v_token  text;
BEGIN
  IF auth.uid() IS NULL OR v_tenant IS NULL OR NOT public.is_staff() THEN
    RAISE EXCEPTION 'content: forbidden' USING ERRCODE = '42501';
  END IF;

  FOREACH v_token IN ARRAY coalesce(_tokens[1:12], '{}'::text[]) LOOP
    v_part := plainto_tsquery('simple', coalesce(v_token, ''));
    IF numnode(v_part) > 0 THEN
      v_query := CASE WHEN v_query IS NULL THEN v_part ELSE v_query || v_part END;
    END IF;
  END LOOP;

  IF v_query IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT p.id
      FROM public.posts p
     WHERE p.tenant_id = v_tenant
       AND p.status = 'published'
       AND p.search_vector @@ v_query
     LIMIT GREATEST(1, LEAST(coalesce(_limit, 40), 100));
END $$;

REVOKE ALL ON FUNCTION public.suggest_internal_link_post_ids(text[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.suggest_internal_link_post_ids(text[], integer)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.suggest_internal_link_post_ids(text[], integer) IS
  'Id opublikowanych wpisów najemcy wołającego (current_tenant_id), których search_vector pasuje do '
  'któregokolwiek z tokenów (OR, do 12, plainto_tsquery simple). Tylko redakcja (is_staff), inaczej 42501. '
  'Limit 1..100, domyślnie 40. Źródło FTS dla suggestInternalLinks bez grantu na search_vector.';
