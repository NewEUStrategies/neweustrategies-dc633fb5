-- migrations-mirror: supabase/migrations/20261124103001_legal_terms_acceptance_part2.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- CZESC 2/2 MIGRACJI 20261124103000_legal_terms_acceptance.sql
-- migration-split: part 2/2 of 20261124103000_legal_terms_acceptance.sql
--
-- PO CO PODZIAL. Panel Lovable nie wdraza duzych plikow migracji (wdrozyl
-- 52 653 B, odrzucil pliki od 62 KB wzwyz), wiec scripts/split-migration.ts
-- pocial oryginal na czesci po najwyzej 46080 B - wylacznie na granicach
-- instrukcji najwyzszego poziomu i bez oddzielania obiektu od jego RLS
-- i REVOKE. Czesci wdraza sie PO KOLEI: 20261124103000_legal_terms_acceptance.sql,
-- potem 20261124103001_legal_terms_acceptance_part2.sql .. 20261124103001_legal_terms_acceptance_part2.sql.
-- SQL wykonywalny czesci sklejonych w tej kolejnosci == SQL oryginalu
-- (dowod: src/lib/ci/migrationSplit.ts). Opis zmian i uzasadnienie - w czesci 1.

-- Wynik jednej wysyłki: `sent` z identyfikatorem wiadomości (łączy się
-- z email_send_log.message_id - tam statusy doręczenia i odbicia), albo
-- odroczenie z wykładniczą przerwą i `failed` po piątej próbie.
CREATE OR REPLACE FUNCTION public.record_legal_email_notice_result(
  p_notice_id uuid,
  p_ok boolean,
  p_message_id text DEFAULT NULL,
  p_error text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_notice public.legal_notices;
BEGIN
  SELECT * INTO v_notice
    FROM public.legal_notices n
   WHERE n.id = p_notice_id AND n.channel = 'email' AND n.event = 'queued'
   FOR UPDATE;
  IF NOT FOUND OR v_notice.user_id IS NULL THEN
    RETURN 'missing';
  END IF;

  IF p_ok THEN
    INSERT INTO public.legal_notices (tenant_id, user_id, version_id, channel, event, message_id)
    VALUES (v_notice.tenant_id, v_notice.user_id, v_notice.version_id, 'email', 'sent',
            NULLIF(left(btrim(COALESCE(p_message_id, '')), 200), ''))
    ON CONFLICT (user_id, version_id, channel, event) DO NOTHING;
    UPDATE public.legal_notices SET claimed_until = NULL, last_error = NULL WHERE id = p_notice_id;
    RETURN 'sent';
  END IF;

  IF v_notice.attempts >= 5 THEN
    INSERT INTO public.legal_notices (tenant_id, user_id, version_id, channel, event)
    VALUES (v_notice.tenant_id, v_notice.user_id, v_notice.version_id, 'email', 'failed')
    ON CONFLICT (user_id, version_id, channel, event) DO NOTHING;
    UPDATE public.legal_notices
       SET claimed_until = NULL, last_error = left(COALESCE(p_error, 'unknown'), 500)
     WHERE id = p_notice_id;
    RETURN 'failed';
  END IF;

  UPDATE public.legal_notices
     SET claimed_until = now() + (interval '15 minutes' * power(2, GREATEST(v_notice.attempts - 1, 0))),
         last_error = left(COALESCE(p_error, 'unknown'), 500)
   WHERE id = p_notice_id;
  RETURN 'retry';
END;
$$;

REVOKE ALL ON FUNCTION public.record_legal_email_notice_result(uuid, boolean, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_legal_email_notice_result(uuid, boolean, text, text) TO service_role;

-- Konta Google bez akceptacji, którym okno akceptacji pokazano ponad 30 dni
-- temu (decyzja właściciela 2026-11-24). Termin liczy się od pierwszego
-- WYŚWIETLENIA okna, nie od rejestracji: konto, które nigdy nie zobaczyło
-- okna (np. wdrożenie bazy przed interfejsem), nie może zniknąć. Bez kont
-- z jakąkolwiek historią płatności i bez kont z rolą inną niż `user`.
CREATE OR REPLACE FUNCTION public.legal_unaccepted_google_accounts_due(p_limit integer DEFAULT 20)
RETURNS TABLE (account_id uuid, gate_first_shown_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT u.id, min(n.created_at)
    FROM auth.users u
    JOIN public.legal_notices n
      ON n.user_id = u.id AND n.channel = 'in_app' AND n.event = 'displayed'
    JOIN public.legal_acceptance_rollout r ON r.id = 1
   WHERE u.created_at >= r.started_at
     AND (u.raw_app_meta_data->>'provider' = 'google'
          OR COALESCE(u.raw_app_meta_data->'providers', '[]'::jsonb) ? 'google')
     AND NOT EXISTS (SELECT 1 FROM public.legal_acceptances a WHERE a.user_id = u.id)
     AND NOT EXISTS (
       SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = u.id AND ur.role <> 'user'::app_role
     )
     AND NOT EXISTS (SELECT 1 FROM public.payment_orders o WHERE o.user_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM public.user_purchases up WHERE up.user_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = u.id)
   GROUP BY u.id
  HAVING min(n.created_at) < now() - interval '30 days'
   ORDER BY min(n.created_at)
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
END;
$$;

REVOKE ALL ON FUNCTION public.legal_unaccepted_google_accounts_due(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.legal_unaccepted_google_accounts_due(integer) TO service_role;

-- ----------------------------------------------------------------------------
-- 11) Harmonogram w bazie (gdy pg_cron jest dostępny). Job `legal-terms`
--     w aplikacji robi to samo, więc brak pg_cron niczego nie zatrzymuje.
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.schedule('promote-scheduled-legal-versions', '*/5 * * * *',
      'SELECT public.promote_scheduled_legal_versions()');
    PERFORM cron.schedule('purge-expired-legal-records', '50 3 * * *',
      'SELECT public.purge_expired_legal_records()');
  ELSE
    RAISE NOTICE 'pg_cron unavailable - legal-terms job promotes and purges';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron setup skipped: %', SQLERRM;
END $$;
