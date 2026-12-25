-- migrations-mirror: supabase/migrations/20261225104000_public_forms_keep_existing_crm_card.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- PUBLICZNY FORMULARZ NIE ZMIENIA CUDZEJ KARTY CRM
--
-- DEFEKT (audyt 24.12.2026, krok na żywej bazie)
--   1. `crm_upsert_lead` (z wyzwalacza `contact_messages_to_lead` i z
--      `newsletter_to_lead`) szukała kontaktu po e-mailu LUB telefonie, a potem
--      podmieniała imię, nazwisko i firmę. Kandydat, który podał telefon
--      istniejącego leada, zmienił jego nazwisko, a sam nie dostał karty.
--   2. `crm_upsert_lead_from_subscriber` nadpisywała imię i nazwisko przy każdym
--      zapisie na newsletter - także niepotwierdzonym, a pusta nazwa zapisywała
--      pusty tekst w miejsce imienia.
--   3. `crm_upsert_from_form` kończyła się błędem 23505, gdy numer miała inna
--      karta (`crm_leads_tenant_phone_norm_uniq`), i gubiła resztę danych.
--
-- ZMIANA. Reguła z `src/lib/crm/publicFormLead.ts` obowiązuje też w SQL:
-- dopasowanie tylko po adresie, istniejąca karta dostaje wyłącznie ślad kontaktu
-- i zgodę, a zajęty telefon nie blokuje założenia własnej karty (numer idzie do
-- `aliases.phones`). Sygnatury, uprawnienia i pozostali wywołujący (silnik
-- automatyzacji, ścieżki - podają sam adres) bez zmian.

