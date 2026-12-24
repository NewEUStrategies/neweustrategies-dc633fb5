-- pgTAP: rejestr zgód newslettera idzie za stanem zapisu, a decyzje personelu zostawiają wpis
-- (migracje 20261224104100_newsletter_consent_log_follows_status.sql
--  20261224104200_staff_consent_grant_with_evidence.sql,
--  20261224104400_suppression_release_restores_with_evidence.sql).
--
-- Defekt: każdy INSERT subskrybenta - także oczekującego i wypisanego - dawał wpis „tak";
-- „Przywróć" i zbiorcze „Zgoda: TAK" w CRM nie dawały wpisu wcale.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(23);

ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name) VALUES
  ('c4b00000-0000-4000-8000-0000000000a0', 'cr-cons-a', 'cr-cons A'),
  ('c4b00000-0000-4000-8000-0000000000b0', 'cr-cons-b', 'cr-cons B');
INSERT INTO auth.users (id, email) VALUES
  ('c4b00000-0000-4000-8000-000000000001', 'redaktor@cr-cons.test'),
  ('c4b00000-0000-4000-8000-000000000002', 'autor@cr-cons.test'),
  ('c4b00000-0000-4000-8000-000000000003', 'admin-b@cr-cons.test');
INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('c4b00000-0000-4000-8000-000000000001', 'redaktor@cr-cons.test', 'Redaktor', 'c4b00000-0000-4000-8000-0000000000a0'),
  ('c4b00000-0000-4000-8000-000000000002', 'autor@cr-cons.test', 'Autor', 'c4b00000-0000-4000-8000-0000000000a0'),
  ('c4b00000-0000-4000-8000-000000000003', 'admin-b@cr-cons.test', 'Admin B', 'c4b00000-0000-4000-8000-0000000000b0');
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('c4b00000-0000-4000-8000-000000000001', 'editor', 'c4b00000-0000-4000-8000-0000000000a0'),
  ('c4b00000-0000-4000-8000-000000000002', 'author', 'c4b00000-0000-4000-8000-0000000000a0'),
  ('c4b00000-0000-4000-8000-000000000003', 'admin', 'c4b00000-0000-4000-8000-0000000000b0');

CREATE FUNCTION pg_temp.wpisy(p_email text, p_given boolean DEFAULT true) RETURNS integer LANGUAGE sql AS $$
  SELECT count(*)::int FROM public.crm_consent_log
   WHERE tenant_id = 'c4b00000-0000-4000-8000-0000000000a0' AND lower(email) = p_email AND given = p_given
