-- ============================================================================
-- pgTAP: pliki w czacie (20261224230200_chat_attachments_batch_and_retention).
--
-- Co przybija:
--   * PACZKA: 1-30 plików i razem 50 MB, rozmiar liczy magazyn, a nie klient;
--     rodzaj wiadomości wynika z plików; w bazie zostają tylko znane pola;
--   * ŚCIEŻKA: wyłącznie własny folder nadawcy w TEJ rozmowie - cudzy plik,
--     inna rozmowa i adres https:// nie przechodzą także przy wiadomości tekstowej;
--   * ODCZYT I WGRYWANIE: plik widzi ten, kto widzi wiadomość;
--   * PRZECHOWYWANIE: termin według ustawienia, po nim zostaje sama nazwa;
--   * KOLEJKA: bajty kasuje zadanie w tle; nic nie ginie po błędzie i nic nie
--     jest ponawiane bez końca; porzucone pliki trafiają do niej po dobie;
--   * LIMITY: 60 plików na minutę i 1 GB na dobę.
--
-- Osoby: 1 nadawca, 2 uczestnik, 3 dopisany później, 4 obcy, 5 administrator,
-- 6 osoba z innego najemcy.
-- ============================================================================
BEGIN;
SELECT plan(80);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain) VALUES
  ('cb000000-0000-0000-0000-0000000000a0', 'Pliki A', 'pliki-a', 'pliki-a.example'),
  ('cb000000-0000-0000-0000-0000000000b0', 'Pliki B', 'pliki-b', 'pliki-b.example');
CREATE FUNCTION pg_temp.u(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('cb000000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'pliki-' || n || '@test.local' FROM generate_series(1, 6) n;
INSERT INTO public.profiles (id, tenant_id, display_name)
SELECT pg_temp.u(n), CASE WHEN n = 6 THEN 'cb000000-0000-0000-0000-0000000000b0'::uuid
                          ELSE 'cb000000-0000-0000-0000-0000000000a0' END, 'Osoba ' || n
  FROM generate_series(1, 6) n;
INSERT INTO public.user_roles (user_id, role, tenant_id)
VALUES (pg_temp.u(5), 'admin', 'cb000000-0000-0000-0000-0000000000a0');

-- Rozmowy: krąg (…c1), drugi krąg nadawcy (…c2).
INSERT INTO public.conversations (id, tenant_id, kind, title, created_by) VALUES
  ('cb000000-0000-0000-0000-0000000000c1', 'cb000000-0000-0000-0000-0000000000a0', 'group', 'Krąg plików', pg_temp.u(1)),
  ('cb000000-0000-0000-0000-0000000000c2', 'cb000000-0000-0000-0000-0000000000a0', 'group', 'Drugi krąg', pg_temp.u(1));
INSERT INTO public.conversation_participants (conversation_id, user_id, tenant_id, role) VALUES
  ('cb000000-0000-0000-0000-0000000000c1', pg_temp.u(1), 'cb000000-0000-0000-0000-0000000000a0', 'owner'),
  ('cb000000-0000-0000-0000-0000000000c1', pg_temp.u(2), 'cb000000-0000-0000-0000-0000000000a0', 'member'),
  ('cb000000-0000-0000-0000-0000000000c2', pg_temp.u(1), 'cb000000-0000-0000-0000-0000000000a0', 'owner');

CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text END, true)
$$;
CREATE FUNCTION pg_temp.path(p_n integer, p_file text, p_conv text DEFAULT 'c1') RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws('/', CASE WHEN p_n = 6 THEN 'cb000000-0000-0000-0000-0000000000b0' ELSE 'cb000000-0000-0000-0000-0000000000a0' END,
                   'cb000000-0000-0000-0000-0000000000' || p_conv, pg_temp.u(p_n), p_file)
$$;
CREATE FUNCTION pg_temp.item(p_path text, p_mime text DEFAULT 'image/webp', p_size text DEFAULT '1000', p_name text DEFAULT 'zdjęcie.webp')
RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('path', p_path, 'name', p_name, 'mime', p_mime, 'size', p_size::bigint)
$$;
CREATE FUNCTION pg_temp.many(p_count integer) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_agg(pg_temp.item(pg_temp.path(1, 'seria-' || i || '.webp'))) FROM generate_series(1, p_count) i
$$;
-- Wysyłka jako klient; zwraca „ok" albo komunikat odmowy. Limit 30 na minutę
-- jest sprawdzany gdzie indziej, więc wysłane wiadomości od razu się starzeją.
CREATE FUNCTION pg_temp.insert_as(p_n integer, p_id uuid, p_kind text, p_items jsonb, p_path text, p_body text, p_conv text)
RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_n);
  INSERT INTO public.messages (id, conversation_id, sender_id, kind, body, attachments, attachment_path, attachment_name)
  VALUES (p_id, ('cb000000-0000-0000-0000-0000000000' || p_conv)::uuid, pg_temp.u(p_n), p_kind, p_body, p_items,
          p_path, CASE WHEN p_path IS NOT NULL THEN 'plik' END);
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM;
END $$;
CREATE FUNCTION pg_temp.age_all() RETURNS void LANGUAGE sql AS $$
  UPDATE public.messages SET created_at = created_at - interval '2 minutes'
   WHERE tenant_id = 'cb000000-0000-0000-0000-0000000000a0' AND created_at > now() - interval '1 minute'
