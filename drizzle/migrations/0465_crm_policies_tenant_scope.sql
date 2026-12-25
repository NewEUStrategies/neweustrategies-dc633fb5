-- migrations-mirror: supabase/migrations/20261225100000_crm_policies_tenant_scope.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- CRM: super administrator działa tylko we własnym najemcy (przegląd ról 2026-12-24).
--
-- Defekt. Dziewięć polityk CRM miało kształt
--   (tenant_id = current_tenant_id() AND <rola>) OR is_super_admin()
-- Rola super_admin jest nadawana W NAJEMCY (user_roles.tenant_id), a is_super_admin()
-- sprawdza ją w najemcy wołającego. Jest więc prawdą dla super administratora KAŻDEGO
-- najemcy i stojąc poza warunkiem najemcy otwierała leady, notatki, zgody i integracje
-- wszystkich pozostałych: odczyt, zmianę i usuwanie.
--
-- Naprawa. tenant_id = current_tenant_id() AND (<rola> OR is_super_admin()).
-- W swoim najemcy nikt nie traci dostępu. UPDATE ma teraz jawny WITH CHECK, więc wiersza
-- nie da się też przepisać na innego najemcę.
--
-- Widok crm_leads_all jest security_invoker, więc od tej migracji pokazuje leady jednego
-- najemcy także wtedy, gdy ekran poprosi o zakres "wszystkie".
-- Regresji całej tej klasy pilnuje supabase/tests/rls_role_requires_tenant_gate_test.sql.
--
-- Bezpieczne do ponownego wykonania: DROP POLICY IF EXISTS przed CREATE POLICY.

-- ── crm_leads ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Staff read leads" ON public.crm_leads;
CREATE POLICY "Staff read leads"
  ON public.crm_leads FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.has_role(auth.uid(), 'editor'::public.app_role))
      OR (SELECT public.is_super_admin())
    )
  );

DROP POLICY IF EXISTS "Staff update leads" ON public.crm_leads;
CREATE POLICY "Staff update leads"
  ON public.crm_leads FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.has_role(auth.uid(), 'editor'::public.app_role))
      OR (SELECT public.is_super_admin())
    )
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.has_role(auth.uid(), 'editor'::public.app_role))
      OR (SELECT public.is_super_admin())
    )
  );

DROP POLICY IF EXISTS "Admins delete leads" ON public.crm_leads;
CREATE POLICY "Admins delete leads"
  ON public.crm_leads FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.is_super_admin())
    )
  );

-- ── crm_lead_notes ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Staff read notes" ON public.crm_lead_notes;
CREATE POLICY "Staff read notes"
  ON public.crm_lead_notes FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.has_role(auth.uid(), 'editor'::public.app_role))
      OR (SELECT public.is_super_admin())
    )
  );

DROP POLICY IF EXISTS "Author edits own notes" ON public.crm_lead_notes;
CREATE POLICY "Author edits own notes"
  ON public.crm_lead_notes FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (author_id = (SELECT auth.uid()) OR (SELECT public.is_super_admin()))
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND (author_id = (SELECT auth.uid()) OR (SELECT public.is_super_admin()))
  );

DROP POLICY IF EXISTS "Author deletes own notes" ON public.crm_lead_notes;
CREATE POLICY "Author deletes own notes"
  ON public.crm_lead_notes FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      author_id = (SELECT auth.uid())
      OR (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.is_super_admin())
    )
  );

-- ── crm_consent_log ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Staff read consent log" ON public.crm_consent_log;
CREATE POLICY "Staff read consent log"
  ON public.crm_consent_log FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.has_role(auth.uid(), 'editor'::public.app_role))
      OR (SELECT public.is_super_admin())
    )
  );

-- ── crm_integrations ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Admins read integrations" ON public.crm_integrations;
CREATE POLICY "Admins read integrations"
  ON public.crm_integrations FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.is_super_admin())
    )
  );

DROP POLICY IF EXISTS "Admins update integrations" ON public.crm_integrations;
CREATE POLICY "Admins update integrations"
  ON public.crm_integrations FOR UPDATE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.is_super_admin())
    )
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.is_super_admin())
    )
  );
