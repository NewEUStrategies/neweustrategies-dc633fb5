-- ============================================================================
-- pgTAP: kto może zacząć rozmowę, krąg i pisać do osób chronionych
-- (20261223230000_chat_tier_entitlement_single_source,
--  20261223230100_chat_access_gates_and_circles).
--
-- Co przybija:
--   * MACIERZ KONT: `my_chat_access()` (przyciski) i bramka rozmowy dają ten sam
--     wynik dla każdego rodzaju konta, także dla miejsca w organizacji i dla
--     planu, którego opłacony okres minął;
--   * ISTNIEJĄCY WĄTEK OTWIERA SIĘ ZAWSZE poza blokadą i wyłączonym modułem;
--   * KRĄG NIE JEST OBEJŚCIEM: eksperta i członka VIP dopisze tylko ktoś, kto
--     może do nich pisać wprost albo ma już z nimi rozmowę;
--   * CIĄGŁOŚĆ KRĘGU: wyjście właściciela, wyjście ostatniej osoby, skasowanie
--     konta założycielki.
--
-- Osoby (najemca A): 1 Czytelnik, 2 Student, 3 Plus, 4 Pro, 5 VIP, 6 miejsce
-- w Zespole, 7 miejsce u Partnera, 8 plan po terminie, 9 Ekspertka bez planu,
-- 10 Administrator, 11 Superadministrator, 12 Kontakt bez planu, 13 miejsce
-- w wygasłej organizacji, 14 zawieszone miejsce, 15 nadanie cofnięte i nadanie
-- z przyszłą datą, 16 osoba ukryta, 17 osoba widoczna spoza kontaktów.
-- Najemca B: 18 Pro. 21-75 to osoby do dużego kręgu.
-- ============================================================================
BEGIN;
SELECT plan(78);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain) VALUES
  ('ca000000-0000-0000-0000-0000000000a0', 'Zasady A', 'zasady-a', 'zasady-a.example'),
  ('ca000000-0000-0000-0000-0000000000b0', 'Zasady B', 'zasady-b', 'zasady-b.example');

