-- migrations-mirror: supabase/migrations/20261210120000_save_menu_items_featured_post_tenant.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- MENU WITRYNY: WYRÓŻNIONY WPIS MEGA PANELU TYLKO Z TENANTA ZAPISUJĄCEGO
-- ============================================================================
--
-- PRZYCZYNA. `save_menu_items` (migracja 20261002190000) zapisuje `mega_config`
-- pozycji jako jsonb bez zaglądania do środka. Pole `featured_post_id` (karta
-- „Wyróżniony wpis" w mega panelu nagłówka) walidator aplikacji sprawdza tylko
-- co do kształtu UUID, więc funkcja przyjmowała identyfikator DOWOLNEGO wpisu -
-- także wpisu innego tenanta albo wpisu, którego już nie ma.
--
-- SKUTEK DOTĄD. Wycieku treści nie było: front czyta wpis przez RLS
-- „Public reads published posts" (`tenant_id = public_tenant_id()`), więc obcy
-- wpis po prostu się nie znajdował i karta schodziła na najnowszy wpis
-- serwisu. Zostawał jednak zapis, który kłamie: konfiguracja wskazuje wpis,
-- którego ten serwis nigdy nie pokaże, a redaktor nie dostaje żadnego sygnału.
--
-- ROZWIĄZANIE. Ta sama funkcja (te same argumenty, ten sam kontrakt i te same
-- granty) z jedną bramką więcej przed skasowaniem starych pozycji: każdy
-- niepusty `mega_config.featured_post_id` musi wskazywać istniejący wpis
-- w tenancie DOMOWYM wołającego (`v_tenant`, ten sam, w którym rozstrzygane
-- jest menu). Odmowa to wyjątek `invalid_featured_post: <nazwa pozycji>`
-- (22023) - cała transakcja się wycofuje, więc menu zostaje takie jak przed
-- zapisem, a `saveMenuItems` zamienia komunikat na czytelny dla redaktora.
-- Stan publikacji celowo NIE jest warunkiem: wycofany albo usunięty do kosza
-- wpis zablokowałby zapis każdej innej zmiany menu, a front i tak pokazuje
-- wtedy najnowszy wpis (edytor menu ostrzega o tym przy wyborze).
--
-- Funkcja NIE sięga po `public_tenant_id()` z tych samych powodów co jej
-- poprzednia wersja (`scripts/check-sql-tenant-scope.ts`). Reszta ciała jest
-- przeniesiona bez zmian.
--
-- Bezpieczna do ponownego wykonania: `CREATE OR REPLACE` tej samej sygnatury
-- i granty bez założeń o stanie.

CREATE OR REPLACE FUNCTION public.save_menu_items(p_menu_key text, p_items jsonb)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_menu_id uuid;
  v_saved integer;
  v_bad_featured text;
BEGIN
  -- SECURITY DEFINER: brak użytkownika musi być odmową, a nie zapisem
  -- „na nikogo".
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.has_role(v_uid, 'admin'::public.app_role)
    OR public.has_role(v_uid, 'editor'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'forbidden: staff role required' USING ERRCODE = '42501';
  END IF;

  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden: caller has no tenant' USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'invalid_payload: items must be an array' USING ERRCODE = '22023';
  END IF;

  -- Sufit odwzorowuje `saveMenuInputSchema` (`items` max 500).
  IF jsonb_array_length(p_items) > 500 THEN
    RAISE EXCEPTION 'too_many_items' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_items) AS e(item)
    WHERE jsonb_typeof(e.item) <> 'object'
       OR NULLIF(e.item ->> 'local_id', '') IS NULL
  ) THEN
    RAISE EXCEPTION 'invalid_payload: local_id is required for every item' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_items) AS e(item)
    GROUP BY e.item ->> 'local_id'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'invalid_payload: duplicate local_id' USING ERRCODE = '22023';
  END IF;

  SELECT m.id INTO v_menu_id
  FROM public.menus m
  WHERE m.tenant_id = v_tenant
    AND m.key = p_menu_key
  FOR UPDATE;

  IF v_menu_id IS NULL THEN
    RAISE EXCEPTION 'menu_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Wyróżniony wpis mega panelu (`mega_config.featured_post_id`) musi być
  -- wpisem TEGO tenanta. Sprawdzamy istnienie i tenanta, NIE stan publikacji:
  -- wpis wycofany albo w koszu blokowałby zapis każdej innej zmiany w menu,
  -- a front i tak pokazuje wtedy najnowszy wpis (panel ostrzega redaktora).
  -- Identyfikator spoza kształtu UUID odpada tak samo jak obcy - `CASE`
  -- gwarantuje, że rzutowania nie wykonujemy na tekście, który by je wywrócił.
  SELECT COALESCE(NULLIF(e.item ->> 'label_pl', ''), e.item ->> 'local_id')
    INTO v_bad_featured
  FROM jsonb_array_elements(p_items) AS e(item)
  WHERE jsonb_typeof(e.item -> 'mega_config') = 'object'
    AND jsonb_typeof(e.item -> 'mega_config' -> 'featured_post_id') = 'string'
    AND CASE
      WHEN (e.item -> 'mega_config' ->> 'featured_post_id')
        ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN NOT EXISTS (
        SELECT 1
        FROM public.posts p
        WHERE p.id = (e.item -> 'mega_config' ->> 'featured_post_id')::uuid
          AND p.tenant_id = v_tenant
      )
      ELSE true
    END
  LIMIT 1;

  IF v_bad_featured IS NOT NULL THEN
    RAISE EXCEPTION 'invalid_featured_post: %', v_bad_featured USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.menu_items mi WHERE mi.menu_id = v_menu_id;

  -- `src` jest MATERIALIZED, bo niesie `gen_random_uuid()`: to samo UUID musi
  -- wyjść i jako `id` pozycji, i jako `parent_id` jej dzieci (samozłączenie
  -- niżej czyta `src` dwa razy).
  WITH RECURSIVE src AS MATERIALIZED (
    SELECT
      e.item,
      e.item ->> 'local_id' AS local_id,
      NULLIF(e.item ->> 'parent_local_id', '') AS parent_local_id,
      gen_random_uuid() AS id
    FROM jsonb_array_elements(p_items) AS e(item)
  ),
  linked AS (
    -- Rodzic spoza payloadu nie znajduje pary, więc `parent_id` wychodzi NULL:
    -- sierota trafia na najwyższy poziom.
    SELECT s.id, s.item, p.id AS parent_id
    FROM src s
    LEFT JOIN src p ON p.local_id = s.parent_local_id
  ),
  tree AS (
    SELECT l.id, l.parent_id, l.item, 0 AS depth
    FROM linked l
    WHERE l.parent_id IS NULL
    UNION ALL
    SELECT l.id, l.parent_id, l.item, t.depth + 1
    FROM linked l
    JOIN tree t ON l.parent_id = t.id
  )
  INSERT INTO public.menu_items (
    id, menu_id, parent_id, position, item_type, ref_id,
    label_pl, label_en, href, target, css_class, visibility, icon,
    mega_enabled, mega_config
  )
  SELECT
    t.id,
    v_menu_id,
    t.parent_id,
    COALESCE((t.item ->> 'position')::integer, 0),
    (t.item ->> 'item_type')::public.menu_item_type,
    NULLIF(t.item ->> 'ref_id', '')::uuid,
    COALESCE(t.item ->> 'label_pl', ''),
    COALESCE(t.item ->> 'label_en', ''),
    COALESCE(t.item ->> 'href', ''),
    COALESCE(NULLIF(t.item ->> 'target', ''), '_self'),
    COALESCE(t.item ->> 'css_class', ''),
    COALESCE(NULLIF(t.item ->> 'visibility', ''), 'all'),
    COALESCE(t.item ->> 'icon', ''),
    COALESCE((t.item ->> 'mega_enabled')::boolean, false),
    -- Kolumna jest NOT NULL, a jsonb `null` przeszedłby przez nią jako wartość:
    -- wszystko, co nie jest obiektem, schodzi do `{}` (odczyt i tak normalizuje
    -- przez `parseMegaConfig`).
    CASE
      WHEN jsonb_typeof(t.item -> 'mega_config') = 'object' THEN t.item -> 'mega_config'
      ELSE '{}'::jsonb
    END
  FROM tree t
  ORDER BY t.depth;

  GET DIAGNOSTICS v_saved = ROW_COUNT;
  RETURN v_saved;
END;
$$;

COMMENT ON FUNCTION public.save_menu_items(text, jsonb) IS
  'Zapisuje CAŁE drzewo pozycji menu (klucz w tenancie domowym wołającego) w JEDNEJ transakcji: kasuje stare pozycje i wstawia nowe albo nie zmienia niczego. p_items: [{local_id, parent_local_id, position, item_type, ref_id, label_pl, label_en, href, target, css_class, visibility, icon, mega_enabled, mega_config}]. UUID i rodziców mapuje baza; sierota ląduje na najwyższym poziomie, pozycja w pierścieniu nie jest zapisywana. mega_config.featured_post_id musi wskazywać wpis tenanta wołającego (inaczej invalid_featured_post). Bramka: admin albo editor w tenancie domowym. Zwraca liczbę zapisanych pozycji.';

-- `anon` nie zapisuje menu; `authenticated` woła przez server-fn `saveMenu`,
-- a bramka roli jest w ciele funkcji.
REVOKE ALL ON FUNCTION public.save_menu_items(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_menu_items(text, jsonb) TO authenticated;
