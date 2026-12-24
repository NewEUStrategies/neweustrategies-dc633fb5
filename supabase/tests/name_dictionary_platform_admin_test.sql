-- pgTAP: wspólny słownik imion zmienia tylko administrator platformy
-- (migracja 20261224100800_name_dictionary_platform_admin.sql).
--
-- Defekt: name_dictionary jest jeden dla całej instalacji, a zapis wymagał roli super_admin,
-- którą nadaje się W NAJEMCY - super administrator dowolnego najemcy zmieniał imiona wszystkim.
-- Najemca A jest tu najemcą domyślnym instalacji, B zwykłym. is_platform_admin() ma rozstrzygać
-- tak samo jak requirePlatformAdmin w aplikacji: super_admin ORAZ najemca domyślny.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(5);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed: dwaj najemcy i wszystkie role ──────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('5a090000-0000-4000-8000-0000000000a0', 'names-pa-a', 'names-pa A'),
  ('5a090000-0000-4000-8000-0000000000b0', 'names-pa-b', 'names-pa B');

-- super_* mają WYŁĄCZNIE rolę super_admin: tak zostawia konto change_user_role.
CREATE TEMP TABLE aktor (lp int PRIMARY KEY, nazwa text UNIQUE, id uuid, najemca uuid, rola public.app_role)
  ON COMMIT DROP;
INSERT INTO aktor VALUES
  (1, 'admin',    '5a090000-0000-4000-8000-000000000001', '5a090000-0000-4000-8000-0000000000a0', 'admin'),
  (2, 'redaktor', '5a090000-0000-4000-8000-000000000002', '5a090000-0000-4000-8000-0000000000a0', 'editor'),
  (3, 'autor',    '5a090000-0000-4000-8000-000000000003', '5a090000-0000-4000-8000-0000000000a0', 'author'),
  (4, 'autor2',   '5a090000-0000-4000-8000-000000000004', '5a090000-0000-4000-8000-0000000000a0', 'author'),
  (5, 'czytelnik','5a090000-0000-4000-8000-000000000005', '5a090000-0000-4000-8000-0000000000a0', NULL),
  (6, 'super',    '5a090000-0000-4000-8000-000000000006', '5a090000-0000-4000-8000-0000000000a0', 'super_admin'),
  (7, 'admin_b',  '5a090000-0000-4000-8000-000000000007', '5a090000-0000-4000-8000-0000000000b0', 'admin'),
  (8, 'super_b',  '5a090000-0000-4000-8000-000000000008', '5a090000-0000-4000-8000-0000000000b0', 'super_admin');

INSERT INTO auth.users (id, email) SELECT id, nazwa || '@names-pa.test' FROM aktor;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
  SELECT id, nazwa || '@names-pa.test', nazwa, najemca FROM aktor;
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

UPDATE public.tenants SET is_default = false WHERE is_default;
UPDATE public.tenants SET is_default = true WHERE id = '5a090000-0000-4000-8000-0000000000a0';

INSERT INTO public.name_dictionary (name, name_normalized, gender)
VALUES ('Testysława', 'testysława-5a09', 'female');

SELECT is(
  pg_temp.role($$SELECT 1 WHERE public.is_platform_admin()$$),
  'admin=0 redaktor=0 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'administratorem platformy jest tylko super_admin najemcy domyślnego');
SELECT is(
  pg_temp.role($$INSERT INTO public.name_dictionary (name, name_normalized, gender)
                 VALUES ('Nowomir', 'nowomir-5a09', 'male')$$),
  'admin=42501 redaktor=42501 autor=42501 autor2=42501 czytelnik=42501 super=1 admin_b=42501 super_b=42501',
  'imię dopisuje tylko administrator platformy');
SELECT is(
  pg_temp.role($$UPDATE public.name_dictionary SET name = 'X' WHERE name_normalized = 'testysława-5a09'$$),
  'admin=0 redaktor=0 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'imię zmienia tylko administrator platformy');
SELECT is(
  pg_temp.role($$DELETE FROM public.name_dictionary WHERE name_normalized = 'testysława-5a09'$$),
  'admin=0 redaktor=0 autor=0 autor2=0 czytelnik=0 super=1 admin_b=0 super_b=0',
  'imię kasuje tylko administrator platformy');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.name_dictionary WHERE name_normalized = 'testysława-5a09'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=1 admin_b=1 super_b=1',
  'odczyt słownika dla redakcji każdego najemcy bez zmian');

SELECT * FROM finish();
ROLLBACK;
