-- pgTAP: listę wykluczeń e-mail zmienia administrator albo redaktor
-- (migracja 20261224100600_email_suppression_admin_or_editor.sql).
--
-- Defekt: email_suppression_add i email_suppression_release sprawdzały is_staff(), więc autor
-- przywracał wysyłkę osobie, która się wypisała. Test uruchamia prawdziwe przywrócenie i sprawdza
-- stan subskrybenta, nie tylko odmowę.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(6);

ALTER TABLE auth.users DISABLE TRIGGER USER;

-- ── Seed: dwaj najemcy i wszystkie role ──────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('5a070000-0000-4000-8000-0000000000a0', 'supp-role-a', 'supp-role A'),
  ('5a070000-0000-4000-8000-0000000000b0', 'supp-role-b', 'supp-role B');

-- super_* mają WYŁĄCZNIE rolę super_admin: tak zostawia konto change_user_role.
CREATE TEMP TABLE aktor (lp int PRIMARY KEY, nazwa text UNIQUE, id uuid, najemca uuid, rola public.app_role)
  ON COMMIT DROP;
INSERT INTO aktor VALUES
  (1, 'admin',    '5a070000-0000-4000-8000-000000000001', '5a070000-0000-4000-8000-0000000000a0', 'admin'),
  (2, 'redaktor', '5a070000-0000-4000-8000-000000000002', '5a070000-0000-4000-8000-0000000000a0', 'editor'),
  (3, 'autor',    '5a070000-0000-4000-8000-000000000003', '5a070000-0000-4000-8000-0000000000a0', 'author'),
  (4, 'autor2',   '5a070000-0000-4000-8000-000000000004', '5a070000-0000-4000-8000-0000000000a0', 'author'),
  (5, 'czytelnik','5a070000-0000-4000-8000-000000000005', '5a070000-0000-4000-8000-0000000000a0', NULL),
  (6, 'super',    '5a070000-0000-4000-8000-000000000006', '5a070000-0000-4000-8000-0000000000a0', 'super_admin'),
  (7, 'admin_b',  '5a070000-0000-4000-8000-000000000007', '5a070000-0000-4000-8000-0000000000b0', 'admin'),
  (8, 'super_b',  '5a070000-0000-4000-8000-000000000008', '5a070000-0000-4000-8000-0000000000b0', 'super_admin');

INSERT INTO auth.users (id, email) SELECT id, nazwa || '@supp-role.test' FROM aktor;
INSERT INTO public.profiles (id, email, display_name, tenant_id)
  SELECT id, nazwa || '@supp-role.test', nazwa, najemca FROM aktor;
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

INSERT INTO public.newsletter_subscribers (id, tenant_id, email, status, unsubscribed_at) VALUES
  ('5a070000-0000-4000-8000-0000000000c1', '5a070000-0000-4000-8000-0000000000a0', 'wypisana@supp-role.test', 'unsubscribed', now());
INSERT INTO public.email_suppressions (id, tenant_id, email, reason, scope, source, provider)
VALUES ('5a070000-0000-4000-8000-0000000000c2', '5a070000-0000-4000-8000-0000000000a0', 'wypisana@supp-role.test', 'unsubscribe', 'permanent', 'manual', 'manual')
ON CONFLICT (tenant_id, email_norm) DO UPDATE SET id = EXCLUDED.id;

SELECT is(
  pg_temp.role($$SELECT public.email_suppression_release('5a070000-0000-4000-8000-0000000000c2', true)$$),
  'admin=1 redaktor=1 autor=42501 autor2=42501 czytelnik=42501 super=42501 admin_b=P0002 super_b=42501',
  'blokadę zdejmuje administrator albo redaktor najemcy; autor nie, obcy najemca jej nie widzi');
SELECT is(
  pg_temp.role($$SELECT public.email_suppression_add('nowy@supp-role.test', 'manual')$$),
  'admin=1 redaktor=1 autor=42501 autor2=42501 czytelnik=42501 super=42501 admin_b=1 super_b=42501',
  'adres dopisuje administrator albo redaktor, każdy do listy własnego najemcy');

-- ── Skutek, nie tylko odmowa ─────────────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"sub":"5a070000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.email_suppression_release('5a070000-0000-4000-8000-0000000000c2', true)$$, '42501', 'forbidden',
  'autor dostaje błąd, a nie ciche zero zmian');
RESET ROLE;
SELECT is(
  (SELECT status::text FROM public.newsletter_subscribers WHERE id = '5a070000-0000-4000-8000-0000000000c1'), 'unsubscribed',
  'po próbie autora osoba wypisana zostaje wypisana');
SELECT set_config('request.jwt.claims', '{"sub":"5a070000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.email_suppression_release('5a070000-0000-4000-8000-0000000000c2', true)$$,
  'redaktor przywraca wysyłkę');
RESET ROLE;
SELECT is(
  (SELECT status::text FROM public.newsletter_subscribers WHERE id = '5a070000-0000-4000-8000-0000000000c1'), 'subscribed',
  'przywrócenie przez redaktora naprawdę zmienia subskrybenta');

SELECT * FROM finish();
ROLLBACK;
