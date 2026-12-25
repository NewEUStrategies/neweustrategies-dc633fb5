-- pgTAP: wyszukiwarka indeksuje tekst, który czytelnik widzi
-- (migracja 20261223233000_search_index_visible_text.sql, audyt widgetów D-10).
--
-- Defekt. Indeks wpisów i stron zbierał każdy napis z dokumentu bloków i buildera: fraza
-- z ukrytego bloku i słowo „video" (nazwa typu bloku) znajdowały wpisy, w których czytelnik
-- tych słów nie zobaczy.
--
--   1. blok ukryty (także kontener z zawartością) i element ukryty na wszystkich urządzeniach
--      nie wchodzą do indeksu; ukryty tylko na telefonie albo tylko dla zalogowanych - wchodzi;
--   2. nazwy typów, wartości ustawień, adresy, kolory i identyfikatory nie wchodzą;
--   3. tekst widoczny wchodzi niezależnie od głębokości: listy, nazwy kolumn, „/mies.",
--      treść w HTML i oba języki;
--   4. publiczna wyszukiwarka: słowo z ukrytego bloku nic nie znajduje, z widocznego znajduje;
--   5. przeliczenie indeksu (treść migracji) nie zmienia daty aktualizacji wpisu;
--   6. wpis przełączony na inny edytor jest w indeksie z treścią tego edytora, a dawna treść
--      wraca dopiero, gdy nowy dokument jest pusty.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(18);

-- ── 1. Ukryte elementy ───────────────────────────────────────────────────────
SELECT is(
  public.nes_jsonb_text('{"pl":{"blocks":[
    {"id":"a","type":"paragraph","data":{"html":"widoczny"}},
    {"id":"b","type":"paragraph","data":{"html":"ukryty"},"style":{"hidden":true}},
    {"id":"c","type":"group","style":{"hidden":true},"data":{"blocks":[
      {"id":"d","type":"paragraph","data":{"html":"wewnątrz ukrytego"}}]}},
    {"id":"e","type":"paragraph","data":{"html":"jawny"},"style":{"hidden":false}}
  ]}}'),
  'widoczny jawny',
  'ukryty blok i cała zawartość ukrytego kontenera zostają poza indeksem'
);

SELECT is(
  public.nes_jsonb_text('{"sections":[{"kind":"section","children":[
    {"kind":"widget","type":"text","content":{"html_pl":"nigdzie"},
     "advanced":{"hideOn":{"desktop":true,"tablet":true,"mobile":true}}},
    {"kind":"widget","type":"text","content":{"html_pl":"komputer"},
     "advanced":{"hideOn":{"mobile":true}}},
    {"kind":"widget","type":"text","content":{"html_pl":"zalogowani"},
     "advanced":{"access":{"auth":"user"}}}
  ]}]}'),
  'komputer zalogowani',
  'znika tylko element ukryty na każdym urządzeniu; dostęp dla wybranych nie usuwa z indeksu'
);

-- ── 2. Ustawienia ────────────────────────────────────────────────────────────
SELECT is(
  public.nes_jsonb_text('{"id":"w1","kind":"widget","type":"video","content":{
    "variant":"outline","align":"center","titleColor":"#fa9346","imagePosition":"left",
    "showLabel":"hide","orderBy":"popular","networks":["facebook"],"title_pl":"Tytuł"}}'),
  'Tytuł',
  'nazwa typu i wartości ustawień nie są tekstem'
);

SELECT is(
  public.nes_jsonb_text('{"items":["https://przyklad.pl/a?b=c","//cdn.pl/x","mailto:a@b.pl",
    "/media/plik.jpg","#FFAA00","0b7f2a3c-1111-4222-8333-444455556666","Zdanie z adresem https://przyklad.pl"]}'),
  'Zdanie z adresem https://przyklad.pl',
  'napis, który w całości jest adresem, kolorem albo identyfikatorem, odpada; zdanie z adresem zostaje'
);

SELECT is(
  public.nes_jsonb_text('{"type":"text","style":{"fontFamily":"Georgia"},
    "advanced":{"cssClass":"klasa"},"content":{"html_pl":"Tekst"}}'),
  'Tekst',
  'gałęzie wyglądu i ustawień zaawansowanych są pomijane w całości'
);

-- ── 3. Tekst widoczny ────────────────────────────────────────────────────────
SELECT is(
  public.nes_jsonb_text('{"content":{"columns":["Plan A","Plan B"]}}'),
  'Plan A Plan B',
  'nazwy kolumn tabeli porównawczej są tekstem'
);

SELECT is(
  public.nes_jsonb_text('{"plans":[{"period_pl":"/mies.","features":[{"label_pl":"Raport"}]}]}'),
  '/mies. Raport',
  'krótki napis od ukośnika i tekst w głębi list zostają'
);

SELECT is(
  public.nes_jsonb_text('{"title_pl":"Polski"}') || ' ' || public.nes_jsonb_text('{"title_en":"English"}'),
  'Polski English',
  'oba języki zostają w indeksie'
);

SELECT is(public.nes_jsonb_text(NULL), '', 'brak dokumentu daje pusty tekst');

SELECT is(
  (SELECT provolatile::text || proparallel::text FROM pg_proc
    WHERE oid = 'public.nes_jsonb_text(jsonb)'::regprocedure),
  'is',
  'funkcja nadal niezmienna i bezpieczna dla planów równoległych'
);

