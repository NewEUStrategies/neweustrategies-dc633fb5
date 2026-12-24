-- pgTAP: publiczny formularz nie zmienia cudzej karty CRM
-- (migracja 20261224104000_public_forms_keep_existing_crm_card.sql).
--
-- Defekt: `crm_upsert_lead` szukała po e-mailu LUB telefonie i podmieniała imię oraz firmę.
-- Kandydat, który podał telefon istniejącego leada, zmienił jego nazwisko, a sam nie dostał karty.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(11);

INSERT INTO public.tenants (id, slug, name) VALUES
  ('c4a00000-0000-4000-8000-0000000000a0', 'cr-form-a', 'cr-form A');

CREATE FUNCTION pg_temp.karta(p_email text) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws('|', coalesce(first_name, '-'), coalesce(last_name, '-'), coalesce(phone, '-'),
                   coalesce(company, '-'), coalesce(newsletter_status, '-'))
    FROM public.crm_leads
   WHERE tenant_id = 'c4a00000-0000-4000-8000-0000000000a0' AND email_norm = p_email
$$;

INSERT INTO public.crm_leads (tenant_id, email, email_norm, first_name, last_name, phone, company, newsletter_status)
VALUES
  ('c4a00000-0000-4000-8000-0000000000a0', 'anna@cr.test', 'anna@cr.test', 'Anna', 'Kowalska', '+48 600 100 200', 'Orlen', 'subscribed'),
  ('c4a00000-0000-4000-8000-0000000000a0', 'pusta@cr.test', 'pusta@cr.test', NULL, NULL, NULL, NULL, NULL);

-- ── Formularz kontaktowy ─────────────────────────────────────────────────────
INSERT INTO public.contact_messages (tenant_id, name, first_name, last_name, email, phone, company, message, consent)
VALUES ('c4a00000-0000-4000-8000-0000000000a0', 'Jan Nowak', 'Jan', 'Nowak', 'jan@cr.test', '+48 600-100-200',
        'Inna Firma', 'Zgłoszenie', true);
SELECT is(pg_temp.karta('anna@cr.test'), 'Anna|Kowalska|+48 600 100 200|Orlen|subscribed',
  'cudzy telefon w formularzu nie zmienia karty jego właścicielki');
SELECT is(pg_temp.karta('jan@cr.test'), 'Jan|Nowak|-|Inna Firma|-',
  'osoba z zajętym telefonem dostaje WŁASNĄ kartę, bez numeru w polu telefonu');
SELECT is(
  (SELECT aliases -> 'phones' FROM public.crm_leads WHERE email_norm = 'jan@cr.test'),
  '["+48 600-100-200"]'::jsonb, 'podany numer zostaje w historii karty (aliases.phones)');

INSERT INTO public.contact_messages (tenant_id, name, first_name, last_name, email, phone, company, message, consent, newsletter_opt_in)
VALUES ('c4a00000-0000-4000-8000-0000000000a0', 'Zły Żart', 'Zły', 'Żart', ' Anna@CR.test ', '+48 111 222 333',
        'Podstawiona', 'Podszywam się', true, true);
SELECT is(pg_temp.karta('anna@cr.test'), 'Anna|Kowalska|+48 600 100 200|Orlen|subscribed',
  'cudzy ADRES w formularzu też nie zmienia karty ani statusu newslettera');
INSERT INTO public.contact_messages (tenant_id, name, email, phone, company, message, consent)
VALUES ('c4a00000-0000-4000-8000-0000000000a0', 'Zły Żart', 'pusta@cr.test', '+48 111 222 333', 'Podstawiona', 'x', true);
SELECT is(pg_temp.karta('pusta@cr.test'), '-|-|-|-|-', 'pustych pól istniejącej karty formularz nie uzupełnia');
SELECT ok(
  (SELECT source_count FROM public.crm_leads WHERE email_norm = 'anna@cr.test') = 2
  AND (SELECT count(*) FROM public.crm_leads WHERE tenant_id = 'c4a00000-0000-4000-8000-0000000000a0') = 3,
  'istniejąca karta dostaje ślad kontaktu, a karta na adres jest jedna');

-- ── Zapis na newsletter ──────────────────────────────────────────────────────
INSERT INTO public.newsletter_subscribers (tenant_id, email, status, first_name, last_name) VALUES
  ('c4a00000-0000-4000-8000-0000000000a0', 'anna@cr.test', 'pending', 'Zły', 'Żart'),
  ('c4a00000-0000-4000-8000-0000000000a0', 'pusta@cr.test', 'pending', 'Ewa', 'Lis');
SELECT ok(
  pg_temp.karta('anna@cr.test') LIKE 'Anna|Kowalska|%|pending' AND pg_temp.karta('pusta@cr.test') = '-|-|-|-|pending',
  'niepotwierdzony zapis nie zmienia ani nie uzupełnia imienia na karcie');
UPDATE public.newsletter_subscribers SET status = 'subscribed', confirmed_at = now()
 WHERE tenant_id = 'c4a00000-0000-4000-8000-0000000000a0';
SELECT ok(
  pg_temp.karta('anna@cr.test') LIKE 'Anna|Kowalska|%|subscribed' AND pg_temp.karta('pusta@cr.test') = 'Ewa|Lis|-|-|subscribed',
  'potwierdzony zapis uzupełnia puste imię, a istniejącego nie nadpisuje');
INSERT INTO public.newsletter_subscribers (tenant_id, email, status)
VALUES ('c4a00000-0000-4000-8000-0000000000a0', 'jan@cr.test', 'subscribed');
SELECT ok(pg_temp.karta('jan@cr.test') LIKE 'Jan|Nowak|%', 'zapis bez imienia nie kasuje imienia na karcie');

-- ── crm_upsert_from_form: zajęty telefon nie gubi reszty zgłoszenia ──────────
SELECT lives_ok($$
  SELECT public.crm_upsert_from_form('c4a00000-0000-4000-8000-0000000000a0', 'jan@cr.test', '', '', '+48 600 100 200',
    'Inna Firma', 'Analityk', 'https://linkedin.com/in/jan', 'PL', 'contact-form', '{"linkedin":"https://linkedin.com/in/jan"}'::jsonb)
$$, 'zajęty telefon nie wywraca zapisu (było: 23505 crm_leads_tenant_phone_norm_uniq)');
SELECT ok(
  (SELECT phone IS NULL AND linkedin_url = 'https://linkedin.com/in/jan' AND position = 'Analityk'
          AND aliases -> 'custom' -> 'linkedin' = '["https://linkedin.com/in/jan"]'::jsonb
     FROM public.crm_leads WHERE email_norm = 'jan@cr.test'),
  'LinkedIn, stanowisko i pola własne trafiają na kartę mimo zajętego telefonu');

SELECT * FROM finish();
ROLLBACK;
