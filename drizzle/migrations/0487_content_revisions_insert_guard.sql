-- migrations-mirror: supabase/migrations/20261224111000_content_revisions_insert_guard.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Historia wersji wpisu i strony: wersję dopisuje tylko osoba, która może
-- edytować tę treść.
--
-- STAN SPRZED. Polityka „revisions tenant insert" (20260531183823) sprawdzała
-- wyłącznie najemcę i `author_id = auth.uid()`. Każde zalogowane konto
-- czytelnika mogło więc przez REST dopisać do historii dowolnego wpisu wersję
-- z podstawioną treścią, a redakcja widziała ją w panelu wersji i mogła ją
-- przywrócić. Dowolny był też identyfikator encji (także nieistniejącej)
-- i `created_at` - data z przyszłości trzymała podstawioną wersję na górze
-- listy i wyłączała autozapis migawek (throttle liczy od najnowszej wersji).
--
-- PO ZMIANIE. Reguła jest TĄ SAMĄ, którą mają polityki UPDATE tabel `posts`
-- i `pages`: administracja i redakcja - każda treść swojego najemcy, autor -
-- tylko własna. Encja musi istnieć w tym najemcy.
--
-- CZAS. `created_at = now()` przepuszcza wartość domyślną kolumny (znacznik
-- początku tej samej transakcji) i odrzuca każdą podaną z zewnątrz. Serwer
-- nigdzie nie ustawia tej kolumny sam. service_role omija RLS jak dotąd.

DROP POLICY IF EXISTS "revisions tenant insert" ON public.content_revisions;

CREATE POLICY "revisions tenant insert" ON public.content_revisions
  FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND author_id = (SELECT auth.uid())
    AND created_at = now()
    AND (
      (
        entity_type = 'post'
        AND EXISTS (
          SELECT 1
            FROM public.posts p
           WHERE p.id = content_revisions.entity_id
             AND p.tenant_id = content_revisions.tenant_id
             AND (
               public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
               OR public.has_role((SELECT auth.uid()), 'editor'::public.app_role)
               OR (
                 public.has_role((SELECT auth.uid()), 'author'::public.app_role)
                 AND p.author_id = (SELECT auth.uid())
               )
             )
        )
      )
      OR (
        entity_type = 'page'
        AND EXISTS (
          SELECT 1
            FROM public.pages g
           WHERE g.id = content_revisions.entity_id
             AND g.tenant_id = content_revisions.tenant_id
             AND (
               public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
               OR public.has_role((SELECT auth.uid()), 'editor'::public.app_role)
               OR (
                 public.has_role((SELECT auth.uid()), 'author'::public.app_role)
                 AND g.author_id = (SELECT auth.uid())
               )
             )
        )
      )
    )
  );
