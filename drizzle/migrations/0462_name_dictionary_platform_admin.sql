-- migrations-mirror: supabase/migrations/20261224100800_name_dictionary_platform_admin.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Słownik imion zmienia administrator platformy, nie super administrator dowolnego najemcy
-- (przegląd ról 2026-12-24).
--
-- Defekt. name_dictionary jest wspólny dla całej instalacji (nie ma tenant_id) i zasila
-- powitania w mailach oraz na ekranie wszystkich najemców. Polityki zapisu wymagały roli
-- super_admin, a ta jest nadawana w najemcy, więc super administrator każdego najemcy
-- zmieniał albo kasował imiona wszystkim pozostałym.
--
-- Naprawa. is_platform_admin() to odpowiednik SQL istniejącej bramki requirePlatformAdmin
-- (src/integrations/supabase/require-staff.ts): super_admin z najemcy domyślnego instalacji
-- (tenants.is_default). Odczyt słownika dla redakcji bez zmian.
--
-- Bezpieczne do ponownego wykonania: CREATE OR REPLACE i DROP POLICY IF EXISTS.

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_super_admin()
     AND EXISTS (
       SELECT 1 FROM public.tenants t
        WHERE t.id = public.current_tenant_id()
          AND t.is_default
     )
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated, service_role;

COMMENT ON FUNCTION public.is_platform_admin() IS
  'Administrator platformy: super_admin w najemcy domyślnym instalacji (tenants.is_default). '
  'Bramka dla danych wspólnych bez tenant_id; odpowiednik requirePlatformAdmin w aplikacji.';

DROP POLICY IF EXISTS "Super admins can insert names" ON public.name_dictionary;
DROP POLICY IF EXISTS "Platform admins can insert names" ON public.name_dictionary;
CREATE POLICY "Platform admins can insert names"
  ON public.name_dictionary FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_platform_admin()));

DROP POLICY IF EXISTS "Super admins can update names" ON public.name_dictionary;
DROP POLICY IF EXISTS "Platform admins can update names" ON public.name_dictionary;
CREATE POLICY "Platform admins can update names"
  ON public.name_dictionary FOR UPDATE TO authenticated
  USING ((SELECT public.is_platform_admin()))
  WITH CHECK ((SELECT public.is_platform_admin()));

DROP POLICY IF EXISTS "Super admins can delete names" ON public.name_dictionary;
DROP POLICY IF EXISTS "Platform admins can delete names" ON public.name_dictionary;
CREATE POLICY "Platform admins can delete names"
  ON public.name_dictionary FOR DELETE TO authenticated
  USING ((SELECT public.is_platform_admin()));
