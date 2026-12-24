-- pgTAP: lead łączy się z firmą o tej samej nazwie
-- (migracja 20261224104300_crm_leads_company_link_by_name.sql).
--
-- Defekt: leady z nazwą firmy identyczną jak rekord w /admin/companies nie miały `company_id`,
-- więc każda firma pokazywała 0 leadów.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(9);

INSERT INTO public.tenants (id, slug, name) VALUES
  ('c4c00000-0000-4000-8000-0000000000a0', 'cr-firm-a', 'cr-firm A'),
  ('c4c00000-0000-4000-8000-0000000000b0', 'cr-firm-b', 'cr-firm B');
INSERT INTO public.crm_companies (id, tenant_id, name) VALUES
  ('c4c00000-0000-4000-8000-0000000000f1', 'c4c00000-0000-4000-8000-0000000000a0', 'Orlen S.A.'),
  ('c4c00000-0000-4000-8000-0000000000f2', 'c4c00000-0000-4000-8000-0000000000a0', 'Nowak Sp. z o.o.'),
  ('c4c00000-0000-4000-8000-0000000000f3', 'c4c00000-0000-4000-8000-0000000000a0', 'Nowak S.A.'),
  ('c4c00000-0000-4000-8000-0000000000f4', 'c4c00000-0000-4000-8000-0000000000b0', 'Bruegel');

CREATE FUNCTION pg_temp.lead(p_nr int, p_firma text, p_id uuid DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  INSERT INTO public.crm_leads (tenant_id, email, email_norm, company, company_id)
  VALUES ('c4c00000-0000-4000-8000-0000000000a0', p_nr || '@firm.test', p_nr || '@firm.test', p_firma, p_id)
  RETURNING coalesce(right(company_id::text, 2), '-')
$$;
SELECT is(pg_temp.lead(1, ' ORLEN s.a. '), 'f1', 'nazwa co do wielkości liter i spacji');
SELECT is(pg_temp.lead(2, 'Orlen'), 'f1', 'nazwa bez formy prawnej, jedno trafienie');
SELECT is(pg_temp.lead(3, 'Nowak'), '-', 'dwie firmy z tym kluczem: brak powiązania');
SELECT is(pg_temp.lead(4, 'Nowak S.A.'), 'f3', 'dokładna nazwa rozstrzyga niejednoznaczny klucz');
SELECT is(pg_temp.lead(5, 'Bruegel'), '-', 'firma innego najemcy nie jest kandydatem');
SELECT is(pg_temp.lead(6, 'Orlen', 'c4c00000-0000-4000-8000-0000000000f2'), 'f2', 'jawnie wybrana firma zostaje');

UPDATE public.crm_leads SET company_id = NULL, company = company WHERE email_norm = '1@firm.test';
SELECT ok((SELECT company_id IS NULL FROM public.crm_leads WHERE email_norm = '1@firm.test'),
  'odłączenie firmy przez człowieka nie jest cofane przy zapisie tej samej nazwy');

INSERT INTO public.crm_companies (id, tenant_id, name)
VALUES ('c4c00000-0000-4000-8000-0000000000f5', 'c4c00000-0000-4000-8000-0000000000a0', 'Bruegel');
SELECT is((SELECT right(company_id::text, 2) FROM public.crm_leads WHERE email_norm = '5@firm.test'), 'f5',
  'nowa firma dołącza leada, który na nią czekał');
UPDATE public.crm_companies SET name = 'Nowak i Wspólnicy' WHERE id = 'c4c00000-0000-4000-8000-0000000000f2';
UPDATE public.crm_companies SET name = 'Nowak Inc' WHERE id = 'c4c00000-0000-4000-8000-0000000000f3';
SELECT is((SELECT right(company_id::text, 2) FROM public.crm_leads WHERE email_norm = '3@firm.test'), 'f3',
  'zmiana nazwy, po której trafienie jest jednoznaczne, też łączy');

SELECT * FROM finish();
ROLLBACK;