CREATE FUNCTION pg_temp.u(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('ca000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid
$$;
CREATE TEMP TABLE _people (n integer PRIMARY KEY, name text, tenant uuid DEFAULT 'ca000000-0000-0000-0000-0000000000a0');
INSERT INTO _people (n, name) VALUES
  (1, 'Czytelnik'), (2, 'Student'), (3, 'Plus'), (4, 'Pro'), (5, 'VIP'), (6, 'Zespół'), (7, 'Partner'),
  (8, 'Po terminie'), (9, 'Ekspertka'), (10, 'Admin'), (11, 'Super'), (12, 'Kontakt'),
  (13, 'Wygasła firma'), (14, 'Zawieszone miejsce'), (15, 'Cofnięte'), (16, 'Ukryta'), (17, 'Obcy');
INSERT INTO _people (n, name, tenant) VALUES (18, 'Pro B', 'ca000000-0000-0000-0000-0000000000b0');
INSERT INTO _people (n, name) SELECT i, 'Osoba ' || i FROM generate_series(21, 75) i;
GRANT SELECT ON _people TO authenticated, anon;

INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'zasady-' || n || '@test.local' FROM _people;
INSERT INTO public.profiles (id, tenant_id, display_name, discoverable)
SELECT pg_temp.u(n), tenant, name, n >= 17 FROM _people;

-- Progi: subskrypcje, nadania, miejsca w organizacjach.
INSERT INTO public.user_subscriptions (user_id, tenant_id, plan_id, status, current_period_end)
SELECT pg_temp.u(x.n), 'ca000000-0000-0000-0000-0000000000a0', ap.id, 'active', x.ends
  FROM (VALUES (2, 'student', now() + interval '10 days'), (3, 'member', NULL::timestamptz),
               (4, 'pro', now() + interval '10 days'), (8, 'pro', now() - interval '1 minute')) x(n, tier, ends)
 CROSS JOIN LATERAL (SELECT id FROM public.access_plans
                      WHERE tenant_id = 'ca000000-0000-0000-0000-0000000000a0' AND tier_key = x.tier
                      ORDER BY id LIMIT 1) ap;
INSERT INTO public.membership_grants (tenant_id, user_id, tier_key, starts_at, revoked_at) VALUES
  ('ca000000-0000-0000-0000-0000000000a0', pg_temp.u(5), 'vip', now() - interval '1 day', NULL),
  ('ca000000-0000-0000-0000-0000000000a0', pg_temp.u(15), 'pro', now() - interval '1 day', now()),
  ('ca000000-0000-0000-0000-0000000000a0', pg_temp.u(15), 'member', now() + interval '1 day', NULL),
  ('ca000000-0000-0000-0000-0000000000b0', pg_temp.u(18), 'pro', now() - interval '1 day', NULL),
  -- Próg z cudzego obszaru roboczego nie przechodzi: Czytelnik ma VIP u najemcy B.
  ('ca000000-0000-0000-0000-0000000000b0', pg_temp.u(1), 'vip', now() - interval '1 day', NULL);
INSERT INTO public.member_organizations (id, tenant_id, name, tier_key, starts_at, expires_at) VALUES
  ('ca000000-0000-0000-0000-00000000f001', 'ca000000-0000-0000-0000-0000000000a0', 'Zespół', 'team', now() - interval '9 days', NULL),
  ('ca000000-0000-0000-0000-00000000f002', 'ca000000-0000-0000-0000-0000000000a0', 'Partner', 'partner', now() - interval '9 days', NULL),
  ('ca000000-0000-0000-0000-00000000f003', 'ca000000-0000-0000-0000-0000000000a0', 'Wygasła', 'partner', now() - interval '9 days', now() - interval '1 day');
INSERT INTO public.organization_seats (tenant_id, org_id, invited_email, user_id, status) VALUES
  ('ca000000-0000-0000-0000-0000000000a0', 'ca000000-0000-0000-0000-00000000f001', 'm6@test.local', pg_temp.u(6), 'active'),
  ('ca000000-0000-0000-0000-0000000000a0', 'ca000000-0000-0000-0000-00000000f002', 'm7@test.local', pg_temp.u(7), 'active'),
  ('ca000000-0000-0000-0000-0000000000a0', 'ca000000-0000-0000-0000-00000000f003', 'm13@test.local', pg_temp.u(13), 'active'),
  ('ca000000-0000-0000-0000-0000000000a0', 'ca000000-0000-0000-0000-00000000f002', 'm14@test.local', pg_temp.u(14), 'suspended');
INSERT INTO public.author_profiles (user_id, tenant_id, is_public)
VALUES (pg_temp.u(9), 'ca000000-0000-0000-0000-0000000000a0', true);
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  (pg_temp.u(10), 'admin', 'ca000000-0000-0000-0000-0000000000a0'),
  (pg_temp.u(11), 'super_admin', 'ca000000-0000-0000-0000-0000000000a0');

CREATE FUNCTION pg_temp.connect_pair(p_a integer, p_b integer) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.user_connections (tenant_id, requester_id, addressee_id)
  VALUES ('ca000000-0000-0000-0000-0000000000a0', pg_temp.u(p_a), pg_temp.u(p_b));
  UPDATE public.user_connections SET status = 'accepted' WHERE requester_id = pg_temp.u(p_a) AND addressee_id = pg_temp.u(p_b);
$$;
-- Każde konto ma w kontaktach Kontakt (12), Ekspertkę (9) i VIP (5).
SELECT pg_temp.connect_pair(a.n, b.n) FROM generate_series(1, 15) a(n) CROSS JOIN (VALUES (12), (9), (5)) b(n)
 WHERE a.n <> b.n AND a.n NOT IN (5, 9, 12);
SELECT pg_temp.connect_pair(5, 9), pg_temp.connect_pair(5, 12), pg_temp.connect_pair(9, 12), pg_temp.connect_pair(4, 16);

CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text END, true)
$$;
CREATE FUNCTION pg_temp.access(p_n integer) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE v jsonb;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  v := public.my_chat_access();
  RETURN CASE WHEN (v ->> 'can_start')::boolean THEN 'pisze' ELSE '-' END
      || CASE WHEN (v ->> 'can_reach_gated')::boolean THEN '+chronieni' ELSE '' END;
END $$;
-- Próba rozmowy bez śladu: zapis cofa się razem z podtransakcją.
CREATE FUNCTION pg_temp.try_direct(p_from integer, p_to uuid) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_from);
  PERFORM public.get_or_create_direct_conversation(p_to);
  RAISE EXCEPTION 'ok';
EXCEPTION WHEN OTHERS THEN
  RETURN replace(SQLERRM, 'chat: ', '');
END $$;
CREATE FUNCTION pg_temp.direct(p_from integer, p_to integer) RETURNS uuid LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_from);
  RETURN public.get_or_create_direct_conversation(pg_temp.u(p_to));
END $$;
CREATE FUNCTION pg_temp.circle(p_owner integer, p_title text, p_members uuid[]) RETURNS uuid LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_owner);
  RETURN public.create_group_conversation(p_title, p_members);
END $$;
CREATE FUNCTION pg_temp.add(p_as integer, p_conv uuid, p_members uuid[]) RETURNS integer LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_as);
  RETURN public.add_group_members(p_conv, p_members);
