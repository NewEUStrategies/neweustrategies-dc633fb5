-- Funkcjonalna weryfikacja zapisu akceptacji regulaminu na ŻYWEJ bazie.
-- Asercje gołym SQL-em: każda niespełniona rzuca wyjątek i przerywa skrypt.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION pg_temp.assert(_ok boolean, _label text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF _ok IS NOT TRUE THEN
    RAISE EXCEPTION 'ASERCJA NIESPELNIONA: %', _label;
  END IF;
  RAISE NOTICE '  ok  %', _label;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.assert_raises(_sql text, _like text, _label text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
  EXCEPTION WHEN OTHERS THEN
    IF _like IS NOT NULL AND SQLERRM NOT LIKE _like THEN
      RAISE EXCEPTION 'ASERCJA NIESPELNIONA: % - inny błąd: %', _label, SQLERRM;
    END IF;
    RAISE NOTICE '  ok  % (odrzucone: %)', _label, left(SQLERRM, 60);
    RETURN;
  END;
  RAISE EXCEPTION 'ASERCJA NIESPELNIONA: % - operacja PRZESZLA, a miala zostac odrzucona', _label;
END $$;

-- Powierzchnia harnessu: na produkcji profil i rola są czytelne dla
-- `authenticated` (current_tenant_id() czyta profil wołającego).
GRANT SELECT ON public.profiles, public.user_roles, public.tenants TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- Fixture: dwa najemcy, admin A i admin B; rollout cofnięty o 1 h, żeby
-- konto „sprzed wdrożenia” dało się odegrać.
-- ---------------------------------------------------------------------------
INSERT INTO public.tenants (id, name, slug, created_at) VALUES
  ('11111111-1111-1111-1111-111111111111','Tenant A','ta', now() - interval '2 days'),
  ('22222222-2222-2222-2222-222222222222','Tenant B','tb', now() - interval '1 day')
ON CONFLICT (id) DO NOTHING;

UPDATE public.legal_acceptance_rollout SET started_at = now() - interval '1 hour' WHERE id = 1;

INSERT INTO auth.users (id, email, created_at, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000001','admin-a@t', now() - interval '30 days', '{}'),
  ('b0000000-0000-0000-0000-000000000001','admin-b@t', now() - interval '30 days',
   '{"harness_tenant":"22222222-2222-2222-2222-222222222222"}')
ON CONFLICT (id) DO NOTHING;
UPDATE public.user_roles SET role = 'admin'
 WHERE user_id IN ('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001');

\echo '== 1. Publikacja wersji z kodu: skrót treści, status published =='
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', false);
SET ROLE authenticated;
INSERT INTO public.legal_document_versions (id, tenant_id, doc_key, label, content)
VALUES ('d1000000-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111',
        'terms','Wersja z kodu 2026-11-24','{"pl":{"title":"Regulamin"},"en":{"title":"Terms"}}');
SELECT public.publish_legal_version('d1000000-0000-0000-0000-000000000001');
RESET ROLE;

SELECT pg_temp.assert(
  (SELECT status = 'published'
          AND content_sha256 = encode(sha256(convert_to(content::text, 'UTF8')), 'hex')
          AND published_at IS NOT NULL AND effective_from IS NOT NULL
     FROM public.legal_document_versions WHERE id = 'd1000000-0000-0000-0000-000000000001'),
  'pierwsza publikacja: published, skrót SHA-256 z content::text');

\echo '== 2. Niezmienność opublikowanej wersji =='
SELECT pg_temp.assert_raises(
  $$UPDATE public.legal_document_versions SET content = '{"pl":{},"en":{}}'
     WHERE id = 'd1000000-0000-0000-0000-000000000001'$$,
  '%legal_version_immutable%', 'treść opublikowanej wersji nie do zmiany');
SELECT pg_temp.assert_raises(
  $$UPDATE public.legal_document_versions SET status = 'draft'
     WHERE id = 'd1000000-0000-0000-0000-000000000001'$$,
  '%legal_version_immutable%', 'opublikowana wersja nie wraca do szkicu');
UPDATE public.legal_document_versions SET label = 'Regulamin 2026-11-24'
 WHERE id = 'd1000000-0000-0000-0000-000000000001';
SELECT pg_temp.assert(
  (SELECT label = 'Regulamin 2026-11-24' FROM public.legal_document_versions
    WHERE id = 'd1000000-0000-0000-0000-000000000001'),
  'opis panelu (label) wolno poprawić');

\echo '== 3. Rejestracja hasłem zapisuje akceptację tylko obowiązującej wersji =='
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('c0000000-0000-0000-0000-000000000001','pass@t',
   '{"terms_version_id":"d1000000-0000-0000-0000-000000000001","terms_lang":"en","terms_user_agent":"Mozilla/5.0 test","lang":"en"}'),
  ('c0000000-0000-0000-0000-000000000002','stale@t',
   '{"terms_version_id":"d9999999-0000-0000-0000-000000000001"}'),
  ('c0000000-0000-0000-0000-000000000003','garbage@t',
   '{"terms_version_id":"nie-uuid; DROP TABLE x"}'),
  ('c0000000-0000-0000-0000-000000000004','google@t',
   '{"full_name":"G User"}');
UPDATE auth.users SET raw_app_meta_data = '{"provider":"google","providers":["google"]}'
 WHERE id = 'c0000000-0000-0000-0000-000000000004';

SELECT pg_temp.assert(
  (SELECT count(*) = 1 AND bool_and(source = 'signup_password' AND lang = 'en'
          AND user_agent = 'Mozilla/5.0 test'
          AND tenant_id = '11111111-1111-1111-1111-111111111111'
          AND content_sha256 = (SELECT content_sha256 FROM public.legal_document_versions
                                 WHERE id = 'd1000000-0000-0000-0000-000000000001'))
     FROM public.legal_acceptances WHERE user_id = 'c0000000-0000-0000-0000-000000000001'),
  'rejestracja z obowiązującą wersją: akceptacja signup_password z językiem i UA');
SELECT pg_temp.assert(
  (SELECT count(*) = 0 FROM public.legal_acceptances
    WHERE user_id IN ('c0000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000003')),
  'nieaktualna albo zniekształcona wersja: brak zapisu, rejestracja przechodzi');
SELECT pg_temp.assert(
  (SELECT count(*) = 2 FROM public.profiles
    WHERE id IN ('c0000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000003')),
  'konta z błędnymi metadanymi powstały (wyzwalacz nie blokuje rejestracji)');

\echo '== 4. Stan bramki: twarda dla nowych, miękka dla kont sprzed wdrożenia =='
INSERT INTO auth.users (id, email, created_at) VALUES
  ('c0000000-0000-0000-0000-000000000005','legacy@t', now() - interval '10 days');

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000004', false);
SELECT pg_temp.assert(
  (SELECT s->>'gate' = 'hard' AND s->>'suggested_source' = 'signup_google_gate'
          AND s->'current'->>'id' = 'd1000000-0000-0000-0000-000000000001'
     FROM (SELECT public.legal_terms_status() AS s) x),
  'konto Google po wdrożeniu bez akceptacji: okno twarde, źródło signup_google_gate');
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000002', false);
SELECT pg_temp.assert(
  (SELECT s->>'gate' = 'hard' AND s->>'suggested_source' = 'reaccept_dialog'
     FROM (SELECT public.legal_terms_status() AS s) x),
  'konto z hasłem bez zapisu (nieaktualna wersja w formularzu): okno twarde');
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000005', false);
SELECT pg_temp.assert(
  (SELECT s->>'gate' = 'soft' AND s->>'reason' = 'legacy_account'
          AND s->>'suggested_source' = 'legacy_confirm'
     FROM (SELECT public.legal_terms_status() AS s) x),
  'konto sprzed wdrożenia: okno miękkie legacy_confirm');
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', false);
SELECT pg_temp.assert(
  (SELECT s->>'gate' = 'none' AND (s->>'accepted_current')::boolean
     FROM (SELECT public.legal_terms_status() AS s) x),
  'konto po akceptacji przy rejestracji: brak okna');
RESET ROLE;

\echo '== 5. accept_legal_document: walidacja i idempotencja =='
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000004', false);
SELECT pg_temp.assert_raises(
  $$SELECT public.accept_legal_document('d1000000-0000-0000-0000-000000000001','signup_password','pl',NULL)$$,
  '%invalid_acceptance_source%', 'signup_password nie przez RPC');
SELECT pg_temp.assert(
  (SELECT (r->>'already')::boolean = false FROM (SELECT public.accept_legal_document(
     'd1000000-0000-0000-0000-000000000001','signup_google_gate','pl', repeat('x', 900)) AS r) x),
  'akceptacja z okna Google zapisana');
SELECT pg_temp.assert(
  (SELECT (r->>'already')::boolean FROM (SELECT public.accept_legal_document(
     'd1000000-0000-0000-0000-000000000001','signup_google_gate','pl', NULL) AS r) x),
  'drugie wywołanie idempotentne (already = true)');
SELECT pg_temp.assert_raises(
  $$INSERT INTO public.legal_acceptances (tenant_id, user_id, doc_key, version_id, content_sha256, source)
    VALUES ('11111111-1111-1111-1111-111111111111','c0000000-0000-0000-0000-000000000004','terms',
            'd1000000-0000-0000-0000-000000000001','x','reaccept_dialog')$$,
  '%permission denied%', 'bezpośredni INSERT dla authenticated zabroniony');
RESET ROLE;
SELECT pg_temp.assert(
  (SELECT length(user_agent) = 512 FROM public.legal_acceptances
    WHERE user_id = 'c0000000-0000-0000-0000-000000000004'),
  'User-Agent przycięty do 512 znaków');

-- Wersja obcego najemcy.
SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', false);
SET ROLE authenticated;
INSERT INTO public.legal_document_versions (id, tenant_id, doc_key, label, content)
VALUES ('d2000000-0000-0000-0000-000000000001','22222222-2222-2222-2222-222222222222',
        'terms','B v1','{"pl":{"title":"B"},"en":{"title":"B"}}');
SELECT public.publish_legal_version('d2000000-0000-0000-0000-000000000001');
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000005', false);
SELECT pg_temp.assert_raises(
  $$SELECT public.accept_legal_document('d2000000-0000-0000-0000-000000000001','legacy_confirm','pl',NULL)$$,
  '%legal_version_not_found%', 'wersja obcego najemcy odrzucona');
RESET ROLE;

\echo '== 6. Zmiana istotna: podsumowanie, 14 dni, status scheduled, kolejka e-maili =='
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', false);
SET ROLE authenticated;
INSERT INTO public.legal_document_versions (id, tenant_id, doc_key, label, content, material_change, effective_from)
VALUES ('d1000000-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111',
        'terms','Regulamin v2','{"pl":{"title":"Regulamin v2"},"en":{"title":"Terms v2"}}', true,
        now() + interval '15 days');
SELECT pg_temp.assert_raises(
  $$SELECT public.publish_legal_version('d1000000-0000-0000-0000-000000000002')$$,
  '%legal_change_summary_required%', 'zmiana istotna bez podsumowania odrzucona');
UPDATE public.legal_document_versions
   SET change_summary = '{"pl":"Nowe zasady zwrotów.","en":"New refund rules."}',
       effective_from = now() + interval '3 days'
 WHERE id = 'd1000000-0000-0000-0000-000000000002';
SELECT pg_temp.assert_raises(
  $$SELECT public.publish_legal_version('d1000000-0000-0000-0000-000000000002')$$,
  '%legal_notice_period_too_short%', 'zmiana istotna z terminem < 14 dni odrzucona');
UPDATE public.legal_document_versions SET effective_from = now() + interval '15 days'
 WHERE id = 'd1000000-0000-0000-0000-000000000002';
SELECT public.publish_legal_version('d1000000-0000-0000-0000-000000000002');
RESET ROLE;

SELECT pg_temp.assert(
  (SELECT status = 'scheduled' AND notices_queued_at IS NOT NULL AND content_sha256 IS NOT NULL
     FROM public.legal_document_versions WHERE id = 'd1000000-0000-0000-0000-000000000002'),
  'v2: scheduled, skrót policzony, powiadomienia zakolejkowane');
SELECT pg_temp.assert(
  (SELECT status = 'published' FROM public.legal_document_versions
    WHERE id = 'd1000000-0000-0000-0000-000000000001'),
  'v1 obowiązuje do terminu v2');
SELECT pg_temp.assert(
  (SELECT count(*) = (SELECT count(*) FROM public.profiles p JOIN auth.users u ON u.id = p.id
                       WHERE p.tenant_id = '11111111-1111-1111-1111-111111111111' AND u.email IS NOT NULL)
     FROM public.legal_notices
    WHERE version_id = 'd1000000-0000-0000-0000-000000000002' AND channel = 'email' AND event = 'queued'),
  'e-mail zakolejkowany dla każdego konta najemcy A (i tylko A)');
SELECT pg_temp.assert(
  (SELECT count(*) = 0 FROM public.legal_notices
    WHERE version_id = 'd1000000-0000-0000-0000-000000000002'
      AND user_id = 'b0000000-0000-0000-0000-000000000001'),
  'konto najemcy B nie dostaje powiadomienia A');

SET ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', false);
SELECT set_config('request.tenant.id', '11111111-1111-1111-1111-111111111111', false);
SELECT pg_temp.assert(
  (SELECT r->'current'->>'id' = 'd1000000-0000-0000-0000-000000000001'
          AND r->'upcoming'->>'id' = 'd1000000-0000-0000-0000-000000000002'
          AND (r->'upcoming'->>'material_change')::boolean
     FROM (SELECT public.legal_current_version('terms') AS r) x),
  'gość: obowiązująca v1 i nadchodząca v2');
SELECT pg_temp.assert(
  (SELECT count(*) = 2 FROM public.legal_document_versions
    WHERE tenant_id = '11111111-1111-1111-1111-111111111111' AND status IN ('published','scheduled')),
  'gość czyta treść wersji zaplanowanej (okres wyprzedzenia)');
SELECT set_config('request.tenant.id', '22222222-2222-2222-2222-222222222222', false);
SELECT pg_temp.assert(
  (SELECT r->'current'->>'id' = 'd2000000-0000-0000-0000-000000000001'
     FROM (SELECT public.legal_current_version('terms') AS r) x),
  'gość na hoście B widzi wersję B');
SELECT pg_temp.assert_raises($$SELECT public.legal_current_version('nieznany')$$,
  '%invalid_doc_key%', 'nieznany dokument odrzucony');
SELECT pg_temp.assert_raises($$SELECT count(*) FROM public.legal_acceptances$$,
  '%permission denied%', 'gość nie czyta akceptacji');
RESET ROLE;
SELECT set_config('request.tenant.id', '', false);

\echo '== 7. Belka: wcześniejsza akceptacja nadchodzącej, wyświetlenie raz =='
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', false);
SELECT pg_temp.assert_raises(
  $$SELECT public.accept_legal_document('d1000000-0000-0000-0000-000000000002','reaccept_dialog','pl',NULL)$$,
  '%legal_version_not_current%', 'nadchodzącej nie akceptuje się z okna');
SELECT pg_temp.assert(public.record_legal_notice_displayed('d1000000-0000-0000-0000-000000000002'),
  'pierwsze wyświetlenie belki zapisane');
SELECT pg_temp.assert(NOT public.record_legal_notice_displayed('d1000000-0000-0000-0000-000000000002'),
  'drugie wyświetlenie nie dubluje dziennika');
SELECT pg_temp.assert(
  (SELECT (s->>'upcoming_notice_displayed')::boolean AND NOT (s->>'upcoming_accepted')::boolean
     FROM (SELECT public.legal_terms_status() AS s) x),
  'stan: belka wyświetlona, nadchodząca nieprzyjęta');
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000004', false);
SELECT public.accept_legal_document('d1000000-0000-0000-0000-000000000002','notice_bar','en',NULL);
SELECT pg_temp.assert(
  (SELECT (s->>'upcoming_accepted')::boolean FROM (SELECT public.legal_terms_status() AS s) x),
  'akceptacja nadchodzącej z belki zapisana');
RESET ROLE;

\echo '== 8. Termin mija: obowiązuje v2 przed promocją, okno miękkie, promocja =='
-- Upływ czasu odgrywa przesunięcie terminu z wyłączonymi wyzwalaczami
-- (wersja opublikowana jest niezmienna - słusznie).
SET session_replication_role = replica;
-- `now()` tej instrukcji: po publikacji v1 (wcześniejsze transakcje), przed
-- każdym kolejnym odczytem - czyli dokładnie „termin v2 właśnie minął”.
UPDATE public.legal_document_versions SET effective_from = now()
 WHERE id = 'd1000000-0000-0000-0000-000000000002';
SET session_replication_role = origin;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', false);
SELECT pg_temp.assert(
  (SELECT s->'current'->>'id' = 'd1000000-0000-0000-0000-000000000002'
          AND s->>'gate' = 'soft' AND s->>'reason' = 'material_change'
          AND s->>'suggested_source' = 'reaccept_dialog'
     FROM (SELECT public.legal_terms_status() AS s) x),
  'po terminie: obowiązuje v2 (jeszcze scheduled), okno miękkie material_change');
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000004', false);
SELECT pg_temp.assert(
  (SELECT s->>'gate' = 'none' FROM (SELECT public.legal_terms_status() AS s) x),
  'akceptacja z belki zwalnia z okna po terminie');
RESET ROLE;

SET ROLE service_role;
SELECT pg_temp.assert(public.promote_scheduled_legal_versions() = 1, 'promocja jednej wersji');
RESET ROLE;
SELECT pg_temp.assert(
  (SELECT string_agg(id::text || ':' || status, ',' ORDER BY id) =
          'd1000000-0000-0000-0000-000000000001:archived,d1000000-0000-0000-0000-000000000002:published'
     FROM public.legal_document_versions
    WHERE tenant_id = '11111111-1111-1111-1111-111111111111'),
  'po promocji: v1 archived, v2 published');

\echo '== 9. Kolejka e-maili: dzierżawa, wysłano, ponowienia, failed =='
SET ROLE service_role;
CREATE TEMP TABLE claimed AS SELECT * FROM public.claim_legal_email_notices(100);
SELECT pg_temp.assert(
  (SELECT count(*) > 0 AND bool_and(recipient_email IS NOT NULL AND notice_attempts = 1)
     FROM claimed),
  'partia pobrana, adresy dołączone, próba nr 1');
SELECT pg_temp.assert(
  (SELECT recipient_lang = 'en' FROM claimed WHERE recipient_user = 'c0000000-0000-0000-0000-000000000001'),
  'język z ostatniej akceptacji');
SELECT pg_temp.assert(
  (SELECT count(*) = 0 FROM public.claim_legal_email_notices(100)),
  'dzierżawa: drugi przebieg nie pobiera tych samych');
SELECT pg_temp.assert(
  public.record_legal_email_notice_result(
    (SELECT notice_id FROM claimed WHERE recipient_user = 'c0000000-0000-0000-0000-000000000001'),
    true, 'msg-1', NULL) = 'sent',
  'wysyłka udana: zdarzenie sent');
SELECT pg_temp.assert(
  public.record_legal_email_notice_result(
    (SELECT notice_id FROM claimed WHERE recipient_user = 'c0000000-0000-0000-0000-000000000002'),
    false, NULL, 'timeout') = 'retry',
  'wysyłka nieudana: ponowienie');
RESET ROLE;
SELECT pg_temp.assert(
  (SELECT message_id = 'msg-1' FROM public.legal_notices
    WHERE user_id = 'c0000000-0000-0000-0000-000000000001'
      AND version_id = 'd1000000-0000-0000-0000-000000000002' AND event = 'sent'),
  'sent niesie identyfikator wiadomości');
SET session_replication_role = replica;
UPDATE public.legal_notices SET attempts = 5, claimed_until = NULL
 WHERE user_id = 'c0000000-0000-0000-0000-000000000002' AND event = 'queued';
SET session_replication_role = origin;
SET ROLE service_role;
SELECT pg_temp.assert(
  public.record_legal_email_notice_result(
    (SELECT notice_id FROM claimed WHERE recipient_user = 'c0000000-0000-0000-0000-000000000002'),
    false, NULL, 'bounce') = 'failed',
  'piąta nieudana próba: zdarzenie failed');
RESET ROLE;
SELECT pg_temp.assert_raises(
  $$UPDATE public.legal_notices SET event = 'sent'
     WHERE user_id = 'c0000000-0000-0000-0000-000000000002' AND event = 'failed'$$,
  '%legal_notice_immutable%', 'dziennik powiadomień niezmienny');

\echo '== 10. RLS: własne akceptacje, personel własnego najemcy =='
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000004', false);
SELECT pg_temp.assert(
  (SELECT count(*) = 2 AND bool_and(user_id = 'c0000000-0000-0000-0000-000000000004')
     FROM public.legal_acceptances),
  'użytkownik widzi wyłącznie własne akceptacje');
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', false);
SELECT pg_temp.assert(
  (SELECT count(*) >= 3 AND bool_and(tenant_id = '11111111-1111-1111-1111-111111111111')
     FROM public.legal_acceptances),
  'admin A widzi akceptacje najemcy A');
SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', false);
SELECT pg_temp.assert(
  (SELECT count(*) = 0 FROM public.legal_acceptances
    WHERE tenant_id = '11111111-1111-1111-1111-111111111111'),
  'admin B nie widzi akceptacji najemcy A');
RESET ROLE;

\echo '== 11. Usunięcie konta: pseudonim, bez UA; dowód zostaje =='
DELETE FROM auth.users WHERE id = 'c0000000-0000-0000-0000-000000000004';
SELECT pg_temp.assert(
  (SELECT count(*) = 2 AND bool_and(user_id IS NULL AND user_agent IS NULL
          AND pseudonymized_at IS NOT NULL
          AND user_pseudonym = public.accounting_subject_ref('c0000000-0000-0000-0000-000000000004'))
     FROM public.legal_acceptances
    WHERE user_pseudonym = public.accounting_subject_ref('c0000000-0000-0000-0000-000000000004')),
  'akceptacje usuniętego konta: pseudonim księgowy, bez identyfikatora i UA');
SELECT pg_temp.assert_raises(
  $$UPDATE public.legal_acceptances SET content_sha256 = 'falsz'
     WHERE user_pseudonym = public.accounting_subject_ref('c0000000-0000-0000-0000-000000000004')$$,
  '%legal_acceptance_immutable%', 'akceptacji nie da się sfałszować');
SELECT pg_temp.assert_raises(
  $$DELETE FROM public.legal_document_versions WHERE id = 'd1000000-0000-0000-0000-000000000001'$$,
  '%violates foreign key%', 'przyjętej wersji nie da się usunąć');

\echo '== 12. Retencja: 6 lat od końca roku usunięcia =='
SET session_replication_role = replica;
UPDATE public.legal_acceptances SET pseudonymized_at = make_timestamptz(
         extract(year FROM now())::int - 7, 6, 1, 0, 0, 0)
 WHERE user_pseudonym = public.accounting_subject_ref('c0000000-0000-0000-0000-000000000004')
   AND source = 'signup_google_gate';
UPDATE public.legal_acceptances SET pseudonymized_at = make_timestamptz(
         extract(year FROM now())::int - 6, 1, 1, 0, 0, 0)
 WHERE user_pseudonym = public.accounting_subject_ref('c0000000-0000-0000-0000-000000000004')
   AND source = 'notice_bar';
SET session_replication_role = origin;
SET ROLE service_role;
SELECT pg_temp.assert(
  (SELECT (r->>'acceptances')::int = 1 FROM (SELECT public.purge_expired_legal_records() AS r) x),
  'usunięty wyłącznie wpis po upływie roku Y+6');
RESET ROLE;
SELECT pg_temp.assert(
  (SELECT count(*) = 1 FROM public.legal_acceptances
    WHERE user_pseudonym = public.accounting_subject_ref('c0000000-0000-0000-0000-000000000004')),
  'wpis z roku Y-6 czeka do końca roku Y');

\echo '== 13. Konta Google bez akceptacji po 30 dniach od wyświetlenia okna =='
INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES
  ('e0000000-0000-0000-0000-000000000001','g-due@t','{"provider":"google","providers":["google"]}'),
  ('e0000000-0000-0000-0000-000000000002','g-paid@t','{"provider":"google","providers":["google"]}'),
  ('e0000000-0000-0000-0000-000000000003','g-fresh@t','{"provider":"google","providers":["google"]}'),
  ('e0000000-0000-0000-0000-000000000004','g-never@t','{"provider":"google","providers":["google"]}'),
  ('e0000000-0000-0000-0000-000000000005','pw-due@t','{"provider":"email","providers":["email"]}');
INSERT INTO public.legal_notices (tenant_id, user_id, version_id, channel, event, created_at)
SELECT '11111111-1111-1111-1111-111111111111', u, 'd1000000-0000-0000-0000-000000000002',
       'in_app', 'displayed', at
  FROM (VALUES
    ('e0000000-0000-0000-0000-000000000001'::uuid, now() - interval '31 days'),
    ('e0000000-0000-0000-0000-000000000002'::uuid, now() - interval '31 days'),
    ('e0000000-0000-0000-0000-000000000003'::uuid, now() - interval '10 days'),
    ('e0000000-0000-0000-0000-000000000005'::uuid, now() - interval '31 days')
  ) AS t(u, at);
INSERT INTO public.payment_orders (user_id) VALUES ('e0000000-0000-0000-0000-000000000002');
SET ROLE service_role;
SELECT pg_temp.assert(
  (SELECT array_agg(account_id ORDER BY account_id) = ARRAY['e0000000-0000-0000-0000-000000000001'::uuid]
     FROM public.legal_unaccepted_google_accounts_due(20)),
  'do usunięcia wyłącznie konto Google: okno > 30 dni, bez akceptacji i płatności');
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.assert_raises(
  $$SELECT * FROM public.legal_unaccepted_google_accounts_due(20)$$,
  '%permission denied%', 'wybór kont tylko dla service_role');
RESET ROLE;

\echo '== 14. Uprawnienia funkcji =='
SET ROLE anon;
SELECT pg_temp.assert_raises($$SELECT public.legal_terms_status()$$,
  '%permission denied%', 'gość nie woła legal_terms_status');
SELECT pg_temp.assert_raises($$SELECT public.promote_scheduled_legal_versions()$$,
  '%permission denied%', 'gość nie promuje wersji');
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.assert_raises($$SELECT public.purge_expired_legal_records()$$,
  '%permission denied%', 'użytkownik nie czyści retencji');
SELECT pg_temp.assert_raises($$SELECT public.pseudonymize_legal_records_for_user(auth.uid())$$,
  '%permission denied%', 'użytkownik nie pseudonimizuje');
SELECT pg_temp.assert_raises($$SELECT * FROM public.claim_legal_email_notices(1)$$,
  '%permission denied%', 'użytkownik nie pobiera kolejki');
RESET ROLE;

\echo 'WSZYSTKIE ASERCJE PRZESZŁY'
