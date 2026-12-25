-- pgTAP: termin zaplanowanego wpisu i strony zmienia tylko osoba z prawem publikacji
-- (migracja 20261225100200_scheduled_publish_at_requires_publisher.sql).
--
-- Defekt: enforce_post_workflow() pytała o can_publish_content() tylko przy zmianie statusu,
-- więc redaktor albo autor przestawiał publish_at zaplanowanej pozycji na teraz, a cron
-- publikował ją w ciągu minuty. Test pilnuje też, że cron dalej publikuje.
--
-- Konto z samą rolą super_admin ma prawo publikacji, ale nie ma go w polityce UPDATE
-- na posts i pages (stan zastany) - dlatego `super=0`.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(12);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed: dwaj najemcy i wszystkie role ──────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('5a030000-0000-4000-8000-0000000000a0', 'publish-at-a', 'publish-at A'),
  ('5a030000-0000-4000-8000-0000000000b0', 'publish-at-b', 'publish-at B');

-- super_* mają WYŁĄCZNIE rolę super_admin: tak zostawia konto change_user_role.
CREATE TEMP TABLE aktor (lp int PRIMARY KEY, nazwa text UNIQUE, id uuid, najemca uuid, rola public.app_role)
  ON COMMIT DROP;
INSERT INTO aktor VALUES
  (1, 'admin',    '5a030000-0000-4000-8000-000000000001', '5a030000-0000-4000-8000-0000000000a0', 'admin'),
  (2, 'redaktor', '5a030000-0000-4000-8000-000000000002', '5a030000-0000-4000-8000-0000000000a0', 'editor'),
  (3, 'autor',    '5a030000-0000-4000-8000-000000000003', '5a030000-0000-4000-8000-0000000000a0', 'author'),
  (4, 'autor2',   '5a030000-0000-4000-8000-000000000004', '5a030000-0000-4000-8000-0000000000a0', 'author'),
  (5, 'czytelnik','5a030000-0000-4000-8000-000000000005', '5a030000-0000-4000-8000-0000000000a0', NULL),
  (6, 'super',    '5a030000-0000-4000-8000-000000000006', '5a030000-0000-4000-8000-0000000000a0', 'super_admin'),
  (7, 'admin_b',  '5a030000-0000-4000-8000-000000000007', '5a030000-0000-4000-8000-0000000000b0', 'admin'),
  (8, 'super_b',  '5a030000-0000-4000-8000-000000000008', '5a030000-0000-4000-8000-0000000000b0', 'super_admin');

INSERT INTO auth.users (id, email) SELECT id, nazwa || '@publish-at.test' FROM aktor;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
  SELECT id, nazwa || '@publish-at.test', nazwa, najemca FROM aktor;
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

INSERT INTO public.pages (id, tenant_id, slug, title_pl, author_id, status, publish_at) VALUES
  ('5a030000-0000-4000-8000-0000000000d0', '5a030000-0000-4000-8000-0000000000a0', 'publish-at-kategoria', 'Strona nadrzędna', '5a030000-0000-4000-8000-000000000001', 'draft', NULL),
  ('5a030000-0000-4000-8000-0000000000d1', '5a030000-0000-4000-8000-0000000000a0', 'publish-at-plan', 'Zaplanowana', '5a030000-0000-4000-8000-000000000003', 'scheduled', now() + interval '7 days'),
  ('5a030000-0000-4000-8000-0000000000d2', '5a030000-0000-4000-8000-0000000000a0', 'publish-at-szkic', 'Szkic', '5a030000-0000-4000-8000-000000000003', 'draft', NULL);
INSERT INTO public.posts (id, tenant_id, slug, title_pl, author_id, status, publish_at, parent_page_id) VALUES
  ('5a030000-0000-4000-8000-0000000000e1', '5a030000-0000-4000-8000-0000000000a0', 'publish-at-plan', 'Zaplanowany', '5a030000-0000-4000-8000-000000000003', 'scheduled', now() + interval '7 days', '5a030000-0000-4000-8000-0000000000d0'),
  ('5a030000-0000-4000-8000-0000000000e2', '5a030000-0000-4000-8000-0000000000a0', 'publish-at-szkic', 'Szkic', '5a030000-0000-4000-8000-000000000003', 'draft', NULL, '5a030000-0000-4000-8000-0000000000d0');

