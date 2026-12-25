-- ============================================================================
-- pgTAP: komentarze ściany klubu po zmianie trybu podpisu
-- (migracja 20261221210000; wątki pilnuje club_anonymity_masking_test.sql).
--
-- Co przybija:
--   * POLUZOWANIE (tryb klubu, tryb działu, usunięcie działu): komentarz
--     złożony pod regułą Chatham House zostaje pod aliasem, alias ma tę samą
--     wartość co wcześniej, a nowy komentarz jest podpisany;
--   * ZAOSTRZENIE (te same trzy drogi): komentarz, który stał pod nazwiskiem,
--     dostaje alias z osobnej puli, więc nie wskazuje nowych komentarzy tej osoby;
--   * KOLEJKĘ: komentarz zatwierdzony po zmianie trybu nie zdradza autora
--     w powiadomieniu, wzmiance, krawędzi grafu ani w zdarzeniu;
--   * LISTĘ PROWADZĄCEGO: `club_unanswered_list` nie jest wyrocznią autorstwa.
--
-- Aktorzy: 1 administratorka, 2 autorka wpisów, 3 komentująca, 4 moderator,
-- 5 członek, NULL gość. Odczyty idą prawdziwymi rolami (anon, authenticated).
-- ============================================================================
BEGIN;
SELECT plan(34);

ALTER TABLE auth.users DISABLE TRIGGER USER;

INSERT INTO public.tenants (id, name, slug, domain)
VALUES ('cb000000-0000-0000-0000-0000000000a0', 'Wall comments', 'wall-comments', 'wall-comments.example');
INSERT INTO auth.users (id, email)
SELECT ('cb000000-0000-0000-0000-00000000000' || i)::uuid, 'cb-' || i || '@test.local' FROM generate_series(1, 5) i;
INSERT INTO public.profiles (id, tenant_id, display_name, slug, discoverable, avatar_url)
SELECT ('cb000000-0000-0000-0000-00000000000' || v.n)::uuid, 'cb000000-0000-0000-0000-0000000000a0',
       v.name, v.slug, true, 'https://example.org/' || v.slug || '.png'
  FROM (VALUES (1, 'CB Admin', 'cb-admin'), (2, 'CB Autorka', 'cb-autorka'), (3, 'CB Komentująca', 'cb-komentujaca'),
               (4, 'CB Moderator', 'cb-moderator'), (5, 'CB Członek', 'cb-czlonek')) v(n, name, slug);
INSERT INTO public.user_roles (user_id, role, tenant_id)
VALUES ('cb000000-0000-0000-0000-000000000001', 'admin', 'cb000000-0000-0000-0000-0000000000a0');
SELECT set_config('request.headers', '{"x-tenant-host":"wall-comments.example"}', true);

CREATE FUNCTION pg_temp.act_as(p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    CASE WHEN p_n IS NULL THEN ''
         ELSE json_build_object('sub', 'cb000000-0000-0000-0000-00000000000' || p_n,
                                'role', 'authenticated')::text END, true)
$$;

