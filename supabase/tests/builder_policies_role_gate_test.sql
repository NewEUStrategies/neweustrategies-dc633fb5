-- pgTAP: tabele buildera wymagają roli, popupy i globalne widgety zapisuje administrator
-- albo redaktor (migracja 20261224100100_builder_legacy_policies_role_gate.sql).
--
-- Defekt: obok polityk z rolą przetrwały stare bez roli. Zwykły czytelnik kasował zdarzenia
-- testów A/B i wstawiał aktywny popup, a `OR status = 'active'` pokazywało popupy wszystkich
-- najemców. Test pilnuje też drogi publicznej: gość dalej dostaje aktywny popup i widget
-- najemcy hosta.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(21);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed: dwaj najemcy i wszystkie role ──────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('5a020000-0000-4000-8000-0000000000a0', 'builder-role-a', 'builder-role A'),
  ('5a020000-0000-4000-8000-0000000000b0', 'builder-role-b', 'builder-role B');

-- super_* mają WYŁĄCZNIE rolę super_admin: tak zostawia konto change_user_role.
CREATE TEMP TABLE aktor (lp int PRIMARY KEY, nazwa text UNIQUE, id uuid, najemca uuid, rola public.app_role)
  ON COMMIT DROP;
INSERT INTO aktor VALUES
  (1, 'admin',    '5a020000-0000-4000-8000-000000000001', '5a020000-0000-4000-8000-0000000000a0', 'admin'),
  (2, 'redaktor', '5a020000-0000-4000-8000-000000000002', '5a020000-0000-4000-8000-0000000000a0', 'editor'),
  (3, 'autor',    '5a020000-0000-4000-8000-000000000003', '5a020000-0000-4000-8000-0000000000a0', 'author'),
  (4, 'autor2',   '5a020000-0000-4000-8000-000000000004', '5a020000-0000-4000-8000-0000000000a0', 'author'),
  (5, 'czytelnik','5a020000-0000-4000-8000-000000000005', '5a020000-0000-4000-8000-0000000000a0', NULL),
  (6, 'super',    '5a020000-0000-4000-8000-000000000006', '5a020000-0000-4000-8000-0000000000a0', 'super_admin'),
  (7, 'admin_b',  '5a020000-0000-4000-8000-000000000007', '5a020000-0000-4000-8000-0000000000b0', 'admin'),
  (8, 'super_b',  '5a020000-0000-4000-8000-000000000008', '5a020000-0000-4000-8000-0000000000b0', 'super_admin');

INSERT INTO auth.users (id, email) SELECT id, nazwa || '@builder-role.test' FROM aktor;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
  SELECT id, nazwa || '@builder-role.test', nazwa, najemca FROM aktor;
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

-- Gość bez hosta w nagłówku trafia do najemcy domyślnego: na czas testu jest nim A.
UPDATE public.tenants SET is_default = false WHERE is_default;
UPDATE public.tenants SET is_default = true WHERE id = '5a020000-0000-4000-8000-0000000000a0';

CREATE FUNCTION pg_temp.gosc(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_n bigint; v_wynik text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  BEGIN
    SET LOCAL ROLE anon;
    EXECUTE p_sql;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'ZZ999';
  EXCEPTION
    WHEN SQLSTATE 'ZZ999' THEN v_wynik := v_n::text;
    WHEN OTHERS THEN v_wynik := SQLSTATE;
  END;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_wynik;
END $$;

INSERT INTO public.builder_popups (id, tenant_id, name, status, created_by) VALUES
  ('5a020000-0000-4000-8000-0000000000c1', '5a020000-0000-4000-8000-0000000000a0', 'Aktywny A', 'active', '5a020000-0000-4000-8000-000000000001'),
  ('5a020000-0000-4000-8000-0000000000c2', '5a020000-0000-4000-8000-0000000000a0', 'Szkic A',   'draft',  '5a020000-0000-4000-8000-000000000001'),
  ('5a020000-0000-4000-8000-0000000000c3', '5a020000-0000-4000-8000-0000000000b0', 'Aktywny B', 'active', '5a020000-0000-4000-8000-000000000007');
INSERT INTO public.builder_global_widgets (id, tenant_id, name, data, created_by) VALUES
  ('5a020000-0000-4000-8000-0000000000c4', '5a020000-0000-4000-8000-0000000000a0', 'Widget A', '{}', '5a020000-0000-4000-8000-000000000001');
INSERT INTO public.builder_templates (id, tenant_id, name, data, created_by) VALUES
  ('5a020000-0000-4000-8000-0000000000c5', '5a020000-0000-4000-8000-0000000000a0', 'Szablon A', '{}', '5a020000-0000-4000-8000-000000000003');
INSERT INTO public.builder_experiments (id, tenant_id, name, status, created_by) VALUES
  ('5a020000-0000-4000-8000-0000000000c6', '5a020000-0000-4000-8000-0000000000a0', 'Test A/B', 'running', '5a020000-0000-4000-8000-000000000003');
INSERT INTO public.builder_experiment_events (experiment_id, tenant_id, variant, event, visitor_id) VALUES
  ('5a020000-0000-4000-8000-0000000000c6', '5a020000-0000-4000-8000-0000000000a0', 'a', 'exposure', 'gosc-1');

-- ── Eksperymenty i ich zdarzenia ─────────────────────────────────────────────
SELECT is(
  pg_temp.role($$DELETE FROM public.builder_experiment_events WHERE experiment_id = '5a020000-0000-4000-8000-0000000000c6'$$),
  'admin=1 redaktor=0 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'zdarzenia A/B kasuje tylko administrator i super_admin najemcy, nie każde konto');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.builder_experiment_events WHERE experiment_id = '5a020000-0000-4000-8000-0000000000c6'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=1 admin_b=0 super_b=0',
  'zdarzenia A/B czyta redakcja najemcy');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.builder_experiments WHERE id = '5a020000-0000-4000-8000-0000000000c6'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=1 admin_b=0 super_b=0',
  'eksperyment czyta redakcja najemcy');