$$;
CREATE FUNCTION pg_temp.jako(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE p_sql INTO v;
  EXCEPTION WHEN OTHERS THEN v := SQLSTATE;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v;
END $$;
CREATE FUNCTION pg_temp.zgoda(p_tekst text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_array(jsonb_build_object('key', 'newsletter', 'text', p_tekst, 'version', 'v-' || p_tekst, 'given', true))
$$;

-- ── 1-8. Wpis tylko dla zapisanego ───────────────────────────────────────────
INSERT INTO public.newsletter_subscribers (id, tenant_id, email, status, consents) VALUES
  ('c4b00000-0000-4000-8000-0000000001a1', 'c4b00000-0000-4000-8000-0000000000a0', 'zapisany@cr.test', 'subscribed', pg_temp.zgoda('A')),
  ('c4b00000-0000-4000-8000-0000000001a2', 'c4b00000-0000-4000-8000-0000000000a0', 'czeka@cr.test', 'pending', pg_temp.zgoda('B')),
  ('c4b00000-0000-4000-8000-0000000001a3', 'c4b00000-0000-4000-8000-0000000000a0', 'wypisany@cr.test', 'unsubscribed', '[]'),
  ('c4b00000-0000-4000-8000-0000000001a4', 'c4b00000-0000-4000-8000-0000000000a0', 'import@cr.test', 'subscribed', '[]');
SELECT is(pg_temp.wpisy('zapisany@cr.test'), 1, 'zapisany: wpis „tak"');
SELECT is(pg_temp.wpisy('import@cr.test'), 1, 'zapisany bez treści zgód: wpis zastępczy jak dotąd');
SELECT is(pg_temp.wpisy('czeka@cr.test'), 0, 'oczekujący na potwierdzenie: brak wpisu „tak"');
SELECT is(pg_temp.wpisy('wypisany@cr.test'), 0, 'wstawiony jako wypisany: brak wpisu „tak"');

-- Ponowne zgłoszenie przed potwierdzeniem zmienia treść zgody - liczy się ta potwierdzona.
UPDATE public.newsletter_subscribers SET consents = pg_temp.zgoda('C') WHERE email = 'czeka@cr.test';
SELECT is(pg_temp.wpisy('czeka@cr.test'), 0, 'zmiana treści u oczekującego też nie daje wpisu');
UPDATE public.newsletter_subscribers SET status = 'subscribed', confirmed_at = now() WHERE email = 'czeka@cr.test';
SELECT is(
  (SELECT string_agg(consent_version, ',') FROM public.crm_consent_log WHERE email = 'czeka@cr.test' AND given),
  'v-C', 'potwierdzenie daje JEDEN wpis z potwierdzoną wersją treści');
UPDATE public.newsletter_subscribers
   SET consents = consents || pg_temp.zgoda('D') WHERE email = 'zapisany@cr.test';
SELECT is(pg_temp.wpisy('zapisany@cr.test'), 2, 'nowa pozycja u zapisanego: jeden nowy wpis');
UPDATE public.newsletter_subscribers SET status = 'pending', consents = pg_temp.zgoda('E') WHERE email = 'import@cr.test';
UPDATE public.newsletter_subscribers SET status = 'subscribed', consents = consents || pg_temp.zgoda('F')
 WHERE email = 'import@cr.test';
SELECT is(pg_temp.wpisy('import@cr.test'), 3, 'potwierdzenie i nowa pozycja w jednym UPDATE: bez podwójnych wpisów');

-- ── 9-13. „Przywróć" personelu ───────────────────────────────────────────────
UPDATE public.newsletter_subscribers SET status = 'unsubscribed', unsubscribed_at = now() WHERE email = 'zapisany@cr.test';
SELECT is(pg_temp.jako('c4b00000-0000-4000-8000-000000000002',
  $$SELECT public.newsletter_subscriber_staff_restore('c4b00000-0000-4000-8000-0000000001a1')$$), '42501',
  'autor nie przywraca zapisu');
SELECT is(pg_temp.jako('c4b00000-0000-4000-8000-000000000003',
  $$SELECT public.newsletter_subscriber_staff_restore('c4b00000-0000-4000-8000-0000000001a1')$$), 'P0002',
  'administrator innego najemcy: not_found');
INSERT INTO public.email_suppressions (tenant_id, email, reason, scope)
VALUES ('c4b00000-0000-4000-8000-0000000000a0', 'zapisany@cr.test', 'unsubscribe', 'permanent');
SELECT is(pg_temp.jako('c4b00000-0000-4000-8000-000000000001',
  $$SELECT public.newsletter_subscriber_staff_restore('c4b00000-0000-4000-8000-0000000001a1')$$)::jsonb,
  '{"restored": true, "suppressed": true}'::jsonb, 'redaktor przywraca; adres na liście wykluczeń jest zgłoszony');
SELECT is(
  (SELECT concat_ws('|', s.status, c.consent_key, c.given, c.form_id, c.form_name, c.source_id = s.id)
     FROM public.newsletter_subscribers s JOIN public.crm_consent_log c ON c.email = s.email AND c.form_name = 'staff'
    WHERE s.email = 'zapisany@cr.test'),
  'subscribed|newsletter|t|newsletter_staff:restore|staff|t', 'przywrócenie zostawia jeden wpis ze źródłem personel');
SELECT is(pg_temp.jako('c4b00000-0000-4000-8000-000000000001',
  $$SELECT public.newsletter_subscriber_staff_restore('c4b00000-0000-4000-8000-0000000001a1')$$)::jsonb ->> 'restored',
  'false', 'ponowne kliknięcie niczego nie zmienia i nie dopisuje');

-- ── 14-19. Zbiorcze „Zgoda: TAK" ─────────────────────────────────────────────
INSERT INTO public.crm_leads (id, tenant_id, email, email_norm, marketing_consent) VALUES
  ('c4b00000-0000-4000-8000-0000000000c1', 'c4b00000-0000-4000-8000-0000000000a0', 'l1@cr.test', 'l1@cr.test', false),
  ('c4b00000-0000-4000-8000-0000000000c2', 'c4b00000-0000-4000-8000-0000000000a0', 'l2@cr.test', 'l2@cr.test', true),
  ('c4b00000-0000-4000-8000-0000000000c3', 'c4b00000-0000-4000-8000-0000000000b0', 'l3@cr.test', 'l3@cr.test', false);
SELECT is(pg_temp.jako('c4b00000-0000-4000-8000-000000000002',
  $$SELECT public.crm_leads_marketing_consent_grant(ARRAY['c4b00000-0000-4000-8000-0000000000c1']::uuid[])$$), '42501',
  'autor nie nadaje zgody');
SELECT is(pg_temp.jako('c4b00000-0000-4000-8000-000000000001',
  $$SELECT public.crm_leads_marketing_consent_grant(ARRAY['c4b00000-0000-4000-8000-0000000000c1',
      'c4b00000-0000-4000-8000-0000000000c2','c4b00000-0000-4000-8000-0000000000c3']::uuid[])$$), '1',
  'nadanie: jeden wpis - kontakt z własną zgodą i kontakt innego najemcy pominięte');
SELECT is(
  (SELECT concat_ws('|', l.marketing_consent, c.consent_key, c.given, c.form_id, c.form_name)
     FROM public.crm_leads l JOIN public.crm_consent_log c ON c.source_id = l.id
    WHERE l.id = 'c4b00000-0000-4000-8000-0000000000c1'),
  't|marketing|t|crm_staff:grant|staff', 'flaga i wpis ze źródłem personel powstają razem');
SELECT ok(NOT (SELECT marketing_consent FROM public.crm_leads WHERE id = 'c4b00000-0000-4000-8000-0000000000c3'),
  'kontakt innego najemcy bez zmian');
SELECT is(pg_temp.jako('c4b00000-0000-4000-8000-000000000001',
  $$SELECT public.crm_leads_marketing_consent_withdraw(ARRAY['c4b00000-0000-4000-8000-0000000000c1']::uuid[])$$), '1',
  'cofnięcie po nadaniu działa jak dotąd');
SELECT ok(
  has_function_privilege('authenticated', 'public.crm_leads_marketing_consent_grant(uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.crm_leads_marketing_consent_grant(uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.newsletter_subscriber_staff_restore(uuid)', 'EXECUTE'),
  'oba RPC: panel tak, anonim nie');

-- Zdjęcie blokady z zaznaczonym „przywróć na listę".
INSERT INTO public.newsletter_subscribers (id, tenant_id, email, language, source, status, unsubscribed_at) VALUES
  ('c4b00000-0000-4000-8000-0000000000e1', 'c4b00000-0000-4000-8000-0000000000a0', 'blokada@cr-cons.test', 'pl', 'test', 'unsubscribed', now());
INSERT INTO public.email_suppressions (id, tenant_id, email, reason, source) VALUES
  ('c4b00000-0000-4000-8000-0000000000e2', 'c4b00000-0000-4000-8000-0000000000a0', 'blokada@cr-cons.test', 'manual', 'manual');
SELECT is(pg_temp.jako('c4b00000-0000-4000-8000-000000000001',
  $$SELECT public.email_suppression_release('c4b00000-0000-4000-8000-0000000000e2', true)->>'resubscribed'$$), 'true',
  'zdjęcie blokady przywraca na listę');
SELECT is((SELECT status::text FROM public.newsletter_subscribers WHERE id = 'c4b00000-0000-4000-8000-0000000000e1'),
  'subscribed', 'osoba jest znów zapisana');
SELECT is(pg_temp.wpisy('blokada@cr-cons.test'), 1, 'przywrócenie zostawia jeden wpis w rejestrze');
SELECT is(pg_temp.jako('c4b00000-0000-4000-8000-000000000001',
  $$SELECT public.email_suppression_release('c4b00000-0000-4000-8000-0000000000e2', true)->>'resubscribed'$$), 'false',
  'nikogo do przywrócenia: odpowiedź nie twierdzi, że ktoś wrócił');

SELECT * FROM finish();
ROLLBACK;