END $$;
CREATE FUNCTION pg_temp.send(p_as integer, p_conv uuid, p_body text) RETURNS uuid LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE v uuid := gen_random_uuid();
BEGIN
  PERFORM pg_temp.act_as(p_as);
  INSERT INTO public.messages (id, conversation_id, sender_id, kind, body) VALUES (v, p_conv, pg_temp.u(p_as), 'text', p_body);
  RETURN v;
END $$;
CREATE FUNCTION pg_temp.us(VARIADIC p_n integer[]) RETURNS uuid[] LANGUAGE sql AS $$
  SELECT array_agg(pg_temp.u(x) ORDER BY i) FROM unnest(p_n) WITH ORDINALITY t(x, i)
$$;
CREATE FUNCTION pg_temp.members(p_conv uuid) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(p.name || CASE cp.role WHEN 'owner' THEN '*' ELSE '' END, ', ' ORDER BY p.n)
    FROM public.conversation_participants cp JOIN _people p ON pg_temp.u(p.n) = cp.user_id
   WHERE cp.conversation_id = p_conv
$$;
CREATE FUNCTION pg_temp.modules(p_value jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.site_settings (tenant_id, key, value)
  VALUES ('ca000000-0000-0000-0000-0000000000a0', 'community_modules', p_value)
  ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value
$$;

-- ----------------------------------------------------------------------------
-- 1. Macierz kont
-- ----------------------------------------------------------------------------
SELECT is(
  (SELECT string_agg(name || '=' || pg_temp.access(n), ', ' ORDER BY n) FROM _people WHERE n <= 15),
  'Czytelnik=-, Student=pisze, Plus=pisze, Pro=pisze, VIP=pisze+chronieni, Zespół=pisze, Partner=pisze+chronieni, '
  || 'Po terminie=-, Ekspertka=pisze+chronieni, Admin=pisze+chronieni, Super=pisze+chronieni, Kontakt=-, '
  || 'Wygasła firma=-, Zawieszone miejsce=-, Cofnięte=-',
  'uprawnienia każdego rodzaju konta');
SELECT is(
  (SELECT string_agg(name || '=' || pg_temp.try_direct(n, pg_temp.u(12)), ', ' ORDER BY n) FROM _people WHERE n <= 15 AND n <> 12),
  'Czytelnik=tier disabled, Student=ok, Plus=ok, Pro=ok, VIP=ok, Zespół=ok, Partner=ok, Po terminie=tier disabled, '
  || 'Ekspertka=ok, Admin=ok, Super=ok, Wygasła firma=tier disabled, Zawieszone miejsce=tier disabled, Cofnięte=tier disabled',
  'rozmowa ze zwykłym kontaktem: bramka serwera zgadza się z uprawnieniami');
SELECT is(
  (SELECT string_agg(name || '=' || pg_temp.try_direct(n, pg_temp.u(9)), ', ' ORDER BY n) FROM _people WHERE n <= 11 AND n <> 9),
  'Czytelnik=tier disabled, Student=expert requires inmail, Plus=expert requires inmail, Pro=expert requires inmail, '
  || 'VIP=ok, Zespół=expert requires inmail, Partner=ok, Po terminie=tier disabled, Admin=ok, Super=ok',
  'rozmowa z ekspertką: wprost tylko VIP, miejsce u Partnera, ekspert i redakcja');
SELECT is(
  (SELECT string_agg(name || '=' || pg_temp.try_direct(n, pg_temp.u(5)), ', ' ORDER BY n) FROM _people WHERE n IN (4, 7, 9)),
  'Pro=expert requires inmail, Partner=ok, Ekspertka=ok', 'członek VIP jest chroniony tak samo jak ekspert');
-- Profil osoby bez strony autora: przycisk zapytania tylko wtedy, gdy to jedyna
-- droga, a osoba przyjmuje zapytania. Cofane, bo zmienia widoczność profili.
SAVEPOINT profil;
UPDATE public.profiles SET discoverable = true, slug = 'zasady-osoba-' || right(id::text, 2)
 WHERE id IN (pg_temp.u(5), pg_temp.u(7), pg_temp.u(12));
UPDATE public.membership_grants SET tier_key = 'vip', revoked_at = NULL WHERE user_id = pg_temp.u(15) AND tier_key = 'pro';
UPDATE public.profiles SET discoverable = true, slug = 'zasady-osoba-15', expert_requests_enabled = false WHERE id = pg_temp.u(15);
SELECT pg_temp.act_as(4);
SELECT is(
  (SELECT string_agg(p.n || '=' || (public.get_member_profile('zasady-osoba-' || lpad(p.n::text, 2, '0')) ->> 'by_request'), ', ' ORDER BY p.n)
     FROM _people p WHERE p.n IN (5, 7, 12, 15)),
  '5=true, 7=false, 12=false, 15=false', 'profil wskazuje, do kogo pisze się przez zapytanie');
ROLLBACK TO SAVEPOINT profil;
SELECT is(pg_temp.try_direct(4, pg_temp.u(7)) || ' / ' || pg_temp.try_direct(4, pg_temp.u(6)),
  'not in your network / not in your network', 'miejsce w organizacji nie zastępuje przyjętego zaproszenia');
SELECT pg_temp.connect_pair(4, 7);
SELECT is(pg_temp.try_direct(4, pg_temp.u(7)), 'ok',
  'osoba z miejscem u Partnera nie jest chroniona: jej własna sieć pisze do niej wprost');

SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.my_chat_access()$$, '42501', NULL, 'gość nie pyta o uprawnienia');
SELECT throws_ok($$SELECT public.get_or_create_direct_conversation('ca000000-0000-0000-0000-000000000012')$$,
  '42501', NULL, 'gość nie zakłada rozmowy');
