-- pgTAP: modul przejrzystosci instytucjonalnej (migracja 20261125120000).
--
-- Przypina niezmienniki decyzji wlasciciela z 2026-11-26: finansowanie,
-- raporty roczne, polityka korekt i zasady wydawnicze sa PRYWATNE (widzi je
-- wylacznie administrator), dopoki administrator nie przelaczy sekcji na
-- publiczna w `site_settings.transparency_visibility`.
--
--   1. sekcja prywatna: anon nie widzi nawet OPUBLIKOWANYCH wierszy
--      finansowania i raportow ani opublikowanej wersji dokumentu; po
--      upublicznieniu widzi je (kazde "zero" ma pare "niepustki"),
--   2. finanse i raporty zapisuje i czyta (takze szkice) wylacznie
--      administrator - redaktor nie, autor nie; sklad organow redakcja tak,
--   3. dokumenty prywatnych sekcji: redaktor nie czyta i nie tworzy wersji,
--      a RPC `legal_current_version` (SECURITY DEFINER, bez RLS) ich nie
--      wydaje - klucze nie sa w `_legal_assert_doc_key`,
--   4. wiezy danych: wplata anonimowa bez nazwy, adresy tylko https,
--      jeden raport na rok,
--   5. projekty obu dokumentow leza w bazie jako SZKICE najemcy wydawcy
--      (migracja 20261126100000), a nie w kodzie aplikacji - i nie widzi
--      ich nikt poza administratorem.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(28);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name) VALUES
  ('e7111111-1111-1111-1111-111111111111', 'tenant-przejrzystosc-obcy', 'Przejrzystosc Obcy');

INSERT INTO auth.users (id, email) VALUES
  ('e7000000-0000-0000-0000-0000000000ad', 'admin@przejrzystosc.test'),
  ('e7000000-0000-0000-0000-0000000000e1', 'editor@przejrzystosc.test'),
  ('e7000000-0000-0000-0000-0000000000a1', 'author@przejrzystosc.test');

INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('e7000000-0000-0000-0000-0000000000ad', 'admin@przejrzystosc.test', 'Administrator',
   (SELECT public.public_tenant_id())),
  ('e7000000-0000-0000-0000-0000000000e1', 'editor@przejrzystosc.test', 'Redaktor',
   (SELECT public.public_tenant_id())),
  ('e7000000-0000-0000-0000-0000000000a1', 'author@przejrzystosc.test', 'Autor',
   (SELECT public.public_tenant_id()));

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('e7000000-0000-0000-0000-0000000000ad', 'admin', (SELECT public.public_tenant_id())),
  ('e7000000-0000-0000-0000-0000000000e1', 'editor', (SELECT public.public_tenant_id())),
  ('e7000000-0000-0000-0000-0000000000a1', 'author', (SELECT public.public_tenant_id()));

-- Stan wyjsciowy: brak wiersza przelacznika = wszystkie sekcje prywatne.
DELETE FROM public.site_settings
 WHERE tenant_id = (SELECT public.public_tenant_id())
   AND key = 'transparency_visibility';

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
   'program_council', 'Kandydat w szkicu', 'Czlonek', false);

INSERT INTO public.transparency_annual_reports
  (id, tenant_id, fiscal_year, summary_pl, revenue_total_pln, is_published)
VALUES
  ('e7444444-4444-4444-4444-444444444401', (SELECT public.public_tenant_id()),
   2025, 'Raport opublikowany', 0, true);

INSERT INTO public.legal_document_versions
  (id, tenant_id, doc_key, label, status, content, published_at)
VALUES
  ('e7555555-5555-5555-5555-555555555501', (SELECT public.public_tenant_id()),
   'corrections_policy', 'Wersja testowa', 'published', '{}'::jsonb, now());

-- Opublikowany statut - dowod, ze polityka restrykcyjna nie dotyka innych
-- dokumentow. Poprzednia publikacja tego klucza (jesli jest) idzie do archiwum.
UPDATE public.legal_document_versions SET status = 'archived'
 WHERE tenant_id = (SELECT public.public_tenant_id()) AND doc_key = 'statute' AND status = 'published';
