-- pgTAP: modul przejrzystosci instytucjonalnej (migracja 20261125120000).
--
-- Przypina cztery niezmienniki, na ktorych stoja strony /finansowanie,
-- /rada-programowa, /raport-roczny oraz historia zmian wpisu:
--
--   1. anon widzi WYLACZNIE opublikowane wiersze tenanta hosta - szkic
--      i obcy tenant odpadaja (kazde "zero" ma pare "niepustki"),
--   2. zapis maja role redakcyjne (editor), a NIE autor - `is_staff()`
--      obejmuje autorow, dane o finansowaniu i organach nie sa ich materia,
--   3. wiezy danych: wplata anonimowa nie niesie nazwy, adresy tylko https
--      (trafiaja do `href`), rodzaj wpisu historii z zamknietej listy,
--   4. nowe klucze dokumentow wersjonowanych przechodza CHECK i asercje RPC.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(22);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name) VALUES
  ('e7111111-1111-1111-1111-111111111111', 'tenant-przejrzystosc-obcy', 'Przejrzystosc Obcy');

INSERT INTO auth.users (id, email) VALUES
  ('e7000000-0000-0000-0000-0000000000e1', 'editor@przejrzystosc.test'),
  ('e7000000-0000-0000-0000-0000000000a1', 'author@przejrzystosc.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('e7000000-0000-0000-0000-0000000000e1', 'editor@przejrzystosc.test', 'Redaktor',
   (SELECT public.public_tenant_id())),
  ('e7000000-0000-0000-0000-0000000000a1', 'author@przejrzystosc.test', 'Autor',
   (SELECT public.public_tenant_id()));

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('e7000000-0000-0000-0000-0000000000e1', 'editor', (SELECT public.public_tenant_id())),
  ('e7000000-0000-0000-0000-0000000000a1', 'author', (SELECT public.public_tenant_id()));

INSERT INTO public.transparency_funding_sources
  (id, tenant_id, fiscal_year, source_type, funder_name, is_anonymous, amount_pln, is_published)
VALUES
  ('e7222222-2222-2222-2222-222222222201', (SELECT public.public_tenant_id()),
   2025, 'founder', 'Fundator testowy', false, 25000, true),
  ('e7222222-2222-2222-2222-222222222202', (SELECT public.public_tenant_id()),
   2025, 'individual', NULL, true, 1200, true),
  ('e7222222-2222-2222-2222-222222222203', (SELECT public.public_tenant_id()),
   2025, 'company', 'Szkic darczyncy', false, 5000, false),
  ('e7222222-2222-2222-2222-222222222204', 'e7111111-1111-1111-1111-111111111111',
   2025, 'company', 'Darczynca obcego tenanta', false, 9000, true);

INSERT INTO public.transparency_people
  (id, tenant_id, body, full_name, role_pl, is_published)
VALUES
  ('e7333333-3333-3333-3333-333333333301', (SELECT public.public_tenant_id()),
   'program_council', 'Czlonek Rady', 'Przewodniczacy', true),
  ('e7333333-3333-3333-3333-333333333302', (SELECT public.public_tenant_id()),
   'program_council', 'Kandydat w szkicu', 'Czlonek', false),
  ('e7333333-3333-3333-3333-333333333303', 'e7111111-1111-1111-1111-111111111111',
   'management_board', 'Prezes obcego tenanta', 'Prezes', true);

INSERT INTO public.transparency_annual_reports
  (id, tenant_id, fiscal_year, summary_pl, revenue_total_pln, is_published)
VALUES
  ('e7444444-4444-4444-4444-444444444401', (SELECT public.public_tenant_id()),
   2025, 'Raport opublikowany', 26200, true),
  ('e7444444-4444-4444-4444-444444444402', (SELECT public.public_tenant_id()),
   2026, 'Raport w przygotowaniu', NULL, false),
  ('e7444444-4444-4444-4444-444444444403', 'e7111111-1111-1111-1111-111111111111',
   2025, 'Raport obcego tenanta', 1, true);

-- == (3) Wiezy danych (rola wlasciciela migracji, bez RLS) =====================

SELECT throws_ok(
  $$INSERT INTO public.transparency_funding_sources (tenant_id, fiscal_year, source_type, funder_name, is_anonymous)
    VALUES ((SELECT public.public_tenant_id()), 2025, 'individual', 'Ujawnione nazwisko', true)$$,
  '23514', NULL,
  'wplata anonimowa nie moze niesc nazwy darczyncy'
);

SELECT throws_ok(
  $$INSERT INTO public.transparency_funding_sources (tenant_id, fiscal_year, source_type, funder_name, is_anonymous)
    VALUES ((SELECT public.public_tenant_id()), 2025, 'company', NULL, false)$$,
  '23514', NULL,
  'wplata jawna wymaga nazwy darczyncy'
);

SELECT throws_ok(
  $$INSERT INTO public.transparency_funding_sources (tenant_id, fiscal_year, source_type, funder_name, source_url)
    VALUES ((SELECT public.public_tenant_id()), 2025, 'company', 'Firma', 'javascript:alert(1)')$$,
  '23514', NULL,
  'adres zrodla tylko https (trafia do href na stronie publicznej)'
);