RESET ROLE;
SELECT pg_temp.act_as(NULL);
SELECT is(public.my_chat_access(), '{"module_enabled": false, "can_start": false, "can_reach_gated": false}'::jsonb,
  'sesja bez użytkownika nie ma żadnych uprawnień');

-- Wygaśnięcie i odnowienie liczą się od razu.
UPDATE public.user_subscriptions SET current_period_end = now() + interval '1 hour' WHERE user_id = pg_temp.u(8);
SELECT is(pg_temp.access(8), 'pisze', 'opłacony kolejny okres od razu przywraca czat');
UPDATE public.user_subscriptions SET current_period_end = now() - interval '1 hour' WHERE user_id = pg_temp.u(8);
UPDATE public.organization_seats SET status = 'grace', grace_until = now() + interval '1 day' WHERE user_id = pg_temp.u(14);
SELECT is(pg_temp.access(14), 'pisze+chronieni', 'miejsce w okresie przejściowym jeszcze działa');
UPDATE public.organization_seats SET grace_until = now() - interval '1 minute' WHERE user_id = pg_temp.u(14);
SELECT is(pg_temp.access(14), '-', 'po okresie przejściowym już nie');
SELECT pg_temp.act_as(6);
SELECT is((public.my_expert_request_quota() ->> 'quota')::integer, 3, 'miejsce w Zespole daje pulę zapytań do ekspertów');
SELECT pg_temp.act_as(8);
SELECT is((public.my_expert_request_quota() ->> 'quota')::integer, 0, 'plan po terminie nie daje puli zapytań');
SELECT pg_temp.act_as(6);
SELECT ok(public.my_effective_tier_features() ? 'chat_enabled' AND NOT public.my_effective_tier_features() ? 'chat_direct_gated',
  'funkcje progu widoczne dla miejsca w Zespole zgadzają się z bramką');

-- ----------------------------------------------------------------------------
-- 2. Adresat: sieć, blokada, ustawienia, najemca, śmieci na wejściu
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.try_direct(4, pg_temp.u(17)), 'not in your network', 'osoba z katalogu spoza kontaktów');
SELECT is(pg_temp.try_direct(11, pg_temp.u(17)), 'ok', 'superadministrator pisze do każdego u siebie');
SELECT is(pg_temp.try_direct(4, pg_temp.u(16)), 'ok', 'ukryty profil nie przeszkadza w rozmowie z własnym kontaktem');
SELECT is(pg_temp.try_direct(4, pg_temp.u(18)), 'peer not available', 'osoba z innego najemcy');
SELECT is(pg_temp.try_direct(11, pg_temp.u(18)), 'peer not available', 'także dla superadministratora');
SELECT is(pg_temp.try_direct(4, gen_random_uuid()), 'peer not available', 'nieistniejąca osoba: ten sam komunikat');
SELECT is(pg_temp.try_direct(4, pg_temp.u(4)) || ' / ' || pg_temp.try_direct(4, NULL), 'invalid peer / invalid peer',
  'rozmowa z samym sobą i pusty identyfikator');