-- Kluby, działy, wpisy i komentarze trzymamy pod krótkimi nazwami.
CREATE TEMP TABLE cb (k text PRIMARY KEY, id uuid NOT NULL);
CREATE FUNCTION pg_temp.id(p_k text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT id FROM cb WHERE k = p_k $$;

CREATE FUNCTION pg_temp.club(p_k text, p_extra jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act_as(1);
  INSERT INTO cb SELECT p_k, public.admin_club_upsert(jsonb_build_object(
    'slug', 'cb-' || p_k, 'name_pl', 'CB ' || p_k, 'name_en', 'CB ' || p_k, 'visibility', 'public',
    'status', 'active', 'who_can_post', 'members') || p_extra);
  PERFORM public.admin_club_member_upsert(pg_temp.id(p_k), ('cb000000-0000-0000-0000-00000000000' || n)::uuid,
            CASE n WHEN 4 THEN 'moderator' ELSE 'member' END, 'active', NULL)
     FROM generate_series(2, 5) n;
END $$;
CREATE FUNCTION pg_temp.section(p_club text, p_k text, p_mode text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act_as(1);
  INSERT INTO cb SELECT p_k, public.admin_club_group_upsert(jsonb_build_object('club_id', pg_temp.id(p_club),
    'slug', 'cb-' || replace(p_k, '_', '-'), 'name_pl', 'CB ' || p_k, 'name_en', 'CB ' || p_k, 'status', 'active', 'attribution_mode', p_mode));
END $$;
-- Wpis autorki (2) sprzed dwóch dni, więc mieści się w oknie listy prowadzącego.
CREATE FUNCTION pg_temp.post(p_club text, p_section text, p_k text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act_as(2);
  INSERT INTO cb SELECT p_k, post_id FROM public.club_post_create(
    pg_temp.id(p_club), pg_temp.id(p_section), NULL, 'Wpis ' || p_k, '[]'::jsonb);
  UPDATE public.club_posts SET created_at = now() - interval '2 days' WHERE id = pg_temp.id(p_k);
END $$;
-- Komentarz cofnięty o godzinę: limit 5 na minutę liczy też fikstury.
CREATE FUNCTION pg_temp.say(p_n integer, p_post text, p_k text, p_body text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act_as(p_n);
  INSERT INTO cb SELECT p_k, comment_id FROM public.club_post_comment_create(pg_temp.id(p_post), COALESCE(p_body, 'Komentarz ' || p_k));
  UPDATE public.club_post_comments SET created_at = now() - interval '1 hour' WHERE id = pg_temp.id(p_k);
END $$;
CREATE FUNCTION pg_temp.club_mode(p_k text, p_mode text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act_as(1);
  PERFORM public.admin_club_upsert(jsonb_build_object('id', pg_temp.id(p_k), 'attribution_mode', p_mode));
END $$;
CREATE FUNCTION pg_temp.approve(p_k text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.act_as(4);
  PERFORM public.club_post_comment_moderate(pg_temp.id(p_k), 'approve');
END $$;

-- Podpis komentarza oczami osoby `p_n` (NULL = gość): 'nazwisko', '#ALIAS' albo
-- 'BŁĄD', gdy obok aliasu wychodzi cokolwiek o autorze. '-' = komentarza nie widać.
CREATE FUNCTION pg_temp.sig(p_n integer, p_post text, p_k text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v record;
BEGIN
  PERFORM pg_temp.act_as(p_n);
  PERFORM set_config('role', CASE WHEN p_n IS NULL THEN 'anon' ELSE 'authenticated' END, true);
  SELECT * INTO v FROM public.club_post_comments_list(pg_temp.id(p_post), 50) l WHERE l.id = pg_temp.id(p_k);
  PERFORM set_config('role', 'none', true);
  RETURN CASE
    WHEN v.id IS NULL THEN '-'
    WHEN v.author_name IS NOT NULL AND v.author_id IS NOT NULL AND v.author_slug IS NOT NULL
         AND v.author_avatar IS NOT NULL AND v.author_alias IS NULL THEN v.author_name
    WHEN v.author_alias ~ '^[0-9A-HJKMNP-TV-Z]{5}$'
         AND num_nonnulls(v.author_id, v.author_name, v.author_slug, v.author_avatar) = 0 THEN '#' || v.author_alias
    ELSE 'BŁĄD' END;
END $$;
-- Ten sam podpis oczami każdego: gość, członek, autorka wpisu, autorka komentarza, moderator.
CREATE FUNCTION pg_temp.sig_all(p_post text, p_k text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(DISTINCT pg_temp.sig(x.n, p_post, p_k), ' / ') FROM unnest(ARRAY[NULL, 5, 2, 3, 4]) x(n)
$$;
CREATE FUNCTION pg_temp.manage(p_post text, p_k text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_out text := '';
  v_n   integer;
BEGIN
  FOREACH v_n IN ARRAY ARRAY[NULL, 5, 2, 3, 4] LOOP
    PERFORM pg_temp.act_as(v_n);
    v_out := v_out || (SELECT CASE WHEN l.can_manage THEN 't' ELSE 'f' END
                         FROM public.club_post_comments_list(pg_temp.id(p_post), 50) l WHERE l.id = pg_temp.id(p_k));
  END LOOP;
  RETURN v_out;
END $$;
-- Podpisy zapamiętane przed zmianą trybu.
CREATE TEMP TABLE cb_was (k text PRIMARY KEY, sig text);
CREATE FUNCTION pg_temp.was(p_k text) RETURNS text LANGUAGE sql STABLE AS $$ SELECT sig FROM cb_was WHERE k = p_k $$;

-- ----------------------------------------------------------------------------
-- 1. Struktura
-- ----------------------------------------------------------------------------
SELECT col_not_null('public', 'club_post_comments', 'under_chatham',
  'komentarz zawsze pamięta, czy powstał pod regułą Chatham House');
SELECT is(
  (SELECT COALESCE(string_agg(p.proname || ':' || r.rolname, ',' ORDER BY p.proname, r.rolname), '-')
     FROM pg_proc p CROSS JOIN (VALUES ('anon'), ('authenticated')) r(rolname)
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('club_post_author_alias', 'club_post_comments_stamp_mode', 'club_post_comments_keep_chatham',
                        'club_post_comments_notify', 'tg_club_post_comments_seams')
      AND has_function_privilege(r.rolname, p.oid, 'EXECUTE')),
  '-', 'pseudonim i wyzwalacze bez EXECUTE dla klienta');

-- ----------------------------------------------------------------------------
-- 2. Poluzowanie trybu klubu
-- ----------------------------------------------------------------------------
SELECT pg_temp.club('luz', '{"attribution_mode":"chatham"}');
-- Stała sól i stały wpis dają stały alias: wartość policzona przed tą migracją.
UPDATE public.club_anonymity_salts SET salt = 'cb-stala-sol' WHERE tenant_id = 'cb000000-0000-0000-0000-0000000000a0';
INSERT INTO public.club_posts (id, tenant_id, club_id, author_id, body, created_at)
VALUES ('cb000000-0000-0000-0000-0000000000b1', 'cb000000-0000-0000-0000-0000000000a0', pg_temp.id('luz'),
        'cb000000-0000-0000-0000-000000000002', 'Wpis lw', now() - interval '2 days');
INSERT INTO cb VALUES ('lw', 'cb000000-0000-0000-0000-0000000000b1');
SELECT pg_temp.post('luz', NULL, 'lsam');
SELECT pg_temp.say(3, 'lw', 'l_dawny');
SELECT pg_temp.say(2, 'lsam', 'l_autorki');
INSERT INTO cb_was SELECT 'l_dawny', pg_temp.sig(NULL, 'lw', 'l_dawny');
INSERT INTO cb_was SELECT 'l_autorki', pg_temp.sig(NULL, 'lsam', 'l_autorki');
SELECT is(pg_temp.was('l_dawny'), '#3W7EH', 'alias pod regułą Chatham House ma dotychczasową wartość');

SELECT pg_temp.club_mode('luz', 'attributed');
SELECT pg_temp.say(3, 'lw', 'l_nowy');
SELECT is(pg_temp.sig_all('lw', 'l_dawny'), pg_temp.was('l_dawny'),
  'po poluzowaniu klubu dawny komentarz ma ten sam alias dla gościa, członka, autorek i moderatora');
SELECT is(pg_temp.sig_all('lw', 'l_nowy'), 'CB Komentująca', 'nowy komentarz bierze nowy tryb i jest podpisany');
SELECT is(pg_temp.manage('lw', 'l_dawny'), 'ffftt', 'prawo usunięcia widzi tylko autorka komentarza i moderator');

-- Wpis z jedynym komentarzem własnej autorki: przy aliasie lista prowadzącego
-- nie może mówić „nikt inny nie odpowiedział", bo to wskazuje autorkę.
SELECT pg_temp.post('luz', NULL, 'lpod');
SELECT pg_temp.say(2, 'lpod', 'l_podpisany');
SELECT pg_temp.act_as(4);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT string_agg(DISTINCT CASE item_id WHEN pg_temp.id('lsam') THEN 'alias' WHEN pg_temp.id('lpod') THEN 'podpis' END, ',')
     FROM public.club_unanswered_list(pg_temp.id('luz'), 20)),
  'podpis', 'lista prowadzącego: komentarz pod aliasem liczy się jak cudzy, podpisany dopisek autorki nie');
RESET ROLE;

-- ----------------------------------------------------------------------------
-- 3. Zaostrzenie trybu klubu i powrót
-- ----------------------------------------------------------------------------
SELECT pg_temp.club('zao', '{"attribution_mode":"attributed"}');
SELECT pg_temp.post('zao', NULL, 'zw');
SELECT pg_temp.say(3, 'zw', 'z_dawny');
SELECT pg_temp.say(3, 'zw', 'z_dawny2');
SELECT is(pg_temp.sig_all('zw', 'z_dawny'), 'CB Komentująca', 'klub jawny: komentarz pod nazwiskiem');

SELECT pg_temp.club_mode('zao', 'chatham');
SELECT pg_temp.say(3, 'zw', 'z_nowy');
INSERT INTO cb_was SELECT k, pg_temp.sig(NULL, 'zw', k) FROM (VALUES ('z_dawny'), ('z_nowy')) v(k);
SELECT ok(pg_temp.sig_all('zw', 'z_dawny') LIKE '#_____' AND pg_temp.sig_all('zw', 'z_nowy') LIKE '#_____',
  'po zaostrzeniu klubu nikt, także moderator, nie widzi nazwiska');
SELECT isnt(pg_temp.sig(NULL, 'zw', 'z_nowy'), pg_temp.sig(NULL, 'zw', 'z_dawny'),
  'nowy komentarz nie ma aliasu dawnego podpisu tej osoby');
SELECT is(pg_temp.sig(NULL, 'zw', 'z_dawny2'), pg_temp.sig(NULL, 'zw', 'z_dawny'),
  'dawne podpisy jednej osoby mają pod wpisem jeden alias');
SELECT is(pg_temp.manage('zw', 'z_nowy'), 'ffftt', 'po zaostrzeniu prawo usunięcia nie wskazuje autorki');

SELECT pg_temp.club_mode('zao', 'anonymous_allowed');
SELECT is(pg_temp.sig_all('zw', 'z_dawny') || ', ' || pg_temp.sig_all('zw', 'z_nowy'),
  'CB Komentująca, ' || pg_temp.was('z_nowy'), 'powrót do podpisów: nazwisko tylko przy komentarzu, który je miał');
SELECT pg_temp.club_mode('zao', 'chatham');
SELECT is(pg_temp.sig_all('zw', 'z_dawny') || ', ' || pg_temp.sig_all('zw', 'z_nowy'),
  pg_temp.was('z_dawny') || ', ' || pg_temp.was('z_nowy'), 'ponowne zaostrzenie: oba aliasy bez zmian');

-- ----------------------------------------------------------------------------
-- 4. Tryb działu i usunięcie działu
-- ----------------------------------------------------------------------------
SELECT pg_temp.club('dzj', '{"attribution_mode":"attributed"}');
SELECT pg_temp.club('dzc', '{"attribution_mode":"chatham"}');
SELECT pg_temp.section(v.club, v.k, v.mode)
  FROM (VALUES ('dzj', 'j_luz', 'chatham'), ('dzj', 'j_zao', 'attributed'), ('dzj', 'j_usun', 'chatham'),
               ('dzc', 'c_luz', NULL), ('dzc', 'c_zao', 'attributed'), ('dzc', 'c_usun', 'attributed')) v(club, k, mode);
SELECT pg_temp.post(v.club, v.k, 'w_' || v.k)
  FROM (VALUES ('dzj', 'j_luz'), ('dzj', 'j_zao'), ('dzj', 'j_usun'), ('dzc', 'c_luz'), ('dzc', 'c_zao'), ('dzc', 'c_usun')) v(club, k);
SELECT pg_temp.say(3, 'w_' || k, k || '_dawny')
  FROM (VALUES ('j_luz'), ('j_zao'), ('j_usun'), ('c_luz'), ('c_zao'), ('c_usun')) v(k);
INSERT INTO cb_was SELECT k || '_dawny', pg_temp.sig(NULL, 'w_' || k, k || '_dawny')
  FROM (VALUES ('j_luz'), ('j_zao'), ('j_usun'), ('c_luz'), ('c_zao'), ('c_usun')) v(k);
SELECT is(
  (SELECT string_agg(k || ':' || CASE WHEN sig LIKE '#%' THEN 'alias' ELSE sig END, ', ' ORDER BY k) FROM cb_was WHERE k ~ '^[jc]_'),
  'c_luz_dawny:alias, c_usun_dawny:CB Komentująca, c_zao_dawny:CB Komentująca, '
    || 'j_luz_dawny:alias, j_usun_dawny:alias, j_zao_dawny:CB Komentująca',
  'przed zmianą podpis idzie za trybem działu, a dział bez trybu za klubem');

SELECT pg_temp.act_as(1);
-- Tryb własny działu i powrót działu do trybu klubu (NULL): cztery zmiany.
SELECT public.admin_club_group_upsert(jsonb_build_object('id', pg_temp.id(k), 'attribution_mode', mode))
  FROM (VALUES ('j_luz', NULL), ('j_zao', 'chatham'), ('c_luz', 'attributed'), ('c_zao', NULL)) v(k, mode);
SELECT public.admin_club_group_delete(pg_temp.id(k), NULL) FROM (VALUES ('j_usun'), ('c_usun')) v(k);
SELECT is(
  (SELECT string_agg(COALESCE(g.attribution_mode, 'klub'), ',' ORDER BY v.k)
     FROM (VALUES ('j_luz'), ('j_zao'), ('j_usun'), ('c_luz'), ('c_zao'), ('c_usun')) v(k)
     JOIN public.club_posts po ON po.id = pg_temp.id('w_' || v.k)
     LEFT JOIN public.club_groups g ON g.id = po.group_id),
  'attributed,klub,klub,klub,klub,chatham', 'zmiany trybu działów i usunięcie dwóch działów doszły do skutku');
SELECT pg_temp.say(3, 'w_' || k, k || '_nowy')
  FROM (VALUES ('j_luz'), ('j_zao'), ('j_usun'), ('c_luz'), ('c_zao'), ('c_usun')) v(k);

SELECT is(pg_temp.sig_all('w_' || k, k || '_dawny'), pg_temp.was(k || '_dawny'), label)
  FROM (VALUES ('j_luz', 'dział wraca do jawnego trybu klubu: dawny alias zostaje'),
               ('c_luz', 'dział dostaje jawny tryb w klubie Chatham House: dawny alias zostaje'),
               ('j_usun', 'usunięcie poufnego działu w klubie jawnym nie odsłania autorki')) v(k, label);
SELECT is(
  (SELECT string_agg(pg_temp.sig_all('w_' || k, k || '_nowy'), ', ') FROM (VALUES ('j_luz'), ('c_luz'), ('j_usun')) v(k)),
  'CB Komentująca, CB Komentująca, CB Komentująca', 'nowe komentarze po poluzowaniu działu są podpisane');
SELECT ok(
  pg_temp.sig_all('w_' || k, k || '_dawny') LIKE '#_____' AND pg_temp.sig_all('w_' || k, k || '_nowy') LIKE '#_____'
    AND pg_temp.sig(NULL, 'w_' || k, k || '_dawny') <> pg_temp.sig(NULL, 'w_' || k, k || '_nowy'), label)
  FROM (VALUES ('j_zao', 'dział zaostrzony: dawny podpis i nowy komentarz mają różne aliasy'),
               ('c_zao', 'dział wraca do trybu Chatham House klubu: różne aliasy'),
               ('c_usun', 'usunięcie jawnego działu w klubie Chatham House: różne aliasy')) v(k, label);

-- ----------------------------------------------------------------------------
-- 5. Kolejka: zatwierdzenie po poluzowaniu
-- ----------------------------------------------------------------------------
SELECT pg_temp.club('kol', '{"attribution_mode":"chatham","moderation_mode":"pre"}');
SELECT pg_temp.post('kol', NULL, 'kw');
SELECT pg_temp.say(3, 'kw', 'k_czeka', 'Zobacz, @cb-czlonek');
INSERT INTO cb_was SELECT 'k_czeka', pg_temp.sig(4, 'kw', 'k_czeka');
SELECT pg_temp.club_mode('kol', 'attributed');
SELECT is(pg_temp.sig(4, 'kw', 'k_czeka') || ' ' || pg_temp.sig(5, 'kw', 'k_czeka'), pg_temp.was('k_czeka') || ' -',
  'kolejka po poluzowaniu: moderator widzi alias, członek nic');
SELECT pg_temp.approve('k_czeka');
SELECT is(pg_temp.sig_all('kw', 'k_czeka'), pg_temp.was('k_czeka'), 'zatwierdzony po poluzowaniu zostaje pod aliasem');
SELECT is(
  (SELECT string_agg(title_pl || ' / ' || title_en, ', ' ORDER BY title_pl) FROM public.notifications
    WHERE href = '/club/cb-kol?post=' || pg_temp.id('kw')),
  'Uczestnik dyskusji skomentował(a) Twój wpis / A participant commented on your post, '
    || 'Uczestnik dyskusji wspomniał(a) o Tobie / Uczestnik dyskusji mentioned you',
  'powiadomienia autorki wpisu i osoby wzmiankowanej nie podają nazwiska');
SELECT is(
  (SELECT string_agg(COALESCE(created_by::text, 'brak'), ',') FROM public.cross_references
    WHERE source_type = 'club_post_comment' AND source_id = pg_temp.id('k_czeka')::text),
  'brak', 'krawędź wzmianki bez aktora');
SELECT is(
  (SELECT string_agg(event_type || ':' || COALESCE(actor_id::text, 'brak') || ':' || COALESCE(payload->>'actor_id', 'brak'), ',' ORDER BY event_type)
     FROM public.domain_events WHERE aggregate_type = 'club_post_comment' AND aggregate_id = pg_temp.id('k_czeka')::text),
  'club_post_comment.created.v1:brak:brak,mention.created.v1:brak:brak', 'zdarzenia komentarza i wzmianki bez aktora');

-- ----------------------------------------------------------------------------
-- 6. Kolejka: zatwierdzenie po zaostrzeniu
-- ----------------------------------------------------------------------------
SELECT pg_temp.club('kz', '{"attribution_mode":"attributed","moderation_mode":"pre"}');
SELECT pg_temp.section('kz', 'kz_dzial', 'attributed');
SELECT pg_temp.section('kz', 'kz_usun', 'attributed');
SELECT pg_temp.post('kz', s, w) FROM (VALUES (NULL, 'kzw'), ('kz_dzial', 'kzd'), ('kz_usun', 'kzu')) v(s, w);
SELECT pg_temp.say(3, w, w || '_dawny') FROM (VALUES ('kzw'), ('kzd'), ('kzu')) v(w);
SELECT pg_temp.approve(w || '_dawny') FROM (VALUES ('kzw'), ('kzd'), ('kzu')) v(w);
SELECT pg_temp.say(3, w, w || '_czeka') FROM (VALUES ('kzw'), ('kzd'), ('kzu')) v(w);
-- Podpis zapisujemy zaraz po każdej zmianie: każda z trzech dróg musi zadziałać
-- sama, a nie dopiero przy następnej zmianie w tym samym klubie.
SELECT pg_temp.club_mode('kz', 'chatham');
INSERT INTO cb_was SELECT 'kzw_czeka', pg_temp.sig(4, 'kzw', 'kzw_czeka');
SELECT pg_temp.act_as(1);
SELECT public.admin_club_group_upsert(jsonb_build_object('id', pg_temp.id('kz_dzial'), 'attribution_mode', 'chatham'));
INSERT INTO cb_was SELECT 'kzd_czeka', pg_temp.sig(4, 'kzd', 'kzd_czeka');
SELECT pg_temp.act_as(1);
SELECT public.admin_club_group_delete(pg_temp.id('kz_usun'), NULL);
INSERT INTO cb_was SELECT 'kzu_czeka', pg_temp.sig(4, 'kzu', 'kzu_czeka');
SELECT is(
  (SELECT string_agg(v.w || '_' || x.s || ':' || (e.actor_id IS NULL), ',' ORDER BY x.s, v.w)
     FROM (VALUES ('kzw'), ('kzd'), ('kzu')) v(w) CROSS JOIN (VALUES ('czeka'), ('dawny')) x(s)
     JOIN public.domain_events e ON e.aggregate_type = 'club_post_comment' AND e.event_type = 'club_post_comment.created.v1'
      AND e.aggregate_id = pg_temp.id(v.w || '_' || x.s)::text),
  'kzd_czeka:true,kzu_czeka:true,kzw_czeka:true,kzd_dawny:false,kzu_dawny:false,kzw_dawny:false',
  'zdarzenie komentarza z kolejki traci aktora, zdarzenie komentarza podpisanego nie');
SELECT pg_temp.say(3, w, w || '_nowy') FROM (VALUES ('kzw'), ('kzd'), ('kzu')) v(w);
SELECT pg_temp.approve(w || '_' || s) FROM (VALUES ('kzw'), ('kzd'), ('kzu')) v(w) CROSS JOIN (VALUES ('czeka'), ('nowy')) x(s);
SELECT is(
  pg_temp.sig_all(w, w || '_czeka') || ' ' || (pg_temp.sig(NULL, w, w || '_czeka') <> pg_temp.sig(NULL, w, w || '_dawny')),
  pg_temp.was(w || '_czeka') || ' true', label)
  FROM (VALUES ('kzw', 'klub zaostrzony: komentarz z kolejki nie dostaje aliasu dawnych podpisów'),
               ('kzd', 'dział zaostrzony: komentarz z kolejki nie dostaje aliasu dawnych podpisów'),
               ('kzu', 'usunięty dział: komentarz z kolejki nie dostaje aliasu dawnych podpisów')) v(w, label);
SELECT is(
  (SELECT string_agg((pg_temp.sig(NULL, w, w || '_czeka') = pg_temp.sig(NULL, w, w || '_nowy'))::text, ',')
     FROM (VALUES ('kzw'), ('kzd'), ('kzu')) v(w)),
  'false,false,false', 'moderator znał autorkę komentarza z kolejki, więc jego alias nie wskazuje jej nowych komentarzy');

-- ----------------------------------------------------------------------------
-- 7. Strażnik nawrotu
-- ----------------------------------------------------------------------------
-- Funkcja, która czyta autora komentarza ściany, musi znać regułę, pod którą
-- komentarz powstał. Wyjątki pytają wyłącznie o samego wołającego (limity
-- tempa, własny komentarz), o prawo odbiorcy wzmianki, o liczbę komentarzy
-- (`club_posts_list`; `author_id` jest tam autorem wpisu) albo o blokadę między
-- autorem a wspomnianą osobą (`_club_source_author_blocked`: sama odpowiedź
-- tak/nie, tylko dla serwera, nikomu nie wraca).
SELECT is(
  (SELECT COALESCE(string_agg(p.proname, ',' ORDER BY p.proname), '-')
     FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.prosrc ~ 'club_post_comments' AND p.prosrc ~ 'author_id' AND p.prosrc !~ 'under_chatham'
      AND p.proname NOT IN ('_club_source_author_blocked', 'club_autojoin_author', 'club_mention_visible_to',
                            'club_post_comment_create', 'club_post_comment_delete', 'club_post_comment_moderate', 'club_posts_list')),
  '-', 'żadna funkcja nie liczy podpisu komentarza z samego trybu wpisu');

SELECT * FROM finish();
ROLLBACK;
