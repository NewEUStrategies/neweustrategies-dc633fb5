-- migrations-mirror: supabase/migrations/20261226100000_posts_updated_at_ignores_link_checks.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Data modyfikacji wpisu to data zmiany TREŚCI, nie pracy automatu.
--
-- CO BYŁO ŹLE. Monitor linków (`src/lib/server/linkCheck.server.ts`) po każdym
-- sprawdzeniu stempluje `posts.outbound_links_checked_at`, a wyzwalacz
-- `posts_set_updated` ustawiał `updated_at` przy KAŻDYM zapisie wiersza. Wpis
-- bez żadnej zmiany „odświeżał się" więc mniej więcej co tydzień: w mapie
-- witryny (`lastmod`), w danych strukturalnych (`dateModified`) i na stronie.
-- Google korzysta z `lastmod` tylko wtedy, gdy jest wiarygodny, a reguła
-- świeżości w analizie treści praktycznie nie mogła zadziałać.
--
-- NAPRAWA DANYCH. Fałszywe daty rozpoznajemy bez zgadywania: automat zapisuje
-- stempel i `updated_at` w tej samej chwili. Tylko takim wpisom przywracamy
-- czas ostatniej rewizji, a gdy jej nie ma - publikacji. Data nigdy nie rośnie.

DROP TRIGGER IF EXISTS posts_set_updated ON public.posts;

UPDATE public.posts p
   SET updated_at = LEAST(p.updated_at, GREATEST(
         p.created_at,
         p.published_at,
         (SELECT max(r.created_at)
            FROM public.content_revisions r
           WHERE r.tenant_id = p.tenant_id AND r.entity_type = 'post' AND r.entity_id = p.id)
       ))
 WHERE p.outbound_links_checked_at IS NOT NULL
   AND abs(extract(epoch FROM p.updated_at - p.outbound_links_checked_at)) < 10;

CREATE TRIGGER posts_set_updated
  BEFORE UPDATE ON public.posts
  FOR EACH ROW
  WHEN (OLD.outbound_links_checked_at IS NOT DISTINCT FROM NEW.outbound_links_checked_at)
  EXECUTE FUNCTION public.set_updated_at();

COMMENT ON TRIGGER posts_set_updated ON public.posts IS
  'updated_at zmienia każdy zapis poza stemplem monitora linków (outbound_links_checked_at).';
