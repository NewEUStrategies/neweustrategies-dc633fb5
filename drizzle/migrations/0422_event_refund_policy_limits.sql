-- migrations-mirror: supabase/migrations/20261124093545_event_refund_policy_limits.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- ZWROT BILETU WEDLUG POLITYKI ZWROTOW: NAJWYZEJ 168 H, BEZ TRYBU 'none'
-- events-harness: include
--
-- DECYZJA WLASCICIELA 2026-11-24. Ustawienia wydarzenia nie moga byc gorsze
-- od gwarancji z polityki zwrotow (/zwroty-i-reklamacje): bilet zwraca sie
-- samodzielnie do 7 dni (168 h) przed startem. Panel (`participantSettings.ts`,
-- `REFUND_POLICY_DEADLINE_HOURS`, `SELECTABLE_REFUND_MODES`) pilnuje tego od
-- strony klienta; ta migracja domyka to samo w bazie, bo RPC zapisu mozna
-- wywolac z pominieciem panelu, a klon edycji kopiowal ustawienia 1:1.
--
-- CO ZMIENIA
--   1) `admin_event_participant_settings_save`: `refund_mode` wylacznie
--      'policy', `refund_deadline_hours` 0-168. Bledy w dotychczasowym
--      formacie (`invalid_refund_mode: ...`, `invalid_refund_deadline: ...`),
--      ktory panel juz mapuje. Reszta ciala bajt w bajt z
--      20260926153101_event_participant_foundation_part2.sql; SECURITY DEFINER,
--      search_path, REVOKE/GRANT bez zmian.
--   2) `_event_clone_participant_settings`: kopia dostaje 'policy' i
--      LEAST(termin zrodla, 168). Reszta ciala bajt w bajt z
--      20260927001300_event_clone_participant_settings.sql.
--   3) Wyzwalacz `event_participant_settings_refund_policy` (BEFORE INSERT
--      oraz BEFORE UPDATE zmieniajacy pola zwrotu): obrona w glebi dla kazdej
--      sciezki zapisu, takze service_role.
--
-- DLACZEGO WYZWALACZ, A NIE CHECK ... NOT VALID. RPC zapisuje przez
-- INSERT ... ON CONFLICT DO UPDATE i przy zapisie INNEGO ekranu (komunikacja,
-- certyfikat, ankieta) przenosi stare `refund_mode`/`refund_deadline_hours`
-- do nowej wersji wiersza. CHECK sprawdza CALY nowy wiersz (NOT VALID zwalnia
-- tylko z jednorazowej walidacji istniejacych danych), wiec wydarzenie
-- z dawnym 'none' albo terminem ponad 168 h nie mogloby zapisac nawet
-- przypomnien. Wyzwalacz sprawdza pola zwrotu wylacznie wtedy, gdy wiersz
-- powstaje albo gdy te pola sie ZMIENIAJA - zapisy niezwiazane ze zwrotem
-- przechodza, a dawny wiersz nie jest zmieniany po cichu.
--
-- CZEGO NIE ZMIENIA
--   * istniejacych wierszy ustawien (dawne 'none' i terminy ponad 168 h
--     zostaja, dopoki organizator nie zapisze zasad zwrotu w panelu - panel
--     wymusza wtedy wybor zwrotu do terminu);
--   * CHECK-ow tabeli (`refund_mode IN ('policy','none')`,
--     `refund_deadline_hours BETWEEN 0 AND 2160`) - dawne wiersze sa w nich
--     poprawne;
--   * istniejacych rejestracji ani reguly snapshotu z chwili zakupu
--     (`_event_registration_refund_assess`, GREATEST) - nie dotykamy ich.
--
-- KONTROLA PRZED I PO WDROZENIU (tylko odczyt):
--   SELECT count(*) FILTER (WHERE refund_mode <> 'policy') AS tryb_none,
--          count(*) FILTER (WHERE refund_deadline_hours > 168) AS termin_ponad_168
--     FROM public.event_participant_settings;
--   Liczby nie zmieniaja sie przy wdrozeniu (migracja nie rusza danych);
--   maleja, gdy organizatorzy zapisuja zasady zwrotu w panelu.
--
-- Testy: scripts/events-harness/runtime_test.d/13_participant_foundation.sql,
--   93_event_clone_participant_settings.sql, 24_cancel_refund_visibility.sql.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) RPC ZAPISU: zwrot wedlug polityki zwrotow
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_event_participant_settings_save(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid;
  v_uid uuid := auth.uid();
  v_event uuid;
  v_row public.event_participant_settings;
  v_key text;
  v_j jsonb;
  v_num numeric;
  v_text text;
  v_leads integer[];
  v_keys text[];
  i integer;
  c_bool_keys CONSTANT text[] := ARRAY[
    'calendar_export_enabled', 'reminders_enabled', 'session_reminders_enabled',
    'reminder_sms_enabled', 'transfer_enabled', 'certificate_enabled',
    'certificate_require_survey', 'survey_enabled', 'survey_anonymous', 'survey_invite_enabled'];
  c_text_keys CONSTANT text[] := ARRAY[
    'certificate_issuer_name', 'certificate_signatory_name', 'certificate_signatory_title_pl',
    'certificate_signatory_title_en', 'certificate_body_pl', 'certificate_body_en',
    'survey_intro_pl', 'survey_intro_en'];
  c_text_max CONSTANT integer[] := ARRAY[160, 120, 120, 120, 600, 600, 600, 600];
  c_known_keys CONSTANT text[] := ARRAY[
    'calendar_export_enabled', 'reminders_enabled', 'reminder_event_leads_minutes',
    'session_reminders_enabled', 'session_reminder_lead_minutes', 'reminder_sms_enabled',
    'transfer_enabled', 'transfer_deadline_hours', 'refund_mode', 'refund_deadline_hours',
    'waitlist_offer_hours', 'certificate_enabled', 'certificate_eligibility',
    'certificate_min_sessions', 'certificate_require_survey', 'certificate_hours',
    'certificate_issuer_name', 'certificate_signatory_name', 'certificate_signatory_title_pl',
    'certificate_signatory_title_en', 'certificate_body_pl', 'certificate_body_en',
    'survey_enabled', 'survey_anonymous', 'survey_close_after_days', 'survey_min_results',
    'survey_invite_enabled', 'survey_intro_pl', 'survey_intro_en'];
BEGIN
  v_tenant := public.assert_event_admin_tenant();

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'invalid_request: payload must be a JSON object';
  END IF;
  IF COALESCE(p_payload->>'event_id', '')
       !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RAISE EXCEPTION 'invalid_request: event_id is required';
  END IF;
  v_event := (p_payload->>'event_id')::uuid;
  IF NOT EXISTS (SELECT 1 FROM public.events e WHERE e.id = v_event AND e.tenant_id = v_tenant) THEN
    RAISE EXCEPTION 'not_found: event does not exist in this tenant';
  END IF;

  SELECT array_agg(k ORDER BY k) INTO v_keys
    FROM jsonb_object_keys(p_payload) k
   WHERE k = ANY (c_known_keys);
  IF v_keys IS NULL THEN
    -- Sam event_id: nic do zapisania, nic do ogloszenia.
    RETURN public.admin_event_participant_settings_get(v_event);
  END IF;

  SELECT s.* INTO v_row
    FROM public.event_participant_settings s
   WHERE s.tenant_id = v_tenant AND s.event_id = v_event
     FOR UPDATE;
  IF NOT FOUND THEN
    v_row := public._event_participant_settings_effective(v_tenant, v_event);
  END IF;

  -- ── Walidacja KAZDEJ wartosci PRZED zapisem; wynik w lokalnym wierszu ────
  -- Rzutowania stoja w OSOBNYCH instrukcjach po sprawdzeniu typu JSON:
  -- planista nie gwarantuje kolejnosci wyliczania warunkow w jednym IF.
  FOREACH v_key IN ARRAY c_bool_keys LOOP
    CONTINUE WHEN NOT (p_payload ? v_key);
    IF jsonb_typeof(p_payload->v_key) IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'invalid_boolean: %', v_key;
    END IF;
    CASE v_key
      WHEN 'calendar_export_enabled' THEN v_row.calendar_export_enabled := (p_payload->>v_key)::boolean;
      WHEN 'reminders_enabled' THEN v_row.reminders_enabled := (p_payload->>v_key)::boolean;
      WHEN 'session_reminders_enabled' THEN v_row.session_reminders_enabled := (p_payload->>v_key)::boolean;
      WHEN 'reminder_sms_enabled' THEN v_row.reminder_sms_enabled := (p_payload->>v_key)::boolean;
      WHEN 'transfer_enabled' THEN v_row.transfer_enabled := (p_payload->>v_key)::boolean;
      WHEN 'certificate_enabled' THEN v_row.certificate_enabled := (p_payload->>v_key)::boolean;
      WHEN 'certificate_require_survey' THEN v_row.certificate_require_survey := (p_payload->>v_key)::boolean;
      WHEN 'survey_enabled' THEN v_row.survey_enabled := (p_payload->>v_key)::boolean;
      WHEN 'survey_anonymous' THEN v_row.survey_anonymous := (p_payload->>v_key)::boolean;
      ELSE v_row.survey_invite_enabled := (p_payload->>v_key)::boolean;
    END CASE;
  END LOOP;

  IF p_payload ? 'reminder_event_leads_minutes' THEN
    v_j := p_payload->'reminder_event_leads_minutes';
    IF jsonb_typeof(v_j) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'invalid_reminder_leads: expected an array of at most 4 integers between 15 and 10080';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_j) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'number') THEN
      RAISE EXCEPTION 'invalid_reminder_leads: expected an array of at most 4 integers between 15 and 10080';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(v_j) x
       WHERE x::numeric % 1 <> 0 OR x::numeric < 15 OR x::numeric > 10080
    ) THEN
      RAISE EXCEPTION 'invalid_reminder_leads: expected an array of at most 4 integers between 15 and 10080';
    END IF;
    SELECT COALESCE(array_agg(DISTINCT x::integer ORDER BY x::integer DESC), '{}'::integer[])
      INTO v_leads
      FROM jsonb_array_elements_text(v_j) x;
    IF cardinality(v_leads) > 4 THEN
      RAISE EXCEPTION 'invalid_reminder_leads: expected an array of at most 4 integers between 15 and 10080';
    END IF;
    v_row.reminder_event_leads_minutes := v_leads;
  END IF;

  IF p_payload ? 'session_reminder_lead_minutes' THEN
    v_j := p_payload->'session_reminder_lead_minutes';
    IF jsonb_typeof(v_j) IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'invalid_session_lead: session_reminder_lead_minutes must be an integer between 5 and 240';
    END IF;
    v_num := (v_j #>> '{}')::numeric;
    IF v_num % 1 <> 0 OR v_num < 5 OR v_num > 240 THEN
      RAISE EXCEPTION 'invalid_session_lead: session_reminder_lead_minutes must be an integer between 5 and 240';
    END IF;
    v_row.session_reminder_lead_minutes := v_num::integer;
  END IF;

  IF p_payload ? 'transfer_deadline_hours' THEN
    v_j := p_payload->'transfer_deadline_hours';
    IF jsonb_typeof(v_j) IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'invalid_transfer_deadline: transfer_deadline_hours must be an integer between 0 and 720';
    END IF;
    v_num := (v_j #>> '{}')::numeric;
    IF v_num % 1 <> 0 OR v_num < 0 OR v_num > 720 THEN
      RAISE EXCEPTION 'invalid_transfer_deadline: transfer_deadline_hours must be an integer between 0 and 720';
    END IF;
    v_row.transfer_deadline_hours := v_num::integer;
  END IF;

  -- ZMIANA 20261124: zasada zwrotu z polityki zwrotow. Wolno wylacznie
  -- 'policy' (zwrot do terminu); 'none' zostaje w CHECK-u tabeli dla wierszy
  -- zapisanych wczesniej, ale nowej wartosci 'none' RPC nie przyjmie.
  IF p_payload ? 'refund_mode' THEN
    v_j := p_payload->'refund_mode';
    IF jsonb_typeof(v_j) IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'invalid_refund_mode: refund_mode must be policy';
    END IF;
    IF (v_j #>> '{}') IS DISTINCT FROM 'policy' THEN
      RAISE EXCEPTION 'invalid_refund_mode: refund_mode must be policy';
    END IF;
    v_row.refund_mode := v_j #>> '{}';
  END IF;

  -- ZMIANA 20261124: termin najwyzej 168 h przed startem (polityka zwrotow:
  -- zwrot biletu do 7 dni przed wydarzeniem). Wiecej godzin konczy zwroty
  -- wczesniej, czyli daje kupujacym gorsze warunki niz obiecuje polityka.
  IF p_payload ? 'refund_deadline_hours' THEN
    v_j := p_payload->'refund_deadline_hours';
    IF jsonb_typeof(v_j) IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'invalid_refund_deadline: refund_deadline_hours must be an integer between 0 and 168';
    END IF;
    v_num := (v_j #>> '{}')::numeric;
    IF v_num % 1 <> 0 OR v_num < 0 OR v_num > 168 THEN
      RAISE EXCEPTION 'invalid_refund_deadline: refund_deadline_hours must be an integer between 0 and 168';
    END IF;
    v_row.refund_deadline_hours := v_num::integer;
  END IF;

  IF p_payload ? 'waitlist_offer_hours' THEN
    v_j := p_payload->'waitlist_offer_hours';
    IF jsonb_typeof(v_j) IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'invalid_offer_hours: waitlist_offer_hours must be an integer between 2 and 168';
    END IF;
    v_num := (v_j #>> '{}')::numeric;
    IF v_num % 1 <> 0 OR v_num < 2 OR v_num > 168 THEN
      RAISE EXCEPTION 'invalid_offer_hours: waitlist_offer_hours must be an integer between 2 and 168';
    END IF;
    v_row.waitlist_offer_hours := v_num::integer;
  END IF;

  IF p_payload ? 'certificate_eligibility' THEN
    v_j := p_payload->'certificate_eligibility';
    IF jsonb_typeof(v_j) IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'invalid_certificate_eligibility: expected attended, sessions_min or confirmed';
    END IF;
    IF (v_j #>> '{}') NOT IN ('attended', 'sessions_min', 'confirmed') THEN
      RAISE EXCEPTION 'invalid_certificate_eligibility: expected attended, sessions_min or confirmed';
    END IF;
    v_row.certificate_eligibility := v_j #>> '{}';
  END IF;

  IF p_payload ? 'certificate_min_sessions' THEN
    v_j := p_payload->'certificate_min_sessions';
    IF jsonb_typeof(v_j) = 'null' THEN
      v_row.certificate_min_sessions := NULL;
    ELSE
      IF jsonb_typeof(v_j) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'invalid_certificate_min_sessions: certificate_min_sessions must be null or an integer between 1 and 100';
      END IF;
      v_num := (v_j #>> '{}')::numeric;
      IF v_num % 1 <> 0 OR v_num < 1 OR v_num > 100 THEN
        RAISE EXCEPTION 'invalid_certificate_min_sessions: certificate_min_sessions must be null or an integer between 1 and 100';
      END IF;
      v_row.certificate_min_sessions := v_num::integer;
    END IF;
  END IF;

  IF p_payload ? 'certificate_hours' THEN
    v_j := p_payload->'certificate_hours';
    IF jsonb_typeof(v_j) = 'null' THEN
      v_row.certificate_hours := NULL;
    ELSE
      IF jsonb_typeof(v_j) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'invalid_certificate_hours: certificate_hours must be null or a number greater than 0 and at most 999';
      END IF;
      -- Zaokraglenie PRZED sprawdzeniem zakresu: numeric(5,2) zaokragla przy
      -- zapisie, wiec 0.001 dawalo 0.00 (CHECK) a 999.999 - przepelnienie.
      v_num := round((v_j #>> '{}')::numeric, 2);
      IF v_num <= 0 OR v_num > 999 THEN
        RAISE EXCEPTION 'invalid_certificate_hours: certificate_hours must be null or a number greater than 0 and at most 999';
      END IF;
      v_row.certificate_hours := v_num;
    END IF;
  END IF;

  FOR i IN 1 .. array_length(c_text_keys, 1) LOOP
    v_key := c_text_keys[i];
    CONTINUE WHEN NOT (p_payload ? v_key);
    v_j := p_payload->v_key;
    IF jsonb_typeof(v_j) = 'null' THEN
      v_text := NULL;
    ELSIF jsonb_typeof(v_j) = 'string' THEN
      v_text := NULLIF(btrim(v_j #>> '{}'), '');
    ELSE
      RAISE EXCEPTION 'invalid_text_length: %', v_key;
    END IF;
    IF v_text IS NOT NULL AND char_length(v_text) > c_text_max[i] THEN
      RAISE EXCEPTION 'invalid_text_length: %', v_key;
    END IF;
    CASE v_key
      WHEN 'certificate_issuer_name' THEN v_row.certificate_issuer_name := v_text;
      WHEN 'certificate_signatory_name' THEN v_row.certificate_signatory_name := v_text;
      WHEN 'certificate_signatory_title_pl' THEN v_row.certificate_signatory_title_pl := v_text;
      WHEN 'certificate_signatory_title_en' THEN v_row.certificate_signatory_title_en := v_text;
      WHEN 'certificate_body_pl' THEN v_row.certificate_body_pl := v_text;
      WHEN 'certificate_body_en' THEN v_row.certificate_body_en := v_text;
      WHEN 'survey_intro_pl' THEN v_row.survey_intro_pl := v_text;
      ELSE v_row.survey_intro_en := v_text;
    END CASE;
  END LOOP;

  IF p_payload ? 'survey_close_after_days' THEN
    v_j := p_payload->'survey_close_after_days';
    IF jsonb_typeof(v_j) IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'invalid_survey_close_days: survey_close_after_days must be an integer between 1 and 90';
    END IF;
    v_num := (v_j #>> '{}')::numeric;
    IF v_num % 1 <> 0 OR v_num < 1 OR v_num > 90 THEN
      RAISE EXCEPTION 'invalid_survey_close_days: survey_close_after_days must be an integer between 1 and 90';
    END IF;
    v_row.survey_close_after_days := v_num::integer;
  END IF;

  IF p_payload ? 'survey_min_results' THEN
    v_j := p_payload->'survey_min_results';
    IF jsonb_typeof(v_j) IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'invalid_survey_min_results: survey_min_results must be an integer between 5 and 50';
    END IF;
    v_num := (v_j #>> '{}')::numeric;
    IF v_num % 1 <> 0 OR v_num < 5 OR v_num > 50 THEN
      RAISE EXCEPTION 'invalid_survey_min_results: survey_min_results must be an integer between 5 and 50';
    END IF;
    v_row.survey_min_results := v_num::integer;
  END IF;

  -- Regula miedzypolowa liczona na WIERSZU WYNIKOWYM (zapisany stan + podane
  -- klucze), nie na samym ladunku.
  IF v_row.certificate_eligibility = 'sessions_min' AND v_row.certificate_min_sessions IS NULL THEN
    RAISE EXCEPTION 'invalid_certificate_min_sessions: sessions_min eligibility requires certificate_min_sessions';
  END IF;

  -- ── Zapis: WYLACZNIE podane klucze (brak klucza = bez zmian) ─────────────
  INSERT INTO public.event_participant_settings AS s (
    tenant_id, event_id,
    calendar_export_enabled, reminders_enabled, reminder_event_leads_minutes,
    session_reminders_enabled, session_reminder_lead_minutes, reminder_sms_enabled,
    transfer_enabled, transfer_deadline_hours, refund_mode, refund_deadline_hours,
    waitlist_offer_hours, certificate_enabled, certificate_eligibility,
    certificate_min_sessions, certificate_require_survey, certificate_hours,
    certificate_issuer_name, certificate_signatory_name, certificate_signatory_title_pl,
    certificate_signatory_title_en, certificate_body_pl, certificate_body_en,
    survey_enabled, survey_anonymous, survey_close_after_days, survey_min_results,
    survey_invite_enabled, survey_intro_pl, survey_intro_en, updated_by
  ) VALUES (
    v_tenant, v_event,
    v_row.calendar_export_enabled, v_row.reminders_enabled, v_row.reminder_event_leads_minutes,
    v_row.session_reminders_enabled, v_row.session_reminder_lead_minutes, v_row.reminder_sms_enabled,
    -- ZMIANA 20261124: wyzwalacz BEFORE INSERT oglada proponowany wiersz takze
    -- przy ON CONFLICT (przed wykryciem konfliktu). Bez klucza w ladunku
    -- proponujemy wartosci zgodne z polityka: przy konflikcie i tak zostaja
    -- wartosci zapisane (`s.*` nizej), a nowy wiersz ma w `v_row` wartosci
    -- domyslne ('policy', 168). Dawny wiersz z 'none' nie blokuje wiec zapisu
    -- innych pol.
    v_row.transfer_enabled, v_row.transfer_deadline_hours,
    CASE WHEN p_payload ? 'refund_mode' THEN v_row.refund_mode ELSE 'policy' END,
    CASE WHEN p_payload ? 'refund_deadline_hours' THEN v_row.refund_deadline_hours
         ELSE LEAST(v_row.refund_deadline_hours, 168) END,
    v_row.waitlist_offer_hours, v_row.certificate_enabled, v_row.certificate_eligibility,
    v_row.certificate_min_sessions, v_row.certificate_require_survey, v_row.certificate_hours,
    v_row.certificate_issuer_name, v_row.certificate_signatory_name, v_row.certificate_signatory_title_pl,
    v_row.certificate_signatory_title_en, v_row.certificate_body_pl, v_row.certificate_body_en,
    v_row.survey_enabled, v_row.survey_anonymous, v_row.survey_close_after_days, v_row.survey_min_results,
    v_row.survey_invite_enabled, v_row.survey_intro_pl, v_row.survey_intro_en, v_uid
  )
  ON CONFLICT (tenant_id, event_id) DO UPDATE SET
    calendar_export_enabled = CASE WHEN p_payload ? 'calendar_export_enabled' THEN EXCLUDED.calendar_export_enabled ELSE s.calendar_export_enabled END,
    reminders_enabled = CASE WHEN p_payload ? 'reminders_enabled' THEN EXCLUDED.reminders_enabled ELSE s.reminders_enabled END,
    reminder_event_leads_minutes = CASE WHEN p_payload ? 'reminder_event_leads_minutes' THEN EXCLUDED.reminder_event_leads_minutes ELSE s.reminder_event_leads_minutes END,
    session_reminders_enabled = CASE WHEN p_payload ? 'session_reminders_enabled' THEN EXCLUDED.session_reminders_enabled ELSE s.session_reminders_enabled END,
    session_reminder_lead_minutes = CASE WHEN p_payload ? 'session_reminder_lead_minutes' THEN EXCLUDED.session_reminder_lead_minutes ELSE s.session_reminder_lead_minutes END,
    reminder_sms_enabled = CASE WHEN p_payload ? 'reminder_sms_enabled' THEN EXCLUDED.reminder_sms_enabled ELSE s.reminder_sms_enabled END,
    transfer_enabled = CASE WHEN p_payload ? 'transfer_enabled' THEN EXCLUDED.transfer_enabled ELSE s.transfer_enabled END,
    transfer_deadline_hours = CASE WHEN p_payload ? 'transfer_deadline_hours' THEN EXCLUDED.transfer_deadline_hours ELSE s.transfer_deadline_hours END,
    refund_mode = CASE WHEN p_payload ? 'refund_mode' THEN EXCLUDED.refund_mode ELSE s.refund_mode END,
    refund_deadline_hours = CASE WHEN p_payload ? 'refund_deadline_hours' THEN EXCLUDED.refund_deadline_hours ELSE s.refund_deadline_hours END,
    waitlist_offer_hours = CASE WHEN p_payload ? 'waitlist_offer_hours' THEN EXCLUDED.waitlist_offer_hours ELSE s.waitlist_offer_hours END,
    certificate_enabled = CASE WHEN p_payload ? 'certificate_enabled' THEN EXCLUDED.certificate_enabled ELSE s.certificate_enabled END,
    certificate_eligibility = CASE WHEN p_payload ? 'certificate_eligibility' THEN EXCLUDED.certificate_eligibility ELSE s.certificate_eligibility END,
    certificate_min_sessions = CASE WHEN p_payload ? 'certificate_min_sessions' THEN EXCLUDED.certificate_min_sessions ELSE s.certificate_min_sessions END,
    certificate_require_survey = CASE WHEN p_payload ? 'certificate_require_survey' THEN EXCLUDED.certificate_require_survey ELSE s.certificate_require_survey END,
    certificate_hours = CASE WHEN p_payload ? 'certificate_hours' THEN EXCLUDED.certificate_hours ELSE s.certificate_hours END,
    certificate_issuer_name = CASE WHEN p_payload ? 'certificate_issuer_name' THEN EXCLUDED.certificate_issuer_name ELSE s.certificate_issuer_name END,
    certificate_signatory_name = CASE WHEN p_payload ? 'certificate_signatory_name' THEN EXCLUDED.certificate_signatory_name ELSE s.certificate_signatory_name END,
    certificate_signatory_title_pl = CASE WHEN p_payload ? 'certificate_signatory_title_pl' THEN EXCLUDED.certificate_signatory_title_pl ELSE s.certificate_signatory_title_pl END,
    certificate_signatory_title_en = CASE WHEN p_payload ? 'certificate_signatory_title_en' THEN EXCLUDED.certificate_signatory_title_en ELSE s.certificate_signatory_title_en END,
    certificate_body_pl = CASE WHEN p_payload ? 'certificate_body_pl' THEN EXCLUDED.certificate_body_pl ELSE s.certificate_body_pl END,
    certificate_body_en = CASE WHEN p_payload ? 'certificate_body_en' THEN EXCLUDED.certificate_body_en ELSE s.certificate_body_en END,
    survey_enabled = CASE WHEN p_payload ? 'survey_enabled' THEN EXCLUDED.survey_enabled ELSE s.survey_enabled END,
    survey_anonymous = CASE WHEN p_payload ? 'survey_anonymous' THEN EXCLUDED.survey_anonymous ELSE s.survey_anonymous END,
    survey_close_after_days = CASE WHEN p_payload ? 'survey_close_after_days' THEN EXCLUDED.survey_close_after_days ELSE s.survey_close_after_days END,
    survey_min_results = CASE WHEN p_payload ? 'survey_min_results' THEN EXCLUDED.survey_min_results ELSE s.survey_min_results END,
    survey_invite_enabled = CASE WHEN p_payload ? 'survey_invite_enabled' THEN EXCLUDED.survey_invite_enabled ELSE s.survey_invite_enabled END,
    survey_intro_pl = CASE WHEN p_payload ? 'survey_intro_pl' THEN EXCLUDED.survey_intro_pl ELSE s.survey_intro_pl END,
    survey_intro_en = CASE WHEN p_payload ? 'survey_intro_en' THEN EXCLUDED.survey_intro_en ELSE s.survey_intro_en END,
    updated_by = EXCLUDED.updated_by;

  PERFORM public.emit_domain_event(
    v_tenant,
    'event_participant_settings',
    v_event::text,
    'event.participant_settings.updated.v1',
    jsonb_build_object('event_id', v_event, 'keys', to_jsonb(v_keys)),
    v_uid
  );

  RETURN public.admin_event_participant_settings_get(v_event);
END;
$function$;
COMMENT ON FUNCTION public.admin_event_participant_settings_save(jsonb) IS
  'Panel: zapis ustawien uczestnika. Brak klucza = bez zmian; kazda wartosc walidowana PRZED zapisem (invalid_*), pusty tekst = NULL. Zwrot wg polityki zwrotow: refund_mode wylacznie policy, refund_deadline_hours 0-168 (od 20261124). Emituje event.participant_settings.updated.v1 {event_id, keys}. Zwraca to samo co _get.';
REVOKE ALL ON FUNCTION public.admin_event_participant_settings_save(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_event_participant_settings_save(jsonb) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2) KLON EDYCJI: zasada zwrotu wyrownana do polityki zwrotow
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._event_clone_participant_settings(
  p_tenant uuid, p_src uuid, p_new uuid, p_ctx jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_uid uuid := (p_ctx->>'uid')::uuid;
  v_n integer;
BEGIN
  -- Wiersz 1:1 z wydarzeniem. Nowego wydarzenia nic jeszcze nie zasialo,
  -- a ON CONFLICT nie nadpisze wiersza, gdyby jednak byl.
  -- ZMIANA 20261124: zasada zwrotu NIE przechodzi 1:1. Kopia dostaje zawsze
  -- 'policy' i termin LEAST(zrodlo, 168) - dawne 'none' albo termin ponad
  -- 168 h nie przenosza sie do nowej edycji (polityka zwrotow).
  INSERT INTO public.event_participant_settings (
    tenant_id, event_id,
    calendar_export_enabled, reminders_enabled, reminder_event_leads_minutes,
    session_reminders_enabled, session_reminder_lead_minutes, reminder_sms_enabled,
    transfer_enabled, transfer_deadline_hours, refund_mode, refund_deadline_hours,
    waitlist_offer_hours, certificate_enabled, certificate_eligibility,
    certificate_min_sessions, certificate_require_survey, certificate_hours,
    certificate_issuer_name, certificate_signatory_name, certificate_signatory_title_pl,
    certificate_signatory_title_en, certificate_body_pl, certificate_body_en,
    survey_enabled, survey_anonymous, survey_close_after_days, survey_min_results,
    survey_invite_enabled, survey_intro_pl, survey_intro_en, updated_by
  )
  SELECT p_tenant, p_new,
         s.calendar_export_enabled, s.reminders_enabled, s.reminder_event_leads_minutes,
         s.session_reminders_enabled, s.session_reminder_lead_minutes, s.reminder_sms_enabled,
         s.transfer_enabled, s.transfer_deadline_hours, 'policy', LEAST(s.refund_deadline_hours, 168),
         s.waitlist_offer_hours, s.certificate_enabled, s.certificate_eligibility,
         s.certificate_min_sessions, s.certificate_require_survey, s.certificate_hours,
         s.certificate_issuer_name, s.certificate_signatory_name, s.certificate_signatory_title_pl,
         s.certificate_signatory_title_en, s.certificate_body_pl, s.certificate_body_en,
         s.survey_enabled, s.survey_anonymous, s.survey_close_after_days, s.survey_min_results,
         s.survey_invite_enabled, s.survey_intro_pl, s.survey_intro_en, v_uid
  FROM public.event_participant_settings s
  WHERE s.tenant_id = p_tenant AND s.event_id = p_src
  ON CONFLICT (tenant_id, event_id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  RETURN jsonb_build_object('copied', jsonb_build_object('participant_settings', v_n));
END;
$fn$;

REVOKE ALL ON FUNCTION public._event_clone_participant_settings(uuid, uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_clone_participant_settings(uuid, uuid, uuid, jsonb)
  TO service_role;
COMMENT ON FUNCTION public._event_clone_participant_settings(uuid, uuid, uuid, jsonb) IS
  'Klon ustawien uczestnika (zawsze): wiersz event_participant_settings 1:1 (przypomnienia, kalendarz, przekazanie, oferty listy rezerwowej, certyfikat, ankieta) bez przesuniecia - wartosci sa wzgledne do terminu; zwrot wyrownany do polityki zwrotow: refund_mode = policy, refund_deadline_hours = LEAST(zrodlo, 168) (od 20261124); updated_by = aktor klonu. Zrodlo bez wiersza = kopia z wartosciami domyslnymi. Pomocnik klonu edycji.';

-- ----------------------------------------------------------------------------
-- 3) WYZWALACZ: pola zwrotu przy kazdym nowym wierszu i kazdej ICH zmianie
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._tg_event_participant_settings_refund_policy()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.refund_mode IS DISTINCT FROM 'policy' THEN
    RAISE EXCEPTION 'invalid_refund_mode: refund_mode must be policy'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.refund_deadline_hours IS NULL OR NEW.refund_deadline_hours > 168 THEN
    RAISE EXCEPTION 'invalid_refund_deadline: refund_deadline_hours must be an integer between 0 and 168'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public._tg_event_participant_settings_refund_policy() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public._tg_event_participant_settings_refund_policy() IS
  'Zwrot biletu wedlug polityki zwrotow: refund_mode = policy, refund_deadline_hours <= 168. Wolana przy INSERT i przy UPDATE, ktory ZMIENIA pola zwrotu - zapis innych pol dawnego wiersza przechodzi (decyzja wlasciciela 2026-11-24).';

DROP TRIGGER IF EXISTS event_participant_settings_refund_policy_insert ON public.event_participant_settings;
CREATE TRIGGER event_participant_settings_refund_policy_insert
  BEFORE INSERT ON public.event_participant_settings
  FOR EACH ROW
  EXECUTE FUNCTION public._tg_event_participant_settings_refund_policy();

DROP TRIGGER IF EXISTS event_participant_settings_refund_policy_update ON public.event_participant_settings;
CREATE TRIGGER event_participant_settings_refund_policy_update
  BEFORE UPDATE OF refund_mode, refund_deadline_hours ON public.event_participant_settings
  FOR EACH ROW
  WHEN (NEW.refund_mode IS DISTINCT FROM OLD.refund_mode
        OR NEW.refund_deadline_hours IS DISTINCT FROM OLD.refund_deadline_hours)
  EXECUTE FUNCTION public._tg_event_participant_settings_refund_policy();