$$;
-- Pliki trafiają do magazynu przed wiadomością. Sprzed dwóch minut, żeby nie
-- zjadały limitu wgrań na minutę.
CREATE FUNCTION pg_temp.put(VARIADIC p_paths text[]) RETURNS void LANGUAGE sql AS $$
  INSERT INTO storage.objects (bucket_id, name, created_at)
  SELECT DISTINCT 'chat-attachments', p, now() - interval '2 minutes' FROM unnest(p_paths) p
   WHERE p <> '' AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'chat-attachments' AND o.name = p)
$$;
CREATE FUNCTION pg_temp.send(p_items jsonb, p_kind text DEFAULT 'image', p_id uuid DEFAULT gen_random_uuid(), p_n integer DEFAULT 1)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.put(VARIADIC ARRAY(SELECT x #>> '{}' FROM jsonb_path_query(p_items, 'lax $[*].path') x));
  v := pg_temp.insert_as(p_n, p_id, p_kind, p_items, NULL, NULL, 'c1');
  PERFORM pg_temp.age_all();
  RETURN v;
END $$;
CREATE FUNCTION pg_temp.sees(p_n integer, p_name text) RETURNS boolean LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_n);
  RETURN EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'chat-attachments' AND name = p_name);
END $$;
CREATE FUNCTION pg_temp.found(p_n integer, p_query text) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_n);
  RETURN (SELECT snippet FROM public.search_messages(p_query) LIMIT 1);
END $$;
CREATE FUNCTION pg_temp.upload(p_n integer, p_name text) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_n);
  INSERT INTO storage.objects (bucket_id, name) VALUES ('chat-attachments', p_name);
  RETURN 'ok';
