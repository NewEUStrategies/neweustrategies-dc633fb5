-- pgTAP: wyróżniony wpis mega panelu zapisuje się tylko z tenanta zapisującego.
--
-- Weryfikuje migrację 20261210120000_save_menu_items_featured_post_tenant.sql.
--
-- PO CO TO STOI. `save_menu_items` przyjmowało `mega_config.featured_post_id`
-- dowolnego wpisu, także innego tenanta albo nieistniejącego. Front i tak go
-- nie pokazywał (RLS wpisów), ale konfiguracja wskazywała wpis, którego serwis
-- nigdy nie wyświetli, a redaktor nie dostawał sygnału.
--
-- CZEGO TEN TEST PILNUJE. Odmowy dla wpisu obcego, nieistniejącego i dla
-- identyfikatora spoza kształtu UUID (bez wywrócenia rzutowania), tego, że
-- odmowa wycofuje CAŁY zapis (menu zostaje jak przed nim), oraz tego, że stan
-- publikacji NIE jest warunkiem - wpis wycofany do szkicu nie blokuje zapisu
-- menu. Na koniec: opcjonalne pola karty (`featured_hidden`, nadpisania)
-- przechodzą do jsonb bez zmian.
--
-- Konwencje jak w `menu_items_save_atomic_test.sql`: wyzwalacze użytkownika
-- wyłączone (`handle_new_user()` zakłada profil sam), klucz menu inny niż
-- `main`.

BEGIN;
SELECT plan(12);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, slug, name) VALUES
  ('a2000000-0000-4000-8000-0000000000a1', 'featured-tenant-g', 'Featured Tenant G'),
  ('a2000000-0000-4000-8000-0000000000b1', 'featured-tenant-h', 'Featured Tenant H');

INSERT INTO auth.users (id, email) VALUES
  ('a2000000-1111-4000-8000-0000000000a1', 'admin@featured-g.test');

INSERT INTO public.profiles (id, tenant_id, email) VALUES
  ('a2000000-1111-4000-8000-0000000000a1', 'a2000000-0000-4000-8000-0000000000a1', 'admin@featured-g.test');

INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('a2000000-1111-4000-8000-0000000000a1', 'admin', 'a2000000-0000-4000-8000-0000000000a1');

-- posts.parent_page_id jest NOT NULL -> strona-rodzic w każdym tenancie.
INSERT INTO public.pages (id, tenant_id, slug) VALUES
  ('a2000000-4444-4000-8000-0000000000a1', 'a2000000-0000-4000-8000-0000000000a1', 'featured-g-home'),
  ('a2000000-4444-4000-8000-0000000000b1', 'a2000000-0000-4000-8000-0000000000b1', 'featured-h-home');

INSERT INTO public.posts (id, slug, status, tenant_id, parent_page_id, title_pl) VALUES
  ('a2000000-5555-4000-8000-0000000000a1', 'featured-g-published', 'published',
   'a2000000-0000-4000-8000-0000000000a1', 'a2000000-4444-4000-8000-0000000000a1', 'Wpis G'),
  ('a2000000-5555-4000-8000-0000000000a2', 'featured-g-draft', 'draft',
   'a2000000-0000-4000-8000-0000000000a1', 'a2000000-4444-4000-8000-0000000000a1', 'Szkic G'),
  ('a2000000-5555-4000-8000-0000000000b1', 'featured-h-published', 'published',
   'a2000000-0000-4000-8000-0000000000b1', 'a2000000-4444-4000-8000-0000000000b1', 'Wpis H');

INSERT INTO public.menus (id, tenant_id, key, name) VALUES
  ('a2000000-2222-4000-8000-0000000000a1', 'a2000000-0000-4000-8000-0000000000a1', 'pgtap-featured', 'Menu G');

INSERT INTO public.menu_items (id, menu_id, parent_id, position, item_type, label_pl) VALUES
  ('a2000000-3333-4000-8000-000000000001', 'a2000000-2222-4000-8000-0000000000a1', NULL, 0, 'custom', 'Stare');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"a2000000-1111-4000-8000-0000000000a1","role":"authenticated"}', true);

-- ---------------------------------------------------------------------------
-- 1) Wpis własnego tenanta przechodzi - opublikowany i wycofany do szkicu.
-- ---------------------------------------------------------------------------
SELECT is(
  public.save_menu_items('pgtap-featured', '[
    {"local_id":"m","parent_local_id":null,"position":0,"item_type":"custom","label_pl":"Analizy",
     "mega_enabled":true,"mega_config":{"featured_post_id":"a2000000-5555-4000-8000-0000000000a1"}}
  ]'::jsonb),
  1,
  'opublikowany wpis własnego tenanta jest przyjęty jako wyróżniony'
);
SELECT is(
  public.save_menu_items('pgtap-featured', '[
    {"local_id":"m","parent_local_id":null,"position":0,"item_type":"custom","label_pl":"Analizy",
     "mega_enabled":true,"mega_config":{"featured_post_id":"a2000000-5555-4000-8000-0000000000a2"}}
  ]'::jsonb),
  1,
  'szkic własnego tenanta też jest przyjęty - stan publikacji nie blokuje zapisu menu'
);

