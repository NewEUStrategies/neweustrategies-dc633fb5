-- ============================================================================
-- 13b_refund_policy_limits - ZWROT BILETU WEDLUG POLITYKI ZWROTOW
-- (migracja 20261124093545_event_refund_policy_limits)
--
-- PO CO TEN PLIK ISTNIEJE
-- Decyzja wlasciciela 2026-11-24: ustawienia wydarzenia nie moga byc gorsze od
-- gwarancji z polityki zwrotow (zwrot biletu do 7 dni = 168 h przed startem).
-- Panel pilnuje tego od strony klienta; migracja domyka to w bazie: RPC zapisu
-- przyjmuje wylacznie 'policy' i 0-168 h, a wyzwalacz sprawdza pola zwrotu przy
-- kazdym nowym wierszu i kazdej ICH zmianie.
--
-- CZEGO TU DOWODZIMY
--   * RPC odbija 'none' i termin ponad 168 h (invalid_refund_mode /
--     invalid_refund_deadline - format, ktory panel juz mapuje) i niczego wtedy
--     nie zapisuje; 0 i 168 h przechodza;
--   * DAWNY wiersz ('none', 2160 h) nie blokuje zapisu INNYCH pol i nie jest
--     zmieniany po cichu - to jest powod, dla ktorego zamiast CHECK ... NOT
--     VALID stoi wyzwalacz (ON CONFLICT DO UPDATE przenosi stare pola zwrotu do
--     nowej wersji wiersza, a CHECK sprawdza caly wiersz);
--   * zmiana samego terminu przy dawnym 'none' jest odbita, a zapis zasad
--     zgodnych z polityka naprawia dawny wiersz;
--   * wyzwalacz dziala takze poza RPC (bezposredni INSERT/UPDATE): odbija nowe
--     naruszenia, przepuszcza UPDATE, ktory pol zwrotu nie zmienia;
--   * uprawnienia: RPC nadal SECURITY DEFINER z search_path public, pg_temp
--     i EXECUTE dla authenticated; funkcja wyzwalacza niedostepna dla anon
--     i authenticated.
--
-- CZEGO NIE SPRAWDZA: klonu edycji (93_event_clone_participant_settings.sql)
-- ani oceny zwrotu dawnych wierszy (24_cancel_refund_visibility.sql).
--
-- SPRZATANIE. Caly plik pracuje w transakcji zakonczonej ROLLBACK-iem.
-- ============================================================================

\echo '== 13b zwrot wedlug polityki zwrotow: RPC, wyzwalacz, dawny wiersz =='

BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('13b00000-0000-4000-8000-0000000000a1', 'rpl-admin@example.test');
INSERT INTO public.profiles (id, tenant_id) VALUES
  ('13b00000-0000-4000-8000-0000000000a1', '11111111-1111-1111-1111-111111111111');
INSERT INTO public.user_roles (user_id, role) VALUES ('13b00000-0000-4000-8000-0000000000a1', 'admin');

-- n1: bez wiersza ustawien; n2: dawny wiersz; n3: zapisy bezposrednie.
INSERT INTO public.events (id, tenant_id, slug, title_pl, title_en, starts_at, ends_at, status, registration_mode) VALUES
  ('13b10000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 'rpl-new',
   'Zwrot nowy', 'Refund new', now() + interval '30 days', NULL, 'published', 'form'),
  ('13b10000-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111', 'rpl-legacy',
   'Zwrot dawny', 'Refund legacy', now() + interval '30 days', NULL, 'published', 'form'),
  ('13b10000-0000-4000-8000-000000000003', '11111111-1111-1111-1111-111111111111', 'rpl-direct',
   'Zwrot bezposredni', 'Refund direct', now() + interval '30 days', NULL, 'published', 'form');

-- Dawny wiersz sprzed migracji: wyzwalacz by go odbil, wiec symulujemy stan
-- sprzed wdrozenia z wylaczonymi wyzwalaczami.
SET LOCAL session_replication_role = replica;
INSERT INTO public.event_participant_settings (tenant_id, event_id, refund_mode, refund_deadline_hours)
VALUES ('11111111-1111-1111-1111-111111111111', '13b10000-0000-4000-8000-000000000002', 'none', 2160);
SET LOCAL session_replication_role = origin;

SELECT pg_temp.act_as('13b00000-0000-4000-8000-0000000000a1', '11111111-1111-1111-1111-111111111111');