EXCEPTION WHEN insufficient_privilege THEN RETURN 'odmowa';
END $$;
CREATE FUNCTION pg_temp.modules(p_value jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.site_settings (tenant_id, key, value)
  VALUES ('cb000000-0000-0000-0000-0000000000a0', 'community_modules', p_value)
  ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value
$$;
CREATE FUNCTION pg_temp.queued(p_like text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(split_part(path, '/', 4) || ':' || reason, ' ' ORDER BY path)
    FROM public.chat_attachment_gc_queue
   WHERE path LIKE 'cb000000-0000-0000-0000-0000000000a0/%' AND split_part(path, '/', 4) LIKE p_like
$$;

-- ----------------------------------------------------------------------------
-- 1. Paczka
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.send(jsonb_build_array(
    pg_temp.item(pg_temp.path(1, 'a.webp'), 'image/webp', '1000', 'a.webp')
      || '{"width": 1600, "height": 1200, "url": "https://obce.example", "purged": true}',
    pg_temp.item(pg_temp.path(1, 'b.webp'), 'image/jpeg', '2000', 'b.jpg')),
  'file', 'cb000000-0000-0000-0000-0000000000d1'), 'ok', 'dwa zdjęcia w jednej wiadomości');
SELECT is((SELECT format('%s|%s|%s|%s|%s', kind, attachment_path = pg_temp.path(1, 'a.webp'), attachment_name, attachment_mime, attachment_size)
             FROM public.messages WHERE id = 'cb000000-0000-0000-0000-0000000000d1'),
  'image|t|a.webp|image/webp|1000', 'rodzaj wynika z plików, a dawne kolumny opisują pierwszy z nich');
SELECT is((SELECT attachments -> 0 FROM public.messages WHERE id = 'cb000000-0000-0000-0000-0000000000d1'),
  jsonb_build_object('path', pg_temp.path(1, 'a.webp'), 'name', 'a.webp', 'mime', 'image/webp', 'size', 1000, 'width', 1600, 'height', 1200),
  'zostają tylko znane pola');
SELECT is((SELECT unread_count FROM public.conversation_participants
            WHERE conversation_id = 'cb000000-0000-0000-0000-0000000000c1' AND user_id = pg_temp.u(2)), 1,
  'paczka to jedna nieprzeczytana wiadomość');
SELECT is((SELECT string_agg(body_pl, '|') FROM public.notifications WHERE user_id = pg_temp.u(2) AND kind = 'message'),
  '📷 Zdjęcia: 2', 'i jedno powiadomienie z liczbą zdjęć');
SELECT is((SELECT last_message_preview FROM public.conversations WHERE id = 'cb000000-0000-0000-0000-0000000000c1'), 'a.webp +1',
  'lista rozmów podaje, ile jest plików');
SELECT is(pg_temp.send(jsonb_build_array(
    pg_temp.item(pg_temp.path(1, 'm1.webp')), pg_temp.item(pg_temp.path(1, 'raport.pdf'), 'application/pdf', '500', 'raport kwartalny.pdf')),
  'image', 'cb000000-0000-0000-0000-0000000000d2'), 'ok', 'zdjęcie i dokument razem');
SELECT is((SELECT kind FROM public.messages WHERE id = 'cb000000-0000-0000-0000-0000000000d2'), 'file', 'to paczka plików, nie zdjęć');
SELECT ok((SELECT search_vector @@ public.nes_polish_tsquery('kwartalny') FROM public.messages WHERE id = 'cb000000-0000-0000-0000-0000000000d2'),
  'wyszukiwanie zna nazwę każdego pliku');
SELECT is(pg_temp.found(1, 'kwartalny'), 'zdjęcie.webp · raport [[[kwartalny.pdf]]]', 'i pokazuje tę, w którą trafiło, a nie zawsze pierwszą');
SELECT is(pg_temp.send(pg_temp.many(30)), 'ok', 'trzydzieści plików');
SELECT is(pg_temp.send(pg_temp.many(31)), 'chat: invalid attachments', 'trzydziesty pierwszy już nie');

SELECT is(
  (SELECT string_agg(what, ', ' ORDER BY what) FROM (VALUES
     ('pusta lista', '[]'::jsonb),
     ('obiekt', '{"path": "x"}'),
     ('jsonb null', 'null'),
     ('napis', '["x"]'),
     ('element null', '[null]'),
     ('brak ścieżki', jsonb_build_array(pg_temp.item(NULL))),
     ('bez nazwy', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'x'), p_name => ''))),
     ('nazwa ponad 255', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'x'), p_name => repeat('n', 256)))),
     ('bez typu', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'x'), '')::jsonb - 'mime')),
     ('rozmiar zero', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'x'), p_size => '0'))),
     ('rozmiar ujemny', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'x'), p_size => '-5'))),
     ('rozmiar opisowy', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'x')) || '{"size": "dużo"}')),
     ('szerokość ujemna', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'x')) || '{"width": -1}')),
     ('za długa ścieżka', jsonb_build_array(pg_temp.item(pg_temp.path(1, repeat('p', 500))))),
     ('dwa razy ten sam plik', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'x')), pg_temp.item(pg_temp.path(1, 'x')))),
     ('cudzy folder', jsonb_build_array(pg_temp.item(pg_temp.path(2, 'x')))),
     ('inna rozmowa', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'x', 'c2')))),
     ('inny najemca', jsonb_build_array(pg_temp.item(pg_temp.path(6, 'x')))),
     ('adres zewnętrzny', jsonb_build_array(pg_temp.item('https://obce.example/x.webp'))),
     ('jeden dobry, jeden cudzy', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'x')), pg_temp.item(pg_temp.path(2, 'y'))))
   ) bad(what, items) WHERE pg_temp.send(items) <> 'chat: invalid attachments'),
  NULL, 'każda wadliwa lista jest odrzucona');
SELECT is(pg_temp.send(jsonb_build_array(pg_temp.item(pg_temp.path(1, 'g.webm'), 'audio/webm')), 'audio'), 'chat: invalid attachments',
  'nagranie głosowe nie jest paczką');

-- 50 MB = 52 428 800 bajtów.
SELECT is(pg_temp.send(jsonb_build_array(pg_temp.item(pg_temp.path(1, 'p1'), p_size => '26214400'), pg_temp.item(pg_temp.path(1, 'p2'), p_size => '26214400'))),
  'ok', 'dokładnie 50 MB');
SELECT is(pg_temp.send(jsonb_build_array(pg_temp.item(pg_temp.path(1, 'p3'), p_size => '26214400'), pg_temp.item(pg_temp.path(1, 'p4'), p_size => '26214401'))),
  'chat: attachments too large', 'bajt więcej już nie');
