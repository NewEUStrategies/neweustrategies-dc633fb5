-- migrations-mirror: supabase/migrations/20261224100100_builder_legacy_policies_role_gate.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Builder: tabele redakcyjne wymagają roli, a popupy i globalne widgety zapisuje
-- administrator albo redaktor (przegląd ról 2026-12-24).
--
-- Defekt. Obok polityk z 20260702114108 przetrwały wcześniejsze, bez warunku roli.
-- Polityki PERMISSIVE sumują się przez OR, więc stare unieważniały nowe:
--   * bxe_delete_tenant - każde konto najemcy kasowało zdarzenia testów A/B;
--   * bxe_read_tenant, bx_read_tenant, templates_read_tenant, btr_read_tenant - każde
--     konto czytało eksperymenty, ich wyniki, szablony i ich historię;
--   * popups_read_tenant (`OR status = 'active'`) - aktywne popupy WSZYSTKICH najemców,
--     także na stronie publicznej u zalogowanego (hook pobiera po samym statusie);
--   * bx_/bgw_/popups_/templates_insert_tenant - wystarczyło created_by = ja, więc zwykły
--     czytelnik wstawiał popup, który widzieli wszyscy odwiedzający.
-- Popupy i globalne widgety są treścią całego serwisu, a zapis miał is_staff(), czyli
-- także autor.
--
-- Naprawa. Stare polityki znikają. Odczyt materiałów redakcyjnych: is_staff() w najemcy.
-- Popupy i globalne widgety: INSERT, UPDATE i DELETE dla administratora i redaktora.
-- is_staff() i is_admin_or_editor() nie obejmują super_admina, dlatego stoi obok, ZAWSZE
-- wewnątrz warunku najemcy (konto z samą rolą super_admin miało dotąd dostęp przez stare
-- polityki).
--
-- Strona publiczna bez zmian. Popupy i widgety czyta przez "popups public read active"
-- i "global widgets public read" (najemca hosta), a eksperymenty i wyróżnioną sekcję
-- archiwum przez service_role.
--
-- Bezpieczne do ponownego wykonania: DROP POLICY IF EXISTS przed CREATE POLICY.

-- ── builder_experiment_events ────────────────────────────────────────────────
-- Kasowanie zostaje przy "experiment events tenant admin delete" (admin, super_admin).
DROP POLICY IF EXISTS bxe_delete_tenant ON public.builder_experiment_events;
DROP POLICY IF EXISTS bxe_read_tenant ON public.builder_experiment_events;
DROP POLICY IF EXISTS "experiment events tenant admin read" ON public.builder_experiment_events;
CREATE POLICY "experiment events tenant admin read"
  ON public.builder_experiment_events FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_staff()) OR (SELECT public.is_super_admin()))
  );

-- ── builder_experiments ──────────────────────────────────────────────────────
DROP POLICY IF EXISTS bx_read_tenant ON public.builder_experiments;
DROP POLICY IF EXISTS bx_insert_tenant ON public.builder_experiments;
DROP POLICY IF EXISTS bx_update_tenant ON public.builder_experiments;
DROP POLICY IF EXISTS bx_delete_tenant ON public.builder_experiments;

DROP POLICY IF EXISTS "experiments tenant staff read" ON public.builder_experiments;
CREATE POLICY "experiments tenant staff read"
  ON public.builder_experiments FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_staff()) OR (SELECT public.is_super_admin()))
  );

DROP POLICY IF EXISTS "experiments tenant staff insert" ON public.builder_experiments;
CREATE POLICY "experiments tenant staff insert"
  ON public.builder_experiments FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_staff()) OR (SELECT public.is_super_admin()))
  );

DROP POLICY IF EXISTS "experiments tenant staff update" ON public.builder_experiments;
CREATE POLICY "experiments tenant staff update"
  ON public.builder_experiments FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_staff()) OR (SELECT public.is_super_admin()))
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_staff()) OR (SELECT public.is_super_admin()))
  );

-- Redaktor i autor eksperymentu kasowali przez bx_delete_tenant - zachowane.
DROP POLICY IF EXISTS "experiments tenant admin delete" ON public.builder_experiments;
CREATE POLICY "experiments tenant admin delete"
  ON public.builder_experiments FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.is_admin_or_editor())
      OR (SELECT public.is_super_admin())
      OR ((SELECT public.is_staff()) AND created_by = (SELECT auth.uid()))
    )
  );

-- ── builder_templates (jedyny komplet polityk tej tabeli, nazwy bez zmian) ───
DROP POLICY IF EXISTS templates_read_tenant ON public.builder_templates;
CREATE POLICY templates_read_tenant
  ON public.builder_templates FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_staff()) OR (SELECT public.is_super_admin()))
  );