CREATE FUNCTION pg_temp.rpl(_event text, _payload jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.admin_event_participant_settings_save(_payload || jsonb_build_object('event_id', _event));
$$;
CREATE FUNCTION pg_temp.rpl_row(_event uuid) RETURNS public.event_participant_settings
LANGUAGE sql STABLE AS $$
  SELECT s FROM public.event_participant_settings s WHERE s.event_id = _event;
$$;

-- ---------------------------------------------------------------------------
-- SEKCJA 1: RPC - granice z polityki zwrotow
-- ---------------------------------------------------------------------------
SELECT pg_temp.assert_raises_like(
  $q$SELECT pg_temp.rpl('13b10000-0000-4000-8000-000000000001', '{"refund_mode":"none"}')$q$,
  'invalid_refund_mode: refund_mode must be policy', '13b/rpc: tryb none odbity');
SELECT pg_temp.assert_raises_like(
  $q$SELECT pg_temp.rpl('13b10000-0000-4000-8000-000000000001', '{"refund_deadline_hours":169}')$q$,
  'invalid_refund_deadline: refund_deadline_hours must be an integer between 0 and 168',
  '13b/rpc: termin 169 h odbity');
SELECT pg_temp.assert_raises_like(
  $q$SELECT pg_temp.rpl('13b10000-0000-4000-8000-000000000001', '{"refund_deadline_hours":2160}')$q$,
  'invalid_refund_deadline', '13b/rpc: dawna granica 2160 h odbita');
SELECT pg_temp.assert(
  NOT EXISTS (SELECT 1 FROM public.event_participant_settings s
               WHERE s.event_id = '13b10000-0000-4000-8000-000000000001'),
  '13b/rpc: odbity zapis niczego nie tworzy');

SELECT pg_temp.assert(
  (SELECT v->>'refund_mode' = 'policy' AND (v->>'refund_deadline_hours')::int = 168
     FROM pg_temp.rpl('13b10000-0000-4000-8000-000000000001',
                      '{"refund_mode":"policy","refund_deadline_hours":168}') v),
  '13b/rpc: policy i 168 h przechodza (granica wlacznie)');
SELECT pg_temp.assert(
  (SELECT (v->>'refund_deadline_hours')::int = 0
     FROM pg_temp.rpl('13b10000-0000-4000-8000-000000000001', '{"refund_deadline_hours":0}') v),
  '13b/rpc: 0 h (zwrot do startu, korzystniej dla kupujacego) przechodzi');

-- ---------------------------------------------------------------------------
-- SEKCJA 2: DAWNY WIERSZ ('none', 2160 h) PRZEZ RPC
-- ---------------------------------------------------------------------------
SELECT pg_temp.assert(
  (SELECT v->>'refund_mode' = 'none' AND (v->>'refund_deadline_hours')::int = 2160
      AND NOT (v->>'transfer_enabled')::boolean AND NOT (v->>'reminders_enabled')::boolean
     FROM pg_temp.rpl('13b10000-0000-4000-8000-000000000002',
                      '{"transfer_enabled":false,"reminders_enabled":false}') v),
  '13b/dawny: zapis innych pol przechodzi, pola zwrotu zostaja bez zmian (nic po cichu)');
SELECT pg_temp.assert(
  (SELECT v->>'certificate_issuer_name' = 'Instytut 13b' AND v->>'refund_mode' = 'none'
     FROM pg_temp.rpl('13b10000-0000-4000-8000-000000000002',
                      '{"certificate_issuer_name":"Instytut 13b"}') v),
  '13b/dawny: zapis ekranu certyfikatu tez przechodzi');
SELECT pg_temp.assert_raises_like(
  $q$SELECT pg_temp.rpl('13b10000-0000-4000-8000-000000000002', '{"refund_deadline_hours":100}')$q$,
  'invalid_refund_mode', '13b/dawny: zmiana samego terminu przy trybie none odbita (wyzwalacz)');
SELECT pg_temp.assert(
  (pg_temp.rpl_row('13b10000-0000-4000-8000-000000000002')).refund_deadline_hours = 2160,
  '13b/dawny: odbita zmiana niczego nie zapisala');
SELECT pg_temp.assert(
  (SELECT v->>'refund_mode' = 'policy' AND (v->>'refund_deadline_hours')::int = 168
      AND NOT (v->>'transfer_enabled')::boolean
     FROM pg_temp.rpl('13b10000-0000-4000-8000-000000000002',
                      '{"refund_mode":"policy","refund_deadline_hours":168}') v),
  '13b/dawny: zapis zasad zgodnych z polityka naprawia dawny wiersz, inne pola zostaja');

-- ---------------------------------------------------------------------------
-- SEKCJA 3: WYZWALACZ POZA RPC (zapis bezposredni)
-- ---------------------------------------------------------------------------
SELECT pg_temp.assert_raises_like(
  $q$INSERT INTO public.event_participant_settings (tenant_id, event_id, refund_mode)
     VALUES ('11111111-1111-1111-1111-111111111111', '13b10000-0000-4000-8000-000000000003', 'none')$q$,
  'invalid_refund_mode', '13b/wyzwalacz: INSERT z none odbity');
SELECT pg_temp.assert_raises_like(
  $q$INSERT INTO public.event_participant_settings (tenant_id, event_id, refund_deadline_hours)
     VALUES ('11111111-1111-1111-1111-111111111111', '13b10000-0000-4000-8000-000000000003', 169)$q$,
  'invalid_refund_deadline', '13b/wyzwalacz: INSERT z terminem 169 h odbity');
INSERT INTO public.event_participant_settings (tenant_id, event_id, refund_mode, refund_deadline_hours)
VALUES ('11111111-1111-1111-1111-111111111111', '13b10000-0000-4000-8000-000000000003', 'policy', 72);
SELECT pg_temp.assert(
  (pg_temp.rpl_row('13b10000-0000-4000-8000-000000000003')).refund_deadline_hours = 72,
  '13b/wyzwalacz: INSERT zgodny z polityka przechodzi');

-- Ten sam wiersz jako dawny.
SET LOCAL session_replication_role = replica;
UPDATE public.event_participant_settings SET refund_mode = 'none', refund_deadline_hours = 2160
 WHERE event_id = '13b10000-0000-4000-8000-000000000003';
SET LOCAL session_replication_role = origin;

UPDATE public.event_participant_settings SET refund_mode = refund_mode, transfer_deadline_hours = 12
 WHERE event_id = '13b10000-0000-4000-8000-000000000003';
SELECT pg_temp.assert(
  (SELECT s.refund_mode = 'none' AND s.refund_deadline_hours = 2160 AND s.transfer_deadline_hours = 12
     FROM public.event_participant_settings s WHERE s.event_id = '13b10000-0000-4000-8000-000000000003'),
  '13b/wyzwalacz: UPDATE bez zmiany pol zwrotu (takze z refund_mode w SET) przechodzi');
SELECT pg_temp.assert_raises_like(
  $q$UPDATE public.event_participant_settings SET refund_deadline_hours = 168
      WHERE event_id = '13b10000-0000-4000-8000-000000000003'$q$,
  'invalid_refund_mode', '13b/wyzwalacz: zmiana terminu przy dawnym none odbita');
SELECT pg_temp.assert_raises_like(
  $q$UPDATE public.event_participant_settings SET refund_mode = 'policy'
      WHERE event_id = '13b10000-0000-4000-8000-000000000003'$q$,
  'invalid_refund_deadline', '13b/wyzwalacz: zmiana trybu przy dawnym terminie 2160 h odbita');
UPDATE public.event_participant_settings SET refund_mode = 'policy', refund_deadline_hours = 168
 WHERE event_id = '13b10000-0000-4000-8000-000000000003';
SELECT pg_temp.assert(
  (SELECT s.refund_mode = 'policy' AND s.refund_deadline_hours = 168
     FROM public.event_participant_settings s WHERE s.event_id = '13b10000-0000-4000-8000-000000000003'),
  '13b/wyzwalacz: naprawa obu pol naraz przechodzi');

-- ---------------------------------------------------------------------------
-- SEKCJA 4: UPRAWNIENIA I DEFINICJE
-- ---------------------------------------------------------------------------
SELECT pg_temp.assert(
  has_function_privilege('authenticated', 'public.admin_event_participant_settings_save(jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.admin_event_participant_settings_save(jsonb)', 'EXECUTE')
  AND (SELECT p.prosecdef AND array_to_string(p.proconfig, ',') LIKE '%search_path=public, pg_temp%'
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'admin_event_participant_settings_save'),
  '13b/uprawnienia: RPC zapisu bez zmian (SECURITY DEFINER, search_path, EXECUTE authenticated)');
SELECT pg_temp.assert(
  NOT has_function_privilege('anon', 'public._tg_event_participant_settings_refund_policy()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public._tg_event_participant_settings_refund_policy()', 'EXECUTE'),
  '13b/uprawnienia: funkcja wyzwalacza niedostepna dla anon i authenticated');
SELECT pg_temp.assert(
  (SELECT count(*) = 2 FROM pg_trigger t
    WHERE t.tgrelid = 'public.event_participant_settings'::regclass
      AND t.tgname IN ('event_participant_settings_refund_policy_insert',
                       'event_participant_settings_refund_policy_update')
      AND t.tgenabled = 'O'),
  '13b/wyzwalacz: oba wyzwalacze zalozone i wlaczone');

ROLLBACK;
