-- pgTAP: rekrutacja (RODO) - zgoda na przyszłe rekrutacje, decyzja z linku,
-- retencja całego zgłoszenia z gałęzią CRM i wykluczenie kandydatów ze ścieżek
-- (migracje 20261123120000 i 20261123120100;
-- docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md).
--
-- CO PRZYPINA (powierzchnie, których harness kariery celowo nie modeluje):
--   * zgoda z formularza -> okres 12 miesięcy od wpływu zgłoszenia;
--   * `career_future_consent_decide`: nonce (stary link = `stale`), nieznana
--     decyzja = `invalid`, wycofanie / udzielenie / przedłużenie z wpisem
--     w `crm_consent_log` (treść, wersja, given), rotacja nonce, wycofanie
--     bez ważnej zgody = `not_active`, zgłoszenie zanonimizowane = `gone`;
--   * wycofanie po upływie okresu po zamknięciu -> anonimizacja od razu,
--     kontakt CRM istniejący wyłącznie z powodu rekrutacji zanonimizowany
--     regułą retencji CRM;
--   * kontakt z inną relacją (wiadomość z formularza kontaktowego) zostaje,
--     ale traci aliasy ścieżek CV;
--   * kontakt z inną relacją dostaje wpis wygaśnięcia zgód rekrutacyjnych;
--   * kolumny systemowe procesu poza zasięgiem personelu (GRANT na kolumnach);
--   * `_journey_enroll`: kontakt istniejący wyłącznie z powodu rekrutacji nie
--     wchodzi do ścieżki; zapis testowy, zwykły kontakt, kandydat ze zgodą
--     marketingową i kandydat z późniejszą relacją (wydarzenie) - wchodzą;
--   * integracje zewnętrzne nie dostają zdarzeń `crm_lead.*` takiego kontaktu;
--   * ogólna retencja CRM pomija kontakt z żywym zgłoszeniem;
--   * zapis wycofania zgody na dane ponad art. 22¹ KP: redaktor własnego
--     najemcy (wpis given=false), powtórka, brak zgody, obcy najemca,
--     użytkownik bez roli i anon - odmowa.
--
-- Uruchamianie: PGTAP_DIR=... PGTAP_PORT=... bash scripts/pgtap-local/run.sh test careers_future_consent_retention
BEGIN;
SELECT plan(46);

-- ── Fikstura ─────────────────────────────────────────────────────────────────
INSERT INTO public.tenants (id, slug, name) VALUES
  ('ca120000-0000-4000-8000-0000000000a0', 'rekrutacja-rodo', 'Rekrutacja RODO');

-- K1: kandydatka ze zgodą na przyszłe rekrutacje; jedyna relacja = zgłoszenie.
INSERT INTO public.contact_messages (id, tenant_id, name, first_name, email, message, form_id, form_name, lang, custom, consents)
VALUES ('ca120000-0000-4000-8000-0000000001a1', 'ca120000-0000-4000-8000-0000000000a0',
        'Kandydatka Jeden', 'Kandydatka', 'k1@rekrutacja-rodo.test', 'Zgłoszenie.', 'careers', 'careers-application', 'pl',
        jsonb_build_object('role', 'analyst', 'role_label', 'Analityk', 'department', 'analysis',
                           'cv_url', 'https://drive.example.com/cv-k1'),
        '[{"key":"recruitment_future","text":"Treść zgody","version":"recruitment-future-2026-11","given":true,"lang":"pl"}]');
-- K2: kandydat bez zgody, ale z wiadomością z formularza kontaktowego (inna relacja).
INSERT INTO public.contact_messages (id, tenant_id, name, email, message, form_id, form_name, lang, custom)
VALUES ('ca120000-0000-4000-8000-0000000001b1', 'ca120000-0000-4000-8000-0000000000a0',
        'Kandydat Dwa', 'k2@rekrutacja-rodo.test', 'Zgłoszenie.', 'careers', 'careers-application', 'pl',
        jsonb_build_object('role', 'open', 'cv_url', 'https://drive.example.com/cv-k2')),
       ('ca120000-0000-4000-8000-0000000001b2', 'ca120000-0000-4000-8000-0000000000a0',
        'Kandydat Dwa', 'k2@rekrutacja-rodo.test', 'Pytanie o konferencję.', 'contact', 'contact', 'pl', '{}'::jsonb);

