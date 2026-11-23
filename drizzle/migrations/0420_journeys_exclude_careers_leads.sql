-- migrations-mirror: supabase/migrations/20261123120100_journeys_exclude_careers_leads.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- KANDYDACI DO PRACY POZA AUTOMATYZACJĄ, INTEGRACJAMI I OGÓLNĄ RETENCJĄ CRM
-- (RODO, docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md: L8, D3, T4).
--
-- DEFEKTY:
--   1. Zgłoszenie z /zatrudniamy zakłada kontakt CRM (`crm_upsert_from_form`).
--      Formularz rekrutacyjny jest wyłączony ze zdarzenia
--      `contact_message.submitted.v1` (20261020162800), ale NIE ze zdarzeń
--      `crm_lead.*`: ścieżka uruchamiana utworzeniem kontaktu zapisywała
--      kandydata do komunikacji (art. 5 ust. 1 lit. b RODO).
--   2. Te same zdarzenia (adres, imię, nazwisko) trafiały do każdej włączonej
--      integracji zewnętrznej (HubSpot, Slack, webhook, CRM partnera) - kopie
--      poza zasięgiem retencji rekrutacyjnej i poza deklarowanymi odbiorcami.
--   3. Ogólna retencja CRM (20261020161100) nie zna zgłoszeń: kontakt kandydata
--      z ważną (przedłużoną) zgodą albo z otwartym procesem wyglądał na
--      nieaktywny i był anonimizowany wraz z wiadomością zgłoszenia, a CV
--      zostawało sierotą.
--
-- ZMIANA (wspólny predykat `_crm_lead_recruitment_only`, 20261123120000 J -
-- rozpoznanie po danych, nie po stemplu `source_type`, który pada po
-- założeniu kontaktu i zostaje na zawsze):
--   A. `_journey_enroll` (ciało 1:1 z 20261020140000) odrzuca zapis kontaktu
--      istniejącego WYŁĄCZNIE z powodu rekrutacji. Osoba z późniejszą,
--      niezależną relacją (wydarzenie, konto, newsletter, inna wiadomość)
--      wchodzi do ścieżek na zwykłych zasadach. Zapis testowy przechodzi.
--   B. `tg_integration_deliveries_skip_recruitment` (BEFORE INSERT na
--      `integration_deliveries`) pomija automatyczne zdarzenia
--      `crm_lead.created/updated/stage_changed.v1` takiego kontaktu. Ręczne
--      przekazanie z panelu (`crm_lead.pushed.v1`) zostaje decyzją personelu.
--   C. `_data_retention_crm_candidates` (ciało 1:1 z 20261020161100 + jeden
--      warunek) pomija kontakt z żywym (niezanonimizowanym) zgłoszeniem -
--      jego dane należą do retencji rekrutacyjnej (`career_application_
--      retention_scan`), która po anonimizacji zgłoszenia oddaje kontakt
--      regule CRM.
--
-- IDEMPOTENTNA: CREATE OR REPLACE FUNCTION, DROP TRIGGER IF EXISTS przed
-- CREATE, bezstanowe REVOKE.
-- DOWÓD: supabase/tests/careers_future_consent_retention_test.sql (sekcje
-- „ścieżki", „integracje", „retencja CRM").
-- Plik wymaga pełnego schematu (CRM, ścieżki, integracje) - poza harnessem:
-- careers-harness: exclude
-- ============================================================================

CREATE OR REPLACE FUNCTION public._journey_enroll(
  p_tenant uuid,
  p_journey_id uuid,
  p_version_id uuid,
  p_lead_id uuid,
  p_event jsonb,
  p_is_test boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_version record;
  v_trigger_node text;
  v_key text;
  v_user uuid;
  v_id uuid;
  v_predicate jsonb;
  v_event_id uuid := NULLIF(p_event ->> 'id', '')::uuid;
BEGIN
  SELECT v.reentry, v.reentry_cooldown_days, v.entry_filter, v.graph, v.trigger_event_type
    INTO v_version
    FROM public.journey_versions v
   WHERE v.id = p_version_id AND v.tenant_id = p_tenant AND v.journey_id = p_journey_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT n ->> 'id' INTO v_trigger_node
    FROM jsonb_array_elements(v_version.graph -> 'nodes') n
   WHERE n ->> 'type' = 'trigger'
   LIMIT 1;
  IF v_trigger_node IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT l.user_id INTO v_user
    FROM public.crm_leads l
   WHERE l.id = p_lead_id AND l.tenant_id = p_tenant;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- KANDYDAT NIE JEST ODBIORCĄ KOMUNIKACJI (RODO, rekrutacja L8): kontakt
  -- istniejący wyłącznie z powodu zgłoszenia z /zatrudniamy nie wchodzi do
  -- żadnej ścieżki - dane zebrane w celu rekrutacji nie zasilają automatyzacji
  -- komunikacji (art. 5 ust. 1 lit. b RODO). Zapis testowy z panelu przechodzi.
  IF NOT p_is_test AND public._crm_lead_recruitment_only(p_tenant, p_lead_id) THEN
    RETURN NULL;
  END IF;

  IF p_is_test THEN
    -- Zapis testowy nie blokuje prawdziwego wejścia (osobny klucz).
    v_key := 'test:' || gen_random_uuid()::text;
  ELSE
    -- Polityka ponownego wejścia = kształt klucza idempotencji.
    v_key := CASE v_version.reentry
      WHEN 'never' THEN p_lead_id::text
      ELSE p_lead_id::text || ':' || COALESCE(v_event_id::text, gen_random_uuid()::text)
    END;
    IF v_version.reentry = 'cooldown' AND EXISTS (
      SELECT 1 FROM public.journey_enrollments e
       WHERE e.journey_id = p_journey_id AND e.lead_id = p_lead_id AND NOT e.is_test
         AND e.entered_at > now() - make_interval(days => COALESCE(v_version.reentry_cooldown_days, 1))
    ) THEN
      RETURN NULL;
    END IF;
    -- Filtr wejścia: kontakt, który nie spełnia warunku, NIE dostaje wiersza -
    -- przy polityce `never` wiersz zablokowałby go na zawsze.
    FOR v_predicate IN SELECT jsonb_array_elements(COALESCE(v_version.entry_filter, '[]'::jsonb)) LOOP
      IF NOT public._journey_eval_predicate(p_tenant, p_lead_id, v_user, NULL, now(), v_predicate,
                                            COALESCE(p_event -> 'payload', '{}'::jsonb)) THEN
        RETURN NULL;
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.journey_enrollments (
    tenant_id, journey_id, version_id, lead_id, user_id, status, current_node_id,
    next_run_at, trigger_event_id, trigger_event_type, trigger_snapshot,
    correlation_id, enrollment_key, is_test
  ) VALUES (
    p_tenant, p_journey_id, p_version_id, p_lead_id, v_user, 'active', v_trigger_node,
    now(), v_event_id, COALESCE(p_event ->> 'event_type', v_version.trigger_event_type),
    COALESCE(p_event, '{}'::jsonb),
    COALESCE(NULLIF(p_event ->> 'correlation_id', '')::uuid, gen_random_uuid()),
    v_key, p_is_test
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public._journey_enroll(uuid, uuid, uuid, uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public._journey_enroll(uuid, uuid, uuid, uuid, jsonb, boolean) IS
  'Zapis kontaktu do sciezki (zdarzenie, przebudzenie, panel). Od 20261123120100 odrzuca kontakt istniejacy wylacznie z powodu rekrutacji (_crm_lead_recruitment_only) - dane kandydatow nie zasilaja automatyzacji komunikacji.';

-- ----------------------------------------------------------------------------
-- B) Integracje zewnętrzne: bez automatycznych zdarzeń kontaktu kandydata
-- ----------------------------------------------------------------------------
-- Ruter zdarzeń (`tg_route_domain_event_to_integrations`, 20260802153008)
-- zostaje bez zmian; filtr stoi na wejściu kolejki doręczeń, więc obejmuje
-- każdy rodzaj punktu końcowego. Zdarzenie `crm_lead.created.v1` powstaje
-- w tej samej instrukcji co wiadomość zgłoszenia (wyzwalacz kontaktu), więc
-- predykat oparty na danych widzi już wiersz `careers`.
CREATE OR REPLACE FUNCTION public.tg_integration_deliveries_skip_recruitment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_lead uuid;
BEGIN
  IF NEW.event_type NOT IN ('crm_lead.created.v1', 'crm_lead.updated.v1', 'crm_lead.stage_changed.v1')
     OR NEW.payload ->> 'aggregate_type' IS DISTINCT FROM 'crm_lead' THEN
    RETURN NEW;
  END IF;
  BEGIN
    v_lead := (NEW.payload ->> 'aggregate_id')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN NEW;
  END;
  IF v_lead IS NOT NULL AND public._crm_lead_recruitment_only(NEW.tenant_id, v_lead) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.tg_integration_deliveries_skip_recruitment()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_integration_deliveries_skip_recruitment ON public.integration_deliveries;
CREATE TRIGGER trg_integration_deliveries_skip_recruitment
  BEFORE INSERT ON public.integration_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.tg_integration_deliveries_skip_recruitment();

-- ----------------------------------------------------------------------------
-- C) Ogólna retencja CRM pomija kontakt z żywym zgłoszeniem
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._data_retention_crm_candidates(
  p_tenant uuid, p_cutoff timestamptz, p_limit integer)
RETURNS TABLE (lead_id uuid, last_activity timestamptz, last_tx timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH quiet AS MATERIALIZED (
    SELECT l.id, l.email_norm,
           GREATEST(l.created_at, l.last_activity_at, COALESCE(l.lifecycle_changed_at, l.created_at)) AS seen
      FROM public.crm_leads l
     WHERE l.tenant_id = p_tenant AND l.anonymized_at IS NULL AND l.user_id IS NULL
       AND l.created_at < p_cutoff AND l.last_activity_at < p_cutoff
       AND COALESCE(l.lifecycle_changed_at, l.created_at) < p_cutoff
       AND NOT EXISTS (SELECT 1 FROM public.data_retention_crm_extensions x
                        WHERE x.tenant_id = l.tenant_id AND x.lead_id = l.id AND x.extended_until > now())
       AND NOT EXISTS (SELECT 1 FROM public.newsletter_subscribers s
                        WHERE s.tenant_id = l.tenant_id AND lower(s.email) = l.email_norm
                          AND s.status IN ('pending', 'subscribed', 'confirmed'))
       AND NOT EXISTS (SELECT 1 FROM public.journey_enrollments e
                        WHERE e.tenant_id = l.tenant_id AND e.lead_id = l.id AND e.status IN ('active', 'waiting'))
       AND NOT EXISTS (SELECT 1 FROM public.crm_lead_notes n WHERE n.lead_id = l.id AND n.created_at >= p_cutoff)
       AND NOT EXISTS (SELECT 1 FROM public.crm_tasks k
                        WHERE k.lead_id = l.id AND (k.created_at >= p_cutoff OR k.updated_at >= p_cutoff))
       AND NOT EXISTS (SELECT 1 FROM public.crm_lead_stage_history h
                        WHERE h.tenant_id = l.tenant_id AND h.lead_id = l.id AND h.changed_at >= p_cutoff)
       AND NOT EXISTS (SELECT 1 FROM public.journey_enrollments e
                         JOIN public.journey_messages m ON m.enrollment_id = e.id
                         JOIN public.journey_message_events me ON me.message_id = m.message_id
                        WHERE e.tenant_id = l.tenant_id AND e.lead_id = l.id
                          AND me.kind IN ('open', 'click') AND me.occurred_at >= p_cutoff)
       AND NOT EXISTS (SELECT 1 FROM public.newsletter_subscribers s
                         JOIN public.newsletter_campaign_events ce ON ce.subscriber_id = s.id
                        WHERE s.tenant_id = l.tenant_id AND lower(s.email) = l.email_norm
                          AND ce.created_at >= p_cutoff)
       AND NOT EXISTS (SELECT 1 FROM public.event_people p
                         JOIN public.event_registrations r ON r.tenant_id = p.tenant_id AND r.person_id = p.id
                        WHERE p.tenant_id = l.tenant_id AND p.email_norm = l.email_norm AND r.created_at >= p_cutoff)
       AND NOT EXISTS (SELECT 1 FROM public.contact_messages cm
                        WHERE cm.tenant_id = l.tenant_id AND lower(cm.email) = l.email_norm
                          AND cm.created_at >= p_cutoff)
       -- Rekrutacja (20261123120100 C): żywe zgłoszenie kandydata trzyma
       -- kontakt poza tą regułą - okres wyznacza retencja rekrutacyjna
       -- (zamknięcie procesu + okres przechowywania, ważna zgoda na przyszłe
       -- rekrutacje), która po anonimizacji zgłoszenia oddaje kontakt tutaj.
       AND NOT EXISTS (SELECT 1 FROM public.contact_messages cm
                         JOIN public.career_applications a
                           ON a.message_id = cm.id AND a.tenant_id = cm.tenant_id
                        WHERE cm.tenant_id = l.tenant_id AND lower(cm.email) = l.email_norm
                          AND cm.form_id = 'careers' AND a.data_purged_at IS NULL)
     ORDER BY l.last_activity_at, l.id
     LIMIT GREATEST(p_limit, 0)
  )
  SELECT q.id, q.seen,
         NULLIF(GREATEST(
           COALESCE((SELECT max(COALESCE(o.paid_at, o.created_at)) FROM public.payment_orders o
                      WHERE o.tenant_id = p_tenant AND lower(o.receipt_email) = q.email_norm
                        AND o.status IN ('paid', 'refunded')), '-infinity'::timestamptz),
           COALESCE((SELECT max(COALESCE(r.paid_at, r.created_at)) FROM public.event_people p
                       JOIN public.event_registrations r ON r.tenant_id = p.tenant_id AND r.person_id = p.id
                      WHERE p.tenant_id = p_tenant AND p.email_norm = q.email_norm
                        AND r.payment_status IN ('paid', 'partially_refunded', 'refunded')), '-infinity'::timestamptz)),
           '-infinity'::timestamptz)
    FROM quiet q
$$;
REVOKE ALL ON FUNCTION public._data_retention_crm_candidates(uuid, timestamptz, integer) FROM PUBLIC, anon, authenticated, service_role;