INSERT INTO public.notification_preferences (user_id, tenant_id, allow_messages_from)
SELECT pg_temp.u(12), 'ca000000-0000-0000-0000-0000000000a0', 'nobody';
SELECT is(pg_temp.try_direct(4, pg_temp.u(12)), 'peer not available', 'adresat, który nikogo nie przyjmuje');
UPDATE public.notification_preferences SET allow_messages_from = 'existing' WHERE user_id = pg_temp.u(12);
SELECT is(pg_temp.try_direct(4, pg_temp.u(12)), 'peer not available', '„tylko dotychczasowe rozmowy" zamyka nową');
UPDATE public.notification_preferences SET allow_messages_from = 'contacts' WHERE user_id = pg_temp.u(12);
SELECT is(pg_temp.try_direct(4, pg_temp.u(12)), 'ok', '„tylko kontakty" przepuszcza kontakt');

-- ----------------------------------------------------------------------------
-- 3. Istniejący wątek otwiera się zawsze
-- ----------------------------------------------------------------------------
CREATE TEMP TABLE _t (k text PRIMARY KEY, id uuid);
GRANT SELECT ON _t TO authenticated;
CREATE FUNCTION pg_temp.id(p_k text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM _t WHERE k = p_k $$;
INSERT INTO _t VALUES ('dm', pg_temp.direct(4, 12)), ('vip-ekspert', pg_temp.direct(5, 9));
SELECT is(pg_temp.direct(12, 4), pg_temp.id('dm'), 'druga strona bez planu otwiera ten sam wątek');
SELECT is(
  (SELECT format('%s wątek, %s osoby', count(DISTINCT c.id), count(*)) FROM public.conversations c
     JOIN public.conversation_participants cp ON cp.conversation_id = c.id WHERE c.id = pg_temp.id('dm')),
  '1 wątek, 2 osoby', 'ponowne otwarcie nie zakłada drugiego wątku ani nie dubluje osób');
DELETE FROM public.user_connections WHERE pg_temp.u(12) IN (requester_id, addressee_id);
UPDATE public.user_subscriptions SET current_period_end = now() - interval '1 day' WHERE user_id = pg_temp.u(4);
UPDATE public.notification_preferences SET allow_messages_from = 'nobody' WHERE user_id = pg_temp.u(12);
UPDATE public.conversation_participants SET archived_at = now() WHERE conversation_id = pg_temp.id('dm') AND user_id = pg_temp.u(4);
SELECT is(pg_temp.direct(4, 12), pg_temp.id('dm'),
  'bez planu, bez połączenia i mimo ustawień adresata wątek nadal się otwiera');
SELECT is((SELECT archived_at FROM public.conversation_participants WHERE conversation_id = pg_temp.id('dm') AND user_id = pg_temp.u(4)),
  NULL, 'otwarcie wyjmuje wątek z archiwum');
UPDATE public.notification_preferences SET allow_messages_from = 'everyone' WHERE user_id = pg_temp.u(12);
UPDATE public.membership_grants SET revoked_at = now() WHERE user_id = pg_temp.u(5);
SELECT is(pg_temp.direct(5, 9), pg_temp.id('vip-ekspert'), 'po utracie VIP rozmowa z ekspertką zostaje dostępna');
UPDATE public.membership_grants SET revoked_at = NULL WHERE user_id = pg_temp.u(5);
UPDATE public.user_subscriptions SET current_period_end = now() + interval '9 days' WHERE user_id = pg_temp.u(4);

INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id)
VALUES (pg_temp.u(12), pg_temp.u(4), 'ca000000-0000-0000-0000-0000000000a0');
SELECT is(pg_temp.try_direct(4, pg_temp.u(12)), 'blocked', 'blokada zamyka także istniejący wątek');
DELETE FROM public.user_blocks WHERE blocker_id = pg_temp.u(12);

-- ----------------------------------------------------------------------------
-- 4. Wyłączony moduł
-- ----------------------------------------------------------------------------
INSERT INTO _t VALUES ('k', pg_temp.circle(4, 'Krąg stały', pg_temp.us(17, 21, 22)));
SELECT pg_temp.modules('{"chat_enabled": false}');
SELECT pg_temp.act_as(4);
SELECT is(public.my_chat_access() ->> 'module_enabled', 'false', 'interfejs wie, że moduł jest wyłączony');
SELECT is(pg_temp.try_direct(4, pg_temp.u(12)), 'module disabled', 'moduł wyłączony: nie ma rozmów');
SELECT throws_ok($$SELECT pg_temp.circle(4, 'Nowy krąg', pg_temp.us(17))$$, 'P0001', 'chat: module disabled', 'nie ma kręgów');
SELECT throws_ok($$SELECT pg_temp.add(4, pg_temp.id('k'), pg_temp.us(23))$$, 'P0001', 'chat: module disabled', 'nie ma dopisywania');
SELECT throws_ok($$SELECT pg_temp.send(4, pg_temp.id('dm'), 'hej')$$, 'P0001', 'chat: module disabled', 'nie ma wysyłki');
SELECT throws_ok($$SELECT pg_temp.send(11, pg_temp.direct(11, 17), 'hej')$$, 'P0001', 'chat: module disabled',
  'wyłącznik obowiązuje też superadministratora');
