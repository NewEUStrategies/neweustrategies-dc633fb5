-- pgTAP: pola SEO wydarzeń, kategorii, programów i autorów (migracja 20261226130000).
--
--   1. gość nie czyta tabeli, a przez funkcję dostaje pola wyłącznie encji,
--      której stronę i tak widzi - i tylko u najemcy hosta,
--   2. zapis ma ta sama osoba, która może zapisać samą encję,
--   3. kto i kiedy ustala baza, a usunięta encja zabiera swoje pola i cel.

BEGIN;
SELECT plan(32);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed (jako właściciel; RLS pomijane) ────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('b9222222-2222-4222-8222-222222222222', 'entity-seo-b', 'Entity SEO B');

SELECT public.public_tenant_id() AS nes \gset

INSERT INTO auth.users (id, email) VALUES
  ('b9000000-0000-4000-8000-0000000000a1', 'admin@entity-seo.test'),
  ('b9000000-0000-4000-8000-0000000000e1', 'editor@entity-seo.test'),
  ('b9000000-0000-4000-8000-0000000000e2', 'editor-b@entity-seo.test'),
  ('b9000000-0000-4000-8000-0000000000f1', 'author@entity-seo.test'),
  ('b9000000-0000-4000-8000-0000000000c1', 'reader@entity-seo.test');

INSERT INTO public.profiles (id, email, display_name, slug, tenant_id) VALUES
  ('b9000000-0000-4000-8000-0000000000a1', 'admin@entity-seo.test', 'Admin', 'es-admin', :'nes'),
  ('b9000000-0000-4000-8000-0000000000e1', 'editor@entity-seo.test', 'Editor', 'es-editor', :'nes'),
  ('b9000000-0000-4000-8000-0000000000e2', 'editor-b@entity-seo.test', 'Editor B', 'es-editor-b',
   'b9222222-2222-4222-8222-222222222222'),
  ('b9000000-0000-4000-8000-0000000000f1', 'author@entity-seo.test', 'Author', 'es-author', :'nes'),
  ('b9000000-0000-4000-8000-0000000000c1', 'reader@entity-seo.test', 'Reader', 'es-reader', :'nes');

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('b9000000-0000-4000-8000-0000000000a1', 'admin', :'nes'),
  ('b9000000-0000-4000-8000-0000000000e1', 'editor', :'nes'),
  ('b9000000-0000-4000-8000-0000000000e2', 'editor', 'b9222222-2222-4222-8222-222222222222'),
  ('b9000000-0000-4000-8000-0000000000f1', 'author', :'nes'),
  ('b9000000-0000-4000-8000-0000000000c1', 'user', :'nes');

INSERT INTO public.events (id, tenant_id, slug, title_pl, title_en, kind, starts_at, visibility, status) VALUES
  ('b9aaaaaa-0000-4000-8000-0000000000e1', :'nes', 'es-event', 'Szczyt', 'Summit', 'webinar',
   now() + interval '7 days', 'public', 'published'),
  ('b9aaaaaa-0000-4000-8000-0000000000e2', :'nes', 'es-draft', 'Szkic', 'Draft', 'webinar',
   now() + interval '7 days', 'public', 'draft');

INSERT INTO public.categories (id, tenant_id, slug, name_pl, name_en) VALUES
  ('b9aaaaaa-0000-4000-8000-0000000000c1', :'nes', 'es-kategoria', 'Energetyka', 'Energy'),
  ('b9bbbbbb-0000-4000-8000-0000000000c1', 'b9222222-2222-4222-8222-222222222222',
   'es-kategoria', 'Energetyka B', 'Energy B');

INSERT INTO public.programs (id, tenant_id, slug, name_pl, name_en, kind, status) VALUES
  ('b9aaaaaa-0000-4000-8000-0000000000d1', :'nes', 'es-program', 'Program', 'Programme', 'program', 'published'),
  ('b9aaaaaa-0000-4000-8000-0000000000d2', :'nes', 'es-program-szkic', 'Szkic', 'Draft', 'program', 'draft');

INSERT INTO public.author_profiles (id, user_id, tenant_id, is_public) VALUES
  ('b9aaaaaa-0000-4000-8000-0000000000f1', 'b9000000-0000-4000-8000-0000000000f1', :'nes', true),
  ('b9aaaaaa-0000-4000-8000-0000000000f2', 'b9000000-0000-4000-8000-0000000000c1', :'nes', false);

-- ── Kształt ─────────────────────────────────────────────────────────────────
SELECT policies_are('public', 'entity_seo',
  ARRAY['entity seo staff read', 'entity seo editor insert',
        'entity seo editor update', 'entity seo editor delete'],
  'cztery polityki, żadnej dla gościa');
