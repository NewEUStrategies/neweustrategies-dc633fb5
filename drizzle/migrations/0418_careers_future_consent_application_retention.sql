-- migrations-mirror: supabase/migrations/20261123120000_careers_future_consent_application_retention.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- REKRUTACJA (RODO): ZGODA NA PRZYSZŁE REKRUTACJE, RETENCJA CAŁEGO ZGŁOSZENIA
-- I ŚCIEŻKA PRZEDŁUŻANIA ZGODY.
--
-- Źródło decyzji: docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md (luki L4-L7, L10,
-- decyzje D1-D2, ścieżka D.6, specyfikacja T2, T3, T6, T7).
--
-- DEFEKTY STANU WYJŚCIOWEGO:
--   L5. Retencja (20260814110000) usuwała wyłącznie PLIK CV. Po upływie okresu
--       w `contact_messages` zostawały imię, nazwisko, e-mail, telefon,
--       LinkedIn, treść, link do CV, a w CRM - kontakt z aliasami ścieżek CV.
--   L6. Zgłoszenie z samym linkiem do CV (`custom.cv_url`) nie trafiało do
--       kolejki nigdy - skan wybierał wiersze z niepustym `cv_path`.
--   L4. Nie było zgody na przyszłe rekrutacje; skan retencji nie znałby jej
--       i skasowałby CV osoby, która zgodziła się zostać w bazie kandydatów.
--   L10. Kandydat nie miał kanału wycofania zgody innego niż e-mail do biura.
--
-- ZMIANA:
--   A. `career_settings`: przegląd otwartego procesu (`open_review_days`),
--      wiadomość po zamknięciu procesu (`closure_notice_enabled`), BEZPIECZNY
--      START usuwania całych zgłoszeń (`application_purge_enforce_after`;
--      najemcy z istniejącymi zgłoszeniami dostają +14 dni, przez które skan
--      tylko liczy - ten sam wzorzec co `data_retention_settings`).
--   B. `career_applications`: chwila zamknięcia procesu (`closed_at` -
--      `stage_changed_at` zmienia się też przy ponownym otwarciu), zgoda na
--      przyszłe rekrutacje (od, do, wycofana), nonce linków decyzji
--      (jednorazowość), znaczniki wysłanych wiadomości, `data_purged_at`.
--   C. Wyzwalacze: założenie procesu czyta zgodę `recruitment_future`
--      z formularza; zmiana etapu ustawia/zeruje `closed_at`.
--   D. `_career_application_purge` - anonimizacja CAŁEGO zgłoszenia: plik CV
--      do kolejki usunięć, wiersz wiadomości bez danych osobowych, notatki
--      procesu i dziennika wyczyszczone, kontakt CRM istniejący WYŁĄCZNIE
--      z powodu rekrutacji - zanonimizowany regułą retencji CRM, a pozostałe
--      kontakty bez aliasów ścieżek CV.
--   E. `career_application_retention_scan` - zadanie dzienne: proces zamknięty
--      dłużej niż `cv_retention_days` i brak ważnej zgody -> D; przed
--      `application_purge_enforce_after` tylko licznik (podgląd).
--   F. `career_cv_gc_scan` - gałąź retencji pliku liczy od `closed_at`
--      i NIE kasuje CV objętego ważną zgodą na przyszłe rekrutacje.
--   G. `career_future_consent_decide` - decyzja kandydata z linku (udzielenie
--      albo przedłużenie / wycofanie), wpis w `crm_consent_log`, rotacja nonce.
--   H. `career_consent_notice_claim` / `career_consent_notice_release` -
--      kolejka wiadomości E1 (zamknięcie procesu), E2 (prośba o przedłużenie,
--      30 dni przed wygaśnięciem), E3 (przypomnienie, 7 dni przed) i EL
--      (informacja dla kandydatów sprzed zmiany formularza, punkt I).
--   I. KANDYDACI SPRZED ZMIANY FORMULARZA (decyzja administratora 2026-11-23:
--      „osoby, które już wysłały CV - domyślnie niech mają akceptację
--      włączoną, taka była ich intencja"). `_career_legacy_future_consent_backfill`
--      uznaje zgodę z dawnego formularza („Zgadzam się na przetwarzanie moich
--      danych w celu prowadzenia rekrutacji przez New European Strategies.")
--      za obejmującą przyszłe rekrutacje: treść nie zawężała celu do jednego
--      naboru, a zgłoszenia spontaniczne z natury dotyczyły rekrutacji
--      w ogóle. Ramy, które czynią to rozliczalnym (art. 5 ust. 2, art. 7
--      ust. 1, art. 13 ust. 3 RODO): okres 12 miesięcy OD ZGŁOSZENIA (nie od
--      wdrożenia), ale nie krócej niż 45 dni od wdrożenia - tak, żeby każdy
--      dostał informację EL z linkiem wycofania, a potem prośbę o przedłużenie
--      E2/E3 (brak odpowiedzi = wygaśnięcie); wpis w rejestrze zgód opisuje
--      UZNANIE wcześniejszej zgody, a nie nowe oświadczenie; bez osób
--      zatrudnionych, zgłoszeń zanonimizowanych i tych, które nie zawierały
--      dawnej zgody. Podstawa `future_consent_basis` = `legacy_form`.
--
-- OKRES ZGODY = 12 MIESIĘCY to część TREŚCI zgody
-- (`RECRUITMENT_FUTURE_MONTHS` w src/lib/careers/recruitmentConsent.ts), więc
-- nie jest ustawieniem najemcy; parytet pilnuje test
-- src/lib/careers/__tests__/futureConsentSqlParity.test.ts.
--
-- HARNESS KARIERY: plik wchodzi do `scripts/careers-harness` (selektor po
-- `public.career_`). Odwołania do powierzchni spoza modułu (`crm_consent_log`,
-- `newsletter_subscribers`, `event_people`, `payment_orders`,
-- `_data_retention_anonymize_lead`) stoją WYŁĄCZNIE w ciałach plpgsql,
-- a gałąź CRM jest strzeżona `to_regprocedure(...)` - harness wykonuje resztę
-- (anonimizację wiadomości, kolejkę CV, zgody na wierszu procesu).
--
-- IDEMPOTENTNA: ADD COLUMN IF NOT EXISTS, ograniczenia w DO ... EXCEPTION,
-- CREATE OR REPLACE FUNCTION, DROP TRIGGER IF EXISTS przed CREATE, backfille
-- warunkowe (powtórka niczego nie zmienia), bezstanowe REVOKE/GRANT.
-- DOWÓD: scripts/careers-harness/runtime_test.sql (sekcja 20+),
-- supabase/tests/careers_future_consent_retention_test.sql.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- A) Ustawienia najemcy
-- ----------------------------------------------------------------------------
ALTER TABLE public.career_settings
  ADD COLUMN IF NOT EXISTS open_review_days integer NOT NULL DEFAULT 90,
  ADD COLUMN IF NOT EXISTS closure_notice_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS application_purge_enforce_after timestamptz;

DO $$
BEGIN
  ALTER TABLE public.career_settings
    ADD CONSTRAINT career_settings_open_review_days_check
    CHECK (open_review_days BETWEEN 7 AND 365);
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

COMMENT ON COLUMN public.career_settings.open_review_days IS
  'Po ilu dniach bez zmiany etapu otwarty proces wymaga przegladu (panel). Otwarty proces nie traci danych automatycznie - przeglad zamyka go decyzja czlowieka.';
COMMENT ON COLUMN public.career_settings.closure_notice_enabled IS
  'Czy kandydat dostaje wiadomosc E1 po zamknieciu procesu (odrzucony / wycofane), 24 h po zmianie etapu.';
COMMENT ON COLUMN public.career_settings.application_purge_enforce_after IS
  'Bezpieczny start usuwania calych zgloszen: przed ta chwila skan retencji tylko liczy. NULL = bez okresu ochronnego (najemca bez historii zgloszen).';

-- BEZPIECZNY START: każdy najemca, który MA już zgłoszenia, dostaje 14 dni
-- podglądu (skan liczy, panel pokazuje, nic nie znika). Powtórka migracji nie
-- przesuwa terminu (COALESCE z wartością już zapisaną).
INSERT INTO public.career_settings (tenant_id, application_purge_enforce_after)
SELECT DISTINCT a.tenant_id, now() + interval '14 days'
  FROM public.career_applications a
ON CONFLICT (tenant_id) DO UPDATE
   SET application_purge_enforce_after = COALESCE(
         public.career_settings.application_purge_enforce_after,
         EXCLUDED.application_purge_enforce_after);

-- ----------------------------------------------------------------------------
-- B) Proces: zamknięcie, zgoda na przyszłe rekrutacje, wiadomości, anonimizacja
-- ----------------------------------------------------------------------------
ALTER TABLE public.career_applications
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS future_consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS future_consent_until timestamptz,
  ADD COLUMN IF NOT EXISTS future_consent_withdrawn_at timestamptz,
  ADD COLUMN IF NOT EXISTS consent_nonce uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS closure_notice_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS future_notice_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS future_reminder_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS data_purged_at timestamptz,
  ADD COLUMN IF NOT EXISTS future_consent_basis text,
  ADD COLUMN IF NOT EXISTS legacy_notice_sent_at timestamptz;