INSERT INTO storage.objects (bucket_id, name, metadata) VALUES
  ('chat-attachments', pg_temp.path(1, 'kłamca-1'), '{"size": 52428800}'),
  ('chat-attachments', pg_temp.path(1, 'kłamca-2'), '{"size": 700}'),
  ('chat-attachments', pg_temp.path(1, 'kłamca-3'), '{"size": "nie wiadomo"}');
SELECT is(pg_temp.send(jsonb_build_array(pg_temp.item(pg_temp.path(1, 'kłamca-1'), p_size => '1'), pg_temp.item(pg_temp.path(1, 'kłamca-2'), p_size => '1'))),
  'chat: attachments too large', 'liczy się rozmiar z magazynu, a nie podany');
SELECT is(pg_temp.send(jsonb_build_array(pg_temp.item(pg_temp.path(1, 'kłamca-2'), p_size => '1'), pg_temp.item(pg_temp.path(1, 'kłamca-3'), p_size => '9'))
  , p_id => 'cb000000-0000-0000-0000-0000000000d3'), 'ok', 'mniejszy zaniżony rozmiar przechodzi');
SELECT is((SELECT (attachments -> 0 ->> 'size') || '/' || (attachments -> 1 ->> 'size') || '/' || attachment_size
             FROM public.messages WHERE id = 'cb000000-0000-0000-0000-0000000000d3'), '700/9/700', 'ale zapisuje się prawdziwy');

-- Pojedynczy plik (nagranie głosowe i starsze okna aplikacji) i tekst.
SELECT pg_temp.put(pg_temp.path(1, 'moje.webm'), pg_temp.path(1, 'jest.webp'), pg_temp.path(1, 'do-usunięcia.webm'));
SELECT is(concat_ws(' / ',
    pg_temp.insert_as(1, gen_random_uuid(), 'audio', NULL, pg_temp.path(2, 'cudze.webm'), NULL, 'c1'),
    pg_temp.insert_as(1, gen_random_uuid(), 'image', NULL, 'https://obce.example/x.png', NULL, 'c1'),
    pg_temp.insert_as(1, gen_random_uuid(), 'audio', NULL, pg_temp.path(1, 'moje.webm'), NULL, 'c1')),
  'chat: invalid attachments / chat: invalid attachments / ok', 'pojedynczy plik też tylko z własnego folderu');
-- Ponowienie wysyłki po dobie: porzucony plik zniknął albo czeka na usunięcie.
SELECT is(pg_temp.insert_as(1, gen_random_uuid(), 'audio', NULL, pg_temp.path(1, 'nie-ma.webm'), NULL, 'c1'),
  'chat: invalid attachments', 'nagranie bez pliku w magazynie nie przechodzi');
SELECT is(pg_temp.insert_as(1, gen_random_uuid(), 'image',
    jsonb_build_array(pg_temp.item(pg_temp.path(1, 'jest.webp')), pg_temp.item(pg_temp.path(1, 'nie-ma.webp'))), NULL, NULL, 'c1'),
  'chat: invalid attachments', 'paczka z jednym brakującym plikiem też nie');
INSERT INTO public.chat_attachment_gc_queue (path, reason) VALUES (pg_temp.path(1, 'do-usunięcia.webm'), 'orphan');
SELECT is(pg_temp.insert_as(1, gen_random_uuid(), 'audio', NULL, pg_temp.path(1, 'do-usunięcia.webm'), NULL, 'c1'),
  'chat: invalid attachments', 'plik czekający na usunięcie nie wraca do rozmowy');
DELETE FROM public.chat_attachment_gc_queue WHERE path = pg_temp.path(1, 'do-usunięcia.webm');
-- Supabase blokuje usuwanie wprost ze storage; porządki testu włączają je jawnie.
SELECT set_config('storage.allow_delete_query', 'true', true);
DELETE FROM storage.objects WHERE name IN (pg_temp.path(1, 'do-usunięcia.webm'), pg_temp.path(1, 'jest.webp'));
SELECT is(pg_temp.insert_as(2, 'cb000000-0000-0000-0000-0000000000d4', 'text', pg_temp.many(1), pg_temp.path(1, 'a.webp'), 'tekst', 'c1'), 'ok',
  'tekst z dopisanym cudzym plikiem przechodzi jako sam tekst');
SELECT is((SELECT concat_ws('|', kind, body, attachment_path, attachment_name, attachments::text, attachment_expires_at::text)
             FROM public.messages WHERE id = 'cb000000-0000-0000-0000-0000000000d4'), 'text|tekst',
  'i nie zostaje w nim ślad pliku');
SELECT pg_temp.age_all();

