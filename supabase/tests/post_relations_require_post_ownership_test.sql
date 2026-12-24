-- pgTAP: autor zmienia powiązania i relację na żywo tylko własnego wpisu
-- (migracja 20261224100300_post_relations_require_post_ownership.sql).
--
-- Defekt: tabele zależne od wpisu sprawdzały samą rolę, więc `autor2` podmieniał współautorów,
-- kategorie, tagi, programy, regiony, cykl, historię zmian i relację na żywo wpisu, którego nie
-- wolno mu edytować. Wpis testowy należy do `autor`, a `autor2` jest jego WSPÓŁAUTOREM: reguła
-- serwera (polityka UPDATE na posts) nie daje współautorowi prawa edycji i tu jest tak samo.
--
-- Konto z samą rolą super_admin nie ma zapisu w polityce posts (stan zastany), stąd `super=0`.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(28);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed: dwaj najemcy i wszystkie role ──────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('5a040000-0000-4000-8000-0000000000a0', 'post-rel-a', 'post-rel A'),
  ('5a040000-0000-4000-8000-0000000000b0', 'post-rel-b', 'post-rel B');

-- super_* mają WYŁĄCZNIE rolę super_admin: tak zostawia konto change_user_role.
CREATE TEMP TABLE aktor (lp int PRIMARY KEY, nazwa text UNIQUE, id uuid, najemca uuid, rola public.app_role)
  ON COMMIT DROP;
INSERT INTO aktor VALUES
  (1, 'admin',    '5a040000-0000-4000-8000-000000000001', '5a040000-0000-4000-8000-0000000000a0', 'admin'),
  (2, 'redaktor', '5a040000-0000-4000-8000-000000000002', '5a040000-0000-4000-8000-0000000000a0', 'editor'),
  (3, 'autor',    '5a040000-0000-4000-8000-000000000003', '5a040000-0000-4000-8000-0000000000a0', 'author'),
  (4, 'autor2',   '5a040000-0000-4000-8000-000000000004', '5a040000-0000-4000-8000-0000000000a0', 'author'),
  (5, 'czytelnik','5a040000-0000-4000-8000-000000000005', '5a040000-0000-4000-8000-0000000000a0', NULL),
  (6, 'super',    '5a040000-0000-4000-8000-000000000006', '5a040000-0000-4000-8000-0000000000a0', 'super_admin'),
  (7, 'admin_b',  '5a040000-0000-4000-8000-000000000007', '5a040000-0000-4000-8000-0000000000b0', 'admin'),
  (8, 'super_b',  '5a040000-0000-4000-8000-000000000008', '5a040000-0000-4000-8000-0000000000b0', 'super_admin');

INSERT INTO auth.users (id, email) SELECT id, nazwa || '@post-rel.test' FROM aktor;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
  SELECT id, nazwa || '@post-rel.test', nazwa, najemca FROM aktor;
INSERT INTO public.user_roles (user_id, role, tenant_id)
  SELECT id, rola, najemca FROM aktor WHERE rola IS NOT NULL;