SELECT throws_ok($$SELECT public.send_expert_request(pg_temp.u(9), 'Pytanie o taryfy', 'Uzasadnienie dłuższe niż dwadzieścia znaków.')$$,
  'P0001', 'expert_request: feature disabled', 'bez czatu zapytanie nie wychodzi, bo nie otworzyłoby rozmowy');
SELECT pg_temp.modules('{"chat_enabled": true}');
SELECT lives_ok($$SELECT pg_temp.send(4, pg_temp.id('dm'), 'hej')$$, 'włączony moduł znów działa');
SELECT pg_temp.modules('{"polls_enabled": false}');
SELECT is(pg_temp.try_direct(4, pg_temp.u(12)), 'ok', 'brak ustawienia czatu oznacza moduł włączony');
SELECT pg_temp.modules('{"default_message_ttl_seconds": 604800}');
SELECT pg_temp.connect_pair(9, 17);
INSERT INTO _t VALUES ('ttl', pg_temp.direct(9, 17));
SELECT is((SELECT message_ttl_seconds FROM public.conversations WHERE id = pg_temp.id('ttl')), 604800,
  'nowa rozmowa dziedziczy domyślny czas znikania');
SELECT pg_temp.modules('{"default_message_ttl_seconds": 5}');
INSERT INTO _t VALUES ('ttl-zly', pg_temp.circle(9, 'Krąg ekspertki', pg_temp.us(17)));
SELECT is((SELECT format('%s:%s', count(*), count(message_ttl_seconds)) FROM public.conversations WHERE id = pg_temp.id('ttl-zly')), '1:0',
  'wartość spoza listy jest pomijana');
SELECT pg_temp.modules('{}');

-- ----------------------------------------------------------------------------
-- 5. Krąg nie omija bramek
-- ----------------------------------------------------------------------------
SELECT throws_ok($$SELECT pg_temp.circle(1, 'Krąg czytelnika', pg_temp.us(17))$$, 'P0001', 'chat: tier disabled', 'bez planu nie ma kręgu');
SELECT throws_ok($$SELECT pg_temp.circle(4, 'Tylko ekspertka', pg_temp.us(9))$$, 'P0001', 'chat: no eligible members',
  'krąg z samą ekspertką nie powstaje z planem Pro');
SELECT is((SELECT count(*)::integer FROM public.conversations WHERE title = 'Tylko ekspertka'), 0, 'i nie zostawia pustego kręgu');
INSERT INTO _t VALUES ('p', pg_temp.circle(4, 'Krąg Pro', array_cat(pg_temp.us(9, 5, 17, 17, 4, 18, 16), ARRAY[NULL, gen_random_uuid()]::uuid[])));
SELECT is(pg_temp.members(pg_temp.id('p')), 'Pro*, Ukryta, Obcy',
  'chronieni, duplikaty, wołający, inny najemca i śmieci odpadają po cichu; kontakt z ukrytym profilem wchodzi');
SELECT is(pg_temp.add(4, pg_temp.id('p'), pg_temp.us(9, 5, 18)), 0, 'dopisanie też nie wpuszcza osób chronionych');
SELECT is(pg_temp.members(pg_temp.circle(5, 'Krąg VIP', pg_temp.us(9, 17))), 'VIP*, Ekspertka, Obcy', 'VIP dopisuje ekspertkę');
-- Przyjęte zapytanie otwiera rozmowę, a rozmowa - wspólny krąg.
SELECT pg_temp.act_as(4);
SELECT set_config('ca.req', public.send_expert_request(pg_temp.u(9), 'Pytanie o taryfy', 'Uzasadnienie dłuższe niż dwadzieścia znaków.')::text, true);
SELECT pg_temp.act_as(9);
INSERT INTO public.notification_preferences (user_id, tenant_id, allow_messages_from)
SELECT pg_temp.u(9), 'ca000000-0000-0000-0000-0000000000a0', 'nobody';
SELECT throws_ok($$SELECT public.resolve_expert_request(current_setting('ca.req')::uuid, 'approve')$$,
  'P0001', 'expert_request: recipient in quiet mode', 'w trybie cichym ekspertka dowiaduje się, że nadawca nie mógłby odpisać');