DO $$
BEGIN
  ALTER TABLE public.career_applications
    ADD CONSTRAINT career_applications_future_consent_basis_check
    CHECK (future_consent_basis IS NULL OR future_consent_basis IN ('form', 'link', 'legacy_form'));
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

COMMENT ON COLUMN public.career_applications.future_consent_basis IS
  'Skad zgoda na przyszle rekrutacje: form (pole formularza), link (decyzja z wiadomosci), legacy_form (uznanie zgody z formularza sprzed 2026-11-23, punkt I migracji 20261123120000).';

COMMENT ON COLUMN public.career_applications.closed_at IS
  'Chwila wejscia w etap zamkniety (hired / rejected / withdrawn); NULL przy procesie otwartym. Od niej biegnie okres przechowywania.';
COMMENT ON COLUMN public.career_applications.future_consent_until IS
  'Koniec waznosci zgody na przyszle rekrutacje (12 miesiecy od udzielenia lub przedluzenia; przy wycofaniu = chwila wycofania).';
COMMENT ON COLUMN public.career_applications.consent_nonce IS
  'Nonce podpisanych linkow decyzji kandydata. Rotowany przy kazdej decyzji - link jest jednorazowy, a starsze wiadomosci przestaja dzialac.';
COMMENT ON COLUMN public.career_applications.data_purged_at IS
  'Chwila anonimizacji calego zgloszenia (_career_application_purge). Wiersz procesu zostaje jako statystyka bez danych osobowych.';