-- ----------------------------------------------------------------------------
-- 2. Wgrywanie
-- ----------------------------------------------------------------------------
SELECT is(concat_ws(' ',
    pg_temp.upload(1, pg_temp.path(1, 'nowy.webp')), pg_temp.upload(2, pg_temp.path(2, 'nowy.webp')),
    pg_temp.upload(1, pg_temp.path(2, 'podrzucony.webp')), pg_temp.upload(4, pg_temp.path(4, 'obcy.webp')),
    pg_temp.upload(5, pg_temp.path(5, 'admin.webp')), pg_temp.upload(6, pg_temp.path(6, 'najemca.webp')),
    pg_temp.upload(6, replace(pg_temp.path(6, 'x.webp'), '0000000000b0', '0000000000a0'))),
  'ok ok odmowa odmowa odmowa odmowa odmowa', 'wgrywa tylko uczestnik i tylko do swojego folderu');
SELECT is(concat_ws(' ',
    pg_temp.upload(1, pg_temp.path(1, 'pod/folder.webp')), pg_temp.upload(1, pg_temp.path(1, '')),
    pg_temp.upload(1, 'luźny.webp'), pg_temp.upload(1, 'cb000000-0000-0000-0000-0000000000a0/nie-uuid/' || pg_temp.u(1) || '/x.webp')),
  'odmowa odmowa odmowa odmowa', 'nietypowa ścieżka nie wywraca zapytania, tylko odmawia');
SELECT pg_temp.modules('{"chat_enabled": false}');
SELECT is(pg_temp.upload(1, pg_temp.path(1, 'wyłączony.webp')), 'odmowa', 'wyłączony moduł nie przyjmuje plików');
SELECT pg_temp.modules('{}');
INSERT INTO storage.objects (bucket_id, name)
SELECT 'chat-attachments', pg_temp.path(2, 'fala-' || i) FROM generate_series(1, 58) i;
SELECT is(pg_temp.upload(2, pg_temp.path(2, 'sześćdziesiąty')) || ' ' || pg_temp.upload(2, pg_temp.path(2, 'nadmiar')), 'ok odmowa',
  'sześćdziesiąt plików na minutę w jednej rozmowie pilnuje sama polityka magazynu');
SET LOCAL ROLE anon;
SELECT pg_temp.act_as(NULL);
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name) VALUES ('chat-attachments', 'cb000000-0000-0000-0000-0000000000a0/cb000000-0000-0000-0000-0000000000c1/x/y')$$,
  '42501', NULL, 'gość niczego nie wgra');
SELECT throws_ok($$SELECT public.chat_can_read_attachment('x')$$, '42501', NULL, 'ani nie zapyta o prawo do pliku');
RESET ROLE;
CREATE FUNCTION pg_temp.tamper(p_n integer, p_name text) RETURNS integer LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE a integer; b integer;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  DELETE FROM storage.objects WHERE name = p_name; GET DIAGNOSTICS a = ROW_COUNT;
  UPDATE storage.objects SET metadata = '{"size": 1}' WHERE name = p_name; GET DIAGNOSTICS b = ROW_COUNT;
  RETURN a + b;
END $$;
SELECT is(pg_temp.tamper(1, pg_temp.path(1, 'nowy.webp')) + pg_temp.tamper(2, pg_temp.path(1, 'nowy.webp')) + pg_temp.tamper(5, pg_temp.path(1, 'nowy.webp')), 0,
  'wgranego pliku nie da się podmienić ani usunąć: nadawca, odbiorca, administrator');

