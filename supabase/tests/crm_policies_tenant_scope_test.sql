-- pgTAP: super administrator czyta i zmienia CRM tylko własnego najemcy
-- (migracja 20261224100000_crm_policies_tenant_scope.sql).
--
-- Defekt: dziewięć polityk miało `(najemca AND rola) OR is_super_admin()`, a super_admin jest
-- rolą W NAJEMCY. Konto super_b (najemca B) czytało, zmieniało i kasowało leady najemcy A.
-- Każda asercja sprawdza naraz blokadę obcego najemcy i to, że we własnym nikt nie traci dostępu.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(12);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed: dwaj najemcy i wszystkie role ──────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('5a010000-0000-4000-8000-0000000000a0', 'crm-scope-a', 'crm-scope A'),
  ('5a010000-0000-4000-8000-0000000000b0', 'crm-scope-b', 'crm-scope B');

-- super_* mają WYŁĄCZNIE rolę super_admin: tak zostawia konto change_user_role.
CREATE TEMP TABLE aktor (lp int PRIMARY KEY, nazwa text UNIQUE, id uuid, najemca uuid, rola public.app_role)
  ON COMMIT DROP;
INSERT INTO aktor VALUES
  (1, 'admin',    '5a010000-0000-4000-8000-000000000001', '5a010000-0000-4000-8000-0000000000a0', 'admin'),
  (2, 'redaktor', '5a010000-0000-4000-8000-000000000002', '5a010000-0000-4000-8000-0000000000a0', 'editor'),
  (3, 'autor',    '5a010000-0000-4000-8000-000000000003', '5a010000-0000-4000-8000-0000000000a0', 'author'),
  (4, 'autor2',   '5a010000-0000-4000-8000-000000000004', '5a010000-0000-4000-8000-0000000000a0', 'author'),
  (5, 'czytelnik','5a010000-0000-4000-8000-000000000005', '5a010000-0000-4000-8000-0000000000a0', NULL),
  (6, 'super',    '5a010000-0000-4000-8000-000000000006', '5a010000-0000-4000-8000-0000000000a0', 'super_admin'),
  (7, 'admin_b',  '5a010000-0000-4000-8000-000000000007', '5a010000-0000-4000-8000-0000000000b0', 'admin'),
  (8, 'super_b',  '5a010000-0000-4000-8000-000000000008', '5a010000-0000-4000-8000-0000000000b0', 'super_admin');

INSERT INTO auth.users (id, email) SELECT id, nazwa || '@crm-scope.test' FROM aktor;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
  SELECT id, nazwa || '@crm-scope.test', nazwa, najemca FROM aktor;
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

INSERT INTO public.crm_leads (id, tenant_id, email, email_norm, first_name) VALUES
  ('5a010000-0000-4000-8000-0000000000c1', '5a010000-0000-4000-8000-0000000000a0', 'lead@a.test', 'lead@a.test', 'Lead A'),
  ('5a010000-0000-4000-8000-0000000000c2', '5a010000-0000-4000-8000-0000000000b0', 'lead@b.test', 'lead@b.test', 'Lead B');
INSERT INTO public.crm_lead_notes (id, tenant_id, lead_id, author_id, body) VALUES
  ('5a010000-0000-4000-8000-0000000000d1', '5a010000-0000-4000-8000-0000000000a0', '5a010000-0000-4000-8000-0000000000c1', '5a010000-0000-4000-8000-000000000002', 'Notatka redaktora A');
INSERT INTO public.crm_consent_log (tenant_id, email, source_type, consent_key, consent_text, given) VALUES
  ('5a010000-0000-4000-8000-0000000000a0', 'lead@a.test', 'newsletter', 'marketing', 'Zgoda A', true);
INSERT INTO public.crm_integrations (tenant_id) VALUES ('5a010000-0000-4000-8000-0000000000a0')
  ON CONFLICT DO NOTHING;

-- ── crm_leads ────────────────────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.crm_leads WHERE id = '5a010000-0000-4000-8000-0000000000c1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'lead najemcy A czyta jego redakcja CRM i super_admin A, nikt z najemcy B');
SELECT is(
  pg_temp.role($$UPDATE public.crm_leads SET first_name = 'X' WHERE id = '5a010000-0000-4000-8000-0000000000c1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'lead najemcy A zmienia tylko najemca A');
SELECT is(
  pg_temp.role($$DELETE FROM public.crm_leads WHERE id = '5a010000-0000-4000-8000-0000000000c1'$$),
  'admin=1 redaktor=0 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'lead najemcy A kasuje administrator i super_admin A');
SELECT is(
  pg_temp.proba('super', $$UPDATE public.crm_leads SET tenant_id = '5a010000-0000-4000-8000-0000000000b0' WHERE id = '5a010000-0000-4000-8000-0000000000c1'$$),
  '42501',
  'super_admin nie przepisze leada na innego najemcę (WITH CHECK)');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.crm_leads WHERE id = '5a010000-0000-4000-8000-0000000000c2'$$),
  'admin=0 redaktor=0 autor=0 autor2=0 czytelnik=0 super=0 admin_b=1 super_b=1',
  'w drugą stronę: lead najemcy B jest widoczny tylko w B');

-- Widok zakresu "wszystkie" jest security_invoker, więc nie obchodzi polityk.
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.crm_leads_all WHERE id IN ('5a010000-0000-4000-8000-0000000000c1', '5a010000-0000-4000-8000-0000000000c2')$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=1 super_b=1',
  'crm_leads_all: każdy widzi wyłącznie leada swojego najemcy, nigdy dwóch');

-- ── crm_lead_notes ───────────────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.crm_lead_notes WHERE id = '5a010000-0000-4000-8000-0000000000d1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'notatkę czyta tylko najemca A');
SELECT is(
  pg_temp.role($$UPDATE public.crm_lead_notes SET body = 'X' WHERE id = '5a010000-0000-4000-8000-0000000000d1'$$),
  'admin=0 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'notatkę zmienia jej autor i super_admin A');
SELECT is(
  pg_temp.role($$DELETE FROM public.crm_lead_notes WHERE id = '5a010000-0000-4000-8000-0000000000d1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'notatkę kasuje jej autor, administrator i super_admin A');

-- ── crm_consent_log i crm_integrations ───────────────────────────────────────
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.crm_consent_log WHERE tenant_id = '5a010000-0000-4000-8000-0000000000a0'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'dziennik zgód czyta tylko najemca A');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.crm_integrations WHERE tenant_id = '5a010000-0000-4000-8000-0000000000a0'$$),
  'admin=1 redaktor=0 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'ustawienia integracji czyta administrator i super_admin A');
SELECT is(
  pg_temp.role($$UPDATE public.crm_integrations SET updated_at = now() WHERE tenant_id = '5a010000-0000-4000-8000-0000000000a0'$$),
  'admin=1 redaktor=0 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'ustawienia integracji zmienia administrator i super_admin A');

SELECT * FROM finish();
ROLLBACK;