SELECT ok(NOT has_table_privilege('anon', 'public.entity_seo', 'SELECT'),
  'gość nie ma prawa odczytu tabeli');
SELECT ok(has_function_privilege('anon', 'public.public_entity_seo(text, text)', 'EXECUTE'),
  'gość woła funkcję publiczną');
SELECT ok(NOT has_function_privilege('authenticated', 'public.drop_entity_seo()', 'EXECUTE'),
  'funkcji sprzątającej nikt nie woła wprost');

SET LOCAL ROLE authenticated;

-- ── Redaktor: wydarzenia, kategorie i programy ──────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"b9000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true) IS NOT NULL;

SELECT lives_ok($$
  INSERT INTO public.entity_seo (entity_type, entity_id, seo_title_pl, seo_noindex) VALUES
    ('event', 'b9aaaaaa-0000-4000-8000-0000000000e1', 'Szczyt energetyczny 2027', false),
    ('event', 'b9aaaaaa-0000-4000-8000-0000000000e2', 'Tajny szkic', false),
    ('category', 'b9aaaaaa-0000-4000-8000-0000000000c1', 'Energetyka: analizy', true),
    ('program', 'b9aaaaaa-0000-4000-8000-0000000000d1', 'Program badawczy', false),
    ('program', 'b9aaaaaa-0000-4000-8000-0000000000d2', 'Program w szkicu', false) $$,
  'redaktor zapisuje pola encji swojego obszaru, bez podawania obszaru');
SELECT is(
  (SELECT updated_by FROM public.entity_seo WHERE entity_id = 'b9aaaaaa-0000-4000-8000-0000000000e1'),
  'b9000000-0000-4000-8000-0000000000e1'::uuid, 'baza zapisuje, kto ustawił pola');
SELECT throws_ok($$
  INSERT INTO public.entity_seo (entity_type, entity_id)
  VALUES ('category', 'b9bbbbbb-0000-4000-8000-0000000000c1') $$,
  '42501', NULL, 'nie zapisze encji obcego obszaru');
SELECT throws_ok($$
  INSERT INTO public.entity_seo (entity_type, entity_id)
  VALUES ('event', 'b9aaaaaa-0000-4000-8000-0000000000c1') $$,
  '42501', NULL, 'ani identyfikatora z innej tabeli');
SELECT throws_ok($$
  INSERT INTO public.entity_seo (entity_type, entity_id)
  VALUES ('author', 'b9aaaaaa-0000-4000-8000-0000000000f1') $$,
  '42501', NULL, 'ani cudzego profilu autora - redaktor go nie edytuje');
SELECT throws_ok($$
  INSERT INTO public.entity_seo (entity_type, entity_id)
  VALUES ('post', 'b9aaaaaa-0000-4000-8000-0000000000e1') $$,
  NULL, NULL, 'wpisy i strony mają własne kolumny');
SELECT throws_ok($$
  UPDATE public.entity_seo SET tenant_id = 'b9222222-2222-4222-8222-222222222222'
   WHERE entity_id = 'b9aaaaaa-0000-4000-8000-0000000000e1' $$,
  '42501', NULL, 'pól nie da się przenieść do innego obszaru');
SELECT lives_ok($$
  INSERT INTO public.content_seo_targets (entity_type, entity_id, keyphrase_pl)
  VALUES ('event', 'b9aaaaaa-0000-4000-8000-0000000000e1', 'szczyt energetyczny'),
         ('category', 'b9aaaaaa-0000-4000-8000-0000000000c1', 'energetyka') $$,
  'encje dostają też frazę główną');

-- ── Autor: tylko własny profil ──────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"b9000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true) IS NOT NULL;
SELECT lives_ok($$
  INSERT INTO public.entity_seo (entity_type, entity_id, seo_title_pl)
  VALUES ('author', 'b9aaaaaa-0000-4000-8000-0000000000f1', 'Ekspert energetyki') $$,
  'autor zapisuje pola własnego profilu');
SELECT throws_ok($$
  INSERT INTO public.entity_seo (entity_type, entity_id)
  VALUES ('author', 'b9aaaaaa-0000-4000-8000-0000000000f2') $$,
  '42501', NULL, 'ale nie cudzego');
UPDATE public.entity_seo SET seo_title_pl = 'przejęte'
 WHERE entity_id = 'b9aaaaaa-0000-4000-8000-0000000000e1';
SELECT is(
  (SELECT seo_title_pl FROM public.entity_seo WHERE entity_id = 'b9aaaaaa-0000-4000-8000-0000000000e1'),
  'Szczyt energetyczny 2027', 'autor widzi pola wydarzenia, ale ich NIE zmieni');

