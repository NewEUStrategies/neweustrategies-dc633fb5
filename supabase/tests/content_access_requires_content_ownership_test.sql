-- pgTAP: regułę dostępu (paywall) autor ustawia tylko własnemu wpisowi, a redakcja tylko
-- treści swojego najemcy (migracja 20261224100400_content_access_requires_content_ownership.sql).
--
-- Defekt: "content_access staff manage" dawała autorowi zapis reguły dowolnego wpisu, strony
-- i pliku. Wpisy i strona testowa należą do `autor`; `autor2` jest obcym autorem. Strona należy
-- do `autor` celowo: stronom i plikom regułę ustawia wyłącznie administrator albo redaktor.
--
-- Drugi defekt: reguła jest jedna na treść i czytana po samym identyfikatorze, więc redakcja B
-- zakładała regułę wpisowi najemcy A i zamykała go czytelnikom.
--
-- Konto z samą rolą super_admin nie miało tu zapisu i dalej go nie ma, stąd `super=0`.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(16);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed: dwaj najemcy i wszystkie role ──────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('5a050000-0000-4000-8000-0000000000a0', 'access-own-a', 'access-own A'),
  ('5a050000-0000-4000-8000-0000000000b0', 'access-own-b', 'access-own B');

-- super_* mają WYŁĄCZNIE rolę super_admin: tak zostawia konto change_user_role.
CREATE TEMP TABLE aktor (lp int PRIMARY KEY, nazwa text UNIQUE, id uuid, najemca uuid, rola public.app_role)
  ON COMMIT DROP;
INSERT INTO aktor VALUES
  (1, 'admin',    '5a050000-0000-4000-8000-000000000001', '5a050000-0000-4000-8000-0000000000a0', 'admin'),
  (2, 'redaktor', '5a050000-0000-4000-8000-000000000002', '5a050000-0000-4000-8000-0000000000a0', 'editor'),
  (3, 'autor',    '5a050000-0000-4000-8000-000000000003', '5a050000-0000-4000-8000-0000000000a0', 'author'),
  (4, 'autor2',   '5a050000-0000-4000-8000-000000000004', '5a050000-0000-4000-8000-0000000000a0', 'author'),
  (5, 'czytelnik','5a050000-0000-4000-8000-000000000005', '5a050000-0000-4000-8000-0000000000a0', NULL),
  (6, 'super',    '5a050000-0000-4000-8000-000000000006', '5a050000-0000-4000-8000-0000000000a0', 'super_admin'),
  (7, 'admin_b',  '5a050000-0000-4000-8000-000000000007', '5a050000-0000-4000-8000-0000000000b0', 'admin'),
  (8, 'super_b',  '5a050000-0000-4000-8000-000000000008', '5a050000-0000-4000-8000-0000000000b0', 'super_admin');

INSERT INTO auth.users (id, email) SELECT id, nazwa || '@access-own.test' FROM aktor;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
  SELECT id, nazwa || '@access-own.test', nazwa, najemca FROM aktor;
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

INSERT INTO public.pages (id, tenant_id, slug, title_pl, author_id, status) VALUES
  ('5a050000-0000-4000-8000-0000000000d0', '5a050000-0000-4000-8000-0000000000a0', 'access-own-strona', 'Strona autora', '5a050000-0000-4000-8000-000000000003', 'draft'),
  ('5a050000-0000-4000-8000-0000000000d1', '5a050000-0000-4000-8000-0000000000a0', 'access-own-strona-2', 'Druga strona autora', '5a050000-0000-4000-8000-000000000003', 'draft');
