-- pgTAP: gałąź super_admin w funkcjach SECURITY DEFINER wymaga najemcy z sesji
-- (migracja 20261225100500_super_admin_rpc_tenant_scope.sql).
--
-- Defekt: super_admin jest rolą W NAJEMCY, a integration_endpoint_set_secret
-- i recompute_crm_lead_score(uuid) przepuszczały go bez porównania najemcy. `super_b`
-- (najemca B) podmieniał sekret webhooka najemcy A, a konto B z rolami redaktor i super_admin
-- odczytywało wynik cudzego leada. Dozwolone drogi (własny najemca, service_role) zostają.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(6);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed: dwaj najemcy i wszystkie role ──────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('5a060000-0000-4000-8000-0000000000a0', 'rpc-scope-a', 'rpc-scope A'),
  ('5a060000-0000-4000-8000-0000000000b0', 'rpc-scope-b', 'rpc-scope B');

-- super_* mają WYŁĄCZNIE rolę super_admin: tak zostawia konto change_user_role.
CREATE TEMP TABLE aktor (lp int PRIMARY KEY, nazwa text UNIQUE, id uuid, najemca uuid, rola public.app_role)
  ON COMMIT DROP;
INSERT INTO aktor VALUES
  (1, 'admin',    '5a060000-0000-4000-8000-000000000001', '5a060000-0000-4000-8000-0000000000a0', 'admin'),
  (2, 'redaktor', '5a060000-0000-4000-8000-000000000002', '5a060000-0000-4000-8000-0000000000a0', 'editor'),
  (3, 'autor',    '5a060000-0000-4000-8000-000000000003', '5a060000-0000-4000-8000-0000000000a0', 'author'),
  (4, 'autor2',   '5a060000-0000-4000-8000-000000000004', '5a060000-0000-4000-8000-0000000000a0', 'author'),
  (5, 'czytelnik','5a060000-0000-4000-8000-000000000005', '5a060000-0000-4000-8000-0000000000a0', NULL),
  (6, 'super',    '5a060000-0000-4000-8000-000000000006', '5a060000-0000-4000-8000-0000000000a0', 'super_admin'),
  (7, 'admin_b',  '5a060000-0000-4000-8000-000000000007', '5a060000-0000-4000-8000-0000000000b0', 'admin'),
  (8, 'super_b',  '5a060000-0000-4000-8000-000000000008', '5a060000-0000-4000-8000-0000000000b0', 'super_admin');

INSERT INTO auth.users (id, email) SELECT id, nazwa || '@rpc-scope.test' FROM aktor;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
  SELECT id, nazwa || '@rpc-scope.test', nazwa, najemca FROM aktor;
INSERT INTO public.user_roles (user_id, role, tenant_id)
  SELECT id, rola, najemca FROM aktor WHERE rola IS NOT NULL;

-- Próba: polecenie wykonane rolą authenticated jako dany aktor, bez śladu w bazie.
-- Zwraca liczbę wierszy albo SQLSTATE. Cofnięcie własnym wyjątkiem sprawia, że kolejne
-- próby zawsze widzą ten sam stan. `{ja}` w poleceniu to identyfikator aktora.
CREATE FUNCTION pg_temp.proba(p_kto text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_id uuid; v_n bigint; v_wynik text;
BEGIN
  SELECT id INTO STRICT v_id FROM aktor WHERE nazwa = p_kto;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  BEGIN
    SET LOCAL ROLE authenticated;
    EXECUTE replace(p_sql, '{ja}', v_id::text);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'ZZ999';
  EXCEPTION
    WHEN SQLSTATE 'ZZ999' THEN v_wynik := v_n::text;
    WHEN OTHERS THEN v_wynik := SQLSTATE;
  END;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_wynik;
END $$;

-- Ta sama próba dla wszystkich ról naraz, w stałej kolejności.
CREATE FUNCTION pg_temp.role(p_sql text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(nazwa || '=' || pg_temp.proba(nazwa, p_sql), ' ' ORDER BY lp) FROM aktor
$$;

-- recompute_crm_lead_score wpuszcza is_staff(), a ta nie obejmuje samego super_admina:
-- wyciek dotyczył kont z obiema rolami, czyli typowego właściciela najemcy.
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('5a060000-0000-4000-8000-000000000007', 'super_admin', '5a060000-0000-4000-8000-0000000000b0');

INSERT INTO public.integration_endpoints (id, tenant_id, name, url) VALUES
  ('5a060000-0000-4000-8000-0000000000c1', '5a060000-0000-4000-8000-0000000000a0', 'Webhook A', 'https://hooks.example.test/a');
INSERT INTO public.crm_leads (id, tenant_id, email, email_norm) VALUES
  ('5a060000-0000-4000-8000-0000000000c2', '5a060000-0000-4000-8000-0000000000a0', 'lead@rpc-scope.test', 'lead@rpc-scope.test');

-- ── integration_endpoint_set_secret ──────────────────────────────────────────
SELECT is(
  pg_temp.role($$SELECT public.integration_endpoint_set_secret('5a060000-0000-4000-8000-0000000000c1', 'whsec_test')$$),
  'admin=1 redaktor=42501 autor=42501 autor2=42501 czytelnik=42501 super=1 admin_b=42501 super_b=42501',
  'sekret webhooka ustawia administrator i super_admin WŁASNEGO najemcy');
SELECT is(
  pg_temp.role($$SELECT public.integration_endpoint_set_secret('5a060000-0000-4000-8000-0000000000c1', '')$$),
  'admin=1 redaktor=42501 autor=42501 autor2=42501 czytelnik=42501 super=1 admin_b=42501 super_b=42501',
  'sekret webhooka kasuje administrator i super_admin WŁASNEGO najemcy');
SET LOCAL ROLE service_role;
SELECT lives_ok(
  $$SELECT public.integration_endpoint_set_secret('5a060000-0000-4000-8000-0000000000c1', 'whsec_serwer')$$,
  'serwer (service_role) dalej ustawia sekret bez sesji użytkownika');
RESET ROLE;
SELECT isnt(
  (SELECT secret_id FROM public.integration_endpoints WHERE id = '5a060000-0000-4000-8000-0000000000c1'), NULL,
  'zapis serwera naprawdę ustawił sekret');

-- ── recompute_crm_lead_score ─────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$SELECT public.recompute_crm_lead_score('5a060000-0000-4000-8000-0000000000c2')$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=42501 super=42501 admin_b=P0002 super_b=42501',
  'wynik leada najemcy A przelicza jego redakcja; konto B z super_admin dostaje "nie ma"');

-- ── Prawa wykonania ──────────────────────────────────────────────────────────
SELECT is(
  (SELECT string_agg(p.proname || ':' || has_function_privilege('anon', p.oid, 'EXECUTE')::text, ' ' ORDER BY p.proname)
     FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('integration_endpoint_set_secret', 'recompute_crm_lead_score')),
  'integration_endpoint_set_secret:false recompute_crm_lead_score:false',
  'gość nie wywoła żadnej z tych funkcji');

SELECT * FROM finish();
ROLLBACK;