-- ── posts ────────────────────────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$UPDATE public.posts SET publish_at = now() WHERE id = '5a030000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=42501 autor=42501 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'posts: termin zaplanowanej pozycji przesuwa tylko osoba z prawem publikacji');
SELECT is(
  pg_temp.role($$UPDATE public.posts SET title_pl = 'Nowy tytuł', status = status, publish_at = publish_at
                  WHERE id = '5a030000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'posts: zapis całego formularza z tym samym terminem przechodzi redaktorowi i autorowi');
SELECT is(
  pg_temp.role($$UPDATE public.posts SET status = 'draft', publish_at = NULL WHERE id = '5a030000-0000-4000-8000-0000000000e1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'posts: cofnięcie do szkicu bez zmian');
SELECT is(
  pg_temp.role($$UPDATE public.posts SET publish_at = now() + interval '3 days' WHERE id = '5a030000-0000-4000-8000-0000000000e2'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'posts: proponowany termin szkicu dalej ustawia redaktor i autor');
SELECT is(
  pg_temp.role($$UPDATE public.posts SET status = 'scheduled', publish_at = now() WHERE id = '5a030000-0000-4000-8000-0000000000e2'$$),
  'admin=1 redaktor=42501 autor=42501 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'posts: samo zaplanowanie nadal wymaga prawa publikacji');

-- ── pages (ten sam wyzwalacz) ────────────────────────────────────────────────
SELECT is(
  pg_temp.role($$UPDATE public.pages SET publish_at = now() WHERE id = '5a030000-0000-4000-8000-0000000000d1'$$),
  'admin=1 redaktor=42501 autor=42501 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'pages: termin zaplanowanej pozycji przesuwa tylko osoba z prawem publikacji');
SELECT is(
  pg_temp.role($$UPDATE public.pages SET title_pl = 'Nowy tytuł', status = status, publish_at = publish_at
                  WHERE id = '5a030000-0000-4000-8000-0000000000d1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'pages: zapis całego formularza z tym samym terminem przechodzi redaktorowi i autorowi');
SELECT is(
  pg_temp.role($$UPDATE public.pages SET status = 'draft', publish_at = NULL WHERE id = '5a030000-0000-4000-8000-0000000000d1'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'pages: cofnięcie do szkicu bez zmian');
SELECT is(
  pg_temp.role($$UPDATE public.pages SET publish_at = now() + interval '3 days' WHERE id = '5a030000-0000-4000-8000-0000000000d2'$$),
  'admin=1 redaktor=1 autor=1 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'pages: proponowany termin szkicu dalej ustawia redaktor i autor');
SELECT is(
  pg_temp.role($$UPDATE public.pages SET status = 'scheduled', publish_at = now() WHERE id = '5a030000-0000-4000-8000-0000000000d2'$$),
  'admin=1 redaktor=42501 autor=42501 autor2=0 czytelnik=0 super=0 admin_b=0 super_b=0',
  'pages: samo zaplanowanie nadal wymaga prawa publikacji');

-- ── Własny cron i service_role działają bez auth.uid() ───────────────────────
UPDATE public.posts SET publish_at = now() - interval '1 minute' WHERE id = '5a030000-0000-4000-8000-0000000000e1';
UPDATE public.pages SET publish_at = now() - interval '1 minute' WHERE id = '5a030000-0000-4000-8000-0000000000d1';
SELECT public.publish_due_posts();
SELECT public.publish_due_pages();
SELECT is(
  (SELECT status::text FROM public.posts WHERE id = '5a030000-0000-4000-8000-0000000000e1'), 'published',
  'publish_due_posts() dalej publikuje wpis, którego termin minął');
SELECT is(
  (SELECT status::text FROM public.pages WHERE id = '5a030000-0000-4000-8000-0000000000d1'), 'published',
  'publish_due_pages() dalej publikuje stronę, której termin minął');

SELECT * FROM finish();
ROLLBACK;