INSERT INTO public.legal_document_versions
  (id, tenant_id, doc_key, label, status, content, published_at)
VALUES
  ('e7555555-5555-5555-5555-555555555502', (SELECT public.public_tenant_id()),
   'statute', 'Statut testowy', 'published', '{}'::jsonb, now());

-- == (4) Wiezy danych (rola wlasciciela migracji, bez RLS) =====================

SELECT throws_ok(
  $$INSERT INTO public.transparency_funding_sources (tenant_id, fiscal_year, source_type, funder_name, is_anonymous)
    VALUES ((SELECT public.public_tenant_id()), 2025, 'individual', 'Ujawnione nazwisko', true)$$,
  '23514', NULL,
  'wplata anonimowa nie moze niesc nazwy darczyncy'
);

SELECT throws_ok(
  $$INSERT INTO public.transparency_funding_sources (tenant_id, fiscal_year, source_type, funder_name, source_url)
    VALUES ((SELECT public.public_tenant_id()), 2025, 'company', 'Firma', 'javascript:alert(1)')$$,
  '23514', NULL,
  'adres zrodla tylko https (trafia do href na stronie publicznej)'
);

SELECT throws_ok(
  $$INSERT INTO public.transparency_annual_reports (tenant_id, fiscal_year)
    VALUES ((SELECT public.public_tenant_id()), 2025)$$,
  '23505', NULL,
  'jeden raport na rok obrotowy w tenancie'
);

SELECT throws_ok(
  $$SELECT public._legal_assert_doc_key('corrections_policy')$$,
  '22023', NULL,
  'RPC legal_current_version nie wydaje polityki korekt (klucz spoza asercji)'
);

SELECT is(public.transparency_section_is_public('funding'), false,
  'bez wiersza przelacznika sekcja jest prywatna (zamkniecie domyslne)');

SELECT is(
  (SELECT count(*)::int FROM public.legal_document_versions v
     JOIN public.tenants t ON t.id = v.tenant_id
    WHERE t.domain = 'neweuropeanstrategies.com'
      AND v.doc_key IN ('corrections_policy', 'publishing_principles')
      AND v.status = 'draft'
      AND v.label = 'Projekt 2026-11'),
  2,
  'projekty polityki korekt i zasad wydawniczych leza w bazie jako szkice najemcy wydawcy'
);

-- == (1a) Sekcje prywatne: anon nie widzi niczego =================================

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_funding_sources
    WHERE id IN ('e7222222-2222-2222-2222-222222222201', 'e7222222-2222-2222-2222-222222222202')),
  0,
  'sekcja prywatna: anon nie widzi nawet opublikowanych zrodel finansowania'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_annual_reports
    WHERE id = 'e7444444-4444-4444-4444-444444444401'),
  0,
  'sekcja prywatna: anon nie widzi opublikowanego raportu rocznego'
);

SELECT is(
  (SELECT count(*)::int FROM public.legal_document_versions
    WHERE id = 'e7555555-5555-5555-5555-555555555501'),
  0,
  'sekcja prywatna: anon nie widzi opublikowanej polityki korekt'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_people
    WHERE id = 'e7333333-3333-3333-3333-333333333301'),
  1,
  'sklad organow jest publiczny niezaleznie od przelacznikow (dowod niepustki)'
);

SELECT is(
  (SELECT count(*)::int FROM public.legal_document_versions
    WHERE doc_key IN ('corrections_policy', 'publishing_principles') AND status = 'draft'),
  0,
  'anon nie widzi szkicow dokumentow'
);

SELECT is(
  (SELECT count(*)::int FROM public.legal_document_versions
    WHERE id = 'e7555555-5555-5555-5555-555555555502'),
  1,
  'polityka restrykcyjna nie dotyka pozostalych dokumentow (statut widoczny)'
);

RESET ROLE;

-- == (2) Administrator, redaktor, autor przy sekcjach prywatnych ===================

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"e7000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_funding_sources
    WHERE id IN ('e7222222-2222-2222-2222-222222222201',
                 'e7222222-2222-2222-2222-222222222202',
                 'e7222222-2222-2222-2222-222222222203')),
  3,
  'administrator widzi finansowanie, takze szkic, przy sekcji prywatnej'
);