-- Backfill zamknięcia: proces już zamknięty -> `closed_at` = ostatnia zmiana
-- etapu (dokładnie ta chwila, od której liczyła dotychczasowa retencja pliku).
UPDATE public.career_applications
   SET closed_at = stage_changed_at
 WHERE closed_at IS NULL
   AND stage IN ('hired', 'rejected', 'withdrawn');

-- Procesy zamknięte PRZED tą migracją nie dostają wiadomości E1: kandydat
-- mógł usłyszeć decyzję inną drogą, a masowa wysyłka po wdrożeniu byłaby
-- zaskoczeniem. Znacznik = chwila zamknięcia (nie „wysłano teraz").
UPDATE public.career_applications
   SET closure_notice_sent_at = closed_at
 WHERE closure_notice_sent_at IS NULL
   AND closed_at IS NOT NULL;

-- Zgłoszenia złożone przed tą migracją: punkt I na końcu pliku.

CREATE INDEX IF NOT EXISTS career_applications_retention_idx
  ON public.career_applications (tenant_id, closed_at)
  WHERE data_purged_at IS NULL AND closed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS career_applications_future_consent_idx
  ON public.career_applications (future_consent_until)
  WHERE data_purged_at IS NULL AND future_consent_until IS NOT NULL;

-- ----------------------------------------------------------------------------
-- C) Wyzwalacze procesu
-- ----------------------------------------------------------------------------

-- Założenie procesu przy wpływie zgłoszenia + zgoda na przyszłe rekrutacje
-- z formularza. Serwer (`submitContactMessage`) zostawia w `consents` wyłącznie
-- zgody kanoniczne (`canonicalizeRecruitmentConsents`), więc wystarczy klucz
-- z `given` różnym od false.
CREATE OR REPLACE FUNCTION public.career_application_bootstrap()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_future boolean := false;
BEGIN
  IF COALESCE(NEW.form_id, '') <> 'careers' THEN
    RETURN NEW;
  END IF;
  IF NEW.consents IS NOT NULL AND jsonb_typeof(NEW.consents) = 'array' THEN
    SELECT EXISTS (
      SELECT 1 FROM jsonb_array_elements(NEW.consents) c
       WHERE c ->> 'key' = 'recruitment_future'
         AND COALESCE((c ->> 'given')::boolean, true)
    ) INTO v_future;
  END IF;
  INSERT INTO public.career_applications (
    tenant_id, message_id, future_consent_at, future_consent_until, future_consent_basis
  ) VALUES (
    NEW.tenant_id, NEW.id,
    CASE WHEN v_future THEN NEW.created_at END,
    CASE WHEN v_future THEN NEW.created_at + make_interval(months => 12) END,
    CASE WHEN v_future THEN 'form' END
  )
  ON CONFLICT (message_id) DO NOTHING;
  RETURN NEW;
END $$;

-- Zmiana etapu: `closed_at` przy wejściu w etap zamknięty, NULL przy powrocie
-- do otwartego. Zamknięcie -> zamknięcie (np. odrzucony -> wycofane) nie
-- przesuwa okresu przechowywania. Ponowne otwarcie zeruje też znacznik E1,
-- żeby kolejne zamknięcie mogło wysłać wiadomość.
CREATE OR REPLACE FUNCTION public.career_application_touch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_was_closed boolean := OLD.stage IN ('hired', 'rejected', 'withdrawn');
  v_is_closed boolean := NEW.stage IN ('hired', 'rejected', 'withdrawn');
BEGIN
  NEW.tenant_id := OLD.tenant_id;
  NEW.message_id := OLD.message_id;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := now();
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    NEW.stage_changed_at := now();
    IF v_is_closed AND NOT v_was_closed THEN
      NEW.closed_at := now();
    ELSIF NOT v_is_closed THEN
      NEW.closed_at := NULL;
      NEW.closure_notice_sent_at := NULL;
    END IF;
  END IF;
  -- Zanonimizowanego zgłoszenia nie da się „ożywić" z panelu.
  IF OLD.data_purged_at IS NOT NULL THEN
    NEW.data_purged_at := OLD.data_purged_at;
  END IF;
  RETURN NEW;
END $$;