-- Serwer stempluje kontakt zgłoszenia jako `careers` (contact.functions.ts).
UPDATE public.crm_leads SET source_type = 'careers', marketing_consent = false
 WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0'
   AND email_norm IN ('k1@rekrutacja-rodo.test', 'k2@rekrutacja-rodo.test');
-- Aliasy z polami hybrydowymi (crm_upsert_from_form zapisuje je w `custom`).
UPDATE public.crm_leads
   SET aliases = jsonb_build_object('custom', jsonb_build_object(
         'cv_url', jsonb_build_array('https://drive.example.com/cv-k2'),
         'role', jsonb_build_array('open')))
 WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0' AND email_norm = 'k2@rekrutacja-rodo.test';

CREATE FUNCTION pg_temp.app(p_message uuid) RETURNS public.career_applications
LANGUAGE sql STABLE AS $$ SELECT a.* FROM public.career_applications a WHERE a.message_id = p_message $$;

CREATE FUNCTION pg_temp.decide(p_message uuid, p_nonce uuid, p_decision text) RETURNS jsonb
LANGUAGE sql AS $$
  SELECT public.career_future_consent_decide(
    (pg_temp.app(p_message)).id, p_nonce, p_decision,
    'Treść kanoniczna zgody na przyszłe rekrutacje.', 'recruitment-future-2026-11', 'pl')
$$;

-- ── 1. Zgoda z formularza ────────────────────────────────────────────────────
SELECT is((pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).future_consent_until,
          (SELECT created_at + interval '12 months' FROM public.contact_messages
            WHERE id = 'ca120000-0000-4000-8000-0000000001a1'),
          'zgoda z formularza: 12 miesięcy od wpływu zgłoszenia');

-- ── 2. Decyzja z linku ───────────────────────────────────────────────────────
SELECT is(pg_temp.decide('ca120000-0000-4000-8000-0000000001a1', gen_random_uuid(), 'withdraw') ->> 'result',
          'stale', 'obcy nonce (stary link) -> stale');
SELECT is(pg_temp.decide('ca120000-0000-4000-8000-0000000001a1',
                         (pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).consent_nonce, 'delete') ->> 'result',
          'invalid', 'nieznana decyzja -> invalid');

CREATE TEMP TABLE w AS
SELECT (pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).consent_nonce AS old_nonce,
       pg_temp.decide('ca120000-0000-4000-8000-0000000001a1',
                      (pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).consent_nonce, 'withdraw') AS r;
SELECT is((SELECT r ->> 'result' FROM w), 'withdrawn', 'wycofanie ważnej zgody -> withdrawn');
SELECT ok((SELECT (r ->> 'nonce')::uuid <> old_nonce
                  AND (r ->> 'nonce')::uuid = (pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).consent_nonce
             FROM w),
          'decyzja rotuje nonce - link jest jednorazowy');
SELECT ok((pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).future_consent_until <= now()
          AND (pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).future_consent_withdrawn_at IS NOT NULL,
          'wycofanie kończy zgodę teraz');
SELECT is((SELECT count(*)::int FROM public.crm_consent_log
            WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0' AND email = 'k1@rekrutacja-rodo.test'
              AND consent_key = 'recruitment_future' AND given = false AND form_name = 'careers-consent-link'),
          1, 'wycofanie zapisane w rejestrze zgód (given=false)');
SELECT is((SELECT r ->> 'email' FROM w), 'k1@rekrutacja-rodo.test',
          'wynik niesie adres do wiadomości potwierdzającej (wyłącznie dla serwera)');

SELECT is(pg_temp.decide('ca120000-0000-4000-8000-0000000001a1',
                         (pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).consent_nonce, 'withdraw') ->> 'result',
          'not_active', 'wycofanie bez ważnej zgody -> not_active');

SELECT is(pg_temp.decide('ca120000-0000-4000-8000-0000000001a1',
                         (pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).consent_nonce, 'grant') ->> 'result',
          'granted', 'ponowne udzielenie -> granted');
SELECT is((pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).future_consent_until, now() + interval '12 months',
          'udzielenie: 12 miesięcy od TERAZ (treść: od dnia wyrażenia zgody)');