-- ── Czytelnik i obcy obszar ─────────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"b9000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true) IS NOT NULL;
SELECT is((SELECT count(*)::int FROM public.entity_seo), 0, 'czytelnik nie widzi tabeli');
SELECT throws_ok($$
  INSERT INTO public.entity_seo (entity_type, entity_id)
  VALUES ('author', 'b9aaaaaa-0000-4000-8000-0000000000f2') $$,
  '42501', NULL, 'właściciel profilu bez roli personelu niczego nie ustawi');

SELECT set_config('request.jwt.claims',
  '{"sub":"b9000000-0000-4000-8000-0000000000e2","role":"authenticated"}', true) IS NOT NULL;
SELECT is((SELECT count(*)::int FROM public.entity_seo), 0,
  'redaktor innego obszaru nie widzi tych pól');
SELECT lives_ok($$
  INSERT INTO public.entity_seo (entity_type, entity_id, seo_title_pl)
  VALUES ('category', 'b9bbbbbb-0000-4000-8000-0000000000c1', 'Obcy obszar') $$,
  'swoje pola zapisuje bez kolizji');

-- ── Administrator: profil każdego autora, granice pól ───────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"b9000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true) IS NOT NULL;
SELECT lives_ok($$
  INSERT INTO public.entity_seo AS s (entity_type, entity_id, seo_title_pl, seo_noindex) VALUES
    ('author', 'b9aaaaaa-0000-4000-8000-0000000000f1', 'Ekspert: rynek energii', true),
    ('author', 'b9aaaaaa-0000-4000-8000-0000000000f2', 'Ukryty profil', false)
  ON CONFLICT (entity_type, entity_id) DO UPDATE
    SET seo_title_pl = excluded.seo_title_pl, seo_noindex = excluded.seo_noindex $$,
  'administrator zmienia pola każdego profilu');
SELECT throws_ok($$
  UPDATE public.entity_seo SET seo_title_pl = repeat('x', 161)
   WHERE entity_id = 'b9aaaaaa-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'granica techniczna tytułu taka jak we wpisach');

-- ── Gość ────────────────────────────────────────────────────────────────────
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true) IS NOT NULL;
SET LOCAL ROLE anon;

SELECT is((SELECT seo_title_pl FROM public.public_entity_seo('event', 'es-event')),
  'Szczyt energetyczny 2027', 'gość dostaje pola opublikowanego wydarzenia');
SELECT is((SELECT count(*)::int FROM public.public_entity_seo('event', 'es-draft')), 0,
  'ale nie szkicu wydarzenia');
SELECT is((SELECT seo_title_pl || '/' || seo_noindex FROM public.public_entity_seo('category', 'es-kategoria')),
  'Energetyka: analizy/true', 'kategoria o tym samym adresie - zawsze ta z najemcy hosta');
SELECT is((SELECT seo_title_pl FROM public.public_entity_seo('program', 'es-program')),
  'Program badawczy', 'opublikowany program');
SELECT is((SELECT count(*)::int FROM public.public_entity_seo('program', 'es-program-szkic')), 0,
  'ale nie program w szkicu');
SELECT is((SELECT seo_noindex FROM public.public_entity_seo('author', 'es-author')), true,
  'autor po nazwie w adresie');
SELECT is(
  (SELECT seo_noindex FROM public.public_entity_seo('author', 'b9000000-0000-4000-8000-0000000000f1')),
  true, 'i po identyfikatorze konta, bo pod tym adresem też stoi jego profil');
SELECT is((SELECT count(*)::int FROM public.public_entity_seo('author', 'es-reader')), 0,
  'profil bez publicznej obecności zostaje niewidoczny');
SELECT is((SELECT count(*)::int FROM public.public_entity_seo('event', 'es-kategoria')), 0,
  'adres nie przechodzi między typami');

-- ── Sprzątanie ──────────────────────────────────────────────────────────────
RESET ROLE;
DELETE FROM public.categories WHERE id = 'b9aaaaaa-0000-4000-8000-0000000000c1';
SELECT is(
  (SELECT count(*)::int FROM public.entity_seo WHERE entity_id = 'b9aaaaaa-0000-4000-8000-0000000000c1')
    + (SELECT count(*)::int FROM public.content_seo_targets
        WHERE entity_id = 'b9aaaaaa-0000-4000-8000-0000000000c1'),
  0, 'usunięta kategoria zabiera swoje pola i zwalnia frazę');
DELETE FROM public.author_profiles WHERE id = 'b9aaaaaa-0000-4000-8000-0000000000f1';
SELECT is(
  (SELECT count(*)::int FROM public.entity_seo
    WHERE entity_type = 'author' AND entity_id = 'b9aaaaaa-0000-4000-8000-0000000000f1'),
  0, 'usunięty profil autora też');

SELECT * FROM finish();
ROLLBACK;