-- ----------------------------------------------------------------------------
-- D) Anonimizacja całego zgłoszenia
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._career_application_purge(p_application uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_redacted constant text := '[redacted]';
  v_app record;
  v_msg record;
  v_email text;
  v_cv_path text;
  v_lead uuid;
BEGIN
  SELECT a.id, a.tenant_id, a.message_id
    INTO v_app
    FROM public.career_applications a
   WHERE a.id = p_application AND a.data_purged_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT m.id, m.email, m.custom
    INTO v_msg
    FROM public.contact_messages m
   WHERE m.id = v_app.message_id AND m.tenant_id = v_app.tenant_id
   FOR UPDATE;

  IF FOUND THEN
    v_email := lower(btrim(COALESCE(v_msg.email, '')));
    v_cv_path := NULLIF(btrim(COALESCE(v_msg.custom ->> 'cv_path', '')), '');

    -- Plik CV: usuwa go job magazynu (SQL nie kasuje obiektu Storage).
    -- Właściciel obiektu sprawdzany jak w skanie retencji - referencja nigdy
    -- nie nadaje prawa do pliku w katalogu innego najemcy.
    IF v_cv_path IS NOT NULL
       AND public.career_cv_object_owner(v_cv_path) = v_app.tenant_id THEN
      INSERT INTO public.career_cv_gc_queue (tenant_id, path, reason)
      VALUES (v_app.tenant_id, v_cv_path, 'retention')
      ON CONFLICT (path) DO NOTHING;
    END IF;

    -- Wiadomość: bez danych osobowych. Zostają dział i rola (statystyka
    -- naborów) oraz data anonimizacji - panel pokazuje „Dane usunięte".
    UPDATE public.contact_messages m
       SET name = c_redacted,
           email = c_redacted,
           first_name = NULL,
           last_name = NULL,
           phone = NULL,
           company = NULL,
           subject = NULL,
           message = c_redacted,
           ip = NULL,
           user_agent = NULL,
           referer = NULL,
           page_url = NULL,
           consents = '[]'::jsonb,
           custom = jsonb_strip_nulls(jsonb_build_object(
             'department', m.custom -> 'department',
             'role', m.custom -> 'role',
             'data_purged_at', to_jsonb(to_char(now(), 'YYYY-MM-DD'))
           ))
     WHERE m.id = v_msg.id;
  END IF;

  -- Notatki personelu o kandydacie (proces i dziennik etapów) to dane osobowe.
  UPDATE public.career_applications a
     SET stage_note = '',
         rejection_reason = '',
         rating = NULL,
         next_step_at = NULL,
         data_purged_at = now()
   WHERE a.id = v_app.id;
  UPDATE public.career_application_events e
     SET note = ''
   WHERE e.application_id = v_app.id AND e.note <> '';

  -- Kontakt CRM. Gałąź strzeżona: poza pełnym schematem (harness kariery)
  -- nie ma reguły anonimizacji CRM ani tabel, z których czyta warunek.
  IF v_email IS NOT NULL AND v_email <> ''
     AND to_regprocedure('public._data_retention_anonymize_lead(uuid,uuid)') IS NOT NULL THEN
    -- Kontakt istniejący WYŁĄCZNIE z powodu rekrutacji: bez konta, bez zgody
    -- marketingowej, bez innej niezanonimizowanej wiadomości, subskrypcji,
    -- udziału w wydarzeniu i zamówienia. Taki kontakt anonimizuje ta sama
    -- reguła co retencja CRM (20261020161100) - z wpisem wygaśnięcia zgód.
    SELECT l.id INTO v_lead
      FROM public.crm_leads l
     WHERE l.tenant_id = v_app.tenant_id
       AND l.email_norm = v_email
       AND l.source_type = 'careers'
       AND l.user_id IS NULL
       AND l.anonymized_at IS NULL
       AND NOT l.marketing_consent
       AND NOT EXISTS (
         SELECT 1 FROM public.contact_messages cm
          WHERE cm.tenant_id = l.tenant_id
            AND lower(cm.email) = l.email_norm
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.newsletter_subscribers s
          WHERE s.tenant_id = l.tenant_id AND lower(s.email) = l.email_norm
            AND s.status IN ('pending', 'subscribed', 'confirmed')
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.event_people p
          WHERE p.tenant_id = l.tenant_id AND p.email_norm = l.email_norm
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.payment_orders o
          WHERE o.tenant_id = l.tenant_id AND lower(o.receipt_email) = l.email_norm
       )
     LIMIT 1;
    IF v_lead IS NOT NULL THEN
      PERFORM public._data_retention_anonymize_lead(v_app.tenant_id, v_lead);
    END IF;
  END IF;

  -- Kontakt, który zostaje (inna relacja z fundacją), traci odwołania do CV -
  -- ale tylko gdy nie ma już innego żywego zgłoszenia tej osoby: historia
  -- aliasów zasila kartę rekrutacji w CRM.
  IF v_email IS NOT NULL AND v_email <> '' AND NOT EXISTS (
    SELECT 1 FROM public.contact_messages cm
     WHERE cm.tenant_id = v_app.tenant_id
       AND cm.form_id = 'careers'
       AND lower(cm.email) = v_email
  ) THEN
    UPDATE public.crm_leads l
       SET aliases = l.aliases #- '{custom,cv_path}' #- '{custom,cv_file_name}' #- '{custom,cv_url}'
     WHERE l.tenant_id = v_app.tenant_id
       AND l.email_norm = v_email
       AND l.aliases -> 'custom' ?| ARRAY['cv_path', 'cv_file_name', 'cv_url'];
  END IF;

  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public._career_application_purge(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public._career_application_purge(uuid) IS
  'Anonimizacja calego zgloszenia rekrutacyjnego: plik CV do kolejki usuniec, wiadomosc bez danych osobowych, notatki procesu wyczyszczone, kontakt CRM istniejacy wylacznie z powodu rekrutacji zanonimizowany regula retencji CRM. Wolaja ja wylacznie skan retencji i wycofanie zgody.';

-- ----------------------------------------------------------------------------
-- E) Skan retencji całych zgłoszeń
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.career_application_retention_scan(_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(COALESCE(_limit, 100), 500));
  v_due integer := 0;
  v_preview integer := 0;
  v_purged integer := 0;
  r record;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  FOR r IN
    SELECT a.id,
           COALESCE(s.application_purge_enforce_after, '-infinity'::timestamptz) <= now() AS enforce
      FROM public.career_applications a
      LEFT JOIN public.career_settings s ON s.tenant_id = a.tenant_id
     WHERE a.data_purged_at IS NULL
       AND a.closed_at IS NOT NULL
       AND a.closed_at < now() - make_interval(days => COALESCE(s.cv_retention_days, 365))
       AND (a.future_consent_until IS NULL OR a.future_consent_until <= now())
     ORDER BY a.closed_at, a.id
     LIMIT v_limit
  LOOP
    v_due := v_due + 1;
    IF NOT r.enforce THEN
      v_preview := v_preview + 1;
      CONTINUE;
    END IF;
    IF public._career_application_purge(r.id) THEN
      v_purged := v_purged + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('due', v_due, 'preview', v_preview, 'purged', v_purged);
END $$;

REVOKE ALL ON FUNCTION public.career_application_retention_scan(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.career_application_retention_scan(integer) TO service_role;

COMMENT ON FUNCTION public.career_application_retention_scan(integer) IS
  'Retencja calych zgloszen rekrutacyjnych: proces zamkniety dluzej niz career_settings.cv_retention_days i brak waznej zgody na przyszle rekrutacje -> _career_application_purge. Przed application_purge_enforce_after najemcy tylko licznik (podglad). Wolana z jobu career-cv-retention (service_role).';

-- ----------------------------------------------------------------------------
-- F) Retencja PLIKU CV: od zamknięcia procesu i z poszanowaniem zgody
-- ----------------------------------------------------------------------------
-- Ciało 1:1 z 20261003120000 poza gałęzią `expired`: `closed_at` zamiast
-- `stage_changed_at` (ponowne otwarcie i zamknięcie nie przesuwa okresu
-- w złą stronę) i warunek zgody na przyszłe rekrutacje.
CREATE OR REPLACE FUNCTION public.career_cv_gc_scan(_limit integer DEFAULT 200)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(COALESCE(_limit, 200), 1000));
  v_orphans integer := 0;
  v_retention integer := 0;
  v_fallback_grace integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT COALESCE(MAX(orphan_grace_hours), 24) INTO v_fallback_grace
    FROM public.career_settings;

  WITH candidate AS (
    SELECT o.name AS object_path,
           public.career_cv_path_tenant(o.name) AS path_tenant,
           o.created_at
      FROM storage.objects o
     WHERE o.bucket_id = 'career-cv'
       AND o.created_at < now() - interval '1 hour'
       AND NOT EXISTS (
         SELECT 1 FROM public.career_cv_gc_queue q WHERE q.path = o.name
       )
  ), unreferenced AS (
    SELECT c.*
      FROM candidate c
     WHERE NOT EXISTS (
       SELECT 1 FROM public.contact_messages m
        WHERE m.custom ? 'cv_path'
          AND m.custom ->> 'cv_path' = c.object_path
          AND (c.path_tenant IS NULL OR m.tenant_id = c.path_tenant)
     )
  ), resolved AS (
    SELECT u.object_path,
           u.created_at,
           t.id AS tenant_id,
           COALESCE(s.orphan_grace_hours, v_fallback_grace) AS grace_hours
      FROM unreferenced u
      LEFT JOIN public.tenants t ON t.id = u.path_tenant
      LEFT JOIN public.career_settings s ON s.tenant_id = t.id
  )
  INSERT INTO public.career_cv_gc_queue (tenant_id, path, reason)
  SELECT r.tenant_id, r.object_path, 'orphan'
    FROM resolved r
   WHERE r.created_at < now() - make_interval(hours => r.grace_hours)
   ORDER BY r.created_at
   LIMIT v_limit
  ON CONFLICT (path) DO NOTHING;
  GET DIAGNOSTICS v_orphans = ROW_COUNT;

  WITH expired AS (
    SELECT m.tenant_id,
           m.custom ->> 'cv_path' AS object_path,
           a.closed_at
      FROM public.career_applications a
      JOIN public.contact_messages m ON m.id = a.message_id
      LEFT JOIN public.career_settings s ON s.tenant_id = m.tenant_id
     WHERE a.closed_at IS NOT NULL
       AND NULLIF(btrim(COALESCE(m.custom ->> 'cv_path', '')), '') IS NOT NULL
       AND a.closed_at
             < now() - make_interval(days => COALESCE(s.cv_retention_days, 365))
       AND (a.future_consent_until IS NULL OR a.future_consent_until <= now())
       AND NOT EXISTS (
         SELECT 1 FROM public.career_cv_gc_queue q
          WHERE q.path = m.custom ->> 'cv_path'
       )
       AND public.career_cv_object_owner(m.custom ->> 'cv_path') = m.tenant_id
  )
  INSERT INTO public.career_cv_gc_queue (tenant_id, path, reason)
  SELECT e.tenant_id, e.object_path, 'retention'
    FROM expired e
   ORDER BY e.closed_at
   LIMIT v_limit
  ON CONFLICT (path) DO NOTHING;
  GET DIAGNOSTICS v_retention = ROW_COUNT;

  RETURN jsonb_build_object('orphans', v_orphans, 'retention', v_retention);