-- ----------------------------------------------------------------------------
-- 3. Odczyt
-- ----------------------------------------------------------------------------
SELECT pg_temp.put(VARIADIC ARRAY(SELECT pg_temp.path(1, f) FROM unnest(ARRAY['a.webp', 'b.webp', 'n1.webp', 'n2.webp', 'ttl.webp']) f));
CREATE FUNCTION pg_temp.who(p_name text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(n::text, ',' ORDER BY n) FROM generate_series(1, 6) n WHERE pg_temp.sees(n, p_name)
$$;
SELECT is(pg_temp.who(pg_temp.path(1, 'nowy.webp')), '1', 'wgrany i niewysłany plik widzi tylko nadawca');
SELECT is(pg_temp.who(pg_temp.path(1, 'b.webp')), '1,2', 'wysłany widzą uczestnicy: także drugi plik paczki, także bez obcych i administratora');
-- Osoba 3 dołącza po wysłaniu.
INSERT INTO public.conversation_participants (conversation_id, user_id, tenant_id, cleared_before)
VALUES ('cb000000-0000-0000-0000-0000000000c1', pg_temp.u(3), 'cb000000-0000-0000-0000-0000000000a0', now() - interval '1 second');
SELECT is(pg_temp.who(pg_temp.path(1, 'b.webp')), '1,2', 'nowa osoba nie dostaje plików sprzed dołączenia');
SELECT is(pg_temp.insert_as(3, gen_random_uuid(), 'text', NULL, pg_temp.path(1, 'b.webp'), 'pokaż mi ten plik', 'c1'), 'ok', 'próba obejścia: tekst ze ścieżką starego pliku');
SELECT is(pg_temp.who(pg_temp.path(1, 'b.webp')), '1,2', 'nie otwiera go');
SELECT is(pg_temp.insert_as(1, 'cb000000-0000-0000-0000-0000000000d5', 'image',
    jsonb_build_array(pg_temp.item(pg_temp.path(1, 'n1.webp')), pg_temp.item(pg_temp.path(1, 'n2.webp'))), NULL, NULL, 'c1'), 'ok', 'nowa paczka');
SELECT is(pg_temp.who(pg_temp.path(1, 'n2.webp')), '1,2,3', 'nowe pliki widzi już cały krąg');
UPDATE public.conversation_participants SET cleared_before = now() + interval '1 second'
 WHERE conversation_id = 'cb000000-0000-0000-0000-0000000000c1' AND user_id = pg_temp.u(2);
SELECT is(pg_temp.who(pg_temp.path(1, 'n2.webp')), '1,3', 'kto wyczyścił historię, nie widzi też plików');
UPDATE public.conversation_participants SET cleared_before = NULL WHERE conversation_id = 'cb000000-0000-0000-0000-0000000000c1';
DELETE FROM public.conversation_participants WHERE conversation_id = 'cb000000-0000-0000-0000-0000000000c1' AND user_id = pg_temp.u(3);
SELECT is(pg_temp.who(pg_temp.path(1, 'n2.webp')), '1,2', 'kto wyszedł z kręgu, traci pliki');

-- Znikająca wiadomość.
SELECT is(pg_temp.insert_as(1, 'cb000000-0000-0000-0000-0000000000d6', 'image', jsonb_build_array(pg_temp.item(pg_temp.path(1, 'ttl.webp'))), NULL, NULL, 'c1'), 'ok', 'plik w znikającej wiadomości');
UPDATE public.messages SET expires_at = now() - interval '1 second' WHERE id = 'cb000000-0000-0000-0000-0000000000d6';
SELECT is(pg_temp.who(pg_temp.path(1, 'ttl.webp')), '1', 'po czasie znikania odbiorca nie otworzy pliku, choć sprzątanie jeszcze nie ruszyło');

-- Cofnięcie wysłania.
CREATE FUNCTION pg_temp.unsend(p_n integer, p_id uuid) RETURNS integer LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE v integer;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  UPDATE public.messages SET deleted_at = now() WHERE id = p_id;
  GET DIAGNOSTICS v = ROW_COUNT;
  RETURN v;
END $$;
SELECT is(pg_temp.unsend(2, 'cb000000-0000-0000-0000-0000000000d5'), 0, 'cudzej paczki nie da się cofnąć');
SELECT is(pg_temp.unsend(1, 'cb000000-0000-0000-0000-0000000000d5'), 1, 'nadawca cofa wysłanie');
SELECT is(pg_temp.who(pg_temp.path(1, 'n1.webp')), '1', 'odbiorca traci plik od razu');
SELECT is(pg_temp.queued('n_.webp'), 'n1.webp:removed n2.webp:removed', 'wszystkie pliki paczki idą do skasowania');
SELECT is((SELECT concat_ws('|', attachments::text, attachment_path, attachment_name, attachment_mime, attachment_size) FROM public.messages
            WHERE id = 'cb000000-0000-0000-0000-0000000000d5'), '', 'w bazie nie zostaje nawet nazwa');

-- ----------------------------------------------------------------------------
-- 4. Termin przechowywania
-- ----------------------------------------------------------------------------
CREATE FUNCTION pg_temp.term(p_setting jsonb) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v uuid := gen_random_uuid(); r text;
BEGIN
  PERFORM pg_temp.modules(p_setting);
  r := pg_temp.send(jsonb_build_array(pg_temp.item(pg_temp.path(1, v || '.webp'))), 'image', v);
  RETURN (SELECT COALESCE(extract(day FROM attachment_expires_at - now())::text, 'bez terminu') FROM public.messages WHERE id = v);
END $$;
SELECT is(
  concat_ws(', ', pg_temp.term('{}'), pg_temp.term('{"attachment_retention_days": 30}'), pg_temp.term('{"attachment_retention_days": "90"}'),
    pg_temp.term('{"attachment_retention_days": 180}'), pg_temp.term('{"attachment_retention_days": 365}'),
    pg_temp.term('{"attachment_retention_days": 0}'), pg_temp.term('{"attachment_retention_days": 7}'),
    pg_temp.term('{"attachment_retention_days": null}'), pg_temp.term('{"attachment_retention_days": {"x": 1}}')),
  '90, 30, 90, 180, 365, bez terminu, 90, 90, 90', 'termin według ustawienia; wartość spoza listy to 90 dni');
SELECT pg_temp.modules('{}');
SELECT is((SELECT count(*)::integer FROM public.messages WHERE tenant_id = 'cb000000-0000-0000-0000-0000000000a0' AND kind = 'text' AND attachment_expires_at IS NOT NULL), 0,
  'tekst nie ma terminu plików');

SELECT pg_temp.unsend(1, id) FROM public.messages WHERE id = 'cb000000-0000-0000-0000-0000000000d3';
UPDATE public.messages SET attachment_expires_at = now() - interval '1 minute' + make_interval(secs => CASE WHEN id = 'cb000000-0000-0000-0000-0000000000d2' THEN 1 ELSE 0 END)
 WHERE id IN ('cb000000-0000-0000-0000-0000000000d1', 'cb000000-0000-0000-0000-0000000000d2');
SELECT is(public.chat_expire_attachments(0), 1, 'limit poniżej jednego oznacza jeden, najstarszy');
SELECT is((SELECT string_agg(right(id::text, 2), ',') FROM public.messages WHERE attachment_purged_at IS NOT NULL AND tenant_id = 'cb000000-0000-0000-0000-0000000000a0'), 'd1',
  'pierwszy schodzi plik o najstarszym terminie');
SELECT ok(public.chat_expire_attachments(NULL) >= 1, 'brak limitu bierze domyślną porcję');
SELECT is((SELECT concat_ws('|', kind, COALESCE(attachment_path, '-'), attachment_name, attachments::text) FROM public.messages WHERE id = 'cb000000-0000-0000-0000-0000000000d2'),
  'file|-|zdjęcie.webp|[{"mime": "image/webp", "name": "zdjęcie.webp", "size": 1000}, {"mime": "application/pdf", "name": "raport kwartalny.pdf", "size": 500}]',
  'po terminie zostaje nazwa i rozmiar, bez ścieżki');
SELECT is(pg_temp.queued('a.webp') || ' ' || pg_temp.queued('raport.pdf'), 'a.webp:expired raport.pdf:expired', 'bajty czekają na skasowanie');
SELECT is(pg_temp.who(pg_temp.path(1, 'b.webp')), '1', 'odbiorca już nie otworzy pliku');
SELECT is(public.chat_expire_attachments(500), 0, 'drugi przebieg nie ma nic do zrobienia');
SELECT is(pg_temp.unsend(1, 'cb000000-0000-0000-0000-0000000000d1'), 1, 'wiadomość po terminie nadal można cofnąć');
SELECT is((SELECT count(*)::integer FROM public.messages WHERE id = 'cb000000-0000-0000-0000-0000000000d1' AND attachments IS NULL AND attachment_name IS NULL), 1,
  'wtedy znika także nazwa');
CREATE FUNCTION pg_temp.client(p_sql text) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(1);
  EXECUTE p_sql;
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
SELECT is(pg_temp.client($$UPDATE public.messages SET attachment_name = 'inna' WHERE id = 'cb000000-0000-0000-0000-0000000000d2'$$), 'P0001 chat: attachments immutable',
  'nazwy wysłanego pliku nie da się zmienić');
SELECT matches(pg_temp.client(q), '^42501', 'klient nie rusza terminu ani listy: ' || q) FROM (VALUES
  ($$UPDATE public.messages SET attachment_purged_at = now() WHERE sender_id = auth.uid()$$),
  ($$UPDATE public.messages SET attachment_expires_at = NULL WHERE sender_id = auth.uid()$$),
  ($$UPDATE public.messages SET attachments = '[{"path": "x"}]' WHERE sender_id = auth.uid()$$),
  ($$SELECT public.chat_expire_attachments(1)$$),
  ($$SELECT public.chat_attachment_gc_claim(1)$$),
  ($$SELECT public.chat_attachment_gc_settle('{}', NULL)$$),
  ($$SELECT public.chat_attachment_gc_scan(1)$$),
  ($$SELECT * FROM public.chat_attachment_gc_queue$$)) t(q);

-- ----------------------------------------------------------------------------
-- 5. Kolejka i porzucone pliki
-- ----------------------------------------------------------------------------
DELETE FROM public.chat_attachment_gc_queue;
INSERT INTO public.chat_attachment_gc_queue (path, reason, enqueued_at) VALUES
  ('k/1', 'removed', now() - interval '3 hours'), ('k/2', 'expired', now() - interval '2 hours'), ('k/3', 'orphan', now() - interval '1 hour');
SELECT is((SELECT string_agg(p, ',' ORDER BY p) FROM public.chat_attachment_gc_claim(2) p), 'k/1,k/2', 'zadanie bierze najstarsze');
SELECT is((SELECT string_agg(p, ',') FROM public.chat_attachment_gc_claim(NULL) p), 'k/3', 'równoległe zadanie nie dostaje tych samych');
SELECT is(public.chat_attachment_gc_settle(ARRAY['k/1'], NULL) || '/' || public.chat_attachment_gc_settle(ARRAY['k/2', 'k/brak'], repeat('b', 900)), '1/1', 'rozliczenie: skasowany i nieudany');
SELECT is((SELECT string_agg(path || ':' || attempts || ':' || COALESCE(length(last_error), 0), ' ' ORDER BY path) FROM public.chat_attachment_gc_queue), 'k/2:1:500 k/3:1:0',
  'udany znika, nieudany zostaje z opisem błędu');
UPDATE public.chat_attachment_gc_queue SET claimed_at = now() - interval '11 minutes', attempts = CASE path WHEN 'k/3' THEN 8 ELSE attempts END;
SELECT is((SELECT string_agg(p, ',') FROM public.chat_attachment_gc_claim(10) p), 'k/2', 'po dziesięciu minutach ponowienie, po ośmiu próbach już nie');

DELETE FROM public.chat_attachment_gc_queue;
UPDATE storage.objects SET created_at = now() - interval '25 hours'
 WHERE bucket_id = 'chat-attachments' AND name IN (pg_temp.path(1, 'nowy.webp'), pg_temp.path(1, 'ttl.webp'));
UPDATE storage.objects SET created_at = now() - interval '2 days'
 WHERE name IN (pg_temp.path(1, 'moje.webm'), pg_temp.path(1, 'seria-29.webp'));
INSERT INTO storage.objects (bucket_id, name, created_at) VALUES
  ('chat-attachments', pg_temp.path(2, 'świeży.webp'), now() - interval '23 hours');
SELECT public.chat_attachment_gc_scan(1000);
SELECT is(pg_temp.queued('%'), 'nowy.webp:orphan', 'po dobie do skasowania idzie tylko plik, którego nie ma żadna wiadomość');
SELECT public.chat_attachment_gc_scan(1000);
SELECT is(pg_temp.queued('%'), 'nowy.webp:orphan', 'ponowny przegląd nie dubluje pozycji');

-- Skasowany krąg zabiera pliki.
DELETE FROM public.chat_attachment_gc_queue;
DELETE FROM public.conversations WHERE id = 'cb000000-0000-0000-0000-0000000000c1';
SELECT ok(pg_temp.queued('moje.webm') = 'moje.webm:removed' AND pg_temp.queued('seria-__.webp') LIKE '%seria-30.webp:removed%', 'usunięcie rozmowy kolejkuje jej pliki');

-- ----------------------------------------------------------------------------
-- 6. Limity wysyłki
-- ----------------------------------------------------------------------------
CREATE FUNCTION pg_temp.reserve(p_files integer, p_bytes bigint) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(2);
  PERFORM public.chat_reserve_upload(p_files, p_bytes);
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN replace(SQLERRM, 'chat: ', '');
END $$;
SELECT is(concat_ws(', ', pg_temp.reserve(0, 1), pg_temp.reserve(31, 1), pg_temp.reserve(-1, 1), pg_temp.reserve(NULL, 1),
    pg_temp.reserve(1, 0), pg_temp.reserve(1, 52428801), pg_temp.reserve(1, NULL)),
  'invalid attachments, invalid attachments, invalid attachments, invalid attachments, attachments too large, attachments too large, attachments too large',
  'rezerwacja odrzuca złe liczby');
SELECT is(concat_ws(', ', pg_temp.reserve(30, 10), pg_temp.reserve(30, 10), pg_temp.reserve(1, 10)), 'ok, ok, upload rate limited', 'sześćdziesiąt plików na minutę');
DELETE FROM public.rate_limits WHERE subject_id = pg_temp.u(2)::text;
INSERT INTO public.rate_limits (scope, subject_id, window_start, count)
VALUES ('chat_upload_kb', pg_temp.u(2)::text, date_trunc('day', now()), 1048576 - 51200);
SELECT is(pg_temp.reserve(1, 52428800) || ', ' || pg_temp.reserve(1, 1), 'ok, daily upload limit', 'jeden gigabajt na dobę');
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.chat_reserve_upload(1, 1)$$, '42501', NULL, 'gość nie rezerwuje wysyłki');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