SELECT is(
  pg_temp.role($$INSERT INTO public.builder_experiments (tenant_id, name, created_by)
                 VALUES ('5a020000-0000-4000-8000-0000000000a0', 'Nowy', '{ja}')$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=42501 super=1 admin_b=42501 super_b=42501',
  'eksperyment zakłada redakcja, nie czytelnik');
SELECT is(
  pg_temp.role($$UPDATE public.builder_experiments SET name = 'X' WHERE id = '5a020000-0000-4000-8000-0000000000c6'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=1 admin_b=0 super_b=0',
  'eksperyment zmienia redakcja najemcy');
SELECT is(
  pg_temp.role($$DELETE FROM public.builder_experiments WHERE id = '5a020000-0000-4000-8000-0000000000c6'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'eksperyment kasuje administrator, redaktor albo jego autor');

-- ── Szablony i ich historia ──────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.builder_templates WHERE id = '5a020000-0000-4000-8000-0000000000c5'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=1 admin_b=0 super_b=0',
  'szablon czyta redakcja najemcy');
SELECT is(
  pg_temp.role($$INSERT INTO public.builder_templates (tenant_id, name, data, created_by)
                 VALUES ('5a020000-0000-4000-8000-0000000000a0', 'Nowy', '{}', '{ja}')$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=42501 super=1 admin_b=42501 super_b=42501',
  'szablon zapisuje redakcja, nie czytelnik');
SELECT is(
  pg_temp.role($$UPDATE public.builder_templates SET name = 'X' WHERE id = '5a020000-0000-4000-8000-0000000000c5'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'szablon zmienia administrator, redaktor albo jego autor');
SELECT is(
  pg_temp.role($$DELETE FROM public.builder_templates WHERE id = '5a020000-0000-4000-8000-0000000000c5'$$),
  'admin=0 redaktor=0 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'szablon kasuje jego autor (reguła bez zmian)');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.builder_template_revisions WHERE template_id = '5a020000-0000-4000-8000-0000000000c5'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=1 admin_b=0 super_b=0',
  'historię szablonu czyta redakcja najemcy');

-- ── Popupy ───────────────────────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$INSERT INTO public.builder_popups (tenant_id, name, status, created_by)
                 VALUES ('5a020000-0000-4000-8000-0000000000a0', 'Nowy', 'active', '{ja}')$$),
  'admin=1 redaktor=1 autor=42501 autor2=42501 czytelnik=42501 super=1 admin_b=42501 super_b=42501',
  'popup wstawia administrator albo redaktor; ani autor, ani czytelnik');
SELECT is(
  pg_temp.role($$UPDATE public.builder_popups SET name = 'X' WHERE id = '5a020000-0000-4000-8000-0000000000c1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'popup zmienia administrator albo redaktor');
SELECT is(
  pg_temp.role($$DELETE FROM public.builder_popups WHERE id = '5a020000-0000-4000-8000-0000000000c1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'popup kasuje administrator albo redaktor');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.builder_popups WHERE id = '5a020000-0000-4000-8000-0000000000c2'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=1 admin_b=0 super_b=0',
  'szkic popupu widzi tylko redakcja najemcy');
-- Zapytanie strony publicznej filtruje sam status (useActivePopups).
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.builder_popups
                  WHERE status = 'active' AND tenant_id IN ('5a020000-0000-4000-8000-0000000000a0', '5a020000-0000-4000-8000-0000000000b0')$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=1 super=1 admin_b=1 super_b=1',
  'zalogowany dostaje aktywne popupy jednego najemcy, a czytelnik ich nie traci');
SELECT is(
  pg_temp.gosc($$SELECT 1 FROM public.builder_popups WHERE tenant_id IN ('5a020000-0000-4000-8000-0000000000a0', '5a020000-0000-4000-8000-0000000000b0')$$),
  '1',
  'gość dalej dostaje aktywny popup najemcy hosta i tylko jego');

-- ── Globalne widgety ─────────────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$INSERT INTO public.builder_global_widgets (tenant_id, name, data, created_by)
                 VALUES ('5a020000-0000-4000-8000-0000000000a0', 'Nowy', '{}', '{ja}')$$),
  'admin=1 redaktor=1 autor=42501 autor2=42501 czytelnik=42501 super=1 admin_b=42501 super_b=42501',
  'globalny widget wstawia administrator albo redaktor');
SELECT is(
  pg_temp.role($$UPDATE public.builder_global_widgets SET name = 'X' WHERE id = '5a020000-0000-4000-8000-0000000000c4'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'globalny widget zmienia administrator albo redaktor');
SELECT is(
  pg_temp.role($$DELETE FROM public.builder_global_widgets WHERE id = '5a020000-0000-4000-8000-0000000000c4'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'globalny widget kasuje administrator albo redaktor');
SELECT is(
  pg_temp.gosc($$SELECT 1 FROM public.builder_global_widgets WHERE id = '5a020000-0000-4000-8000-0000000000c4'$$),
  '1',
  'gość dalej czyta globalny widget najemcy hosta');

SELECT * FROM finish();
ROLLBACK;
