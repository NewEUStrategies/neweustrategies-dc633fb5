-- migrations-mirror: supabase/migrations/20261224104200_staff_consent_grant_with_evidence.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ZGODA NADANA PRZEZ PERSONEL ZOSTAWIA WPIS W REJESTRZE
--
-- DEFEKT (audyt 24.12.2026)
--   1. Zbiorcze „Zgoda: TAK" w CRM było gołym UPDATE `crm_leads`: flaga stała,
--      a w `crm_consent_log` nie było śladu, kto i kiedy ją postawił. Cofnięcie
--      ma od dawna własne RPC z wpisem (`crm_leads_marketing_consent_withdraw`).
--   2. „Przywróć" na liście subskrybentów zapisywało wypisaną osobę z powrotem
--      zwykłym UPDATE statusu - także tę, która wypisała się sama - bez wpisu.
--
-- ZMIANA. Dwa RPC panelu, oba z bramką roli jak polityki CRM i newslettera
-- (admin/editor/super_admin), najemcą z sesji i wpisem ze źródłem `staff`.
-- Tekst wpisu mówi wprost, że to decyzja personelu, a nie treść, którą widziała
-- osoba. Historycznych wpisów nie zmieniamy.

CREATE OR REPLACE FUNCTION public.crm_leads_marketing_consent_grant(p_lead_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
  v_count integer;
BEGIN
  IF v_uid IS NULL OR v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden: CRM staff role required' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'editor')
          OR public.has_role(v_uid, 'super_admin')) THEN
    RAISE EXCEPTION 'forbidden: CRM staff role required' USING ERRCODE = '42501';
  END IF;
  IF p_lead_ids IS NULL OR cardinality(p_lead_ids) = 0 THEN
    RETURN 0;
  END IF;
  IF cardinality(p_lead_ids) > 500 THEN
    RAISE EXCEPTION 'invalid_payload: at most 500 contacts at once' USING ERRCODE = '22023';
  END IF;

  -- Wpis tylko tam, gdzie zgoda się ZMIENIA: brak flagi albo ostatnie słowo
  -- rejestru to „nie". Kontakt z własną zgodą zostaje przy swoim dowodzie.
  WITH target AS (
    SELECT l.id, COALESCE(NULLIF(btrim(l.email), ''), l.email_norm) AS email
      FROM public.crm_leads l
     WHERE l.tenant_id = v_tenant
       AND l.id = ANY (p_lead_ids)
       AND l.anonymized_at IS NULL
       AND (NOT l.marketing_consent OR (
             SELECT c.given IS FALSE FROM public.crm_consent_log c
              WHERE c.tenant_id = v_tenant AND lower(c.email) = l.email_norm
                AND c.consent_key = 'marketing'
              ORDER BY c.created_at DESC LIMIT 1))
  ), changed AS (
    UPDATE public.crm_leads l
       SET marketing_consent = true, updated_at = now()
      FROM target t
     WHERE l.id = t.id AND l.tenant_id = v_tenant
    RETURNING l.id
  )
  INSERT INTO public.crm_consent_log (
    tenant_id, email, source_type, source_id, form_id, form_name,
    consent_key, consent_text, consent_version, given, ip, user_agent, lang
  )
  SELECT v_tenant, t.email, 'other'::public.crm_source_type, t.id,
         'crm_staff:grant', 'staff', 'marketing',
         'Marketing consent set in the CRM by staff (manual change, e.g. on the contact''s request).',
         NULL, true, NULL, NULL, NULL
    FROM target t JOIN changed c ON c.id = t.id
   WHERE t.email IS NOT NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.crm_leads_marketing_consent_grant(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_leads_marketing_consent_grant(uuid[]) TO authenticated, service_role;
COMMENT ON FUNCTION public.crm_leads_marketing_consent_grant(uuid[]) IS
  'Personel CRM (admin/editor/super_admin w najemcy z sesji) nadaje zgodę marketingową kontaktom ({p_lead_ids}, najwyżej 500): marketing_consent = true i wpis crm_consent_log given=true (consent_key marketing, form_id crm_staff:grant, form_name staff) dla każdego kontaktu, którego zgoda się zmienia. Kontakty innego najemcy i zanonimizowane pomijane. Zwraca liczbę wpisów. Bliźniak crm_leads_marketing_consent_withdraw.';

-- rpc-shape: newsletter_subscriber_staff_restore (restored, suppressed)
CREATE OR REPLACE FUNCTION public.newsletter_subscriber_staff_restore(p_subscriber_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
  v_row public.newsletter_subscribers%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  -- Ta sama bramka co polityka UPDATE na `newsletter_subscribers`.
  IF NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'editor')
          OR public.has_role(v_uid, 'super_admin')) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.newsletter_subscribers s
   WHERE s.id = p_subscriber_id AND s.tenant_id = v_tenant
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.status = 'unsubscribed' THEN
    UPDATE public.newsletter_subscribers
       SET status = 'subscribed', unsubscribed_at = NULL
     WHERE id = v_row.id;
    INSERT INTO public.crm_consent_log (
      tenant_id, email, source_type, source_id, form_id, form_name,
      consent_key, consent_text, consent_version, given, ip, user_agent, lang
    ) VALUES (
      v_tenant, v_row.email, 'other'::public.crm_source_type, v_row.id,
      'newsletter_staff:restore', 'staff', 'newsletter',
      'Newsletter subscription restored by staff (manual change, e.g. on the person''s request).',
      NULL, true, NULL, NULL, v_row.language
    );
  END IF;

  RETURN jsonb_build_object(
    'restored', v_row.status = 'unsubscribed',
    -- Adres na liście wykluczeń nadal nic nie dostanie - panel ma to powiedzieć.
    'suppressed', public.email_is_suppressed(v_tenant, v_row.email)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.newsletter_subscriber_staff_restore(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.newsletter_subscriber_staff_restore(uuid) TO authenticated, service_role;
COMMENT ON FUNCTION public.newsletter_subscriber_staff_restore(uuid) IS
  'Personel (admin/editor/super_admin w najemcy z sesji) przywraca wypisanego subskrybenta: status subscribed i wpis crm_consent_log given=true (consent_key newsletter, form_id newsletter_staff:restore, form_name staff). Oddaje {restored, suppressed}; suppressed = adres jest nadal na liście wykluczeń i nic nie dostanie. Obcy najemca = not_found.';
