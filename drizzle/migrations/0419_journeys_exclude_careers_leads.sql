-- migrations-mirror: supabase/migrations/20261123120100_journeys_exclude_careers_leads.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- ŚCIEŻKI KOMUNIKACJI: KANDYDACI DO PRACY POZA AUTOMATYZACJĄ (RODO, L8).
--
-- DEFEKT: zgłoszenie z /zatrudniamy zakłada kontakt CRM (`crm_upsert_from_form`)
-- i stempluje go `source_type = 'careers'`. Formularz rekrutacyjny jest
-- wyłączony ze zdarzenia `contact_message.submitted.v1` (20261020162800), ale
-- NIE ze zdarzenia `crm_lead.created.v1`, którego wyzwalacz ścieżek nie zna
-- pola `source_type`. Ścieżka uruchamiana utworzeniem kontaktu zapisywała więc
-- kandydata do komunikacji - przetwarzanie w celu niezgodnym z celem zebrania
-- danych (art. 5 ust. 1 lit. b RODO; docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md).
--
-- ZMIANA: `_journey_enroll` (ciało 1:1 z 20261020140000) odrzuca zapis
-- kontaktu `careers` bez zgody marketingowej. Bramka stoi w JEDYNYM miejscu,
-- które zakłada zapis (zdarzenie, przebudzenie, ręczny zapis z panelu), więc
-- obejmuje każdy wyzwalacz. Stempel `careers` pada tuż po założeniu kontaktu,
-- a skrzynka zdarzeń jest drenowana w kolejnym ticku - w chwili zapisu
-- kontakt jest już oznaczony. Zapis testowy (`p_is_test`) przechodzi.
-- Kontakt, który później udzieli zgody marketingowej (double opt-in
-- newslettera), wraca do ścieżek na zwykłych zasadach.
--
-- IDEMPOTENTNA: CREATE OR REPLACE FUNCTION, bezstanowe REVOKE.
-- DOWÓD: supabase/tests/careers_future_consent_retention_test.sql (sekcja
-- „ścieżki").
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
  v_source_type text;
  v_marketing boolean;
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

  SELECT l.user_id, l.source_type, l.marketing_consent
    INTO v_user, v_source_type, v_marketing
    FROM public.crm_leads l
   WHERE l.id = p_lead_id AND l.tenant_id = p_tenant;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- KANDYDAT NIE JEST ODBIORCĄ KOMUNIKACJI (RODO, rekrutacja L8): kontakt
  -- założony zgłoszeniem z /zatrudniamy (`source_type = 'careers'`) bez
  -- zgody marketingowej nie wchodzi do żadnej ścieżki - dane zebrane w celu
  -- rekrutacji nie mogą zasilać automatyzacji komunikacji (art. 5 ust. 1
  -- lit. b RODO). Zapis testowy z panelu przechodzi (podgląd personelu).
  IF NOT p_is_test AND v_source_type = 'careers' AND NOT COALESCE(v_marketing, false) THEN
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
  'Zapis kontaktu do sciezki (zdarzenie, przebudzenie, panel). Od 20261123120100 odrzuca kontakt rekrutacyjny (source_type careers) bez zgody marketingowej - dane kandydatow nie zasilaja automatyzacji komunikacji.';