END $$;

REVOKE ALL ON FUNCTION public.career_cv_gc_scan(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.career_cv_gc_scan(integer) TO service_role;

-- ----------------------------------------------------------------------------
-- G) Decyzja kandydata z podpisanego linku
-- ----------------------------------------------------------------------------
-- Wołana WYŁĄCZNIE przez trasę POST /api/public/careers/consent (service_role)
-- po weryfikacji podpisu tokenu. Token wiąże (zgłoszenie, nonce, termin); baza
-- sprawdza nonce i rotuje go - link jest jednorazowy, a starsze wiadomości po
-- decyzji przestają działać (`stale`).
--   p_decision 'grant'    - udzielenie albo przedłużenie: zgoda na 12 miesięcy
--                           od TERAZ (treść zgody: „od dnia wyrażenia zgody"),
--   p_decision 'withdraw' - wycofanie: `future_consent_until` = teraz; gdy
--                           okres po zamknięciu procesu już minął - anonimizacja
--                           od razu.
-- Treść i wersja zgody przychodzą z serwera (kanoniczne, `recruitmentConsent.ts`),
-- nigdy z przeglądarki.
-- Wynik: {result, ...}; result ∈ granted | extended | withdrawn | not_active |
-- stale | gone | invalid. Przy sukcesie także dane do wiadomości E4/E5
-- (adres, imię, język, rola, nowy nonce, daty) - wyłącznie dla serwera.
CREATE OR REPLACE FUNCTION public.career_future_consent_decide(
  p_application uuid,
  p_nonce uuid,
  p_decision text,
  p_consent_text text,
  p_consent_version text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_app record;
  v_msg record;
  v_settings record;
  v_was_active boolean;
  v_new_nonce uuid := gen_random_uuid();
  v_until timestamptz;
  v_retention_until timestamptz;
  v_purged boolean := false;
  v_result text;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF p_application IS NULL OR p_nonce IS NULL
     OR p_decision IS NULL OR p_decision NOT IN ('grant', 'withdraw') THEN
    RETURN jsonb_build_object('result', 'invalid');
  END IF;
  IF p_decision = 'grant'
     AND (NULLIF(btrim(COALESCE(p_consent_text, '')), '') IS NULL
          OR NULLIF(btrim(COALESCE(p_consent_version, '')), '') IS NULL) THEN
    RETURN jsonb_build_object('result', 'invalid');
  END IF;

  SELECT a.* INTO v_app
    FROM public.career_applications a
   WHERE a.id = p_application
   FOR UPDATE;
  IF NOT FOUND OR v_app.data_purged_at IS NOT NULL THEN
    RETURN jsonb_build_object('result', 'gone');
  END IF;
  IF v_app.consent_nonce IS DISTINCT FROM p_nonce THEN
    RETURN jsonb_build_object('result', 'stale');
  END IF;

  SELECT m.id, m.email, m.first_name, m.lang, m.custom, m.form_name
    INTO v_msg
    FROM public.contact_messages m
   WHERE m.id = v_app.message_id AND m.tenant_id = v_app.tenant_id;
  IF NOT FOUND OR v_msg.email IS NULL OR v_msg.email = '[redacted]' THEN
    RETURN jsonb_build_object('result', 'gone');
  END IF;

  SELECT s.cv_retention_days INTO v_settings
    FROM public.career_settings s WHERE s.tenant_id = v_app.tenant_id;
  v_retention_until := CASE
    WHEN v_app.closed_at IS NOT NULL
      THEN v_app.closed_at + make_interval(days => COALESCE(v_settings.cv_retention_days, 365))
  END;
  v_was_active := v_app.future_consent_until IS NOT NULL AND v_app.future_consent_until > now();

  IF p_decision = 'grant' THEN
    v_until := now() + make_interval(months => 12);
    UPDATE public.career_applications
       SET future_consent_at = now(),
           future_consent_until = v_until,
           future_consent_withdrawn_at = NULL,
           future_consent_basis = 'link',
           future_notice_sent_at = NULL,
           future_reminder_sent_at = NULL,
           consent_nonce = v_new_nonce
     WHERE id = v_app.id;
    v_result := CASE WHEN v_was_active THEN 'extended' ELSE 'granted' END;
  ELSE
    IF NOT v_was_active THEN
      -- Brak ważnej zgody - nie ma czego wycofać; nonce bez zmian, żeby link
      -- udzielenia z tej samej wiadomości (E1) nadal działał.
      RETURN jsonb_build_object('result', 'not_active');
    END IF;
    v_until := now();
    UPDATE public.career_applications
       SET future_consent_until = v_until,
           future_consent_withdrawn_at = now(),
           consent_nonce = v_new_nonce
     WHERE id = v_app.id;
    v_result := 'withdrawn';
  END IF;

  -- Dowód decyzji w rejestrze zgód (art. 7 ust. 1 RODO). Źródło jak przy
  -- udzieleniu w formularzu, formularz = proces rekrutacji.
  INSERT INTO public.crm_consent_log (
    tenant_id, email, source_type, source_id, form_id, form_name,
    consent_key, consent_text, consent_version, given, lang
  ) VALUES (
    v_app.tenant_id, v_msg.email, 'contact_form'::public.crm_source_type, v_msg.id,
    'careers', 'careers-consent-link',
    'recruitment_future',
    CASE WHEN p_decision = 'grant' THEN btrim(p_consent_text)
         ELSE 'Wycofanie zgody na przetwarzanie danych w celu przyszłych rekrutacji (link z wiadomości).' END,
    NULLIF(btrim(COALESCE(p_consent_version, '')), ''),
    p_decision = 'grant',
    COALESCE(v_msg.lang, 'pl')
  );

  -- Wycofanie po upływie okresu przechowywania zamkniętego procesu: nic już
  -- nie uzasadnia trzymania danych - anonimizacja od razu, bez czekania na skan.
  IF p_decision = 'withdraw'
     AND v_retention_until IS NOT NULL AND v_retention_until <= now() THEN
    v_purged := public._career_application_purge(v_app.id);
  END IF;

  RETURN jsonb_build_object(
    'result', v_result,
    'tenant_id', v_app.tenant_id,
    'email', v_msg.email,
    'first_name', COALESCE(v_msg.first_name, ''),
    'lang', COALESCE(v_msg.lang, 'pl'),
    'role_label', COALESCE(v_msg.custom ->> 'role_label', ''),
    'nonce', v_new_nonce,
    'until', v_until,
    'closed', v_app.closed_at IS NOT NULL,
    'retention_until', v_retention_until,
    'purged', v_purged
  );
END $$;

REVOKE ALL ON FUNCTION public.career_future_consent_decide(uuid, uuid, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.career_future_consent_decide(uuid, uuid, text, text, text)
  TO service_role;

-- ----------------------------------------------------------------------------
-- H) Kolejka wiadomości E1 / E2 / E3
-- ----------------------------------------------------------------------------
-- Claim oznacza wiadomość jako wysłaną W CHWILI WYDANIA (at-most-once na
-- poziomie bazy); nieudana wysyłka oddaje pozycję przez
-- `career_consent_notice_release`. Klucz idempotencji poczty
-- (`career_consent:<rodzaj>:<zgłoszenie>:<znacznik>`) chroni przed duplikatem,
-- gdyby zapis zwolnienia padł po zakolejkowaniu.
--   closure  - E1: etap odrzucony / wycofane od >= 24 h (czas na cofnięcie
--              pomyłki w panelu), najwyżej 30 dni temu, wiadomość włączona;
--   renewal  - E2: zgoda wygasa w ciągu 30 dni;
--   reminder - E3: zgoda wygasa w ciągu 7 dni, E2 wysłana co najmniej 3 dni
--              temu, brak decyzji (decyzja zeruje oba znaczniki).
CREATE OR REPLACE FUNCTION public.career_consent_notice_claim(_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(COALESCE(_limit, 50), 200));
  v_out jsonb := '[]'::jsonb;
  r record;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  FOR r IN
    WITH base AS (
      SELECT a.id, a.tenant_id, a.stage, a.closed_at, a.consent_nonce,
             a.future_consent_until, a.future_notice_sent_at, a.future_reminder_sent_at,
             a.closure_notice_sent_at, a.future_consent_basis, a.legacy_notice_sent_at,
             COALESCE(s.cv_retention_days, 365) AS retention_days,
             COALESCE(s.closure_notice_enabled, true) AS closure_enabled,
             m.email, m.first_name, m.lang, m.custom ->> 'role_label' AS role_label
        FROM public.career_applications a
        JOIN public.contact_messages m
          ON m.id = a.message_id AND m.tenant_id = a.tenant_id
        LEFT JOIN public.career_settings s ON s.tenant_id = a.tenant_id
       WHERE a.data_purged_at IS NULL
         AND m.email IS NOT NULL AND m.email <> '[redacted]'
    ), picked AS (
      SELECT b.*, 'closure'::text AS kind
        FROM base b
       WHERE b.closure_enabled
         AND b.stage IN ('rejected', 'withdrawn')
         AND b.closure_notice_sent_at IS NULL
         AND b.closed_at <= now() - interval '24 hours'
         AND b.closed_at > now() - interval '30 days'
      UNION ALL
      SELECT b.*, 'renewal'::text
        FROM base b
       WHERE b.future_consent_until > now()
         AND b.future_consent_until <= now() + interval '30 days'
         AND b.future_notice_sent_at IS NULL
         -- Kandydat sprzed zmiany formularza najpierw dostaje informację EL.
         AND (b.future_consent_basis IS DISTINCT FROM 'legacy_form'
              OR b.legacy_notice_sent_at <= now() - interval '3 days')
      UNION ALL
      SELECT b.*, 'legacy'::text
        FROM base b
       WHERE b.future_consent_basis = 'legacy_form'
         AND b.legacy_notice_sent_at IS NULL
         AND b.future_consent_until > now()
      UNION ALL
      SELECT b.*, 'reminder'::text
        FROM base b
       WHERE b.future_consent_until > now()
         AND b.future_consent_until <= now() + interval '7 days'
         AND b.future_notice_sent_at IS NOT NULL
         AND b.future_notice_sent_at <= now() - interval '3 days'
         AND b.future_reminder_sent_at IS NULL
    )
    SELECT p.* FROM picked p
     ORDER BY p.kind, p.id
     LIMIT v_limit
  LOOP
    IF r.kind = 'closure' THEN
      UPDATE public.career_applications SET closure_notice_sent_at = now()
       WHERE id = r.id AND closure_notice_sent_at IS NULL;
    ELSIF r.kind = 'renewal' THEN
      UPDATE public.career_applications SET future_notice_sent_at = now()
       WHERE id = r.id AND future_notice_sent_at IS NULL;
    ELSIF r.kind = 'legacy' THEN
      UPDATE public.career_applications SET legacy_notice_sent_at = now()
       WHERE id = r.id AND legacy_notice_sent_at IS NULL;
    ELSE
      UPDATE public.career_applications SET future_reminder_sent_at = now()
       WHERE id = r.id AND future_reminder_sent_at IS NULL;
    END IF;
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'application_id', r.id,
      'tenant_id', r.tenant_id,
      'kind', r.kind,
      'stage', r.stage,
      'email', r.email,
      'first_name', COALESCE(r.first_name, ''),
      'lang', COALESCE(r.lang, 'pl'),
      'role_label', COALESCE(r.role_label, ''),
      'nonce', r.consent_nonce,
      'future_consent_until', r.future_consent_until,
      'future_consent_basis', r.future_consent_basis,
      'retention_until', r.closed_at + make_interval(days => r.retention_days)
    ));
  END LOOP;

  RETURN v_out;