INSERT INTO public.posts (id, tenant_id, slug, title_pl, author_id, status, parent_page_id) VALUES
  ('5a050000-0000-4000-8000-0000000000e1', '5a050000-0000-4000-8000-0000000000a0', 'access-own-wpis', 'Wpis autora', '5a050000-0000-4000-8000-000000000003', 'draft', '5a050000-0000-4000-8000-0000000000d0'),
  ('5a050000-0000-4000-8000-0000000000e2', '5a050000-0000-4000-8000-0000000000a0', 'access-own-wpis-2', 'Drugi wpis autora', '5a050000-0000-4000-8000-000000000003', 'draft', '5a050000-0000-4000-8000-0000000000d0');
INSERT INTO public.pages (id, tenant_id, slug, title_pl, author_id, status) VALUES
  ('5a050000-0000-4000-8000-0000000000d9', '5a050000-0000-4000-8000-0000000000b0', 'access-own-b', 'Strona B', '5a050000-0000-4000-8000-000000000007', 'draft');
INSERT INTO public.posts (id, tenant_id, slug, title_pl, author_id, status, parent_page_id) VALUES
  ('5a050000-0000-4000-8000-0000000000e9', '5a050000-0000-4000-8000-0000000000b0', 'access-own-b', 'Wpis B', '5a050000-0000-4000-8000-000000000007', 'draft', '5a050000-0000-4000-8000-0000000000d9');
INSERT INTO public.media (id, tenant_id, storage_path, public_url, filename) VALUES
  ('5a050000-0000-4000-8000-0000000000f1', '5a050000-0000-4000-8000-0000000000a0', 'access-own/1.png', 'https://cdn.example.test/1.png', '1.png'),
  ('5a050000-0000-4000-8000-0000000000f2', '5a050000-0000-4000-8000-0000000000a0', 'access-own/2.png', 'https://cdn.example.test/2.png', '2.png'),
  ('5a050000-0000-4000-8000-0000000000f9', '5a050000-0000-4000-8000-0000000000b0', 'access-own/9.png', 'https://cdn.example.test/9.png', '9.png');
INSERT INTO public.content_access (tenant_id, entity_type, entity_id, mode) VALUES
  ('5a050000-0000-4000-8000-0000000000a0', 'post',  '5a050000-0000-4000-8000-0000000000e1', 'members'),
  ('5a050000-0000-4000-8000-0000000000a0', 'page',  '5a050000-0000-4000-8000-0000000000d0', 'members'),
  ('5a050000-0000-4000-8000-0000000000a0', 'media', '5a050000-0000-4000-8000-0000000000f1', 'members');

