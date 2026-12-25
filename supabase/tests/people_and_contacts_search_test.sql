-- ============================================================================
-- pgTAP: wyszukiwanie osób (20261224230500_people_and_contacts_search).
--
-- Co przybija:
--   * słowa w dowolnej kolejności, bez wielkości liter i polskich znaków;
--     trafienie w nazwisko idzie przed trafieniem w opis;
--   * znaki specjalne wzorców i dowolne śmieci na wejściu nie zmieniają sensu
--     zapytania ani go nie wywracają;
--   * ukryty profil znika z katalogu, ale własny kontakt zawsze da się znaleźć;
--   * osoby z blokadą nie widzą się nigdzie;
--   * ukryte zdjęcie nie wraca w żadnym spisie osób (katalog, sieć, wzmianki,
--     wprowadzenia, odwiedzający, rekomendacje, obserwujący dossier);
--   * inny najemca i gość nie dostają nic.
--
-- Osoby: 1 szukający, 2 Jan Kowalski, 3 Anna Nowak (o Kowalskim w opisie),
-- 4 Jędrzej Wójcik (kontakt z ukrytym profilem), 5 ukryty nieznajomy,
-- 6 zablokowana, 7 blokująca, 8 inny najemca, 9 superadministrator.
-- ============================================================================
BEGIN;
SELECT plan(43);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain) VALUES
  ('ce000000-0000-0000-0000-0000000000a0', 'Szukanie A', 'szukanie-a', 'szukanie-a.example'),
  ('ce000000-0000-0000-0000-0000000000b0', 'Szukanie B', 'szukanie-b', 'szukanie-b.example');
CREATE FUNCTION pg_temp.u(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('ce000000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'szukanie-' || n || '@test.local' FROM generate_series(1, 9) n;
INSERT INTO public.profiles (id, tenant_id, first_name, last_name, display_name, slug, job_title, current_company, specialization, location, bio, discoverable, hide_avatar, avatar_url)
SELECT pg_temp.u(n), CASE WHEN n = 8 THEN 'ce000000-0000-0000-0000-0000000000b0'::uuid ELSE 'ce000000-0000-0000-0000-0000000000a0' END,
       first, last, CASE WHEN n = 5 THEN NULL ELSE first || ' ' || last END, 'szukanie-' || n, job, company, spec, 'Bruksela', bio,
       n NOT IN (4, 5), n = 3, 'https://media.example/' || n || '.webp'
  FROM (VALUES
    (1, 'Szymon', 'Szukający', 'Analityk', 'Instytut', 'Energetyka', NULL),
    (2, 'Jan', 'Kowalski', 'Dyrektor', 'Komisja', 'Energetyka', NULL),
    (3, 'Anna', 'Nowak', 'Doradczyni ministra Jana Kowalskiego', 'Parlament', 'Cyfryzacja', 'Kowalski Kowalski Kowalski Jan Jan Jan'),
    (4, 'Jędrzej', 'Wójcik', 'Prawnik 100%', 'Kancelaria', 'Prawo', NULL),
    (5, 'Ukryty', 'Kowalski', 'Doradca', 'Komisja', 'Energetyka', NULL),
    (6, 'Zofia', 'Kowalska-Blok', 'Doradczyni', 'Firma Zofii', 'Energetyka', NULL),
    (7, 'Maria', 'Kowalska-Blok', 'Doradczyni', 'Firma Marii', 'Energetyka', NULL),
    (8, 'Jan', 'Kowalski', 'Dyrektor', 'Najemca B', 'Energetyka', NULL),
    (9, 'Super', 'Administrator', 'Administrator', 'Redakcja', 'Technika', NULL)) v(n, first, last, job, company, spec, bio);
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES (pg_temp.u(9), 'super_admin', 'ce000000-0000-0000-0000-0000000000a0');
UPDATE public.profiles SET verified_at = now() WHERE id = pg_temp.u(2);
INSERT INTO public.user_connections (tenant_id, requester_id, addressee_id)
SELECT 'ce000000-0000-0000-0000-0000000000a0', pg_temp.u(a), pg_temp.u(b) FROM (VALUES (1, 2), (4, 1), (1, 3), (1, 6), (7, 1), (1, 9)) v(a, b);
UPDATE public.user_connections SET status = 'accepted' WHERE tenant_id = 'ce000000-0000-0000-0000-0000000000a0' AND addressee_id <> pg_temp.u(9);
INSERT INTO public.user_blocks (blocker_id, blocked_id, tenant_id) VALUES
  (pg_temp.u(1), pg_temp.u(6), 'ce000000-0000-0000-0000-0000000000a0'), (pg_temp.u(7), pg_temp.u(1), 'ce000000-0000-0000-0000-0000000000a0');

CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text END, true)
$$;
-- Kolejne wyniki jako ostatnie cyfry identyfikatorów.
CREATE FUNCTION pg_temp.people(p_n integer, p_query text, p_rest text DEFAULT '') RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  EXECUTE format('SELECT string_agg(right(id::text, 1), '','' ORDER BY n) FROM (SELECT id, row_number() OVER () n FROM public.search_people(%L %s)) x', p_query, p_rest) INTO v;
  RETURN COALESCE(v, '-');
END $$;
CREATE FUNCTION pg_temp.contacts(p_n integer, p_query text, p_limit integer DEFAULT 24) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  SELECT string_agg(right(id::text, 1), ',' ORDER BY n) INTO v FROM (SELECT id, row_number() OVER () n FROM public.search_chat_contacts(p_query, p_limit)) x;
  RETURN COALESCE(v, '-');
END $$;
CREATE FUNCTION pg_temp.mine(p_n integer, p_query text) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  SELECT string_agg(right(user_id::text, 1), ',' ORDER BY n) INTO v FROM (SELECT user_id, row_number() OVER () n FROM public.my_connections(p_query)) x;
  RETURN COALESCE(v, '-');
END $$;

-- ----------------------------------------------------------------------------
-- 1. Katalog
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.people(1, q), '2,3', 'nazwisko przed opisem: „' || q || '"')
  FROM unnest(ARRAY['Jan Kowalski', 'Kowalski Jan', 'KOWALSKI   jan', '  jan	kowalski ', 'kow jan', 'Jan Jan Kowalski']) q;
