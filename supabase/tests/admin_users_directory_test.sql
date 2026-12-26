-- pgTAP: lista użytkowników panelu z bazy (20261225101000).
--
-- CO PRZYPINA:
--   * 1250 kont najemcy: `total` i liczniki grup z całości, a nie z pierwszego
--     tysiąca, i redaktor spoza pierwszej strony znajdowany wyszukiwarką;
--   * strony złożone razem dają każdą osobę dokładnie raz (stały porządek
--     także przy tej samej dacie założenia);
--   * filtry roli, planu i stanu subskrypcji; aktywna przed anulowaną;
--   * grupowanie wyprzedza sortowanie, licznik grupy nie zależy od strony;
--   * szukany tekst nie jest wzorcem;
--   * najemca z sesji; super admin jak administrator; redaktor, gość i anon
--     dostają odmowę, a nie pustą listę.
--
-- Uruchamianie: PGTAP_DIR=... PGTAP_PORT=... bash scripts/pgtap-local/run.sh test admin_users_directory
BEGIN;
SELECT plan(30);

ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name) VALUES
  ('3e3c0000-0000-4000-8000-0000000000a0', 'osoby-a', 'Osoby A'),
  ('3e3c0000-0000-4000-8000-0000000000b0', 'osoby-b', 'Osoby B');
INSERT INTO public.access_plans (id, tenant_id, name_pl, name_en, price_cents, currency, sort_order) VALUES
  ('3e3c0000-0000-4000-8000-0000000000f1', '3e3c0000-0000-4000-8000-0000000000a0', 'Zwykły', 'Basic', 1900, 'PLN', 1),
  ('3e3c0000-0000-4000-8000-0000000000f2', '3e3c0000-0000-4000-8000-0000000000a0', 'Pełny', 'Full', 3900, 'PLN', 2);

CREATE FUNCTION pg_temp.o(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('3e3c0000-0000-4000-8000-0000000' || lpad(n::text, 5, '0'))::uuid $$;
INSERT INTO auth.users (id, email)
SELECT pg_temp.o(n), 'osoba' || n || '@lista.test' FROM generate_series(1, 1251) n;
-- Jedna data dla wszystkich: bez klucza `id` porządek stron byłby dowolny.
INSERT INTO public.profiles (id, email, display_name, tenant_id, created_at)
SELECT pg_temp.o(n), 'osoba' || n || '@lista.test',
       CASE n WHEN 7 THEN 'Sto % Pewny' WHEN 1249 THEN 'Redakcja Nocna' ELSE 'Osoba ' || n END,
       CASE WHEN n = 1251 THEN '3e3c0000-0000-4000-8000-0000000000b0'
            ELSE '3e3c0000-0000-4000-8000-0000000000a0' END::uuid,
       '2026-01-15T10:00:00Z'::timestamptz
  FROM generate_series(1, 1251) n;
INSERT INTO public.user_roles (user_id, role, tenant_id)
SELECT pg_temp.o(n), r::public.app_role, '3e3c0000-0000-4000-8000-0000000000a0'::uuid
  FROM (VALUES (1, 'admin'), (2, 'super_admin'), (1249, 'editor'), (1250, 'author'), (1250, 'user')) v(n, r);
INSERT INTO public.user_roles (user_id, role, tenant_id)
SELECT pg_temp.o(n), 'user', '3e3c0000-0000-4000-8000-0000000000a0' FROM generate_series(3, 1000) n;
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  (pg_temp.o(1251), 'admin', '3e3c0000-0000-4000-8000-0000000000b0');
INSERT INTO public.user_subscriptions (tenant_id, user_id, plan_id, status, started_at) VALUES
  ('3e3c0000-0000-4000-8000-0000000000a0', pg_temp.o(10), '3e3c0000-0000-4000-8000-0000000000f1', 'active', now() - interval '90 days'),
  ('3e3c0000-0000-4000-8000-0000000000a0', pg_temp.o(10), '3e3c0000-0000-4000-8000-0000000000f2', 'canceled', now() - interval '1 day'),
  ('3e3c0000-0000-4000-8000-0000000000a0', pg_temp.o(1200), '3e3c0000-0000-4000-8000-0000000000f2', 'pending', now());

CREATE FUNCTION pg_temp.jako(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.o(n), 'role', 'authenticated')::text, true) $$;
CREATE FUNCTION pg_temp.licznik(d jsonb, k text) RETURNS text LANGUAGE sql AS $$
  SELECT g->>'count' FROM jsonb_array_elements(d->'groups') g WHERE g->>'key' = k $$;
SELECT pg_temp.jako(1);

SELECT is(public.admin_users_directory()->>'total', '1250', 'licznik z całego najemcy, ponad 1000');
SELECT is(jsonb_array_length(public.admin_users_directory()->'rows'), 50, 'domyślna strona 50 osób');
SELECT is(jsonb_array_length(public.admin_users_directory(p_limit => 5000)->'rows'), 200, 'strona nie rośnie ponad 200');
SELECT is(
  (SELECT count(DISTINCT x->>'id') || '/' || count(*)
     FROM generate_series(0, 1200, 200) s
     CROSS JOIN LATERAL jsonb_array_elements(public.admin_users_directory(p_limit => 200, p_offset => s)->'rows') x),
  '1250/1250', 'strony razem: każda osoba dokładnie raz');
