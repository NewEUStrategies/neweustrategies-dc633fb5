-- migrations-mirror: supabase/migrations/20261225104300_crm_leads_company_link_by_name.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- LEAD ŁĄCZY SIĘ Z FIRMĄ O TEJ SAMEJ NAZWIE
--
-- DEFEKT (audyt 24.12.2026). `crm_leads.company` to wolny tekst, a ekran firm
-- liczy leady po `company_id`. Tylko `crm_upsert_from_form` ustawiała to pole,
-- więc 15 leadów z nazwą identyczną jak rekord w /admin/companies nie miało
-- powiązania i każda firma pokazywała 0 leadów.
--
-- ZMIANA
--   * wyzwalacz na `crm_leads`: pusta `company_id` i podana (albo zmieniona)
--     nazwa -> firma TEGO SAMEGO najemcy, gdy trafienie jest jednoznaczne.
--     Najpierw nazwa co do znaku (`name_norm`, unikalna w najemcy), potem klucz
--     bez formy prawnej (`crm_member_company_key`: „Orlen" = „Orlen S.A.").
--     Dwie firmy z tym samym kluczem = brak powiązania, decyduje człowiek.
--   * wyzwalacz na `crm_companies`: nowa firma albo zmiana nazwy dołącza leady,
--     które na nią czekały,
--   * jednorazowe powiązanie istniejących leadów tą samą regułą.
-- Ręcznego wyboru firmy na karcie nic tu nie nadpisuje: działamy tylko przy
-- pustym `company_id`, a odłączenie firmy bez zmiany nazwy jej nie przywraca.

CREATE INDEX IF NOT EXISTS crm_companies_tenant_company_key_idx
  ON public.crm_companies (tenant_id, public.crm_member_company_key(name));
CREATE INDEX IF NOT EXISTS crm_leads_tenant_unlinked_company_key_idx
  ON public.crm_leads (tenant_id, public.crm_member_company_key(company))
  WHERE company_id IS NULL AND company IS NOT NULL;

CREATE OR REPLACE FUNCTION public._crm_company_id_by_name(p_tenant uuid, p_name text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_key text := public.crm_member_company_key(p_name);
  v_ids uuid[];
  v_id uuid;
BEGIN
  IF p_tenant IS NULL OR v_key IS NULL OR v_key = '' THEN
    RETURN NULL;
  END IF;
  SELECT c.id INTO v_id FROM public.crm_companies c
   WHERE c.tenant_id = p_tenant AND c.name_norm = lower(btrim(p_name));
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;
  SELECT array_agg(m.id) INTO v_ids FROM (
    SELECT c.id FROM public.crm_companies c
     WHERE c.tenant_id = p_tenant AND public.crm_member_company_key(c.name) = v_key
     LIMIT 2) m;
  RETURN CASE WHEN cardinality(v_ids) = 1 THEN v_ids[1] END;
END;
$function$;
REVOKE ALL ON FUNCTION public._crm_company_id_by_name(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON FUNCTION public._crm_company_id_by_name(uuid, text) IS
  'Firma najemcy o tej nazwie (co do znaku, potem bez formy prawnej) albo NULL, gdy brak trafienia lub jest niejednoznaczne. Wewnętrzna: wyzwalacze powiązania lead-firma.';

CREATE OR REPLACE FUNCTION public.tg_crm_leads_link_company()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.company_id IS NULL AND NULLIF(btrim(NEW.company), '') IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.company IS DISTINCT FROM OLD.company) THEN
    NEW.company_id := public._crm_company_id_by_name(NEW.tenant_id, NEW.company);
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.tg_crm_leads_link_company() FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON FUNCTION public.tg_crm_leads_link_company() IS
  'crm_leads: pusta company_id przy nowej albo zmienionej nazwie firmy -> jednoznaczna firma najemcy. Wyzwalacz.';

DROP TRIGGER IF EXISTS trg_crm_leads_link_company ON public.crm_leads;
CREATE TRIGGER trg_crm_leads_link_company
  BEFORE INSERT OR UPDATE OF company ON public.crm_leads
  FOR EACH ROW EXECUTE FUNCTION public.tg_crm_leads_link_company();

CREATE OR REPLACE FUNCTION public.tg_crm_companies_link_leads()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  UPDATE public.crm_leads l
     SET company_id = NEW.id
   WHERE l.tenant_id = NEW.tenant_id
     AND l.company_id IS NULL
     AND l.company IS NOT NULL
     AND public.crm_member_company_key(l.company) = public.crm_member_company_key(NEW.name)
     AND public._crm_company_id_by_name(NEW.tenant_id, l.company) = NEW.id;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.tg_crm_companies_link_leads() FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON FUNCTION public.tg_crm_companies_link_leads() IS
  'crm_companies: nowa firma albo zmiana nazwy dołącza leady najemcy z tą nazwą i pustą company_id (jednoznaczne trafienie). Wyzwalacz.';

DROP TRIGGER IF EXISTS trg_crm_companies_link_leads_insert ON public.crm_companies;
CREATE TRIGGER trg_crm_companies_link_leads_insert
  AFTER INSERT ON public.crm_companies
  FOR EACH ROW EXECUTE FUNCTION public.tg_crm_companies_link_leads();
DROP TRIGGER IF EXISTS trg_crm_companies_link_leads_rename ON public.crm_companies;
CREATE TRIGGER trg_crm_companies_link_leads_rename
  AFTER UPDATE OF name ON public.crm_companies
  FOR EACH ROW WHEN (NEW.name IS DISTINCT FROM OLD.name)
  EXECUTE FUNCTION public.tg_crm_companies_link_leads();

UPDATE public.crm_leads l
   SET company_id = m.company_id
  FROM (SELECT u.id, public._crm_company_id_by_name(u.tenant_id, u.company) AS company_id
          FROM public.crm_leads u
         WHERE u.company_id IS NULL AND u.company IS NOT NULL) m
 WHERE l.id = m.id AND l.company_id IS NULL AND m.company_id IS NOT NULL;
