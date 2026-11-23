-- migrations-mirror: supabase/migrations/20261123120050_careers_consent_notices_and_legacy.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- REKRUTACJA (RODO), CZĘŚĆ 2: KOLEJKA WIADOMOŚCI DO KANDYDATÓW (E1-E3, EL),
-- UZNANIE ZGODY KANDYDATÓW SPRZED ZMIANY FORMULARZA I ZAPIS WYCOFANIA ZGODY
-- NA DANE PONAD ART. 22¹ KP (punkt J).
--
-- Ciąg dalszy 20261123120000 (kolumny procesu, retencja, decyzja z linku) -
-- osobny plik, bo całość przekraczała limit wdrożenia Lovable (46 KB na
-- migrację). Opis decyzji (punkt I) i ryzyka: nagłówek 20261123120000
-- i docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, część F.2.
--
-- Wymaga kolumn z 20261123120000 (`closure_notice_sent_at`,
-- `pool_invite_sent_at`, `future_notice_sent_at`, `future_reminder_sent_at`,
-- `legacy_notice_sent_at`, `future_consent_*`, `consent_nonce`).
--
-- HARNESS KARIERY: plik wchodzi do `scripts/careers-harness` (selektor po
-- `public.career_`); `crm_consent_log` występuje wyłącznie w ciałach plpgsql
-- pod `to_regclass(...)`.
--
-- IDEMPOTENTNA: ADD COLUMN IF NOT EXISTS, CREATE OR REPLACE FUNCTION,
-- bezstanowe REVOKE/GRANT; uznanie zgody obejmuje wyłącznie zgłoszenia bez
-- żadnej zgody (powtórka = 0).
-- DOWÓD: scripts/careers-harness/runtime_test.sql (sekcje 23-25),
-- supabase/tests/careers_future_consent_retention_test.sql (sekcje 4b, 8).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- H) Kolejka wiadomości E1 / E2 / E3 / EL
-- ----------------------------------------------------------------------------
-- Claim oznacza wiadomość jako wysłaną W CHWILI WYDANIA (at-most-once na
-- poziomie bazy); nieudana wysyłka oddaje pozycję przez
-- `career_consent_notice_release`. Klucz idempotencji poczty
-- (`career_consent:<rodzaj>:<zgłoszenie>:<znacznik>`) chroni przed duplikatem,
-- gdyby zapis zwolnienia padł po zakolejkowaniu.
--   closure  - E1: etap odrzucony / wycofane od >= 24 h (czas na cofnięcie
--              pomyłki w panelu), najwyżej 30 dni temu, wiadomość włączona.
--              Zaproszenie do bazy kandydatów (`invite`) JEDEN raz na
--              zgłoszenie: tylko odrzuconemu kandydatowi, który nigdy nie
--              udzielił ani nie wycofał zgody (po wycofaniu ponowna prośba
--              byłaby presją - art. 7 ust. 3-4 RODO); ponowne zamknięcie po
--              otwarciu procesu wysyła E1 bez zaproszenia;
--   renewal  - E2: zgoda wygasa w ciągu 30 dni;
--   reminder - E3: zgoda wygasa w ciągu 7 dni, E2 wysłana co najmniej 3 dni
--              temu, brak decyzji (decyzja zeruje oba znaczniki);
--   legacy   - EL: uznanie zgody z dawnego formularza; najwyżej
--              `c_legacy_daily` wiadomości na najemcę w ciągu doby, żeby
--              zaległość historyczna nie wyszła jednym rzutem z domeny poczty
--              transakcyjnej.
-- Każde oznaczenie sprawdza, że wiersz nie zmienił się od wyboru (nonce,
-- termin, chwila zamknięcia) - decyzja kandydata w tym samym czasie wygrywa.
-- `base` NIE jest materializowany: warunki każdej gałęzi schodzą do skanu
-- `career_applications` (indeks okna zgody), a wiadomość i domenę najemcy
-- dołącza się wyłącznie dla wierszy należnych.
CREATE OR REPLACE FUNCTION public.career_consent_notice_claim(_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_legacy_daily constant integer := 200;
  v_limit integer := GREATEST(1, LEAST(COALESCE(_limit, 50), 200));
  v_out jsonb := '[]'::jsonb;
  v_now timestamptz := now();
  v_invite boolean;
  v_sent_today integer;
  r record;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  FOR r IN
    WITH base AS NOT MATERIALIZED (
      SELECT a.id, a.tenant_id, a.stage, a.closed_at, a.consent_nonce,
             a.future_consent_at, a.future_consent_withdrawn_at,
             a.future_consent_until, a.future_notice_sent_at, a.future_reminder_sent_at,
             a.closure_notice_sent_at, a.pool_invite_sent_at,
             a.future_consent_basis, a.legacy_notice_sent_at,
             COALESCE(s.cv_retention_days, 365) AS retention_days,
             COALESCE(s.closure_notice_enabled, true) AS closure_enabled,
             m.email, m.first_name, m.lang, m.custom ->> 'role_label' AS role_label,
             t.domain AS site_domain
        FROM public.career_applications a
        JOIN public.contact_messages m
          ON m.id = a.message_id AND m.tenant_id = a.tenant_id
        LEFT JOIN public.career_settings s ON s.tenant_id = a.tenant_id
        LEFT JOIN public.tenants t ON t.id = a.tenant_id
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
    v_invite := false;
    IF r.kind = 'closure' THEN
      v_invite := r.stage = 'rejected'
        AND r.pool_invite_sent_at IS NULL
        AND r.future_consent_at IS NULL
        AND r.future_consent_withdrawn_at IS NULL;
      -- Oba znaczniki tą samą chwilą: zwolnienie E1 cofa zaproszenie tylko
      -- wtedy, gdy wyszło w tej samej wiadomości.
      UPDATE public.career_applications
         SET closure_notice_sent_at = v_now,
             pool_invite_sent_at = CASE WHEN v_invite THEN v_now ELSE pool_invite_sent_at END
       WHERE id = r.id AND closure_notice_sent_at IS NULL
         AND closed_at IS NOT DISTINCT FROM r.closed_at;
    ELSIF r.kind = 'renewal' THEN
      UPDATE public.career_applications SET future_notice_sent_at = v_now
       WHERE id = r.id AND future_notice_sent_at IS NULL
         AND consent_nonce = r.consent_nonce
         AND future_consent_until IS NOT DISTINCT FROM r.future_consent_until;
    ELSIF r.kind = 'legacy' THEN
      SELECT count(*) INTO v_sent_today
        FROM public.career_applications a
       WHERE a.tenant_id = r.tenant_id
         AND a.legacy_notice_sent_at > v_now - interval '1 day';
      IF v_sent_today >= c_legacy_daily THEN
        CONTINUE;
      END IF;
      UPDATE public.career_applications SET legacy_notice_sent_at = v_now
       WHERE id = r.id AND legacy_notice_sent_at IS NULL
         AND consent_nonce = r.consent_nonce
         AND future_consent_until IS NOT DISTINCT FROM r.future_consent_until;
    ELSE
      UPDATE public.career_applications SET future_reminder_sent_at = v_now
       WHERE id = r.id AND future_reminder_sent_at IS NULL
         AND consent_nonce = r.consent_nonce
         AND future_consent_until IS NOT DISTINCT FROM r.future_consent_until;
    END IF;
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'application_id', r.id,
      'tenant_id', r.tenant_id,
      'site_domain', r.site_domain,
      'kind', r.kind,
      'stage', r.stage,
      'invite', v_invite,
      'email', r.email,
      'first_name', COALESCE(r.first_name, ''),
      'lang', COALESCE(r.lang, 'pl'),
      'role_label', COALESCE(r.role_label, ''),
      'nonce', r.consent_nonce,
      'future_consent_until', r.future_consent_until,
      'closed_at', r.closed_at,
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
    -- SET czyta wartości SPRZED zmiany: zaproszenie cofa się razem z E1,
    -- jeżeli obie wyszły tą samą chwilą (jedna wiadomość).
    UPDATE public.career_applications
       SET closure_notice_sent_at = NULL,
           pool_invite_sent_at = CASE WHEN pool_invite_sent_at = closure_notice_sent_at
                                      THEN NULL ELSE pool_invite_sent_at END
     WHERE id = _application;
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
  'Kolejka wiadomosci do kandydatow: E1 (zamkniecie procesu, jedno zaproszenie do bazy kandydatow), E2 (prosba o przedluzenie zgody 30 dni przed wygasnieciem), E3 (przypomnienie 7 dni przed), EL (informacja o uznaniu zgody z dawnego formularza, limit dzienny na najemce). Oznacza wyslanie przy wydaniu; nieudana wysylka -> career_consent_notice_release. Tylko service_role (job career-cv-retention).';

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
       -- Zatrudniony nie jest kandydatem; kto sam wycofał zgłoszenie, ten
       -- swojej intencji nie podtrzymał.
       AND a.stage NOT IN ('hired', 'withdrawn')
       -- CV usunięte już dawną retencją: EL nie może twierdzić, że je trzymamy.
       AND NOT (COALESCE(m.custom, '{}'::jsonb) ? 'cv_purged_at')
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
           CASE WHEN m.lang = 'en' THEN
             'Recognition of the consent given in the previous recruitment form ("I agree to the processing of my data for the purposes of recruitment by New European Strategies.") as covering future recruitment until '
             || to_char(a.future_consent_until AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD')
             || '. The candidate is to receive an e-mail about it with a link to withdraw consent and, before expiry, a request to extend it.'
           ELSE
             'Uznanie zgody z dawnego formularza rekrutacyjnego („Zgadzam się na przetwarzanie moich danych w celu prowadzenia rekrutacji przez New European Strategies.”) za obejmującą przyszłe rekrutacje do '
             || to_char(a.future_consent_until AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD')
             || '. Kandydat ma otrzymać informację e-mailem z linkiem do wycofania zgody, a przed wygaśnięciem - prośbę o przedłużenie.'
           END,
           'recruitment-legacy-2026-11',
           true,
           CASE WHEN m.lang = 'en' THEN 'en' ELSE 'pl' END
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
  'Uznanie zgody z dawnego formularza rekrutacyjnego za obejmujaca przyszle rekrutacje (decyzja administratora 2026-11-23): 12 miesiecy od zgloszenia, nie krocej niz 45 dni od wdrozenia, bez zatrudnionych, wycofanych zgloszen i CV usunietych dawna retencja; z wpisem w rejestrze zgod i wiadomoscia EL. Wolana raz przez te migracje.';

SELECT public._career_legacy_future_consent_backfill();

-- ----------------------------------------------------------------------------
-- J) Wycofanie zgody na dane ponad art. 22¹ KP - zapis przez personel
-- ----------------------------------------------------------------------------
-- Zgoda na dane wykraczające poza katalog art. 22¹ KP (np. zdjęcie,
-- zainteresowania; art. 22¹ᵃ KP) nie ma linku w wiadomościach - kandydat
-- wycofuje ją, pisząc do fundacji (klauzula `#rekrutacja`, E0). Personel
-- zapisuje to wycofanie w panelu: chwila na wierszu procesu (panel pokazuje
-- „pomiń zdjęcie i dane dodatkowe w ocenie") i wpis `given = false`
-- w `crm_consent_log` (art. 7 ust. 1 i 3 RODO). Pierwotny wpis zgody
-- zostaje - rejestr pokazuje udzielenie i wycofanie.
--
-- Uprawnienia jak przy zmianie etapu (`career_applications_staff_update`):
-- admin albo redaktor, wyłącznie zgłoszenie WŁASNEGO najemcy - najemca
-- z sesji (`current_tenant_id()`), nigdy z argumentu. Kolumna jest systemowa
-- (poza GRANT UPDATE personelu) - zmienia ją tylko ta funkcja.
ALTER TABLE public.career_applications
  ADD COLUMN IF NOT EXISTS extra_data_withdrawn_at timestamptz;

COMMENT ON COLUMN public.career_applications.extra_data_withdrawn_at IS
  'Chwila wycofania zgody na dane ponad art. 22(1) KP (zapis personelu, career_extra_data_consent_withdraw). Od niej zdjecie i dane dodatkowe z CV nie biora udzialu w ocenie.';

CREATE OR REPLACE FUNCTION public.career_extra_data_consent_withdraw(p_application uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant uuid := public.current_tenant_id();
  v_app record;
  v_msg record;
  v_now timestamptz := now();
BEGIN
  IF auth.uid() IS NULL OR v_tenant IS NULL OR NOT public.is_admin_or_editor() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT a.id, a.message_id, a.extra_data_withdrawn_at, a.data_purged_at
    INTO v_app
    FROM public.career_applications a
   WHERE a.id = p_application AND a.tenant_id = v_tenant
   FOR UPDATE;
  IF NOT FOUND OR v_app.data_purged_at IS NOT NULL THEN
    RETURN jsonb_build_object('result', 'gone');
  END IF;
  IF v_app.extra_data_withdrawn_at IS NOT NULL THEN
    RETURN jsonb_build_object('result', 'already', 'withdrawn_at', v_app.extra_data_withdrawn_at);
  END IF;

  SELECT m.id, m.email, m.lang, m.consents
    INTO v_msg
    FROM public.contact_messages m
   WHERE m.id = v_app.message_id AND m.tenant_id = v_tenant;
  IF NOT FOUND
     OR jsonb_typeof(v_msg.consents) IS DISTINCT FROM 'array'
     OR NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_msg.consents) c
        WHERE c ->> 'key' = 'recruitment_extra_data'
          AND COALESCE((c ->> 'given')::boolean, true)
     ) THEN
    RETURN jsonb_build_object('result', 'no_consent');
  END IF;

  UPDATE public.career_applications
     SET extra_data_withdrawn_at = v_now
   WHERE id = v_app.id;

  IF to_regclass('public.crm_consent_log') IS NOT NULL THEN
    INSERT INTO public.crm_consent_log (
      tenant_id, email, source_type, source_id, form_id, form_name,
      consent_key, consent_text, given, lang
    ) VALUES (
      v_tenant, v_msg.email, 'contact_form'::public.crm_source_type, v_msg.id,
      'careers', 'careers-staff-withdrawal',
      'recruitment_extra_data',
      CASE WHEN v_msg.lang = 'en'
        THEN 'Withdrawal of consent to the processing of data beyond Article 22(1) of the Labour Code, reported by the candidate and recorded by staff.'
        ELSE 'Wycofanie zgody na przetwarzanie danych ponad art. 22(1) Kodeksu pracy - zgłoszone przez kandydata, zapisane przez personel.'
      END,
      false,
      CASE WHEN v_msg.lang = 'en' THEN 'en' ELSE 'pl' END
    );
  END IF;

  RETURN jsonb_build_object('result', 'withdrawn', 'withdrawn_at', v_now);
END $$;

REVOKE ALL ON FUNCTION public.career_extra_data_consent_withdraw(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.career_extra_data_consent_withdraw(uuid) TO authenticated;

COMMENT ON FUNCTION public.career_extra_data_consent_withdraw(uuid) IS
  'Zapis wycofania zgody na dane ponad art. 22(1) KP zgloszonego przez kandydata: admin albo redaktor najemcy z sesji; chwila na wierszu procesu i wpis given=false w crm_consent_log. Wynik: withdrawn | already | no_consent | gone.';