SELECT lives_ok(
  $$INSERT INTO public.transparency_annual_reports (fiscal_year, summary_pl)
    VALUES (2026, 'Szkic raportu')$$,
  'administrator dodaje raport roczny'
);

SELECT is(
  (SELECT count(*)::int FROM public.legal_document_versions
    WHERE id = 'e7555555-5555-5555-5555-555555555501'),
  1,
  'administrator widzi polityke korekt przy sekcji prywatnej'
);

RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"e7000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_funding_sources
    WHERE id = 'e7222222-2222-2222-2222-222222222203'),
  0,
  'redaktor nie widzi szkicu finansowania (tylko administrator)'
);

SELECT throws_ok(
  $$INSERT INTO public.transparency_funding_sources (fiscal_year, source_type, funder_name)
    VALUES (2025, 'company', 'Wpis redaktora')$$,
  '42501', NULL,
  'redaktor nie zapisuje zrodel finansowania'
);

SELECT is(
  (SELECT count(*)::int FROM public.legal_document_versions
    WHERE id = 'e7555555-5555-5555-5555-555555555501'),
  0,
  'redaktor nie widzi polityki korekt, dopoki sekcja jest prywatna'
);

SELECT is(
  (SELECT count(*)::int FROM public.legal_document_versions
    WHERE doc_key IN ('corrections_policy', 'publishing_principles') AND status = 'draft'),
  0,
  'redaktor nie widzi szkicow dokumentow sekcji prywatnych'
);

SELECT throws_ok(
  $$INSERT INTO public.legal_document_versions (doc_key, label, status, content)
    VALUES ('publishing_principles', 'Szkic redaktora', 'draft', '{}'::jsonb)$$,
  '42501', NULL,
  'redaktor nie tworzy wersji zasad wydawniczych przy sekcji prywatnej'
);

SELECT lives_ok(
  $$INSERT INTO public.transparency_people (body, full_name, role_pl)
    VALUES ('program_council', 'Nowy czlonek', 'Czlonek')$$,
  'redaktor nadal prowadzi publiczny sklad organow'
);

RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"e7000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

SELECT throws_ok(
  $$INSERT INTO public.transparency_people (body, full_name)
    VALUES ('program_council', 'Wpis autora')$$,
  '42501', NULL,
  'autor (is_staff) nie zmienia skladu organow'
);

RESET ROLE;

-- == (1b) Administrator upublicznia finansowanie i polityke korekt =================

INSERT INTO public.site_settings (tenant_id, key, value)
VALUES ((SELECT public.public_tenant_id()), 'transparency_visibility',
        '{"funding": true, "corrections_policy": true, "annual_reports": "true"}'::jsonb);

SELECT is(public.transparency_section_is_public('funding'), true,
  'przelacznik true upublicznia sekcje');
SELECT is(public.transparency_section_is_public('annual_reports'), false,
  'napis "true" to nie JSON-owe true - sekcja zostaje prywatna');

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_funding_sources
    WHERE id IN ('e7222222-2222-2222-2222-222222222201',
                 'e7222222-2222-2222-2222-222222222202',
                 'e7222222-2222-2222-2222-222222222203',
                 'e7222222-2222-2222-2222-222222222204')),
  2,
  'sekcja publiczna: anon widzi opublikowane zrodla wlasnego tenanta (szkic i obcy odpadaja)'
);

SELECT is(
  (SELECT count(*)::int FROM public.transparency_annual_reports
    WHERE id = 'e7444444-4444-4444-4444-444444444401'),
  0,
  'raporty pozostaja prywatne, gdy przelacznik ich nie upublicznil'
);

SELECT is(
  (SELECT count(*)::int FROM public.legal_document_versions
    WHERE id = 'e7555555-5555-5555-5555-555555555501'),
  1,
  'sekcja publiczna: anon czyta opublikowana polityke korekt'
);

SELECT throws_ok(
  $$INSERT INTO public.transparency_funding_sources (fiscal_year, source_type, funder_name)
    VALUES (2025, 'company', 'Wpis anonima')$$,
  '42501', NULL,
  'anon nie zapisuje zrodel finansowania'
);

RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