-- ── 4. Publiczna wyszukiwarka ────────────────────────────────────────────────
INSERT INTO public.tenants (id, slug, name, domain) VALUES
  ('d1000000-0000-0000-0000-0000000000aa', 'widoczny-tekst', 'Widoczny tekst', 'widoczny.pgtap.test');
INSERT INTO public.pages (id, tenant_id, slug) VALUES
  ('d1000000-0000-0000-0000-0000000000d0', 'd1000000-0000-0000-0000-0000000000aa', 'widoczny-home');
INSERT INTO public.posts (id, slug, status, tenant_id, parent_page_id, title_pl, title_en,
                          editor, blocks_data, published_at, updated_at) VALUES
  ('d1000000-0000-0000-0000-0000000000e1', 'wt-wpis', 'published',
   'd1000000-0000-0000-0000-0000000000aa', 'd1000000-0000-0000-0000-0000000000d0',
   'Wpis z blokami', 'Block post', 'blocks',
   '{"pl":{"blocks":[
      {"id":"a","type":"paragraph","data":{"html":"<p>Jawne zxqwidoczne</p>"}},
      {"id":"b","type":"paragraph","data":{"html":"Tajne zxqukryte"},"style":{"hidden":true}}]}}',
   now() - interval '1 day', now() - interval '1 day');

SELECT set_config('request.headers', '{"x-tenant-host":"widoczny.pgtap.test"}', true);
SET LOCAL ROLE anon;
SELECT is(
  (SELECT count(*)::int FROM public.search_posts(_q => 'zxqwidoczne')), 1,
  'słowo z widocznego bloku znajduje wpis'
);
SELECT is(
  (SELECT count(*)::int FROM public.search_posts(_q => 'zxqukryte')), 0,
  'słowo z ukrytego bloku nie znajduje wpisu'
);
RESET ROLE;

-- ── 5. Stempel aktualizacji ──────────────────────────────────────────────────
-- Migracja wyłącza stempel tylko na czas przeliczenia: po niej ma znów działać.
SELECT is(
  (SELECT count(*)::int FROM pg_trigger t JOIN pg_proc f ON f.oid = t.tgfoid
    WHERE t.tgrelid IN ('public.posts'::regclass, 'public.pages'::regclass)
      AND f.proname = 'set_updated_at' AND t.tgenabled = 'O'),
  2,
  'stemple daty aktualizacji wpisów i stron są włączone'
);
UPDATE public.posts SET title_pl = 'Nowy tytuł' WHERE id = 'd1000000-0000-0000-0000-0000000000e1';
SELECT ok(
  (SELECT updated_at > now() - interval '1 minute' FROM public.posts
    WHERE id = 'd1000000-0000-0000-0000-0000000000e1'),
  'zwykły zapis nadal ustawia datę aktualizacji'
);

-- ── 6. Zmiana edytora ────────────────────────────────────────────────────────
CREATE FUNCTION pg_temp.indexed(_word text) RETURNS boolean LANGUAGE sql AS $$
  SELECT search_vector @@ to_tsquery('simple', _word) FROM public.posts
   WHERE id = 'd1000000-0000-0000-0000-0000000000e1'
$$;
UPDATE public.posts SET content_pl = '<p>Dawne zxqhtml</p>', builder_data =
  '{"sections":[{"kind":"section","children":[{"type":"text","content":{"html_pl":"zxqkreator"}}]}]}'
 WHERE id = 'd1000000-0000-0000-0000-0000000000e1';
SELECT is(
  ARRAY[pg_temp.indexed('zxqwidoczne'), pg_temp.indexed('zxqkreator'), pg_temp.indexed('zxqhtml')],
  ARRAY[true, false, false],
  'CMS Gutenberg: w indeksie są bloki, bez treści z dwóch pozostałych edytorów'
);
UPDATE public.posts SET editor = 'builder' WHERE id = 'd1000000-0000-0000-0000-0000000000e1';
SELECT is(
  ARRAY[pg_temp.indexed('zxqwidoczne'), pg_temp.indexed('zxqkreator'), pg_temp.indexed('zxqhtml')],
  ARRAY[false, true, false],
  'samo przełączenie na CMS Elementor przelicza indeks'
);
UPDATE public.posts SET builder_data = '{"sections":[]}' WHERE id = 'd1000000-0000-0000-0000-0000000000e1';
SELECT ok(pg_temp.indexed('zxqhtml'), 'pusty dokument: strona rysuje dawną treść, więc wraca do indeksu');
UPDATE public.pages SET editor = 'builder', content_pl = 'zxqstronahtml', builder_data =
  '{"sections":[{"kind":"section","children":[{"type":"text","content":{"html_pl":"zxqstrona"}}]}]}'
 WHERE id = 'd1000000-0000-0000-0000-0000000000d0';
SELECT ok(
  (SELECT search_vector @@ to_tsquery('simple', 'zxqstrona & !zxqstronahtml') FROM public.pages
    WHERE id = 'd1000000-0000-0000-0000-0000000000d0'),
  'strona z CMS Elementor: bez treści z edytora tekstu'
);

SELECT * FROM finish();
ROLLBACK;
