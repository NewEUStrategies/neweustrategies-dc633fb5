-- pgTAP: fragmenty wyników wyszukiwarki nie cytują treści chronionej
-- (migracja 20261130230200_search_headlines_public_only.sql, skan bezpieczeństwa 2026-11-30).
--
-- Defekt. search_posts (SECURITY DEFINER, EXECUTE dla anon) liczył
-- headline_pl/en przez ts_headline z zajawki ORAZ z treści (do 4000 znaków)
-- niezależnie od trybu dostępu. Fragment ma do 28 słów dosłownego tekstu wokół
-- szukanej frazy, a /search i /publications pokazują go każdemu - kolejne
-- zapytania wydobywały treść płatną, członkowską i na hasło z pominięciem
-- has_content_access i hasła.
--
-- Fikstura: cztery opublikowane wpisy najemcy publicznego z TYM SAMYM unikalnym
-- tokenem wyłącznie w treści (PL i EN) - publiczny, płatny, członkowski i na
-- hasło. Tytuły i zajawki tokenu nie zawierają.
--
--   1. dopasowanie i ranking bez zmian: wyszukiwarka nadal ZNAJDUJE wpisy
--      chronione (search_vector indeksuje treść) i raportuje ich tryb;
--   2. wpis publiczny: fragment z treści z podświetlonym tokenem (PL i EN);
--   3. wpis płatny / członkowski / na hasło: fragment bez tokenu i bez innych
--      słów treści - powstaje z samej zajawki, którą czytelnik i tak widzi;
--   4. fragment z zajawki nadal podświetla trafienie (także dla treści chronionej);
--   5. kształt: jedna wersja funkcji (bez przeciążenia PGRST203), SECURITY
--      DEFINER z pg_temp, EXECUTE dla anon.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(13);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed ─────────────────────────────────────────────────────────────────────
-- Własny najemca z domeną: anon rozstrzyga najemcę z nagłówka x-tenant-host
-- (public_tenant_id()), więc wpisy seeda nie mieszają się do wyników.
INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('c5e00000-0000-0000-0000-0000000000aa', 'headline-tenant', 'Headline Tenant', 'headline.pgtap.test');

INSERT INTO public.pages (id, tenant_id, slug) VALUES
  ('c5e00000-0000-0000-0000-0000000000d0', 'c5e00000-0000-0000-0000-0000000000aa', 'headline-home');

INSERT INTO public.posts (id, slug, status, tenant_id, parent_page_id, title_pl, title_en,
                          excerpt_pl, excerpt_en, content_pl, content_en, published_at) VALUES
  ('c5e00000-0000-0000-0000-0000000000e1', 'hl-public', 'published',
   'c5e00000-0000-0000-0000-0000000000aa', 'c5e00000-0000-0000-0000-0000000000d0',
   'Wpis publiczny', 'Public post', 'Zajawka publiczna', 'Public teaser',
   '<p>Jawny akapit zxqvhlbody publicznego wpisu.</p>',
   '<p>Open paragraph zxqvhlbody of the public post.</p>', now() - interval '1 day'),
  ('c5e00000-0000-0000-0000-0000000000e2', 'hl-paid', 'published',
   'c5e00000-0000-0000-0000-0000000000aa', 'c5e00000-0000-0000-0000-0000000000d0',
   'Wpis płatny', 'Paid post', 'Zajawka płatna zxqvhlteaser', 'Paid teaser zxqvhlteaser',
   '<p>Platnysekret akapit zxqvhlbody tylko dla subskrybentow.</p>',
   '<p>Paidsecret paragraph zxqvhlbody for subscribers only.</p>', now() - interval '2 days'),
  ('c5e00000-0000-0000-0000-0000000000e3', 'hl-members', 'published',
   'c5e00000-0000-0000-0000-0000000000aa', 'c5e00000-0000-0000-0000-0000000000d0',
   'Wpis członkowski', 'Members post', 'Zajawka członkowska', 'Members teaser',
   '<p>Czlonkowskisekret akapit zxqvhlbody tylko dla czlonkow.</p>',
   '<p>Memberssecret paragraph zxqvhlbody for members only.</p>', now() - interval '3 days'),
  ('c5e00000-0000-0000-0000-0000000000e4', 'hl-password', 'published',
   'c5e00000-0000-0000-0000-0000000000aa', 'c5e00000-0000-0000-0000-0000000000d0',
   'Wpis na hasło', 'Password post', 'Zajawka na hasło', 'Password teaser',
   '<p>Haslowysekret akapit zxqvhlbody tylko z haslem.</p>',
   '<p>Passwordsecret paragraph zxqvhlbody with the password only.</p>', now() - interval '4 days');

INSERT INTO public.content_access (tenant_id, entity_type, entity_id, mode, password_hash) VALUES
  ('c5e00000-0000-0000-0000-0000000000aa', 'post', 'c5e00000-0000-0000-0000-0000000000e2', 'paid', NULL),
  ('c5e00000-0000-0000-0000-0000000000aa', 'post', 'c5e00000-0000-0000-0000-0000000000e3', 'members', NULL),
  ('c5e00000-0000-0000-0000-0000000000aa', 'post', 'c5e00000-0000-0000-0000-0000000000e4', 'password',
   extensions.crypt('Tajne-2026', extensions.gen_salt('bf')));

