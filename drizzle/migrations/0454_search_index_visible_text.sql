-- migrations-mirror: supabase/migrations/20261223233000_search_index_visible_text.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Wyszukiwarka indeksuje tekst, który czytelnik widzi (audyt widgetów 2026-12-22, D-10).
--
-- Defekt. nes_jsonb_text zbierało KAŻDY napis z dokumentu bloków i buildera: także elementy
-- ukryte przez redakcję, nazwy typów („paragraph", „video"), wartości opcji („center",
-- „outline"), identyfikatory, adresy i kolory. Fraza z ukrytego bloku albo słowo „video"
-- znajdowały wpisy, w których czytelnik tego słowa nie zobaczy.
--
-- Naprawa. Ta sama funkcja pomija:
--   * element ukryty wszędzie: `style.hidden` bloku albo `advanced.hideOn` z kompletem urządzeń;
--   * gałęzie `style` i `advanced`;
--   * napisy pod kluczami ustawień (typ, układ, wyrównanie, kolor, adres, ikona...);
--   * napisy, które w całości są adresem, kolorem albo identyfikatorem.
-- Wyzwalacze podają indeksowi tylko dokument, który rysuje strona. Wpis przełączony między
-- CMS Gutenberg, CMS Elementor i edytorem tekstu zachowuje treść z każdego z nich, więc
-- wyszukiwarka znajdowała też słowa z edytora, którego strona już nie pokazuje.
-- Element tylko dla wybranych (`advanced.access`) zostaje w indeksie tak jak treść płatna:
-- wyszukiwarka go znajduje i nie cytuje (20261130230200). Listy obiektów (`items`, `features`,
-- `sources`...) są zawsze czytane - klucz ustawienia pomija tylko sam napis, nie gałąź.
--
-- Sygnatury, typy i ACL bez zmian (CREATE OR REPLACE). Wyzwalacze reagują dodatkowo na
-- zmianę edytora.
-- Bezpieczne do ponownego wykonania.

CREATE OR REPLACE FUNCTION public.nes_jsonb_text(_j jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public, pg_temp
AS $$
  WITH RECURSIVE node(key, val) AS (
    SELECT ''::text, coalesce(_j, '{}'::jsonb)
    UNION ALL
    SELECT child.key, child.val
      FROM node
     CROSS JOIN LATERAL (
       SELECT node.key AS key, item.value AS val
         FROM jsonb_array_elements(
                CASE WHEN jsonb_typeof(node.val) = 'array' THEN node.val ELSE '[]'::jsonb END
              ) AS item
       UNION ALL
       SELECT field.key, field.value
         FROM jsonb_each(
                CASE WHEN jsonb_typeof(node.val) = 'object'
                      AND NOT node.val @> '{"style":{"hidden":true}}'::jsonb
                      AND NOT node.val @> '{"advanced":{"hideOn":{"desktop":true,"tablet":true,"mobile":true}}}'::jsonb
                     THEN node.val ELSE '{}'::jsonb END
              ) AS field
        WHERE field.key NOT IN ('style', 'advanced')
     ) AS child
  )
  SELECT coalesce(string_agg(val #>> '{}', ' '), '')
    FROM node
   WHERE jsonb_typeof(val) = 'string'
     AND key !~ ('^(id|kind|type|globalId|url|src|href|align|animate|arrow|aspect|color|dateFormat|demo'
              || '|direction|entrance|fit|format|gap|gapX|gapY|gridBorders|hover|icon|iconName|image|images'
              || '|layout|level|linksSource|menuKey|menu_key|method|metric|mode|model|networks|order|orderBy'
              || '|orderDir|ordered|orientation|palette|poster|ratio|region|scheme|scope|scrollingMode|shadow'
              || '|shape|size|sizePreset|sort|splitBy|stacked|strategy|target|taxonomy|theme|variant|width|height)$'
              || '|^(show|require|include|exclude)[A-Z]'
              || '|[a-z0-9](Align|Animation|Aspect|Bg|Color|ColorDark|Csv|Dark|Direction|Display|Filter|Fit'
              || '|Font|Format|From|Hover|Href|Icon|Id|Ids|Image|Layout|Level|Light|Mode|Palette|Position'
              || '|Radius|Ratio|Scheme|Shape|Side|Size|Slug|Slugs|Src|Style|To|Tone|Url|VAlign|Variant'
              || '|Weight|Width|Height)$')
     AND val #>> '{}' !~* ('^\s*((https?:|mailto:|tel:|data:|//)\S+|#[0-9a-f]{3,8}'
              || '|\S+\.(jpe?g|png|webp|avif|gif|svg|mp[34]|webm|pdf)'
              || '|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*$');
$$;

-- Reguła z `resolveContentEngine` (src/lib/content/contentEngine.ts): dokument wybranego
-- edytora, a HTML dopiero wtedy, gdy ten dokument jest pusty.
CREATE OR REPLACE FUNCTION public.posts_search_vector_refresh()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  v_blocks jsonb := CASE WHEN NEW.editor = 'blocks' THEN NEW.blocks_data END;
  v_builder jsonb := CASE WHEN NEW.editor = 'builder' THEN NEW.builder_data END;
BEGIN
  NEW.search_vector := public.nes_posts_search_vector(
    NEW.title_pl, NEW.title_en, NEW.excerpt_pl, NEW.excerpt_en, NEW.slug,
    CASE WHEN coalesce(v_builder #> '{sections,0}', v_blocks #> '{pl,blocks,0}') IS NULL
         THEN NEW.content_pl END,
    CASE WHEN coalesce(v_builder #> '{sections,0}', v_blocks #> '{en,blocks,0}') IS NULL
         THEN NEW.content_en END,
    NEW.takeaways_pl, NEW.takeaways_en, v_blocks, v_builder);
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.pages_search_vector_refresh()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  v_builder jsonb := CASE WHEN NEW.editor = 'builder' THEN NEW.builder_data END;
BEGIN
  NEW.search_vector := public.nes_pages_search_vector(
    NEW.title_pl, NEW.title_en, NEW.excerpt_pl, NEW.excerpt_en, NEW.slug,
    CASE WHEN v_builder #> '{sections,0}' IS NULL THEN NEW.content_pl END,
    CASE WHEN v_builder #> '{sections,0}' IS NULL THEN NEW.content_en END,
    v_builder);
  RETURN NEW;
END; $$;

-- Przeliczenie indeksu zapisanych wpisów i stron. Czytelnik widzi datę aktualizacji, a mapa
-- strony podaje ją wyszukiwarkom, więc stempel `updated_at` jest na ten czas wyłączony
-- (transakcyjnie, jak w 20261012121000). Pozostałe wyzwalacze pełnego UPDATE nic tu nie robią:
-- `*_workflow_guard` oddaje wiersz bez sesji użytkownika, a `trg_posts_emit_events` reaguje
-- tylko na zmianę statusu i usunięcie. Drugie wykonanie nie zapisuje ani jednego wiersza.
SET lock_timeout = '5s';

CREATE OR REPLACE TRIGGER posts_search_vector_tg
  BEFORE INSERT OR UPDATE OF title_pl, title_en, excerpt_pl, excerpt_en, slug, content_pl,
    content_en, takeaways_pl, takeaways_en, blocks_data, builder_data, editor ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.posts_search_vector_refresh();

CREATE OR REPLACE TRIGGER pages_search_vector_tg
  BEFORE INSERT OR UPDATE OF title_pl, title_en, excerpt_pl, excerpt_en, slug, content_pl,
    content_en, builder_data, editor ON public.pages
  FOR EACH ROW EXECUTE FUNCTION public.pages_search_vector_refresh();

DO $$
DECLARE
  v_stamps text[] := ARRAY(
    SELECT format('ALTER TABLE %s %%s TRIGGER %I', t.tgrelid::regclass, t.tgname)
      FROM pg_trigger t
      JOIN pg_proc f ON f.oid = t.tgfoid
     WHERE t.tgrelid IN ('public.posts'::regclass, 'public.pages'::regclass)
       AND f.proname = 'set_updated_at'
       AND t.tgenabled <> 'D'
       AND NOT t.tgisinternal
  );
  v_stamp text;
BEGIN
  FOREACH v_stamp IN ARRAY v_stamps LOOP
    EXECUTE format(v_stamp, 'DISABLE');
  END LOOP;

  UPDATE public.posts p
     SET search_vector = fresh.vector
    FROM (
      SELECT s.id, public.nes_posts_search_vector(
               s.title_pl, s.title_en, s.excerpt_pl, s.excerpt_en, s.slug,
               CASE WHEN coalesce(d.builder #> '{sections,0}', d.blocks #> '{pl,blocks,0}') IS NULL
                    THEN s.content_pl END,
               CASE WHEN coalesce(d.builder #> '{sections,0}', d.blocks #> '{en,blocks,0}') IS NULL
                    THEN s.content_en END,
               s.takeaways_pl, s.takeaways_en, d.blocks, d.builder
             ) AS vector
        FROM public.posts s
       CROSS JOIN LATERAL (
         SELECT CASE WHEN s.editor = 'blocks' THEN s.blocks_data END AS blocks,
                CASE WHEN s.editor = 'builder' THEN s.builder_data END AS builder
       ) AS d
       WHERE s.blocks_data IS NOT NULL OR s.builder_data IS NOT NULL
    ) AS fresh
   WHERE fresh.id = p.id AND p.search_vector IS DISTINCT FROM fresh.vector;

  UPDATE public.pages p
     SET search_vector = fresh.vector
    FROM (
      SELECT s.id, public.nes_pages_search_vector(
               s.title_pl, s.title_en, s.excerpt_pl, s.excerpt_en, s.slug,
               CASE WHEN d.builder #> '{sections,0}' IS NULL THEN s.content_pl END,
               CASE WHEN d.builder #> '{sections,0}' IS NULL THEN s.content_en END,
               d.builder
             ) AS vector
        FROM public.pages s
       CROSS JOIN LATERAL (
         SELECT CASE WHEN s.editor = 'builder' THEN s.builder_data END AS builder
       ) AS d
       WHERE s.builder_data IS NOT NULL
    ) AS fresh
   WHERE fresh.id = p.id AND p.search_vector IS DISTINCT FROM fresh.vector;

  FOREACH v_stamp IN ARRAY v_stamps LOOP
    EXECUTE format(v_stamp, 'ENABLE');
  END LOOP;
END $$;

RESET lock_timeout;