-- Próba: polecenie wykonane rolą authenticated jako dany aktor, bez śladu w bazie.
-- Zwraca liczbę wierszy albo SQLSTATE. Cofnięcie własnym wyjątkiem sprawia, że kolejne
-- próby zawsze widzą ten sam stan. `{ja}` w poleceniu to identyfikator aktora.
CREATE FUNCTION pg_temp.proba(p_kto text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_id uuid; v_n bigint; v_wynik text;
BEGIN
  SELECT id INTO STRICT v_id FROM aktor WHERE nazwa = p_kto;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  BEGIN
    SET LOCAL ROLE authenticated;
    EXECUTE replace(p_sql, '{ja}', v_id::text);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'ZZ999';
  EXCEPTION
    WHEN SQLSTATE 'ZZ999' THEN v_wynik := v_n::text;
    WHEN OTHERS THEN v_wynik := SQLSTATE;
  END;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_wynik;
END $$;

-- Ta sama próba dla wszystkich ról naraz, w stałej kolejności.
CREATE FUNCTION pg_temp.role(p_sql text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(nazwa || '=' || pg_temp.proba(nazwa, p_sql), ' ' ORDER BY lp) FROM aktor
$$;

INSERT INTO public.pages (id, tenant_id, slug, title_pl, author_id, status) VALUES
  ('5a040000-0000-4000-8000-0000000000d0', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-kategoria', 'Strona nadrzędna', '5a040000-0000-4000-8000-000000000001', 'draft');
-- Szkic, żeby odczyt nie szedł przez polityki "public read".
INSERT INTO public.posts (id, tenant_id, slug, title_pl, author_id, status, parent_page_id) VALUES
  ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-wpis', 'Wpis autora', '5a040000-0000-4000-8000-000000000003', 'draft', '5a040000-0000-4000-8000-0000000000d0');
INSERT INTO public.categories (id, tenant_id, slug, name_pl, name_en) VALUES
  ('5a040000-0000-4000-8000-0000000000c1', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-k1', 'K1', 'K1'), ('5a040000-0000-4000-8000-0000000000c2', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-k2', 'K2', 'K2');
INSERT INTO public.tags (id, tenant_id, slug, name) VALUES
  ('5a040000-0000-4000-8000-000000000071', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-t1', 'T1'), ('5a040000-0000-4000-8000-000000000072', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-t2', 'T2');
INSERT INTO public.programs (id, tenant_id, slug, name_pl, name_en) VALUES
  ('5a040000-0000-4000-8000-000000000061', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-p1', 'P1', 'P1'), ('5a040000-0000-4000-8000-000000000062', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-p2', 'P2', 'P2');
INSERT INTO public.regions (id, tenant_id, slug, name_pl, name_en) VALUES
  ('5a040000-0000-4000-8000-000000000091', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-r1', 'R1', 'R1'), ('5a040000-0000-4000-8000-000000000092', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-r2', 'R2', 'R2');
INSERT INTO public.series (id, tenant_id, slug, name_pl) VALUES
  ('5a040000-0000-4000-8000-000000000081', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-s1', 'S1');

INSERT INTO public.post_authors (post_id, user_id)       VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-000000000004');
INSERT INTO public.post_categories (post_id, category_id) VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-0000000000c1');
INSERT INTO public.post_tags (post_id, tag_id)            VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-000000000071');
INSERT INTO public.post_programs (post_id, program_id)    VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-000000000061');
INSERT INTO public.post_regions (post_id, region_id)      VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-000000000091');
INSERT INTO public.post_series (post_id, series_id)       VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-000000000081');
INSERT INTO public.post_changelog (tenant_id, post_id, note_pl)
  VALUES ('5a040000-0000-4000-8000-0000000000a0', '5a040000-0000-4000-8000-0000000000e1', 'Poprawka');
INSERT INTO public.live_blog_entries (tenant_id, post_id, block_id, title)
  VALUES ('5a040000-0000-4000-8000-0000000000a0', '5a040000-0000-4000-8000-0000000000e1', 'relacja', 'Wejście');

-- ── can_edit_post() jest lustrem polityki UPDATE na posts ────────────────────
SELECT is(
  pg_temp.role($$SELECT 1 WHERE public.can_edit_post('5a040000-0000-4000-8000-0000000000e1')$$),
  pg_temp.role($$UPDATE public.posts SET title_pl = 'X' WHERE id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'can_edit_post() daje ten sam wynik, co prawdziwy zapis wpisu, dla każdej roli');
SELECT is(
  (SELECT has_function_privilege('anon', p.oid, 'EXECUTE') FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'can_edit_post'),
  false,
  'gość nie może pytać can_edit_post()');

-- ── Powiązania wpisu ─────────────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$INSERT INTO public.post_authors (post_id, user_id) VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-000000000001')$$),
  'admin=1 redaktor=1 autor=1 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'post_authors: dopisać powiązanie może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$DELETE FROM public.post_authors WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_authors: usunąć powiązanie może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.post_authors WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_authors: powiązania szkicu czyta cała redakcja najemcy, jak dotąd');
SELECT is(
  pg_temp.role($$UPDATE public.post_authors SET sort_order = 9 WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_authors: kolejność autorów zmienia administrator, redaktor i autor TEGO wpisu');

SELECT is(
  pg_temp.role($$INSERT INTO public.post_categories (post_id, category_id) VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-0000000000c2')$$),
  'admin=1 redaktor=1 autor=1 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'post_categories: dopisać powiązanie może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$DELETE FROM public.post_categories WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_categories: usunąć powiązanie może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.post_categories WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_categories: powiązania szkicu czyta cała redakcja najemcy, jak dotąd');

SELECT is(
  pg_temp.role($$INSERT INTO public.post_tags (post_id, tag_id) VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-000000000072')$$),
  'admin=1 redaktor=1 autor=1 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'post_tags: dopisać powiązanie może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$DELETE FROM public.post_tags WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_tags: usunąć powiązanie może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.post_tags WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_tags: powiązania szkicu czyta cała redakcja najemcy, jak dotąd');

SELECT is(
  pg_temp.role($$INSERT INTO public.post_programs (post_id, program_id) VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-000000000062')$$),
  'admin=1 redaktor=1 autor=1 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'post_programs: dopisać powiązanie może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$DELETE FROM public.post_programs WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_programs: usunąć powiązanie może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.post_programs WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_programs: powiązania szkicu czyta cała redakcja najemcy, jak dotąd');

SELECT is(
  pg_temp.role($$INSERT INTO public.post_regions (post_id, region_id) VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-000000000092')$$),
  'admin=1 redaktor=1 autor=1 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'post_regions: dopisać powiązanie może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$DELETE FROM public.post_regions WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_regions: usunąć powiązanie może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.post_regions WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_regions: powiązania szkicu czyta cała redakcja najemcy, jak dotąd');

-- ── Cykl i historia zmian ────────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$INSERT INTO public.post_series (post_id, series_id, part_number)
                 VALUES ('5a040000-0000-4000-8000-0000000000e1', '5a040000-0000-4000-8000-000000000081', 4)
                 ON CONFLICT (post_id) DO UPDATE SET part_number = EXCLUDED.part_number$$),
  'admin=1 redaktor=1 autor=1 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'post_series: zapis z edytora wpisu (upsert) działa administratorowi, redaktorowi i autorowi TEGO wpisu');
SELECT is(
  pg_temp.role($$DELETE FROM public.post_series WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_series: wypisać wpis z cyklu może administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$SELECT 1 FROM public.post_series WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_series: cykl szkicu czyta cała redakcja najemcy, jak dotąd');
SELECT is(
  pg_temp.role($$INSERT INTO public.post_changelog (tenant_id, post_id, note_pl)
                 VALUES ('5a040000-0000-4000-8000-0000000000a0', '5a040000-0000-4000-8000-0000000000e1', 'Wpis w historii')$$),
  'admin=1 redaktor=1 autor=1 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'post_changelog: publiczną historię zmian dopisuje administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$DELETE FROM public.post_changelog WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'post_changelog: kasuje administrator, redaktor i autor TEGO wpisu');

-- ── Relacja na żywo ──────────────────────────────────────────────────────────
-- Relację prowadzi się na wpisie opublikowanym; odczyt idzie wtedy polityką publiczną.
UPDATE public.posts SET status = 'published', published_at = now() WHERE id = '5a040000-0000-4000-8000-0000000000e1';
SELECT is(
  pg_temp.role($$INSERT INTO public.live_blog_entries (tenant_id, post_id, block_id, title)
                 VALUES ('5a040000-0000-4000-8000-0000000000a0', '5a040000-0000-4000-8000-0000000000e1', 'relacja', 'Nowe wejście')$$),
  'admin=1 redaktor=1 autor=1 autor2=42501 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'live_blog_entries: wejście dodaje administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$UPDATE public.live_blog_entries SET title = 'X' WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'live_blog_entries: wejście zmienia administrator, redaktor i autor TEGO wpisu');
SELECT is(
  pg_temp.role($$DELETE FROM public.live_blog_entries WHERE post_id = '5a040000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'live_blog_entries: wejście kasuje administrator, redaktor i autor TEGO wpisu');

-- ── Autor dalej zakłada własny wpis z powiązaniami (createPost, duplicatePost) ─
SELECT is(
  pg_temp.role($$WITH wpis AS (
      INSERT INTO public.posts (id, tenant_id, slug, title_pl, author_id, status, parent_page_id)
      VALUES ('5a040000-0000-4000-8000-0000000000ef', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-nowy', 'Nowy', '{ja}', 'draft', '5a040000-0000-4000-8000-0000000000d0') RETURNING id)
    SELECT id FROM wpis$$),
  'admin=1 redaktor=1 autor=1 autor2=1 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'nowy własny wpis zakłada każda osoba z redakcji');
INSERT INTO public.posts (id, tenant_id, slug, title_pl, author_id, status, parent_page_id) VALUES
  ('5a040000-0000-4000-8000-0000000000ee', '5a040000-0000-4000-8000-0000000000a0', 'post-rel-autora2', 'Wpis autora2', '5a040000-0000-4000-8000-000000000004', 'draft', '5a040000-0000-4000-8000-0000000000d0');
SELECT is(
  pg_temp.role($$INSERT INTO public.post_categories (post_id, category_id) VALUES ('5a040000-0000-4000-8000-0000000000ee', '5a040000-0000-4000-8000-0000000000c1')$$),
  'admin=1 redaktor=1 autor=42501 autor2=1 czytelnik=42501 super=42501 admin_b=42501 super_b=42501',
  'we własnym wpisie autor2 ustawia kategorie, a autor już nie');

SELECT * FROM finish();
ROLLBACK;