UPDATE public.notification_preferences SET allow_messages_from = 'existing' WHERE user_id = pg_temp.u(9);
SELECT is(public.resolve_expert_request(current_setting('ca.req')::uuid, 'approve') ->> 'status', 'approved', 'ekspertka przyjmuje zapytanie');
UPDATE public.notification_preferences SET allow_messages_from = 'everyone' WHERE user_id = pg_temp.u(9);
SELECT is(pg_temp.try_direct(4, pg_temp.u(9)), 'ok', 'po przyjęciu zapytania „Napisz" otwiera rozmowę');
SELECT is(pg_temp.add(4, pg_temp.id('p'), pg_temp.us(9)), 1, 'i można dodać ekspertkę do kręgu');

SELECT is(pg_temp.members(pg_temp.circle(4, 'Nieznani', pg_temp.us(1, 17))), 'Pro*, Obcy',
  'osoby z ukrytym profilem spoza kontaktów nie da się dopisać');
SELECT throws_ok($$SELECT pg_temp.circle(4, 'Za duży', (SELECT array_agg(pg_temp.u(i)) FROM generate_series(21, 70) i))$$,
  'P0001', 'chat: too many members', 'więcej niż 49 zaproszeń naraz');
SELECT throws_ok($$SELECT pg_temp.circle(4, 'Pusty', '{}')$$, 'P0001', 'chat: members required', 'pusta lista');
SELECT throws_ok($$SELECT pg_temp.circle(4, 'Pusty', NULL)$$, 'P0001', 'chat: members required', 'brak listy');
SELECT is(pg_temp.add(4, pg_temp.id('p'), NULL) + pg_temp.add(4, pg_temp.id('p'), '{}'), 0, 'dopisanie pustej listy nic nie robi');
INSERT INTO _t VALUES ('duzy', pg_temp.circle(4, 'Duży', (SELECT array_agg(pg_temp.u(i)) FROM generate_series(21, 68) i)));
SELECT is(pg_temp.add(4, pg_temp.id('duzy'), pg_temp.us(69)), 1, 'pięćdziesiąta osoba się mieści');
SELECT throws_ok($$SELECT pg_temp.add(4, pg_temp.id('duzy'), pg_temp.us(70))$$, 'P0001', 'chat: too many members',
  'pięćdziesiąta pierwsza już nie');

-- Dwie zaproszone osoby mają między sobą blokadę: wchodzi pierwsza.
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id)
VALUES (pg_temp.u(23), pg_temp.u(24), 'ca000000-0000-0000-0000-0000000000a0');
INSERT INTO _t VALUES ('b', pg_temp.circle(4, 'Z blokadą', pg_temp.us(24, 23, 25)));
SELECT is(pg_temp.members(pg_temp.id('b')), 'Pro*, Osoba 24, Osoba 25', 'para z blokadą nie trafia do jednego kręgu');
SELECT is(pg_temp.add(4, pg_temp.id('b'), pg_temp.us(23)), 0, 'także przy późniejszym dopisywaniu, po cichu');

-- Zarządzanie tylko przez właściciela.
SELECT throws_ok($$SELECT pg_temp.add(17, pg_temp.id('p'), pg_temp.us(25))$$, 'P0001', 'chat: owner required', 'członek nie dopisuje');
SELECT throws_ok($$SELECT pg_temp.add(18, pg_temp.id('p'), pg_temp.us(25))$$, 'P0001', 'chat: group not found', 'inny najemca nie widzi kręgu');
UPDATE public.user_subscriptions SET current_period_end = now() - interval '1 day' WHERE user_id = pg_temp.u(4);
SELECT throws_ok($$SELECT pg_temp.add(4, pg_temp.id('p'), pg_temp.us(25))$$, 'P0001', 'chat: tier disabled',
  'właściciel bez planu nie dopisuje');
CREATE FUNCTION pg_temp.remove(p_as integer, p_conv uuid, p_who integer) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_as);
  PERFORM public.remove_group_member(p_conv, pg_temp.u(p_who));
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM;
END $$;
SELECT is(concat_ws(' / ', pg_temp.remove(17, pg_temp.id('p'), 16), pg_temp.remove(18, pg_temp.id('p'), 16),
                    pg_temp.remove(4, pg_temp.id('p'), 4), pg_temp.remove(4, pg_temp.id('p'), 25), pg_temp.remove(4, pg_temp.id('dm'), 12)),
  'chat: owner required / chat: owner required / chat: invalid peer / chat: member not found / chat: owner required',
  'usuwa tylko właściciel i tylko obecną osobę; z rozmowy dwóch osób nikogo');
SELECT pg_temp.send(4, pg_temp.id('p'), 'tylko dla kręgu');
SELECT is(pg_temp.remove(4, pg_temp.id('p'), 16), 'ok', 'właściciel bez planu nadal może usunąć osobę');
SELECT pg_temp.act_as(16);
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.messages WHERE conversation_id = pg_temp.id('p')), 0, 'usunięta osoba od razu traci rozmowę');
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.notifications WHERE user_id = pg_temp.u(16) AND to_jsonb(notifications)::text LIKE '%tylko dla kręgu%'), 0,
  'i jej treść w powiadomieniach');