END $$;

CREATE OR REPLACE FUNCTION public.career_consent_notice_release(_application uuid, _kind text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _kind = 'closure' THEN
    UPDATE public.career_applications SET closure_notice_sent_at = NULL WHERE id = _application;
  ELSIF _kind = 'renewal' THEN
    UPDATE public.career_applications SET future_notice_sent_at = NULL WHERE id = _application;
  ELSIF _kind = 'reminder' THEN
    UPDATE public.career_applications SET future_reminder_sent_at = NULL WHERE id = _application;
  ELSIF _kind = 'legacy' THEN
    UPDATE public.career_applications SET legacy_notice_sent_at = NULL WHERE id = _application;
  ELSE
    RETURN false;
  END IF;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.career_consent_notice_claim(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.career_consent_notice_release(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.career_consent_notice_claim(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.career_consent_notice_release(uuid, text) TO service_role;

COMMENT ON FUNCTION public.career_consent_notice_claim(integer) IS
  'Kolejka wiadomosci do kandydatow: E1 (zamkniecie procesu), E2 (prosba o przedluzenie zgody 30 dni przed wygasnieciem), E3 (przypomnienie 7 dni przed), EL (informacja o uznaniu zgody z formularza sprzed 2026-11-23). Oznacza wyslanie przy wydaniu; nieudana wysylka -> career_consent_notice_release. Tylko service_role (job career-cv-retention).';

-- ----------------------------------------------------------------------------
-- I) Kandydaci sprzed zmiany formularza - uznanie zgody (opis w nagłówku)
-- ----------------------------------------------------------------------------
-- Dawny formularz: `consent = true` (pole obowiązkowe) i - od wprowadzenia
-- rejestru zgód w formularzu - wpis `recruitment` w `consents`. Nowy formularz
-- wysyła `consent = false` i nigdy klucza `recruitment`, więc funkcja nie
-- obejmie zgłoszenia złożonego po zmianie, nawet przy ponownym wywołaniu.
-- Idempotentna: zgłoszenie z jakąkolwiek zgodą (także wycofaną) nie jest
-- ruszane, a wpis w rejestrze powstaje raz na zgłoszenie.
CREATE OR REPLACE FUNCTION public._career_legacy_future_consent_backfill()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  WITH legacy AS (
    SELECT a.id, m.created_at
      FROM public.career_applications a
      JOIN public.contact_messages m
        ON m.id = a.message_id AND m.tenant_id = a.tenant_id
     WHERE a.future_consent_at IS NULL
       AND a.future_consent_withdrawn_at IS NULL
       AND a.data_purged_at IS NULL
       AND a.stage <> 'hired'
       AND m.email IS NOT NULL AND m.email <> '[redacted]'
       AND (
         m.consent IS TRUE
         OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(
             CASE WHEN jsonb_typeof(m.consents) = 'array' THEN m.consents ELSE '[]'::jsonb END
           ) c
            WHERE c ->> 'key' = 'recruitment'
              AND COALESCE((c ->> 'given')::boolean, true)
         )
       )
  )
  UPDATE public.career_applications a
     SET future_consent_at = l.created_at,
         future_consent_until = GREATEST(
           l.created_at + make_interval(months => 12),
           now() + interval '45 days'
         ),
         future_consent_basis = 'legacy_form'
    FROM legacy l
   WHERE a.id = l.id;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  -- Rejestr zgód (pełny schemat; harness kariery go nie ma). Wpis opisuje
  -- UZNANIE zgody z dawnego formularza - nie udaje nowego oświadczenia.
  IF to_regclass('public.crm_consent_log') IS NOT NULL THEN
    INSERT INTO public.crm_consent_log (
      tenant_id, email, source_type, source_id, form_id, form_name,
      consent_key, consent_text, consent_version, given, lang
    )
    SELECT a.tenant_id, m.email, 'contact_form'::public.crm_source_type, m.id,
           'careers', 'careers-legacy-consent',
           'recruitment_future',
           'Uznanie zgody z formularza rekrutacyjnego sprzed 2026-11-23 („Zgadzam się na przetwarzanie moich danych w celu prowadzenia rekrutacji przez New European Strategies.”) za obejmującą przyszłe rekrutacje do '
             || to_char(a.future_consent_until AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD')
             || '. Kandydat otrzymuje informację e-mailem z możliwością wycofania zgody jednym kliknięciem, a przed wygaśnięciem - prośbę o przedłużenie.',
           'recruitment-legacy-2026-11',
           true,
           COALESCE(m.lang, 'pl')
      FROM public.career_applications a
      JOIN public.contact_messages m ON m.id = a.message_id AND m.tenant_id = a.tenant_id
     WHERE a.future_consent_basis = 'legacy_form'
       AND NOT EXISTS (
         SELECT 1 FROM public.crm_consent_log cl
          WHERE cl.tenant_id = a.tenant_id
            AND cl.source_id = m.id
            AND cl.consent_key = 'recruitment_future'
       );
  END IF;

  RETURN v_count;
END $$;

REVOKE ALL ON FUNCTION public._career_legacy_future_consent_backfill()
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public._career_legacy_future_consent_backfill() IS
  'Uznanie zgody z formularza rekrutacyjnego sprzed 2026-11-23 za obejmujaca przyszle rekrutacje (decyzja administratora 2026-11-23): 12 miesiecy od zgloszenia, nie krocej niz 45 dni od wdrozenia, z wpisem w rejestrze zgod i wiadomoscia EL. Wolana raz przez te migracje.';

SELECT public._career_legacy_future_consent_backfill();