SELECT is((SELECT count(*)::int FROM public.crm_consent_log
            WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0' AND email = 'k1@rekrutacja-rodo.test'
              AND consent_key = 'recruitment_future' AND given = true
              AND consent_version = 'recruitment-future-2026-11'
              AND form_name = 'careers-consent-link'),
          1, 'udzielenie z linku zapisane z treścią i wersją');
SELECT is(pg_temp.decide('ca120000-0000-4000-8000-0000000001a1',
                         (pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).consent_nonce, 'grant') ->> 'result',
          'extended', 'udzielenie przy ważnej zgodzie -> extended');

-- ── 3. Wycofanie po okresie po zamknięciu -> anonimizacja od razu ───────────
CREATE TEMP TABLE k1_lead AS
SELECT id FROM public.crm_leads
 WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0' AND email_norm = 'k1@rekrutacja-rodo.test';
UPDATE public.career_applications SET stage = 'rejected'
 WHERE message_id = 'ca120000-0000-4000-8000-0000000001a1';
UPDATE public.career_applications SET closed_at = now() - interval '400 days'
 WHERE message_id = 'ca120000-0000-4000-8000-0000000001a1';
SELECT ok((pg_temp.decide('ca120000-0000-4000-8000-0000000001a1',
                          (pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).consent_nonce, 'withdraw') ->> 'purged')::boolean,
          'wycofanie po upływie okresu przechowywania anonimizuje od razu');
SELECT ok((SELECT email = '[redacted]' AND NOT (custom ? 'cv_url') FROM public.contact_messages
            WHERE id = 'ca120000-0000-4000-8000-0000000001a1'),
          'wiadomość bez danych osobowych i bez linku do CV');
SELECT ok((SELECT l.anonymized_at IS NOT NULL AND l.email LIKE 'anon-%@anonymized.invalid'
                   AND l.first_name IS NULL AND l.aliases = '{}'::jsonb
              FROM public.crm_leads l JOIN k1_lead k ON k.id = l.id),
          'kontakt istniejący wyłącznie z powodu rekrutacji zanonimizowany regułą retencji CRM');
SELECT is(NOT EXISTS (SELECT 1 FROM public.crm_leads
                       WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0'
                         AND email_norm = 'k1@rekrutacja-rodo.test'),
          true, 'adres kandydatki nie zostaje w CRM');
SELECT is(pg_temp.decide('ca120000-0000-4000-8000-0000000001a1',
                         (pg_temp.app('ca120000-0000-4000-8000-0000000001a1')).consent_nonce, 'grant') ->> 'result',
          'gone', 'zgłoszenie zanonimizowane -> gone');

-- ── 4. Skan retencji: kontakt z inną relacją zostaje, traci aliasy CV ───────
-- Wpis sprzed doby: w jednej transakcji testu `now()` jest stałe, więc bez
-- tego kolejność „najnowszego wpisu" rozstrzygałby losowy identyfikator.
INSERT INTO public.crm_consent_log (tenant_id, email, source_type, form_id, consent_key, consent_text, given, created_at)
VALUES ('ca120000-0000-4000-8000-0000000000a0', 'k2@rekrutacja-rodo.test', 'contact_form', 'careers',
        'recruitment_extra_data', 'Zgoda na dodatkowe dane.', true, now() - interval '1 day');
UPDATE public.career_applications SET stage = 'rejected'
 WHERE message_id = 'ca120000-0000-4000-8000-0000000001b1';
UPDATE public.career_applications SET closed_at = now() - interval '400 days'
 WHERE message_id = 'ca120000-0000-4000-8000-0000000001b1';
SELECT ok((public.career_application_retention_scan(100) ->> 'purged')::int >= 1,
          'skan anonimizuje zamknięte zgłoszenie po okresie (najemca bez karencji)');
