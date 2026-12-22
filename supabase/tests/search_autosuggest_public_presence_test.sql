-- pgTAP: podpowiedzi wyszukiwarki a widocznosc konta. Migracja 20261222170300.
--
-- Zgoda na widocznosc konta mowi o ZALOGOWANYCH uzytkownikach. `search_autosuggest` wola tez
-- wyszukiwarka publicznej strony, wiec niezalogowany moze dostac tylko osobe z publiczna
-- obecnoscia - te sama, ktora pokazuje mu `profiles_public`.
BEGIN;
SELECT plan(8);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('5a600000-0000-0000-0000-0000000000aa', 'sap-a', 'SAP A', 'sap-a.example');

-- 1 zwykly uczestnik z widocznym kontem, 2 osoba z rola redakcyjna, 3 konto ukryte,
-- 4 zalogowany, ktory szuka.
INSERT INTO auth.users (id, email, email_confirmed_at)
SELECT ('5a600000-0000-0000-0000-00000000000' || n)::uuid, 'sap' || n || '@example.org', now()
  FROM generate_series(1, 4) n;
INSERT INTO public.profiles (id, email, display_name, slug, tenant_id, discoverable)
SELECT ('5a600000-0000-0000-0000-00000000000' || n)::uuid, 'sap' || n || '@example.org',
       'Zenobiusz Probny' || n, 'zenobiusz-probny-' || n, '5a600000-0000-0000-0000-0000000000aa', n <> 3
  FROM generate_series(1, 3) n;
INSERT INTO public.profiles (id, email, display_name, slug, tenant_id, discoverable) VALUES
  ('5a600000-0000-0000-0000-000000000004', 'sap4@example.org', 'Szukajaca', 'szukajaca',
   '5a600000-0000-0000-0000-0000000000aa', true);
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('5a600000-0000-0000-0000-000000000002', 'author', '5a600000-0000-0000-0000-0000000000aa');
INSERT INTO public.categories (tenant_id, slug, name_pl, name_en) VALUES
  ('5a600000-0000-0000-0000-0000000000aa', 'zenobiusz-kategoria', 'Zenobiusz kategoria',
   'Zenobiusz category');

CREATE FUNCTION pg_temp.osoby(_q text) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(right(slug, 1), ',' ORDER BY slug), '')
    FROM public.search_autosuggest(_q, 20) WHERE kind = 'author' AND slug LIKE 'zenobiusz-probny-_'
$$;
-- Host wskazuje najemce tak samo dla niezalogowanego, jak na publicznej stronie.
CREATE FUNCTION pg_temp.jako(_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', CASE WHEN _n IS NULL THEN '{"role":"anon"}' ELSE
           json_build_object('sub', '5a600000-0000-0000-0000-00000000000' || _n,
                             'role', 'authenticated')::text END, true),
         set_config('request.jwt.claim.sub',
           CASE WHEN _n IS NULL THEN '' ELSE '5a600000-0000-0000-0000-00000000000' || _n END, true)
$$;
SELECT set_config('request.headers', '{"x-tenant-host":"sap-a.example"}', true);

-- ── Niezalogowany ───────────────────────────────────────────────────────────────
SELECT pg_temp.jako(NULL);
SET LOCAL ROLE anon;
SELECT is(pg_temp.osoby('zenobiusz'), '2',
  'anonim: tylko osoba z publiczna obecnoscia, bez zwyklego uczestnika z widocznym kontem');
SELECT is(pg_temp.osoby('probny1'), '',
  'anonim: nazwisko zwyklego uczestnika tez go nie ujawnia');
SELECT is(
  (SELECT count(*)::integer FROM public.profiles_public WHERE slug = 'zenobiusz-probny-1'), 0,
  'anonim: profiles_public mowi to samo - tej osoby publicznie nie ma');
SELECT ok(
  EXISTS (SELECT 1 FROM public.search_autosuggest('zenobiusz', 20) WHERE slug = 'zenobiusz-kategoria'),
  'anonim: pozostale rodzaje podpowiedzi bez zmian');
RESET ROLE;

-- ── Zalogowany ──────────────────────────────────────────────────────────────────
SELECT pg_temp.jako(4);
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.osoby('zenobiusz'), '1,2',
  'zalogowany: widzi kazde widoczne konto, a ukrytego nadal nie');
RESET ROLE;

-- ── Obecnosc publiczna pojawia sie i znika razem z powodem ──────────────────────
INSERT INTO public.speaker_profiles (tenant_id, user_id, is_public) VALUES
  ('5a600000-0000-0000-0000-0000000000aa', '5a600000-0000-0000-0000-000000000001', true);
SELECT pg_temp.jako(NULL);
SET LOCAL ROLE anon;
SELECT is(pg_temp.osoby('zenobiusz'), '1,2',
  'anonim: publiczny profil prelegenta wystarcza, zeby osoba wrocila do podpowiedzi');
RESET ROLE;
UPDATE public.profiles SET discoverable = false WHERE id = '5a600000-0000-0000-0000-000000000002';
SET LOCAL ROLE anon;
SELECT is(pg_temp.osoby('zenobiusz'), '1',
  'anonim: ukryte konto nie wraca mimo roli redakcyjnej');
RESET ROLE;

SELECT ok(
  has_function_privilege('anon', 'public.search_autosuggest(text, integer)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.search_autosuggest(text, integer)', 'EXECUTE'),
  'granty: wyszukiwarka publicznej strony nadal moze wolac funkcje');

SELECT * FROM finish();
ROLLBACK;