SELECT is(
  pg_temp.role($$INSERT INTO public.content_access (tenant_id, entity_type, entity_id, mode)
                 VALUES ('5a050000-0000-4000-8000-0000000000a0', 'post', '5a050000-0000-4000-8000-0000000000e2', 'members')$$),
  'admin=1 redaktor=1 autor=1 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'wpis: regułę zakłada administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$UPDATE public.content_access SET mode = 'public'
                  WHERE entity_type = 'post' AND entity_id = '5a050000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'wpis: paywall zdejmuje administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$DELETE FROM public.content_access WHERE entity_type = 'post' AND entity_id = '5a050000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'wpis: regułę kasuje administrator, redaktor i autor TEGO wpisu');

SELECT is(
  pg_temp.role($$INSERT INTO public.content_access (tenant_id, entity_type, entity_id, mode)
                 VALUES ('5a050000-0000-4000-8000-0000000000a0', 'page', '5a050000-0000-4000-8000-0000000000d1', 'members')$$),
  'admin=1 redaktor=1 autor=42501 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'strona: regułę zakłada tylko administrator i redaktor');
SELECT is(
  pg_temp.role($$UPDATE public.content_access SET mode = 'public'
                  WHERE entity_type = 'page' AND entity_id = '5a050000-0000-4000-8000-0000000000d0'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'strona: paywall zdejmuje tylko administrator i redaktor');
SELECT is(
  pg_temp.role($$DELETE FROM public.content_access WHERE entity_type = 'page' AND entity_id = '5a050000-0000-4000-8000-0000000000d0'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'strona: regułę kasuje tylko administrator i redaktor');

SELECT is(
  pg_temp.role($$INSERT INTO public.content_access (tenant_id, entity_type, entity_id, mode)
                 VALUES ('5a050000-0000-4000-8000-0000000000a0', 'media', '5a050000-0000-4000-8000-0000000000f2', 'members')$$),
  'admin=1 redaktor=1 autor=42501 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'plik: regułę zakłada tylko administrator i redaktor');
SELECT is(
  pg_temp.role($$UPDATE public.content_access SET mode = 'public'
                  WHERE entity_type = 'media' AND entity_id = '5a050000-0000-4000-8000-0000000000f1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'plik: paywall zdejmuje tylko administrator i redaktor');
SELECT is(
  pg_temp.role($$DELETE FROM public.content_access WHERE entity_type = 'media' AND entity_id = '5a050000-0000-4000-8000-0000000000f1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'plik: regułę kasuje tylko administrator i redaktor');

-- Obejście: przepięcie reguły własnego wpisu na cudzą treść.
SELECT is(
  pg_temp.proba('autor', $$UPDATE public.content_access SET entity_type = 'page', entity_id = '5a050000-0000-4000-8000-0000000000d1'
                            WHERE entity_type = 'post' AND entity_id = '5a050000-0000-4000-8000-0000000000e1'$$),
  '42501',
  'autor nie przepnie reguły swojego wpisu na stronę (WITH CHECK)');

-- ── Treść innego najemcy ─────────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$INSERT INTO public.content_access (entity_type, entity_id, mode)
                 VALUES ('post', '5a050000-0000-4000-8000-0000000000e9', 'password')$$),
  'admin=42501 redaktor=42501 autor=42501 autor2=42501 czytelnik=42501 super=42501 admin_b=1 super_b=42501',
  'regułę wpisowi najemcy B zakłada tylko najemca B, choć tenant_id reguły jest własny');
SELECT is(
  pg_temp.role($$INSERT INTO public.content_access (entity_type, entity_id, mode)
                 VALUES ('page', '5a050000-0000-4000-8000-0000000000d9', 'password')$$),
  'admin=42501 redaktor=42501 autor=42501 autor2=42501 czytelnik=42501 super=42501 admin_b=1 super_b=42501',
  'regułę stronie najemcy B zakłada tylko najemca B');
SELECT is(
  pg_temp.role($$INSERT INTO public.content_access (entity_type, entity_id, mode)
                 VALUES ('media', '5a050000-0000-4000-8000-0000000000f9', 'password')$$),
  'admin=42501 redaktor=42501 autor=42501 autor2=42501 czytelnik=42501 super=42501 admin_b=1 super_b=42501',
  'regułę plikowi najemcy B zakłada tylko najemca B');
SELECT is(
  pg_temp.role($$UPDATE public.content_access SET entity_id = '5a050000-0000-4000-8000-0000000000e9'
                  WHERE entity_type = 'post' AND entity_id = '5a050000-0000-4000-8000-0000000000e1'$$),
  'admin=42501 redaktor=42501 autor=42501 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'istniejącej reguły nie da się przepiąć na wpis najemcy B');

-- Reguła po skasowanej treści (lista wyjątków licznika) zostaje do posprzątania.
DELETE FROM public.media WHERE id = '5a050000-0000-4000-8000-0000000000f1';
SELECT is(
  pg_temp.role($$UPDATE public.content_access SET metering_policy = 'inherit' WHERE entity_id = '5a050000-0000-4000-8000-0000000000f1'$$),
  'admin=1 redaktor=1 autor=0 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'regułę po skasowanej treści dalej zmienia administrator i redaktor');

-- Odczyt reguły bez zmian: strona publiczna najemcy i redakcja.
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.content_access WHERE entity_id = '5a050000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=1 super=1 admin_b=0 super_b=0',
  'regułę czyta najemca A jak dotąd, najemca B nie');

SELECT * FROM finish();
ROLLBACK;
