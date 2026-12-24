-- pgTAP: bezpośredni zapis do events nie zmienia statusu ani limitu miejsc i nie usuwa
-- wydarzenia bez roli administratora
-- (migracja 20261224100700_events_lifecycle_admin_only_direct_writes.sql).
--
-- Defekt: polityka "events staff write" jest FOR ALL także dla redaktora, więc zwykłym PATCH
-- omijał on admin_event_set_status: odwoływał wydarzenie (zwroty pieniędzy), publikował szkic,
-- zmieniał limit miejsc i kasował. Odmowa ma być BŁĘDEM (42501), a nie zerem wierszy, bo ekran
-- pokazałby sukces. Redaktor dalej zmienia treść, a RPC administratora działa.
--
-- Konto z samą rolą super_admin nie ma bezpośredniego zapisu w polityce (stan zastany), stąd
-- `super=0`; działa przez RPC, co sprawdza asercja o admin_event_set_status.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(13);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed: dwaj najemcy i wszystkie role ──────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('5a080000-0000-4000-8000-0000000000a0', 'ev-life-a', 'ev-life A'),
  ('5a080000-0000-4000-8000-0000000000b0', 'ev-life-b', 'ev-life B');

-- super_* mają WYŁĄCZNIE rolę super_admin: tak zostawia konto change_user_role.
CREATE TEMP TABLE aktor (lp int PRIMARY KEY, nazwa text UNIQUE, id uuid, najemca uuid, rola public.app_role)
  ON COMMIT DROP;
INSERT INTO aktor VALUES
  (1, 'admin',    '5a080000-0000-4000-8000-000000000001', '5a080000-0000-4000-8000-0000000000a0', 'admin'),
  (2, 'redaktor', '5a080000-0000-4000-8000-000000000002', '5a080000-0000-4000-8000-0000000000a0', 'editor'),
  (3, 'autor',    '5a080000-0000-4000-8000-000000000003', '5a080000-0000-4000-8000-0000000000a0', 'author'),
  (4, 'autor2',   '5a080000-0000-4000-8000-000000000004', '5a080000-0000-4000-8000-0000000000a0', 'author'),
  (5, 'czytelnik','5a080000-0000-4000-8000-000000000005', '5a080000-0000-4000-8000-0000000000a0', NULL),
  (6, 'super',    '5a080000-0000-4000-8000-000000000006', '5a080000-0000-4000-8000-0000000000a0', 'super_admin'),
  (7, 'admin_b',  '5a080000-0000-4000-8000-000000000007', '5a080000-0000-4000-8000-0000000000b0', 'admin'),
  (8, 'super_b',  '5a080000-0000-4000-8000-000000000008', '5a080000-0000-4000-8000-0000000000b0', 'super_admin');

INSERT INTO auth.users (id, email) SELECT id, nazwa || '@ev-life.test' FROM aktor;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
  SELECT id, nazwa || '@ev-life.test', nazwa, najemca FROM aktor;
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

INSERT INTO public.events (id, tenant_id, slug, title_pl, title_en, starts_at, status, capacity) VALUES
  ('5a080000-0000-4000-8000-0000000000e1', '5a080000-0000-4000-8000-0000000000a0', 'ev-life-opublikowane', 'Kongres', 'Congress', now() + interval '30 days', 'published', 100),
  ('5a080000-0000-4000-8000-0000000000e2', '5a080000-0000-4000-8000-0000000000a0', 'ev-life-szkic', 'Szkic', 'Draft', now() + interval '30 days', 'draft', NULL);

-- ── Czego redaktor nie zrobi ─────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$UPDATE public.events SET status = 'cancelled' WHERE id = '5a080000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=42501 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'odwołanie bezpośrednim zapisem: tylko administrator najemcy');
SELECT is(
  pg_temp.role($$UPDATE public.events SET status = 'published' WHERE id = '5a080000-0000-4000-8000-0000000000e2'$$),
  'admin=1 redaktor=42501 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'publikacja bezpośrednim zapisem: tylko administrator najemcy');
SELECT is(
  pg_temp.role($$UPDATE public.events SET cancelled_at = now() WHERE id = '5a080000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=42501 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'znacznik odwołania idzie razem ze statusem');
SELECT is(
  pg_temp.role($$UPDATE public.events SET title_pl = 'X', capacity = 5 WHERE id = '5a080000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=42501 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'limit miejsc: tylko administrator najemcy, także przemycony obok tytułu');
SELECT is(
  pg_temp.role($$DELETE FROM public.events WHERE id = '5a080000-0000-4000-8000-0000000000e2'$$),
  'admin=1 redaktor=42501 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'usunięcie: tylko administrator najemcy, a redaktor dostaje błąd zamiast cichego zera');
SELECT is(
  pg_temp.role($$INSERT INTO public.events (tenant_id, slug, title_pl, title_en, starts_at, status)
                 VALUES ('5a080000-0000-4000-8000-0000000000a0', 'ev-life-od-razu', 'X', 'X', now() + interval '9 days', 'published')$$),
  'admin=1 redaktor=42501 autor=42501 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'wydarzenia nie da się wstawić od razu jako opublikowane');

-- ── Co zostaje ───────────────────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$UPDATE public.events SET title_pl = 'Nowy tytuł', description_pl = 'Opis',
                        status = status, capacity = capacity WHERE id = '5a080000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'treść wydarzenia redaktor zmienia jak dotąd, także wysyłając niezmieniony status i limit');
-- Decyzja właściciela po audycie panelu (2026-12-24): redaktor zmienia cenę biletu, link do
-- spotkania i tryb zapisów. Zaostrzenie wymaga nowej decyzji, a nie przypadkowej zmiany reguł.
SELECT is(
  pg_temp.role($$UPDATE public.events SET ticket_price_cents = 12000, ticket_currency = 'EUR'
                  WHERE id = '5a080000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'cenę biletu zmienia administrator i redaktor tej samej organizacji, nikt inny');
SELECT is(
  pg_temp.role($$UPDATE public.events SET join_url = 'https://example.org/x', registration_mode = 'form'
                  WHERE id = '5a080000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'link do spotkania i tryb zapisów: tak samo jak cena');
SELECT is(
  pg_temp.role($$INSERT INTO public.events (tenant_id, slug, title_pl, title_en, starts_at)
                 VALUES ('5a080000-0000-4000-8000-0000000000a0', 'ev-life-nowy-szkic', 'X', 'X', now() + interval '9 days')$$),
  'admin=1 redaktor=1 autor=42501 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'szkic redaktor wstawia jak dotąd');

-- ── Drogi z własną bramką: RPC i serwer ──────────────────────────────────────
SELECT is(
  pg_temp.role($$SELECT public.admin_event_set_status('5a080000-0000-4000-8000-0000000000e1', 'cancelled')$$),
  'admin=1 redaktor=P0001 autor=P0001 autor2=P0001 czytelnik=P0001 super=1 admin_b=P0001 super_b=P0001',
  'admin_event_set_status działa administratorowi i super_adminowi najemcy, nikomu innemu');
SET LOCAL ROLE service_role;
SELECT lives_ok(
  $$UPDATE public.events SET status = 'cancelled', capacity = 50 WHERE id = '5a080000-0000-4000-8000-0000000000e1'$$,
  'serwer (service_role) zmienia status i limit bez sesji użytkownika');
RESET ROLE;
SELECT is(
  (SELECT status || ':' || capacity FROM public.events WHERE id = '5a080000-0000-4000-8000-0000000000e1'), 'cancelled:50',
  'zapis serwera naprawdę zmienił wydarzenie');

SELECT * FROM finish();
ROLLBACK;