DROP POLICY IF EXISTS templates_insert_tenant ON public.builder_templates;
CREATE POLICY templates_insert_tenant
  ON public.builder_templates FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND created_by = (SELECT auth.uid())
    AND ((SELECT public.is_staff()) OR (SELECT public.is_super_admin()))
  );

DROP POLICY IF EXISTS templates_update_tenant ON public.builder_templates;
CREATE POLICY templates_update_tenant
  ON public.builder_templates FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.is_admin_or_editor())
      OR (SELECT public.is_super_admin())
      OR ((SELECT public.is_staff()) AND created_by = (SELECT auth.uid()))
    )
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.is_admin_or_editor())
      OR (SELECT public.is_super_admin())
      OR ((SELECT public.is_staff()) AND created_by = (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS templates_delete_own ON public.builder_templates;
CREATE POLICY templates_delete_own
  ON public.builder_templates FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND created_by = (SELECT auth.uid())
    AND ((SELECT public.is_staff()) OR (SELECT public.is_super_admin()))
  );

-- ── builder_template_revisions ───────────────────────────────────────────────
DROP POLICY IF EXISTS btr_read_tenant ON public.builder_template_revisions;
CREATE POLICY btr_read_tenant
  ON public.builder_template_revisions FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_staff()) OR (SELECT public.is_super_admin()))
  );

-- ── builder_popups ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS popups_read_tenant ON public.builder_popups;
DROP POLICY IF EXISTS popups_insert_tenant ON public.builder_popups;
DROP POLICY IF EXISTS popups_update_tenant ON public.builder_popups;
DROP POLICY IF EXISTS popups_delete_tenant ON public.builder_popups;

DROP POLICY IF EXISTS "popups tenant staff read" ON public.builder_popups;
CREATE POLICY "popups tenant staff read"
  ON public.builder_popups FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_staff()) OR (SELECT public.is_super_admin()))
  );

DROP POLICY IF EXISTS "popups tenant staff insert" ON public.builder_popups;
DROP POLICY IF EXISTS "popups tenant editor insert" ON public.builder_popups;
CREATE POLICY "popups tenant editor insert"
  ON public.builder_popups FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_admin_or_editor()) OR (SELECT public.is_super_admin()))
  );

DROP POLICY IF EXISTS "popups tenant staff update" ON public.builder_popups;
DROP POLICY IF EXISTS "popups tenant editor update" ON public.builder_popups;
CREATE POLICY "popups tenant editor update"
  ON public.builder_popups FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_admin_or_editor()) OR (SELECT public.is_super_admin()))
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_admin_or_editor()) OR (SELECT public.is_super_admin()))
  );

DROP POLICY IF EXISTS "popups tenant admin delete" ON public.builder_popups;
DROP POLICY IF EXISTS "popups tenant editor delete" ON public.builder_popups;
CREATE POLICY "popups tenant editor delete"
  ON public.builder_popups FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_admin_or_editor()) OR (SELECT public.is_super_admin()))
  );

-- ── builder_global_widgets ───────────────────────────────────────────────────
DROP POLICY IF EXISTS bgw_insert_tenant ON public.builder_global_widgets;
DROP POLICY IF EXISTS bgw_update_tenant ON public.builder_global_widgets;
DROP POLICY IF EXISTS bgw_delete_tenant ON public.builder_global_widgets;

DROP POLICY IF EXISTS "global widgets tenant staff insert" ON public.builder_global_widgets;
DROP POLICY IF EXISTS "global widgets tenant editor insert" ON public.builder_global_widgets;
CREATE POLICY "global widgets tenant editor insert"
  ON public.builder_global_widgets FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_admin_or_editor()) OR (SELECT public.is_super_admin()))
  );

DROP POLICY IF EXISTS "global widgets tenant staff update" ON public.builder_global_widgets;
DROP POLICY IF EXISTS "global widgets tenant editor update" ON public.builder_global_widgets;
CREATE POLICY "global widgets tenant editor update"
  ON public.builder_global_widgets FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_admin_or_editor()) OR (SELECT public.is_super_admin()))
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_admin_or_editor()) OR (SELECT public.is_super_admin()))
  );

DROP POLICY IF EXISTS "global widgets tenant admin delete" ON public.builder_global_widgets;
DROP POLICY IF EXISTS "global widgets tenant editor delete" ON public.builder_global_widgets;
CREATE POLICY "global widgets tenant editor delete"
  ON public.builder_global_widgets FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND ((SELECT public.is_admin_or_editor()) OR (SELECT public.is_super_admin()))
  );