SELECT ok((SELECT anonymized_at IS NULL AND email_norm = 'k2@rekrutacja-rodo.test' FROM public.crm_leads
            WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0' AND email_norm = 'k2@rekrutacja-rodo.test'),
          'kontakt z inną relacją (formularz kontaktowy) NIE jest anonimizowany');
SELECT ok((SELECT NOT (aliases -> 'custom' ? 'cv_url') AND aliases -> 'custom' ? 'role' FROM public.crm_leads
            WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0' AND email_norm = 'k2@rekrutacja-rodo.test'),
          'ale traci alias linku do CV (pozostałe aliasy zostają)');
SELECT is((SELECT given FROM public.crm_consent_log
            WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0' AND email = 'k2@rekrutacja-rodo.test'
              AND consent_key = 'recruitment_extra_data'
            ORDER BY created_at DESC, id DESC LIMIT 1),
          false, 'kontakt, który przetrwał, dostaje wpis wygaśnięcia zgody rekrutacyjnej');
SELECT is((SELECT count(*)::int FROM public.crm_consent_log
            WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0' AND email = 'k2@rekrutacja-rodo.test'
              AND form_name = 'careers-retention'),
          1, 'wpis wygaśnięcia raz, z formularzem careers-retention');

-- ── 4a. Kolumny systemowe procesu: personel ich nie zmienia ─────────────────
SELECT ok(has_column_privilege('authenticated', 'public.career_applications', 'stage', 'UPDATE')
          AND has_column_privilege('authenticated', 'public.career_applications', 'next_step_at', 'UPDATE'),
          'personel zmienia pola procesu (etap, termin kolejnego kroku)');
SELECT ok(NOT has_column_privilege('authenticated', 'public.career_applications', 'future_consent_until', 'UPDATE')
          AND NOT has_column_privilege('authenticated', 'public.career_applications', 'consent_nonce', 'UPDATE')
          AND NOT has_column_privilege('authenticated', 'public.career_applications', 'closed_at', 'UPDATE')
          AND NOT has_column_privilege('authenticated', 'public.career_applications', 'data_purged_at', 'UPDATE'),
          'zgoda, nonce, zamknięcie i anonimizacja poza zasięgiem personelu');

-- ── 4b. Kandydaci sprzed zmiany formularza: uznanie zgody ──────────────────
INSERT INTO public.contact_messages (id, tenant_id, name, email, message, form_id, form_name, lang, consent, consents, custom)
VALUES ('ca120000-0000-4000-8000-0000000001c1', 'ca120000-0000-4000-8000-0000000000a0',
        'Dawna Kandydatka', 'k3@rekrutacja-rodo.test', 'Zgłoszenie.', 'careers', 'careers-application', 'pl', true,
        '[{"key":"recruitment","text":"Zgadzam się na przetwarzanie moich danych w celu prowadzenia rekrutacji przez New European Strategies.","lang":"pl"}]',
        '{}'::jsonb);
-- Osobne instrukcje: `pg_temp.app` jest STABLE i w jednej instrukcji z
-- backfillem widziałby migawkę sprzed zmiany.
SELECT ok(public._career_legacy_future_consent_backfill() >= 1,
          'backfill obejmuje zgłoszenie z dawnego formularza');
SELECT is((pg_temp.app('ca120000-0000-4000-8000-0000000001c1')).future_consent_basis, 'legacy_form',
          'zgoda uznana z podstawą legacy_form');
SELECT is((SELECT count(*)::int FROM public.crm_consent_log
            WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0'
              AND source_id = 'ca120000-0000-4000-8000-0000000001c1'
              AND consent_key = 'recruitment_future' AND given = true
              AND form_name = 'careers-legacy-consent'
              AND consent_version = 'recruitment-legacy-2026-11'
              AND consent_text LIKE 'Uznanie zgody z dawnego formularza rekrutacyjnego%'),
          1, 'rejestr zgód opisuje UZNANIE wcześniejszej zgody (nie nowe oświadczenie)');
-- Osobne instrukcje (migawka): powtórka nie obejmuje zgłoszeń ani nie dopisuje wpisu.
SELECT is(public._career_legacy_future_consent_backfill(), 0, 'powtórka: bez nowych zgłoszeń');
SELECT is((SELECT count(*)::int FROM public.crm_consent_log
            WHERE source_id = 'ca120000-0000-4000-8000-0000000001c1' AND consent_key = 'recruitment_future'),
          1, 'powtórka: bez drugiego wpisu w rejestrze');

-- ── 5. Ścieżki komunikacji: kandydat poza automatyzacją ─────────────────────
INSERT INTO public.journey_definitions (id, tenant_id, key, name, status) VALUES
  ('ca120000-0000-4000-8000-0000000010a1', 'ca120000-0000-4000-8000-0000000000a0', 'powitanie', 'Powitanie', 'active');
INSERT INTO public.journey_versions (id, tenant_id, journey_id, version, trigger_event_type, graph, graph_checksum, published_at) VALUES
  ('ca120000-0000-4000-8000-0000000011a1', 'ca120000-0000-4000-8000-0000000000a0', 'ca120000-0000-4000-8000-0000000010a1', 1,
   'crm_lead.created.v1',
   '{"nodes":[{"id":"t","type":"trigger","params":{}},{"id":"x","type":"exit","params":{}}],"edges":[{"from":"t","to":"x","branch":"next"}]}',
   'x', now() - interval '1 hour');
-- Kontakty z danych (wyzwalacz kontaktu zakłada je przy wiadomości):
-- kandydat wyłącznie rekrutacyjny, kandydat ze zgodą marketingową, kandydat
-- z późniejszym udziałem w wydarzeniu i zwykły kontakt z formularza.
INSERT INTO public.contact_messages (id, tenant_id, name, email, message, form_id, form_name, lang, custom)
VALUES ('ca120000-0000-4000-8000-0000000001d1', 'ca120000-0000-4000-8000-0000000000a0', 'Kandydat',
        'kandydat@rekrutacja-rodo.test', 'Zgłoszenie.', 'careers', 'careers-application', 'pl', '{}'::jsonb),
       ('ca120000-0000-4000-8000-0000000001d2', 'ca120000-0000-4000-8000-0000000000a0', 'Kandydat Zgoda',
        'kandydat-zgoda@rekrutacja-rodo.test', 'Zgłoszenie.', 'careers', 'careers-application', 'pl', '{}'::jsonb),
       ('ca120000-0000-4000-8000-0000000001d3', 'ca120000-0000-4000-8000-0000000000a0', 'Kandydat Gość',
        'kandydat-gosc@rekrutacja-rodo.test', 'Zgłoszenie.', 'careers', 'careers-application', 'pl', '{}'::jsonb),
       ('ca120000-0000-4000-8000-0000000001d4', 'ca120000-0000-4000-8000-0000000000a0', 'Zwykły',
        'zwykly@rekrutacja-rodo.test', 'Pytanie.', 'contact', 'contact', 'pl', '{}'::jsonb);
UPDATE public.crm_leads SET source_type = 'careers'
 WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0'
   AND email_norm IN ('kandydat@rekrutacja-rodo.test', 'kandydat-zgoda@rekrutacja-rodo.test',
                      'kandydat-gosc@rekrutacja-rodo.test');
UPDATE public.crm_leads SET marketing_consent = true
 WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0' AND email_norm = 'kandydat-zgoda@rekrutacja-rodo.test';
INSERT INTO public.event_people (tenant_id, email, first_name, last_name)
VALUES ('ca120000-0000-4000-8000-0000000000a0', 'kandydat-gosc@rekrutacja-rodo.test', 'Kandydat', 'Gość');

CREATE FUNCTION pg_temp.lead(p_email text) RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT id FROM public.crm_leads
   WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0' AND email_norm = p_email
$$;
CREATE FUNCTION pg_temp.enroll(p_email text, p_test boolean DEFAULT false) RETURNS uuid
LANGUAGE sql AS $$
  SELECT public._journey_enroll('ca120000-0000-4000-8000-0000000000a0', 'ca120000-0000-4000-8000-0000000010a1',
                                'ca120000-0000-4000-8000-0000000011a1', pg_temp.lead(p_email),
                                '{"event_type":"crm_lead.created.v1"}'::jsonb, p_test)
$$;

SELECT is(pg_temp.enroll('kandydat@rekrutacja-rodo.test'),
          NULL::uuid, 'kontakt wyłącznie rekrutacyjny nie wchodzi do ścieżki');
SELECT ok(pg_temp.enroll('zwykly@rekrutacja-rodo.test') IS NOT NULL
          AND pg_temp.enroll('kandydat-zgoda@rekrutacja-rodo.test') IS NOT NULL,
          'zwykły kontakt i kandydat ze zgodą marketingową wchodzą do ścieżki');
SELECT ok(pg_temp.enroll('kandydat-gosc@rekrutacja-rodo.test') IS NOT NULL,
          'kandydat z niezależną relacją (wydarzenie) wchodzi mimo stempla careers');
SELECT ok(pg_temp.enroll('kandydat@rekrutacja-rodo.test', true) IS NOT NULL,
          'zapis testowy z panelu przechodzi (podgląd personelu)');

-- ── 6. Integracje zewnętrzne: bez zdarzeń kontaktu kandydata ────────────────
INSERT INTO public.integration_endpoints (id, tenant_id, name, url, event_types) VALUES
  ('ca120000-0000-4000-8000-0000000030a1', 'ca120000-0000-4000-8000-0000000000a0', 'Wszystko',
   'https://hooks.example.test/all', '{}');
INSERT INTO public.contact_messages (id, tenant_id, name, email, message, form_id, form_name, lang, custom)
VALUES ('ca120000-0000-4000-8000-0000000001e1', 'ca120000-0000-4000-8000-0000000000a0', 'Nowa Kandydatka',
        'nowa@rekrutacja-rodo.test', 'Zgłoszenie.', 'careers', 'careers-application', 'pl', '{}'::jsonb),
       ('ca120000-0000-4000-8000-0000000001e2', 'ca120000-0000-4000-8000-0000000000a0', 'Nowy Kontakt',
        'nowy@rekrutacja-rodo.test', 'Pytanie.', 'contact', 'contact', 'pl', '{}'::jsonb);
SELECT is((SELECT count(*)::int FROM public.integration_deliveries d
            WHERE d.endpoint_id = 'ca120000-0000-4000-8000-0000000030a1'
              AND d.event_type LIKE 'crm_lead.%'
              AND d.payload ->> 'aggregate_id' = pg_temp.lead('nowa@rekrutacja-rodo.test')::text),
          0, 'zdarzenie kontaktu kandydata nie trafia do integracji zewnętrznej');
SELECT ok((SELECT count(*) FROM public.integration_deliveries d
            WHERE d.endpoint_id = 'ca120000-0000-4000-8000-0000000030a1'
              AND d.event_type = 'crm_lead.created.v1'
              AND d.payload ->> 'aggregate_id' = pg_temp.lead('nowy@rekrutacja-rodo.test')::text) >= 1,
          'zwykły kontakt trafia do integracji jak dotąd');

-- ── 7. Ogólna retencja CRM pomija kontakt z żywym zgłoszeniem ───────────────
SELECT ok(NOT EXISTS (SELECT 1 FROM public._data_retention_crm_candidates(
                        'ca120000-0000-4000-8000-0000000000a0', now() + interval '1 day', 1000) c
                       WHERE c.lead_id = pg_temp.lead('k3@rekrutacja-rodo.test')),
          'kontakt z żywym zgłoszeniem (zgoda do przyszłych rekrutacji) poza retencją CRM');
SELECT ok(EXISTS (SELECT 1 FROM public._data_retention_crm_candidates(
                    'ca120000-0000-4000-8000-0000000000a0', now() + interval '1 day', 1000) c
                   WHERE c.lead_id = pg_temp.lead('k2@rekrutacja-rodo.test')),
          'po anonimizacji zgłoszenia kontakt wraca pod regułę CRM');

-- ── 8. Wycofanie zgody na dane ponad art. 22¹ KP (zapis personelu) ─────────
ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name) VALUES
  ('ca120000-0000-4000-8000-0000000000b0', 'rekrutacja-rodo-b', 'Rekrutacja RODO B');
INSERT INTO auth.users (id, email) VALUES
  ('ca120000-0000-4000-8000-0000000040e1', 'redaktor@rekrutacja-rodo.test'),
  ('ca120000-0000-4000-8000-0000000040c1', 'czytelnik@rekrutacja-rodo.test'),
  ('ca120000-0000-4000-8000-0000000040b1', 'redaktor-b@rekrutacja-rodo.test');
INSERT INTO public.profiles (id, email, display_name, tenant_id) VALUES
  ('ca120000-0000-4000-8000-0000000040e1', 'redaktor@rekrutacja-rodo.test', 'Redaktor', 'ca120000-0000-4000-8000-0000000000a0'),
  ('ca120000-0000-4000-8000-0000000040c1', 'czytelnik@rekrutacja-rodo.test', 'Czytelnik', 'ca120000-0000-4000-8000-0000000000a0'),
  ('ca120000-0000-4000-8000-0000000040b1', 'redaktor-b@rekrutacja-rodo.test', 'Redaktor B', 'ca120000-0000-4000-8000-0000000000b0');
INSERT INTO public.user_roles (tenant_id, user_id, role) VALUES
  ('ca120000-0000-4000-8000-0000000000a0', 'ca120000-0000-4000-8000-0000000040e1', 'editor'),
  ('ca120000-0000-4000-8000-0000000000b0', 'ca120000-0000-4000-8000-0000000040b1', 'editor');
INSERT INTO public.contact_messages (id, tenant_id, name, email, message, form_id, form_name, lang, custom, consents)
VALUES ('ca120000-0000-4000-8000-0000000001f1', 'ca120000-0000-4000-8000-0000000000a0', 'Kandydatka Zdjęcie',
        'zdjecie@rekrutacja-rodo.test', 'Zgłoszenie.', 'careers', 'careers-application', 'pl', '{}'::jsonb,
        '[{"key":"recruitment_extra_data","text":"Zgoda na dane ponad KP","version":"recruitment-extra-2026-11","given":true,"lang":"pl"}]'),
       ('ca120000-0000-4000-8000-0000000001f2', 'ca120000-0000-4000-8000-0000000000a0', 'Kandydat Bez Zgody',
        'bez-zgody@rekrutacja-rodo.test', 'Zgłoszenie.', 'careers', 'careers-application', 'pl', '{}'::jsonb, '[]');

CREATE TEMP TABLE extra_ids AS
SELECT (pg_temp.app('ca120000-0000-4000-8000-0000000001f1')).id AS with_consent,
       (pg_temp.app('ca120000-0000-4000-8000-0000000001f2')).id AS without_consent;
GRANT SELECT ON extra_ids TO authenticated;

SELECT ok(NOT has_function_privilege('anon', 'public.career_extra_data_consent_withdraw(uuid)', 'EXECUTE')
          AND has_function_privilege('authenticated', 'public.career_extra_data_consent_withdraw(uuid)', 'EXECUTE'),
          'wycofanie zgody na dane dodatkowe: EXECUTE tylko dla zalogowanych (bramka roli w ciele)');

SELECT set_config('request.jwt.claims',
  '{"sub":"ca120000-0000-4000-8000-0000000040c1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.career_extra_data_consent_withdraw((SELECT with_consent FROM extra_ids))$$,
  '42501', NULL, 'użytkownik bez roli redakcji nie zapisuje wycofania');
RESET ROLE;

SELECT set_config('request.jwt.claims',
  '{"sub":"ca120000-0000-4000-8000-0000000040b1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is(public.career_extra_data_consent_withdraw((SELECT with_consent FROM extra_ids)) ->> 'result',
          'gone', 'redaktor innego najemcy nie widzi zgłoszenia (najemca z sesji, nie z argumentu)');
RESET ROLE;

SELECT set_config('request.jwt.claims',
  '{"sub":"ca120000-0000-4000-8000-0000000040e1","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is(public.career_extra_data_consent_withdraw((SELECT without_consent FROM extra_ids)) ->> 'result',
          'no_consent', 'bez udzielonej zgody nie ma czego wycofać');
SELECT is(public.career_extra_data_consent_withdraw((SELECT with_consent FROM extra_ids)) ->> 'result',
          'withdrawn', 'redaktor najemcy zapisuje wycofanie');
SELECT is(public.career_extra_data_consent_withdraw((SELECT with_consent FROM extra_ids)) ->> 'result',
          'already', 'powtórka nie dopisuje drugiego wycofania');
RESET ROLE;

SELECT ok((pg_temp.app('ca120000-0000-4000-8000-0000000001f1')).extra_data_withdrawn_at IS NOT NULL,
          'chwila wycofania na wierszu procesu (panel: pomiń dane dodatkowe)');
SELECT is((SELECT count(*)::int FROM public.crm_consent_log
            WHERE tenant_id = 'ca120000-0000-4000-8000-0000000000a0'
              AND email = 'zdjecie@rekrutacja-rodo.test'
              AND consent_key = 'recruitment_extra_data' AND given = false
              AND form_name = 'careers-staff-withdrawal'),
          1, 'wycofanie w rejestrze zgód raz (given=false), pierwotna zgoda zostaje');

SELECT * FROM finish();
ROLLBACK;