SELECT is(jsonb_array_length(public.admin_users_directory(p_limit => 200, p_offset => 1200)->'rows'), 50, 'ostatnia strona ma resztę');

SELECT is(public.admin_users_directory('redakcja NOCNA')->'rows'->0->>'id', pg_temp.o(1249)::text, 'szukanie bez wielkości liter');
SELECT is(public.admin_users_directory('  osoba1250@  ')->'rows'->0->>'id', pg_temp.o(1250)::text, 'szukanie po e-mailu');
SELECT is(public.admin_users_directory('%')->>'total', '1', 'znak % jest tekstem, nie wzorcem');
SELECT is(public.admin_users_directory('nie ma takiej osoby')->>'total', '0', 'brak trafień to zero');
SELECT is(public.admin_users_directory('nie ma takiej osoby')->>'all_total', '1250', '...a liczba wszystkich zostaje');

SELECT is(public.admin_users_directory(p_role => 'editor')->'rows'->0->>'id', pg_temp.o(1249)::text, 'filtr roli znajduje redaktora');
SELECT is(public.admin_users_directory(p_role => 'none')->>'total', '248', 'bez roli');
SELECT is(public.admin_users_directory(p_role => 'user')->>'total', '999', 'rola user, także obok innej');

SELECT is(pg_temp.licznik(public.admin_users_directory(p_group_by => 'role'), 'user'), '1246', 'licznik grupy z całości');
SELECT is(pg_temp.licznik(public.admin_users_directory(p_group_by => 'role', p_offset => 400), 'editor'), '1', 'licznik grupy nie zależy od strony');
SELECT is(
  (SELECT string_agg(x->>'group_key', ',' ORDER BY ord)
     FROM jsonb_array_elements(public.admin_users_directory(p_group_by => 'role', p_limit => 5)->'rows') WITH ORDINALITY t(x, ord)),
  'super_admin,admin,editor,author,user', 'grupy od najwyższych uprawnień, przed sortowaniem');

SELECT is(public.admin_users_directory('osoba10@')->'rows'->0->'subscription'->>'name_pl', 'Zwykły', 'aktywna przed nowszą anulowaną');
SELECT is(public.admin_users_directory(p_plan => '3e3c0000-0000-4000-8000-0000000000f2')->>'total', '1', 'filtr planu');
SELECT is(public.admin_users_directory(p_plan => 'none')->>'total', '1248', 'bez subskrypcji');
SELECT is(public.admin_users_directory(p_sub_status => 'pending')->'rows'->0->>'id', pg_temp.o(1200)::text, 'filtr stanu subskrypcji');
SELECT is(
  (SELECT string_agg(p->>'name_en', ',') FROM jsonb_array_elements(public.admin_users_directory()->'plans') p),
  'Basic,Full', 'plany do filtra w kolejności cennika');
SELECT is(
  (SELECT string_agg(g->>'count', ',') FROM jsonb_array_elements(public.admin_users_directory(p_group_by => 'sub_plan')->'groups') g),
  '1,1,1248', 'grupy planów, na końcu bez subskrypcji');

SELECT is(public.admin_users_directory(p_sort => 'email', p_descending => false)->'rows'->0->>'email',
  -- Kolejność `osoba1@` i `osoba1000@` zależy od porównywania tekstu w bazie.
  (SELECT e FROM (SELECT 'osoba' || n || '@lista.test' AS e FROM generate_series(1, 1251) n) x ORDER BY e LIMIT 1),
  'sortowanie po e-mailu rosnąco');
SELECT is(public.admin_users_directory(p_sort => 'role', p_descending => true)->'rows'->0->>'group_key', 'all', 'bez grupowania klucz wspólny');
SELECT throws_ok($$SELECT public.admin_users_directory(p_sort => 'phone')$$, '22023', NULL, 'nieznane sortowanie to błąd');

SELECT pg_temp.jako(1251);
SELECT is(public.admin_users_directory()->>'total', '1', 'drugi najemca widzi tylko siebie');
SELECT pg_temp.jako(2);
SELECT is(public.admin_users_directory()->>'total', '1250', 'super admin jak administrator');
SELECT pg_temp.jako(1249);
SELECT throws_ok($$SELECT public.admin_users_directory()$$, '42501', NULL, 'redaktor: odmowa, nie pusta lista');
SELECT set_config('request.jwt.claims', '{}', true);
SELECT throws_ok($$SELECT public.admin_users_directory()$$, '42501', NULL, 'gość: odmowa');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_users_directory(text, text, text, text, text, text, boolean, integer, integer)', 'EXECUTE'),
  'anon bez EXECUTE');

SELECT * FROM finish();
ROLLBACK;