CREATE OR REPLACE FUNCTION public.crm_upsert_lead(_tenant uuid, _email text, _first_name text, _last_name text, _phone text, _company text, _newsletter boolean, _marketing boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := coalesce(_tenant, public.public_tenant_id());
  v_norm text;
  v_phone_norm text := public.crm_normalize_phone(_phone);
  v_id uuid;
BEGIN
  IF _email IS NULL OR length(trim(_email)) = 0 THEN RETURN NULL; END IF;
  v_norm := lower(trim(_email));

  -- Tylko po e-mailu: telefon podaje każdy, a wspólny numer (centrala, rodzina)
  -- prowadził do karty innej osoby.
  SELECT id INTO v_id FROM public.crm_leads
   WHERE tenant_id = v_tenant AND email_norm = v_norm;

  IF v_id IS NULL THEN
    BEGIN
      INSERT INTO public.crm_leads (
        tenant_id, email_norm, email, first_name, last_name, phone, phone_norm, company,
        newsletter_status, marketing_consent, source_count, last_activity_at
      ) VALUES (
        v_tenant, v_norm, _email, _first_name, _last_name, _phone, v_phone_norm, _company,
        CASE WHEN _newsletter THEN 'pending' ELSE NULL END,
        coalesce(_marketing, false), 1, now()
      )
      ON CONFLICT (tenant_id, email_norm) DO NOTHING
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      -- Numer ma już inna karta (`crm_leads_tenant_phone_norm_uniq`): osoba
      -- dostaje własną, a numer trafia do historii - `phone_norm` liczą
      -- wyzwalacze z kolumny `phone`, więc nie może tam zostać.
      INSERT INTO public.crm_leads (
        tenant_id, email_norm, email, first_name, last_name, company, aliases,
        newsletter_status, marketing_consent, source_count, last_activity_at
      ) VALUES (
        v_tenant, v_norm, _email, _first_name, _last_name, _company,
        public.jsonb_append_distinct('{}'::jsonb, 'phones', _phone),
        CASE WHEN _newsletter THEN 'pending' ELSE NULL END,
        coalesce(_marketing, false), 1, now()
      )
      ON CONFLICT (tenant_id, email_norm) DO NOTHING
      RETURNING id INTO v_id;
    END;
    IF v_id IS NOT NULL THEN
      RETURN v_id;
    END IF;
    -- Ten sam adres założyła w międzyczasie inna transakcja.
    SELECT id INTO v_id FROM public.crm_leads
     WHERE tenant_id = v_tenant AND email_norm = v_norm;
  END IF;

  -- Istniejąca karta: tylko ślad kontaktu i zgoda. Imienia, firmy ani telefonu
  -- nie zmieniamy i nie uzupełniamy - nie wiadomo, kto wypełnił formularz.
  UPDATE public.crm_leads SET
    newsletter_status = coalesce(newsletter_status, CASE WHEN _newsletter THEN 'pending' END),
    marketing_consent = marketing_consent OR coalesce(_marketing, false),
    source_count = source_count + 1,
    last_activity_at = now()
  WHERE id = v_id;

  RETURN v_id;
END $function$;

REVOKE ALL ON FUNCTION public.crm_upsert_lead(uuid, text, text, text, text, text, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_upsert_lead(uuid, text, text, text, text, text, boolean, boolean)
  TO service_role;
COMMENT ON FUNCTION public.crm_upsert_lead(uuid, text, text, text, text, text, boolean, boolean) IS
  'Kontakt CRM po znormalizowanym e-mailu (nigdy po telefonie). Nowy: zakładany z podanymi danymi, zajęty telefon trafia do aliases.phones. Istniejący: tylko licznik, ostatnia aktywność, zgoda i pusty newsletter_status - pól osoby nie zmienia, bo wywołują ją publiczne formularze.';

CREATE OR REPLACE FUNCTION public.crm_upsert_lead_from_subscriber(_sub_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  s RECORD;
BEGIN
  SELECT id, email, tenant_id, first_name, last_name, display_name, status
    INTO s
    FROM public.newsletter_subscribers WHERE id = _sub_id;
  IF NOT FOUND OR s.email IS NULL OR length(trim(s.email)) = 0 THEN
    RETURN;
  END IF;

  INSERT INTO public.crm_leads (
    tenant_id, email, email_norm, first_name, last_name,
    stage, marketing_consent, newsletter_status, last_activity_at
  ) VALUES (
    COALESCE(s.tenant_id, public_tenant_id()),
    s.email, lower(trim(s.email)),
    COALESCE(NULLIF(btrim(s.first_name), ''), NULLIF(split_part(COALESCE(s.display_name, ''), ' ', 1), '')),
    COALESCE(NULLIF(btrim(s.last_name), ''), NULLIF(split_part(COALESCE(s.display_name, ''), ' ', 2), '')),
    'new'::crm_stage, (s.status = 'subscribed'), s.status, now()
  )
  ON CONFLICT (tenant_id, email_norm) DO UPDATE
    -- Zapis oczekujący to wpis osoby, której jeszcze nie znamy: karty nie rusza.
    -- Potwierdzony adres (albo import personelu) uzupełnia tylko puste pola.
    SET first_name        = CASE WHEN EXCLUDED.marketing_consent
                              THEN COALESCE(NULLIF(public.crm_leads.first_name, ''), EXCLUDED.first_name)
                              ELSE public.crm_leads.first_name END,
        last_name         = CASE WHEN EXCLUDED.marketing_consent
                              THEN COALESCE(NULLIF(public.crm_leads.last_name, ''), EXCLUDED.last_name)
                              ELSE public.crm_leads.last_name END,
        newsletter_status = EXCLUDED.newsletter_status,
        marketing_consent = public.crm_leads.marketing_consent OR EXCLUDED.marketing_consent,
        updated_at        = now();
END $function$;

REVOKE ALL ON FUNCTION public.crm_upsert_lead_from_subscriber(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_upsert_lead_from_subscriber(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_upsert_from_form(_tenant uuid, _email text, _first_name text, _last_name text, _phone text, _company text, _position text, _linkedin text, _country text, _source text, _custom jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_email_norm text := lower(btrim(coalesce(_email, '')));
  v_phone_norm text := regexp_replace(coalesce(_phone,''), '[^0-9+]', '', 'g');
  v_company_id uuid;
  v_lead_id uuid;
  v_existing public.crm_leads%ROWTYPE;
  v_key text;
  v_val text;
  v_aliases jsonb;
  v_free_phone text := _phone;
BEGIN
  IF v_email_norm = '' THEN RETURN NULL; END IF;
  IF v_phone_norm = '' THEN v_phone_norm := NULL; END IF;

  IF _company IS NOT NULL AND btrim(_company) <> '' THEN
    INSERT INTO public.crm_companies (tenant_id, name)
    VALUES (_tenant, btrim(_company))
    ON CONFLICT (tenant_id, name_norm) DO UPDATE SET updated_at = now()
    RETURNING id INTO v_company_id;
  END IF;

  SELECT * INTO v_existing FROM public.crm_leads
   WHERE tenant_id = _tenant AND email_norm = v_email_norm LIMIT 1;

  IF v_existing.id IS NULL AND _first_name IS NOT NULL AND _last_name IS NOT NULL
     AND btrim(_first_name) <> '' AND btrim(_last_name) <> '' THEN
    SELECT * INTO v_existing FROM public.crm_leads
     WHERE tenant_id = _tenant
       AND lower(btrim(coalesce(first_name,''))) = lower(btrim(_first_name))
       AND lower(btrim(coalesce(last_name,'')))  = lower(btrim(_last_name))
       AND (v_company_id IS NULL OR company_id IS NULL OR company_id = v_company_id)
     LIMIT 1;
  END IF;

  -- Numer należy do innej karty: unikalny `(tenant_id, phone_norm)` wywracał cały
  -- zapis (ginęły też LinkedIn, firma i pola własne). Zostaje w historii `phones`.
  IF v_phone_norm IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.crm_leads l
     WHERE l.tenant_id = _tenant
       AND l.phone_norm = public.crm_normalize_phone(_phone)
       AND l.id IS DISTINCT FROM v_existing.id
  ) THEN
    v_free_phone := NULL;
    v_phone_norm := NULL;
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.crm_leads SET
      first_name    = COALESCE(NULLIF(first_name,''), _first_name),
      last_name     = COALESCE(NULLIF(last_name,''),  _last_name),
      phone         = COALESCE(NULLIF(phone,''),      v_free_phone),
      phone_norm    = COALESCE(phone_norm,            v_phone_norm),
      company       = COALESCE(NULLIF(company,''),    _company),
      position      = COALESCE(NULLIF(position,''),   _position),
      linkedin_url  = COALESCE(NULLIF(linkedin_url,''), _linkedin),
      country       = COALESCE(NULLIF(country,''),    _country),
      company_id    = COALESCE(company_id,            v_company_id),
      aliases = public.jsonb_append_distinct(
                  public.jsonb_append_distinct(
                    public.jsonb_append_distinct(
                      public.jsonb_append_distinct(
                        public.jsonb_append_distinct(
                          public.jsonb_append_distinct(
                            public.jsonb_append_distinct(aliases, 'emails',
                              CASE WHEN v_email_norm <> lower(btrim(coalesce(v_existing.email,''))) THEN v_email_norm END),
                            'phones', CASE WHEN _phone IS NOT NULL AND v_existing.phone IS DISTINCT FROM _phone THEN _phone END),
                          'companies', CASE WHEN _company IS NOT NULL AND v_existing.company IS DISTINCT FROM _company THEN _company END),
                        'positions', CASE WHEN _position IS NOT NULL AND v_existing.position IS DISTINCT FROM _position THEN _position END),
                      'linkedins', CASE WHEN _linkedin IS NOT NULL AND v_existing.linkedin_url IS DISTINCT FROM _linkedin THEN _linkedin END),
                    'countries', CASE WHEN _country IS NOT NULL AND v_existing.country IS DISTINCT FROM _country THEN _country END),
                  'sources', _source),
      source_count = source_count + 1,
      last_activity_at = now(),
      updated_at = now()
    WHERE id = v_existing.id
    RETURNING id, aliases INTO v_lead_id, v_aliases;
  ELSE
    INSERT INTO public.crm_leads (
      tenant_id, email_norm, email, first_name, last_name,
      phone, phone_norm, company, company_id, position, linkedin_url, country,
      stage, tags, aliases, newsletter_status, marketing_consent, source_count, last_activity_at
    ) VALUES (
      _tenant, v_email_norm, _email, NULLIF(btrim(coalesce(_first_name,'')),''), NULLIF(btrim(coalesce(_last_name,'')),''),
      v_free_phone, v_phone_norm, _company, v_company_id, _position, _linkedin, _country,
      'new', ARRAY[]::text[],
      public.jsonb_append_distinct(
        CASE WHEN _source IS NOT NULL THEN jsonb_build_object('sources', jsonb_build_array(_source)) ELSE '{}'::jsonb END,
        'phones', CASE WHEN v_free_phone IS NULL THEN _phone END),
      'pending', false, 1, now()
    ) RETURNING id, aliases INTO v_lead_id, v_aliases;
  END IF;

  -- Append custom field values (append-only history under aliases.custom.<field>)
  IF _custom IS NOT NULL AND jsonb_typeof(_custom) = 'object' THEN
    FOR v_key, v_val IN
      SELECT key, value::text FROM jsonb_each_text(_custom)
    LOOP
      IF v_val IS NULL OR btrim(v_val) = '' THEN CONTINUE; END IF;
      -- Ensure aliases.custom is an object
      IF v_aliases IS NULL OR NOT (v_aliases ? 'custom') OR jsonb_typeof(v_aliases->'custom') <> 'object' THEN
        v_aliases := jsonb_set(COALESCE(v_aliases, '{}'::jsonb), '{custom}', '{}'::jsonb, true);
      END IF;
      -- Append distinct into aliases.custom.<key> array
      IF NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(
          COALESCE(v_aliases#>ARRAY['custom', v_key], '[]'::jsonb)
        ) x WHERE x = v_val
      ) THEN
        v_aliases := jsonb_set(
          v_aliases,
          ARRAY['custom', v_key],
          COALESCE(v_aliases#>ARRAY['custom', v_key], '[]'::jsonb) || to_jsonb(v_val),
          true
        );
      END IF;
    END LOOP;

    UPDATE public.crm_leads SET aliases = v_aliases, updated_at = now()
     WHERE id = v_lead_id;
  END IF;

  RETURN v_lead_id;
END $function$;

REVOKE ALL ON FUNCTION public.crm_upsert_from_form(uuid, text, text, text, text, text, text, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_upsert_from_form(uuid, text, text, text, text, text, text, text, text, text, jsonb)
  TO service_role;