-- ----------------------------------------------------------------------------
-- 6. Ciągłość kręgu
-- ----------------------------------------------------------------------------
CREATE FUNCTION pg_temp.leave(p_as integer, p_conv uuid) RETURNS void LANGUAGE plpgsql SET role = 'authenticated' AS $$
BEGIN
  PERFORM pg_temp.act_as(p_as);
  PERFORM public.leave_group_conversation(p_conv);
END $$;
-- W jednej transakcji wszyscy mają ten sam czas dołączenia, więc go rozsuwamy.
UPDATE public.conversation_participants cp SET created_at = now() - make_interval(hours => CASE p.n WHEN 4 THEN 9 WHEN 25 THEN 5 ELSE 1 END)
  FROM _people p WHERE pg_temp.u(p.n) = cp.user_id AND cp.conversation_id = pg_temp.id('b');
SELECT pg_temp.leave(4, pg_temp.id('b'));
SELECT is(pg_temp.members(pg_temp.id('b')), 'Osoba 24, Osoba 25*', 'po wyjściu właściciela krąg przejmuje osoba o najdłuższym stażu');
SELECT pg_temp.leave(24, pg_temp.id('b'));
SELECT is(pg_temp.members(pg_temp.id('b')), 'Osoba 25*', 'wyjście zwykłej osoby nie zmienia właściciela');
SELECT pg_temp.send(25, pg_temp.id('b'), 'ostatnia');
SELECT pg_temp.leave(25, pg_temp.id('b'));
SELECT is((SELECT count(*)::integer FROM public.conversations WHERE id = pg_temp.id('b'))
          + (SELECT count(*)::integer FROM public.messages WHERE conversation_id = pg_temp.id('b')), 0,
  'wyjście ostatniej osoby usuwa krąg z wiadomościami');
SELECT throws_ok($$SELECT pg_temp.leave(4, pg_temp.id('dm'))$$, 'P0001', 'chat: group not found', 'rozmowy dwóch osób nie da się opuścić');

-- Skasowanie konta założycielki: prawdziwą drogą, z wyzwalaczami.
SELECT pg_temp.send(9, pg_temp.id('p'), 'zostaje');
SELECT pg_temp.send(4, pg_temp.id('p'), 'tajna treść Pro');
-- Z drugiego kręgu założyciel wyszedł wcześniej; jego wiadomość jest tam ostatnia.
SELECT pg_temp.send(4, pg_temp.id('k'), 'tajna treść Pro z dawnego kręgu');
SELECT pg_temp.leave(4, pg_temp.id('k'));
SELECT pg_temp.send(4, pg_temp.id('dm'), 'ostatnie słowo Pro');
UPDATE public.conversation_participants SET created_at = now() - interval '3 hours'
 WHERE conversation_id = pg_temp.id('p') AND user_id = pg_temp.u(17);
ALTER TABLE auth.users ENABLE TRIGGER USER;
SELECT lives_ok($$DELETE FROM auth.users WHERE id = pg_temp.u(4)$$, 'konto założyciela daje się skasować');
SELECT is(pg_temp.members(pg_temp.id('p')) || ' | ' || pg_temp.members(pg_temp.id('dm')), 'Ekspertka, Obcy* | Kontakt',
  'krąg żyje dalej i ma nowego właściciela, rozmowa zostaje u drugiej osoby');
SELECT is(
  (SELECT string_agg(m.body, ',') FROM public.messages m WHERE m.conversation_id IN (pg_temp.id('p'), pg_temp.id('dm'))),
  'zostaje', 'znikają wyłącznie wiadomości skasowanego konta');
SELECT is(
  (SELECT string_agg(concat_ws(':', c.last_message_kind, COALESCE(c.last_message_preview, '-'), c.created_by IS NULL), ' ' ORDER BY c.kind)
     FROM public.conversations c WHERE c.id IN (pg_temp.id('p'), pg_temp.id('dm'), pg_temp.id('k'))),
  'deleted:-:t deleted:-:t deleted:-:t', 'podgląd na liście nie trzyma treści skasowanego konta');
SELECT is(
  (SELECT count(*)::integer FROM public.notifications n WHERE to_jsonb(n)::text ILIKE '%tajna treść Pro%' OR to_jsonb(n)::text ILIKE '%ostatnie słowo Pro%'),
  0, 'powiadomienia innych osób też jej nie trzymają');

SELECT * FROM finish();
ROLLBACK;