SELECT throws_ok(
  $$INSERT INTO public.transparency_people (tenant_id, body, full_name, profile_url)
    VALUES ((SELECT public.public_tenant_id()), 'program_council', 'Osoba', 'http://insecure.example')$$,
  '23514', NULL,
  'profil osoby tylko https'
);

SELECT throws_ok(
  $$INSERT INTO public.transparency_annual_reports (tenant_id, fiscal_year)
    VALUES ((SELECT public.public_tenant_id()), 2025)$$,
  '23505', NULL,
  'jeden raport na rok obrotowy w tenancie'
);

SELECT col_default_is('public', 'post_changelog', 'kind', 'update',
  'istniejace wpisy historii zmian zostaja aktualizacjami');

SELECT is(
  (SELECT pg_get_constraintdef(oid) FROM pg_constraint
    WHERE conname = 'post_changelog_kind_allowed'
      AND conrelid = 'public.post_changelog'::regclass),
  'CHECK ((kind = ANY (ARRAY[''update''::text, ''correction''::text, ''rectification''::text])))',
  'rodzaj wpisu historii z zamknietej listy (update, correction, rectification)'
);

-- == (4) Nowe klucze dokumentow wersjonowanych =================================

SELECT lives_ok(
  $$SELECT public._legal_assert_doc_key('corrections_policy'),
           public._legal_assert_doc_key('publishing_principles')$$,
  'asercja RPC przyjmuje klucze polityki korekt i zasad wydawniczych'
);

SELECT lives_ok(
  $$INSERT INTO public.legal_document_versions (tenant_id, doc_key, label, status, content)
    VALUES ((SELECT public.public_tenant_id()), 'corrections_policy', 'test', 'draft', '{}'::jsonb)$$,
  'CHECK doc_key przyjmuje corrections_policy'
);

SELECT throws_ok(
  $$INSERT INTO public.legal_document_versions (tenant_id, doc_key, label, status, content)
    VALUES ((SELECT public.public_tenant_id()), 'nieznany_dokument', 'test', 'draft', '{}'::jsonb)$$,
  '23514', NULL,
  'CHECK doc_key nadal odrzuca klucze spoza rejestru'
);

-- == (1) anon: tylko opublikowane wiersze tenanta hosta ========================

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_funding_sources
    WHERE id IN ('e7222222-2222-2222-2222-222222222201', 'e7222222-2222-2222-2222-222222222202')),
  2,
  'anon widzi opublikowane zrodla finansowania tenanta hosta (dowod niepustki)'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_funding_sources
    WHERE id IN ('e7222222-2222-2222-2222-222222222203', 'e7222222-2222-2222-2222-222222222204')),
  0,
  'anon nie widzi szkicu ani zrodla obcego tenanta'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_people
    WHERE id = 'e7333333-3333-3333-3333-333333333301'),
  1,
  'anon widzi opublikowanego czlonka rady (dowod niepustki)'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_people
    WHERE id IN ('e7333333-3333-3333-3333-333333333302', 'e7333333-3333-3333-3333-333333333303')),
  0,
  'anon nie widzi osoby w szkicu ani osoby obcego tenanta'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_annual_reports
    WHERE id = 'e7444444-4444-4444-4444-444444444401'),
  1,
  'anon widzi opublikowany raport roczny (dowod niepustki)'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_annual_reports
    WHERE id IN ('e7444444-4444-4444-4444-444444444402', 'e7444444-4444-4444-4444-444444444403')),
  0,
  'anon nie widzi raportu w przygotowaniu ani raportu obcego tenanta'
);

SELECT throws_ok(
  $$INSERT INTO public.transparency_funding_sources (fiscal_year, source_type, funder_name)
    VALUES (2025, 'company', 'Wpis anonima')$$,
  '42501', NULL,
  'anon nie zapisuje zrodel finansowania'
);

RESET ROLE;

-- == (2) Zapis: redaktor tak, autor nie ========================================

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"e7000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);

SELECT lives_ok(
  $$INSERT INTO public.transparency_people (body, full_name, role_pl)
    VALUES ('program_council', 'Nowy czlonek', 'Czlonek')$$,
  'redaktor dodaje osobe do rady w swoim tenancie'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_funding_sources
    WHERE id = 'e7222222-2222-2222-2222-222222222203'),
  1,
  'redaktor widzi szkic zrodla finansowania (panel pracuje na szkicach)'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_people
    WHERE id = 'e7333333-3333-3333-3333-333333333303'),
  0,
  'redaktor nie widzi osoby obcego tenanta'
);

RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"e7000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

SELECT throws_ok(
  $$INSERT INTO public.transparency_funding_sources (fiscal_year, source_type, funder_name)
    VALUES (2025, 'company', 'Wpis autora')$$,
  '42501', NULL,
  'autor (is_staff) nie zapisuje zrodel finansowania'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_funding_sources
    WHERE id = 'e7222222-2222-2222-2222-222222222203'),
  0,
  'autor nie widzi szkicu zrodla finansowania'
);

RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