SELECT is(pg_temp.people(1, 'Kowalski Nowak'), '3', 'słowa mogą trafiać w różne pola tej samej osoby');
SELECT is(pg_temp.people(1, 'Kowalski Zieliński'), '-', 'każde słowo musi trafić');
SELECT is(pg_temp.people(1, ''), pg_temp.people(1, NULL), 'puste i brakujące zapytanie znaczą to samo');
SELECT is((SELECT string_agg(x, ',' ORDER BY x) FROM unnest(string_to_array(pg_temp.people(1, ''), ',')) x), '2,3,9', 'cały katalog: bez siebie, ukrytych, obu stron blokady i innego najemcy');
SELECT is(pg_temp.people(1, 'Wójcik') || pg_temp.people(1, 'Ukryty'), '--', 'ukrytego profilu nie ma w katalogu, nawet gdy to własny kontakt');
SELECT is((SELECT string_agg(x, ',' ORDER BY x) FROM unnest(string_to_array(pg_temp.people(9, 'Kowalski'), ',')) x), '2,3,5', 'superadministrator widzi też ukrytych, u siebie');
SELECT is(pg_temp.people(1, 'Blok') || pg_temp.people(6, 'Szukający') || pg_temp.people(7, 'Szukający'), '---', 'blokada działa w obie strony');
SELECT is(pg_temp.people(8, 'Kowalski') || pg_temp.people(8, 'Szukający'), '--', 'inny najemca szuka tylko u siebie');
SELECT is(pg_temp.people(NULL, 'Kowalski') || pg_temp.contacts(NULL, 'Kowalski') || pg_temp.mine(NULL, ''), '---', 'sesja bez użytkownika nie dostaje nic');
SELECT is(pg_temp.people(1, q), '-', 'znak wzorca jest zwykłym znakiem: ' || q) FROM unnest(ARRAY['%', '_', '\', '%%%', 'Jan%Kowalski', 'J_n']) q;
SELECT is(pg_temp.contacts(1, '100%'), '4', 'i daje się znaleźć');
SELECT is(pg_temp.people(1, repeat('Kowalski ', 5000)), '2,3', 'bardzo długie zapytanie jest przycinane');
SELECT is(pg_temp.people(1, $$'; DROP TABLE profiles; --$$), '-', 'znaki składni SQL to zwykły tekst');
SELECT is(pg_temp.people(1, 'Kowalski', ', p_limit => 1') || pg_temp.people(1, 'Kowalski', ', p_limit => 1, p_offset => 1') || pg_temp.people(1, 'Kowalski', ', p_limit => 0, p_offset => -7'), '232', 'stronicowanie i liczby spoza zakresu');
SELECT is(pg_temp.people(1, '', ', p_specialization => '' ENERGETYKA '', p_company => ''komisja''') || pg_temp.people(1, '', ', p_verified_only => true') || pg_temp.people(1, '', ', p_open_to => ARRAY[''nie-ma-takiego'']'), '223,2,9', 'filtry bez wielkości liter; nieznany zamiar jest pomijany');
SELECT is(pg_temp.people(1, 'Kowalski', ', p_embedding => ARRAY[1.0, 2.0]'), '2,3', 'wektor o złej długości jest pomijany');

-- Wartości w wynikach.
CREATE FUNCTION pg_temp.ask(p_n integer, p_sql text) RETURNS text LANGUAGE plpgsql SET role = 'authenticated' AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  EXECUTE p_sql INTO v;
  RETURN v;
END $$;
SELECT is(pg_temp.ask(1, 'SELECT string_agg(concat_ws('':'', right(id::text, 1), avatar_url IS NOT NULL, verified), '' '' ORDER BY id) FROM public.search_people(''Kowalski'')'), '2:t:t 3:f:f', 'ukryte zdjęcie nie wraca w katalogu');
SELECT is(pg_temp.ask(1, 'SELECT avatar_url IS NULL FROM public.search_chat_contacts(''Nowak'')') || pg_temp.ask(1, 'SELECT avatar_url IS NULL FROM public.my_connections(''Nowak'')'), 'truetrue', 'ani w kontaktach');
SELECT is(pg_temp.ask(1, 'SELECT total_count FROM public.search_people('''', p_limit => 1)'), '3', 'liczba wszystkich wyników nie zależy od strony');
SELECT is(pg_temp.ask(1, 'SELECT string_agg(value || '':'' || cnt, '','' ORDER BY value) FROM public.people_filter_options() WHERE field = ''company'''), 'Komisja:1,Parlament:1,Redakcja:1', 'filtry nie zdradzają firm osób ukrytych i zablokowanych');

-- ----------------------------------------------------------------------------
-- 2. Kontakty
-- ----------------------------------------------------------------------------
SELECT is(pg_temp.contacts(1, NULL), '3,2,4', 'lista kontaktów: ukryty jest, blokad i oczekującego zaproszenia nie ma');
SELECT is(concat_ws('/', pg_temp.contacts(1, 'wojcik jedrzej'), pg_temp.contacts(1, 'Wójcik'), pg_temp.contacts(1, 'WOJCIK J')), '4/4/4', 'kontakt z ukrytym profilem znajduje się po nazwisku, także bez polskich znaków');
SELECT is(pg_temp.contacts(1, 'Kowalski Jan'), '2,3', 'ta sama kolejność co w katalogu');
SELECT is(pg_temp.contacts(1, 'Administrator'), '-', 'zaproszenie bez odpowiedzi to jeszcze nie kontakt');
SELECT is(pg_temp.contacts(6, '') || pg_temp.contacts(7, ''), '--', 'zablokowana i blokująca nie mają go na liście');
SELECT is((SELECT string_agg(x, ',' ORDER BY x) FROM unnest(string_to_array(pg_temp.contacts(9, ''), ',')) x), '1,2,3,6,7', 'superadministrator pisze do każdego widocznego u siebie');
SELECT is(pg_temp.contacts(1, '', 1) || '/' || pg_temp.contacts(1, '', -3) || '/' || pg_temp.contacts(1, '', NULL), '3/3/3,2,4', 'limit');
SELECT is(pg_temp.mine(1, '') || ' ' || pg_temp.mine(1, 'wójcik jędrzej') || ' ' || pg_temp.mine(1, 'Blok'), '3,2,4 4 -', 'karta kontaktów stosuje te same zasady');
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.search_people('x')$$, '42501', NULL, 'gość nie przeszukuje katalogu');
SELECT throws_ok($$SELECT * FROM public.search_chat_contacts('x')$$, '42501', NULL, 'ani kontaktów');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 3. Ukryte zdjęcie nie wraca w żadnym spisie osób
-- ----------------------------------------------------------------------------
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES (pg_temp.u(2), 'author', 'ce000000-0000-0000-0000-0000000000a0');
INSERT INTO public.author_profiles (user_id, tenant_id, is_public) VALUES (pg_temp.u(2), 'ce000000-0000-0000-0000-0000000000a0', true);
INSERT INTO public.introduction_requests (tenant_id, requester_id, bridge_id, target_id, message)
VALUES ('ce000000-0000-0000-0000-0000000000a0', pg_temp.u(2), pg_temp.u(1), pg_temp.u(3), 'Proszę o wprowadzenie');
INSERT INTO public.profile_view_events (tenant_id, profile_id, viewer_id, viewer_mode, viewer_snapshot)
SELECT p.tenant_id, pg_temp.u(1), p.id, 'public', jsonb_build_object('display_name', p.display_name, 'avatar_url', p.avatar_url)
  FROM public.profiles p WHERE p.id = pg_temp.u(2);
INSERT INTO public.profile_recommendations (tenant_id, recipient_id, author_id, body, status)
VALUES ('ce000000-0000-0000-0000-0000000000a0', pg_temp.u(1), pg_temp.u(2), 'Polecam współpracę przy każdym projekcie.', 'published');
INSERT INTO public.eu_policy_items (id, tenant_id, slug, title_pl, title_en, status)
VALUES (pg_temp.u(1), 'ce000000-0000-0000-0000-0000000000a0', 'szukanie-dossier', 'Dossier', 'Dossier', 'published');
INSERT INTO public.eu_policy_follows (item_id, user_id, tenant_id) VALUES (pg_temp.u(1), pg_temp.u(2), 'ce000000-0000-0000-0000-0000000000a0');

-- Osoba 5 jest dla osoby 2 kontaktem trzeciego stopnia: 2 - 1 - 3 - 5.
INSERT INTO public.user_connections (tenant_id, requester_id, addressee_id) VALUES ('ce000000-0000-0000-0000-0000000000a0', pg_temp.u(3), pg_temp.u(5));
UPDATE public.user_connections SET status = 'accepted' WHERE requester_id = pg_temp.u(3);

-- Spisy, w których wołający dostaje czyjekolwiek zdjęcie.
CREATE FUNCTION pg_temp.photos() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(split_part(call, '(', 1), ' ' ORDER BY n), '')
    FROM (VALUES
      (1, 1, 'search_people('''')'), (2, 1, 'search_chat_contacts('''')'), (3, 1, 'my_connections('''')'),
      (4, 1, 'my_connection_requests(''out'')'), (5, 2, 'connection_suggestions()'),
      (6, 2, format('connection_statuses(ARRAY[%L, %L]::uuid[])', pg_temp.u(3), pg_temp.u(5))), (7, 2, format('mutual_connections(%L)', pg_temp.u(3))),
      (8, 1, 'my_introduction_requests()'), (9, 1, 'my_profile_viewers()'), (10, 1, format('list_recommendations(%L)', pg_temp.u(1))),
      (11, 1, format('policy_item_followers(%L)', pg_temp.u(1))), (12, 1, 'search_mention_targets(''Kowalski'')'),
      (13, 1, 'get_mention_target(''szukanie-2'')')) v(n, who, call)
   WHERE pg_temp.ask(who, format('SELECT bool_or(to_jsonb(r)::text LIKE ''%%media.example%%'')::text FROM public.%s r', call)) = 'true'
$$;
UPDATE public.profiles SET hide_avatar = false WHERE tenant_id = 'ce000000-0000-0000-0000-0000000000a0';
SELECT is(pg_temp.photos(), 'search_people search_chat_contacts my_connections my_connection_requests connection_suggestions connection_statuses mutual_connections my_introduction_requests my_profile_viewers list_recommendations policy_item_followers search_mention_targets get_mention_target',
  'widoczne zdjęcie pokazuje każdy spis osób');
UPDATE public.profiles SET hide_avatar = true WHERE tenant_id = 'ce000000-0000-0000-0000-0000000000a0';
SELECT is(pg_temp.photos(), '', 'ukrytego nie pokazuje żaden, także w migawce wizyty i jako wspólny znajomy');

SELECT * FROM finish();
ROLLBACK;