-- ---------------------------------------------------------------------------
-- 2) Odmowy: wpis innego tenanta, wpis nieistniejący, identyfikator nie-UUID.
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$ SELECT public.save_menu_items('pgtap-featured', '[
       {"local_id":"m","parent_local_id":null,"position":0,"item_type":"custom","label_pl":"Pozycja H",
        "mega_enabled":true,"mega_config":{"featured_post_id":"a2000000-5555-4000-8000-0000000000b1"}}
     ]'::jsonb) $$,
  '22023',
  'invalid_featured_post: Pozycja H',
  'wpis INNEGO tenanta jest odrzucony z nazwą pozycji'
);
SELECT throws_ok(
  $$ SELECT public.save_menu_items('pgtap-featured', '[
       {"local_id":"m","parent_local_id":null,"position":0,"item_type":"custom","label_pl":"Duch",
        "mega_enabled":true,"mega_config":{"featured_post_id":"a2000000-5555-4000-8000-0000000000ff"}}
     ]'::jsonb) $$,
  '22023',
  'invalid_featured_post: Duch',
  'nieistniejący wpis jest odrzucony'
);
SELECT throws_ok(
  $$ SELECT public.save_menu_items('pgtap-featured', '[
       {"local_id":"bez-nazwy","parent_local_id":null,"position":0,"item_type":"custom","label_pl":"",
        "mega_enabled":true,"mega_config":{"featured_post_id":"nie-uuid"}}
     ]'::jsonb) $$,
  '22023',
  'invalid_featured_post: bez-nazwy',
  'identyfikator spoza kształtu UUID odpada tą samą odmową (bez 22P02), a bez nazwy pozycji pada local_id'
);

RESET ROLE;

-- ---------------------------------------------------------------------------
-- 3) Odmowa wycofała cały zapis: menu wskazuje nadal szkic z kroku 1.
-- ---------------------------------------------------------------------------
SELECT is(
  (SELECT string_agg(label_pl, ',') FROM public.menu_items
    WHERE menu_id = 'a2000000-2222-4000-8000-0000000000a1'),
  'Analizy',
  'po odmowach menu ma dokładnie pozycję z ostatniego udanego zapisu'
);
SELECT is(
  (SELECT mega_config ->> 'featured_post_id' FROM public.menu_items
    WHERE menu_id = 'a2000000-2222-4000-8000-0000000000a1'),
  'a2000000-5555-4000-8000-0000000000a2',
  'wyróżniony wpis z ostatniego udanego zapisu przetrwał odmowy'
);

-- ---------------------------------------------------------------------------
-- 4) Brak wyboru (null) i pola karty: zapis bez zmian semantyki.
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"a2000000-1111-4000-8000-0000000000a1","role":"authenticated"}', true);

SELECT is(
  public.save_menu_items('pgtap-featured', '[
    {"local_id":"m","parent_local_id":null,"position":0,"item_type":"custom","label_pl":"Analizy",
     "mega_enabled":true,"mega_config":{"featured_post_id":null,"featured_hidden":true,
       "featured_label_pl":"Polecamy","featured_title_en":"Our pick",
       "featured_image_url":"https://example.com/karta.jpg"}},
    {"local_id":"k","parent_local_id":"m","position":0,"item_type":"custom","label_pl":"Dziecko"}
  ]'::jsonb),
  2,
  'featured_post_id = null nie jest sprawdzany; pozycja bez mega_config też przechodzi'
);

RESET ROLE;

SELECT is(
  (SELECT (mega_config ->> 'featured_hidden')::boolean FROM public.menu_items
    WHERE menu_id = 'a2000000-2222-4000-8000-0000000000a1' AND label_pl = 'Analizy'),
  true,
  'featured_hidden zapisane w mega_config'
);
SELECT is(
  (SELECT mega_config ->> 'featured_label_pl' FROM public.menu_items
    WHERE menu_id = 'a2000000-2222-4000-8000-0000000000a1' AND label_pl = 'Analizy'),
  'Polecamy',
  'napis nad kartą zapisany bez zmian'
);
SELECT is(
  (SELECT mega_config ->> 'featured_image_url' FROM public.menu_items
    WHERE menu_id = 'a2000000-2222-4000-8000-0000000000a1' AND label_pl = 'Analizy'),
  'https://example.com/karta.jpg',
  'własny obraz karty zapisany bez zmian'
);
SELECT ok(
  (SELECT mega_config ->> 'featured_post_id' FROM public.menu_items
    WHERE menu_id = 'a2000000-2222-4000-8000-0000000000a1' AND label_pl = 'Analizy') IS NULL,
  'brak wyboru wpisu zostaje brakiem (karta automatyczna albo ukryta)'
);

SELECT * FROM finish();
ROLLBACK;