-- ── Kształt funkcji (1-2) ────────────────────────────────────────────────────
SELECT is(
  (SELECT count(*)::int FROM pg_proc
    WHERE proname = 'search_posts' AND pronamespace = 'public'::regnamespace),
  1,
  'search_posts ma jedną wersję (CREATE OR REPLACE bez przeciążenia - PGRST203)'
);
SELECT ok(
  (SELECT p.prosecdef
      AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c
                   WHERE c LIKE 'search_path=%' AND c ~ '\mpg_temp\M')
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
     FROM pg_proc p
    WHERE p.proname = 'search_posts' AND p.pronamespace = 'public'::regnamespace),
  'search_posts: SECURITY DEFINER z pg_temp, EXECUTE dla anon (wyszukiwarka publiczna)'
);

-- ── Anonimowy odwiedzający najemcy publicznego ───────────────────────────────
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '', true);
SELECT set_config('request.headers', '{"x-tenant-host":"headline.pgtap.test"}', true);

-- ── 1. Dopasowanie bez zmian (3) ─────────────────────────────────────────────
SELECT results_eq(
  $$ SELECT slug, access_mode FROM public.search_posts('zxqvhlbody') ORDER BY slug $$,
  $$ VALUES ('hl-members'::text, 'members'::text), ('hl-paid', 'paid'),
            ('hl-password', 'password'), ('hl-public', 'public') $$,
  'wyszukiwarka nadal znajduje wpisy chronione po treści i raportuje ich tryb'
);

-- ── 2. Wpis publiczny: fragment z treści (4-5) ───────────────────────────────
SELECT ok(
  (SELECT headline_pl ~ '\[\[\[zxqvhlbody\]\]\]' AND headline_pl ~ 'Jawny'
     FROM public.search_posts('zxqvhlbody') WHERE slug = 'hl-public'),
  'publiczny: headline_pl cytuje treść z podświetlonym trafieniem'
);
SELECT ok(
  (SELECT headline_en ~ '\[\[\[zxqvhlbody\]\]\]' AND headline_en ~ 'Open'
     FROM public.search_posts('zxqvhlbody') WHERE slug = 'hl-public'),
  'publiczny: headline_en cytuje treść z podświetlonym trafieniem'
);

-- ── 3. Treść chroniona: fragment bez słów treści (6-11) ──────────────────────
SELECT ok(
  (SELECT headline_pl !~* 'zxqvhlbody|sekret|akapit' AND headline_en !~* 'zxqvhlbody|secret|paragraph'
     FROM public.search_posts('zxqvhlbody') WHERE slug = 'hl-paid'),
  'płatny: headline_pl/en nie cytuje treści'
);
SELECT ok(
  (SELECT headline_pl !~* 'zxqvhlbody|sekret|akapit' AND headline_en !~* 'zxqvhlbody|secret|paragraph'
     FROM public.search_posts('zxqvhlbody') WHERE slug = 'hl-members'),
  'członkowski: headline_pl/en nie cytuje treści'
);
SELECT ok(
  (SELECT headline_pl !~* 'zxqvhlbody|sekret|akapit' AND headline_en !~* 'zxqvhlbody|secret|paragraph'
     FROM public.search_posts('zxqvhlbody') WHERE slug = 'hl-password'),
  'na hasło: headline_pl/en nie cytuje treści'
);
-- Strażnik klasy: żaden niepubliczny wynik nie niesie tokenu z treści.
SELECT is_empty(
  $$ SELECT slug FROM public.search_posts('zxqvhlbody')
      WHERE access_mode <> 'public'
        AND (coalesce(headline_pl, '') ~* 'zxqvhlbody' OR coalesce(headline_en, '') ~* 'zxqvhlbody') $$,
  'żaden niepubliczny wynik nie cytuje szukanej frazy z treści'
);
SELECT results_eq(
  $$ SELECT headline_pl ~ 'Zajawka', headline_en ~ 'teaser'
       FROM public.search_posts('zxqvhlbody') WHERE slug = 'hl-password' $$,
  $$ VALUES (true, true) $$,
  'na hasło: fragment powstaje z zajawki (to, co czytelnik i tak widzi na karcie)'
);
SELECT results_eq(
  $$ SELECT headline_pl ~ 'Zajawka', headline_en ~ 'teaser'
       FROM public.search_posts('zxqvhlbody') WHERE slug = 'hl-paid' $$,
  $$ VALUES (true, true) $$,
  'płatny: fragment powstaje z zajawki'
);

-- ── 4. Fragment z zajawki nadal podświetla trafienie (12-13) ─────────────────
SELECT results_eq(
  $$ SELECT slug, headline_pl ~ '\[\[\[zxqvhlteaser\]\]\]', headline_en ~ '\[\[\[zxqvhlteaser\]\]\]'
       FROM public.search_posts('zxqvhlteaser') $$,
  $$ VALUES ('hl-paid'::text, true, true) $$,
  'płatny: trafienie w zajawce jest podświetlone w headline_pl/en'
);
SELECT ok(
  (SELECT headline_pl !~* 'sekret|akapit' AND headline_en !~* 'secret|paragraph'
     FROM public.search_posts('zxqvhlteaser') WHERE slug = 'hl-paid'),
  'płatny: fragment z trafieniem w zajawce nadal bez słów treści'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
