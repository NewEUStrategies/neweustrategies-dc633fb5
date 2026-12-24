-- migrations-mirror: supabase/migrations/20261224100500_super_admin_rpc_tenant_scope.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Funkcje SECURITY DEFINER: gałąź super_admin też wymaga najemcy z sesji (przegląd ról 2026-12-24).
--
-- Defekt. super_admin jest rolą W NAJEMCY, a dwie funkcje przepuszczały go bez porównania
-- najemcy obiektu z najemcą wołającego:
--   * integration_endpoint_set_secret - super administrator innego najemcy podmieniał
--     w vault sekret, którym podpisujemy cudze webhooki (albo go kasował);
--   * recompute_crm_lead_score(uuid) - przeliczał i odczytywał wynik cudzego leada razem
--     z rozbiciem punktów (otwarcia maili, darowizny, zakupy).
--
-- Naprawa. Najemca obiektu musi być najemcą z sesji dla każdej roli. Droga serwera
-- (service_role) przy sekrecie bez zmian. Pozostałe funkcje SECURITY DEFINER znające
-- super_admina przejrzane: każda bierze najemcę z sesji albo go porównuje.
--
-- Ciała z 20260714090000 i 20260719083815 (search_path wg 20260830120000); zmienione tylko
-- warunki dostępu. Prawa wykonania powtórzone bez zmian.

CREATE OR REPLACE FUNCTION public.integration_endpoint_set_secret(_endpoint_id uuid, _plaintext text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault, pg_temp
AS $$
DECLARE
  _id uuid;
  _tenant uuid;
BEGIN
  SELECT tenant_id, secret_id INTO _tenant, _id
    FROM public.integration_endpoints WHERE id = _endpoint_id;
  IF _tenant IS NULL THEN
    RAISE EXCEPTION 'endpoint_not_found';
  END IF;
  IF current_setting('role', true) IS DISTINCT FROM 'service_role'
     AND (
       _tenant IS DISTINCT FROM public.current_tenant_id()
       OR NOT (public.has_role(auth.uid(), 'admin') OR public.is_super_admin())
     ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF _plaintext IS NULL OR _plaintext = '' THEN
    UPDATE public.integration_endpoints SET secret_id = NULL WHERE id = _endpoint_id;
  ELSIF _id IS NULL THEN
    UPDATE public.integration_endpoints SET secret_id = vault.create_secret(_plaintext) WHERE id = _endpoint_id;
  ELSE
    PERFORM vault.update_secret(_id, _plaintext);
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.integration_endpoint_set_secret(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.integration_endpoint_set_secret(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.recompute_crm_lead_score(p_lead_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_tenant uuid;
  l record;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT tenant_id INTO v_tenant FROM public.crm_leads WHERE id = p_lead_id;
  IF v_tenant IS NULL OR v_tenant IS DISTINCT FROM public.current_tenant_id() THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.compute_crm_lead_score(p_lead_id);
  SELECT score, score_band, score_breakdown, score_updated_at
    INTO l FROM public.crm_leads WHERE id = p_lead_id;
  RETURN jsonb_build_object(
    'score', l.score, 'band', l.score_band,
    'breakdown', l.score_breakdown, 'updated_at', l.score_updated_at);
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_crm_lead_score(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recompute_crm_lead_score(uuid) TO authenticated, service_role;
