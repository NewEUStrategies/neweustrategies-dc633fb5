-- migrations-mirror: supabase/migrations/20261225102300_event_cancelled_notices.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- supabase/migrations/20261225102300_event_cancelled_notices.sql
--
-- ODWOLANIE WYDARZENIA ZAWIADAMIA TAKZE OSOBY ZAPISANE FORMULARZEM.
--
-- `tg_events_status_notify` chodzil wylacznie po `event_rsvps` (dawne „biore udzial"), wiec
-- wydarzenie z zapisami przez formularz odwolywalo sie po cichu: ani dzwonka, ani maila.
--
--   1. Dzwonek dostaje kazde KONTO raz: z RSVP (biore udzial, zainteresowany, lista
--      rezerwowa) i ze zgloszenia (oczekujace, lista rezerwowa, przyjete) - zbior bez powtorzen.
--   2. Osoba BEZ konta dostaje e-mail. Kolejka jest dziennik doreczen `event_message_deliveries`
--      (nowy rodzaj `event_cancelled`): wyzwalacz wpisuje wiersz w chwili odwolania, bo minute
--      pozniej oplacone zgloszenia sa juz zamkniete i nie widac, kto byl zapisany. Wysyla
--      zadanie `runEventTicketLifecycle` przez `_event_cancelled_notices_claim`.
--   3. Bez drugiego maila: gosc grupy zawiadomiony o odwolaniu nie dostaje juz „Twoj bilet
--      stracil waznosc", a adres nalezacy do konta z dzwonkiem nie dostaje maila.
--
-- Trigger biegnie PRZED `events_zz_cancelled_closes_paid` (kolejnosc nazw), wiec widzi
-- zgloszenia jeszcze otwarte.

ALTER TABLE public.event_message_deliveries DROP CONSTRAINT event_message_deliveries_kind_values;
ALTER TABLE public.event_message_deliveries
  ADD CONSTRAINT event_message_deliveries_kind_values CHECK (kind IN (
    'event_reminder', 'session_reminder', 'waitlist_offer', 'waitlist_offer_expired',
    'waitlist_offer_refunded', 'waitlist_joined', 'transfer_offer', 'transfer_completed',
    'transfer_revoked', 'survey_invite', 'certificate_ready', 'event_cancelled'
  ));

CREATE OR REPLACE FUNCTION public.tg_events_status_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_users uuid[];
  v_user uuid;
BEGIN
  IF OLD.status = 'published' AND NEW.status = 'cancelled' THEN
    SELECT COALESCE(array_agg(u.user_id), '{}'::uuid[]) INTO v_users
      FROM (
        SELECT r.user_id
          FROM public.event_rsvps r
         WHERE r.event_id = NEW.id AND r.status IN ('going', 'interested', 'waitlist')
        UNION
        SELECT p.user_id
          FROM public.event_registrations g
          JOIN public.event_people p ON p.id = g.person_id AND p.tenant_id = g.tenant_id
         WHERE g.tenant_id = NEW.tenant_id AND g.event_id = NEW.id
           AND g.status IN ('pending', 'waitlist', 'approved')
           AND p.user_id IS NOT NULL
      ) u;

    FOREACH v_user IN ARRAY v_users LOOP
      PERFORM public.enqueue_notification(
        v_user,
        'content',
        'Odwołano wydarzenie: ' || NEW.title_pl,
        'Event cancelled: ' || NEW.title_en,
        NULL, NULL,
        '/events/' || NEW.slug,
        'CalendarX'
      );
    END LOOP;

    -- Wlasny blok: awaria kolejki maili nie moze cofnac dzwonkow ani zdarzenia domenowego.
    BEGIN
      INSERT INTO public.event_message_deliveries (
        tenant_id, event_id, registration_id, person_id, kind, channel,
        starts_at_snapshot, dedupe_key, status, claimed_at
      )
      SELECT g.tenant_id, g.event_id, g.id, p.id, 'event_cancelled', 'email',
             NEW.starts_at,
             'event_cancelled:' || g.id::text || ':'
               || (extract(epoch FROM COALESCE(NEW.cancelled_at, now()))::bigint)::text,
             -- Wiersz czeka na pierwsze zajecie: `claimed` z przeterminowana dzierzawa.
             'claimed', now() - interval '1 hour'
        FROM public.event_registrations g
        JOIN public.event_people p ON p.id = g.person_id AND p.tenant_id = g.tenant_id
       WHERE g.tenant_id = NEW.tenant_id AND g.event_id = NEW.id
         AND g.status IN ('pending', 'waitlist', 'approved')
         AND g.notify_email IS NOT FALSE
         AND p.user_id IS NULL
         AND p.anonymized_at IS NULL
         AND p.email_norm IS NOT NULL
         AND public._event_effective_end(NEW.starts_at, NEW.ends_at) > now()
         -- Ta sama osoba w dwoch zrodlach: konto dostalo dzwonek, zgloszenie bylo bez konta.
         AND NOT EXISTS (
           SELECT 1 FROM public.profiles pr
            WHERE pr.id = ANY (v_users) AND lower(btrim(pr.email)) = p.email_norm
         )
      ON CONFLICT (tenant_id, dedupe_key) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'events: cancellation e-mails not queued: %', SQLERRM;
    END;

    PERFORM public.emit_domain_event(
      NEW.tenant_id, 'event', NEW.id::text, 'event.cancelled.v1',
      jsonb_build_object('slug', NEW.slug, 'title_pl', NEW.title_pl, 'title_en', NEW.title_en)
    );
  ELSIF OLD.status <> 'published' AND NEW.status = 'published' THEN
    PERFORM public.emit_domain_event(
      NEW.tenant_id, 'event', NEW.id::text, 'event.published.v1',
      jsonb_build_object(
        'slug', NEW.slug, 'title_pl', NEW.title_pl, 'title_en', NEW.title_en,
        'starts_at', NEW.starts_at, 'author_id', NEW.host_user_id
      )
    );
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'events: status notify failed: %', SQLERRM;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.tg_events_status_notify() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tg_events_status_notify() TO service_role;

-- Porcja maili o odwolaniu. Zajmuje wiersze dziennika (SKIP LOCKED, dzierzawa 15 minut - jak
-- `_event_delivery_claim`) i od razu zamyka te, ktorych nie wolno juz wyslac.
CREATE OR REPLACE FUNCTION public._event_cancelled_notices_claim(p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c record;
  v_skip text;
  v_out jsonb := '[]'::jsonb;
BEGIN
  FOR c IN
    SELECT d.id, d.tenant_id, d.event_id, d.registration_id, d.dedupe_key,
           e.status AS event_status, e.slug, e.title_pl, e.title_en, e.starts_at, e.ends_at,
           e.timezone, p.email, p.first_name, p.anonymized_at, r.notify_email
      FROM public.event_message_deliveries d
      JOIN public.events e ON e.id = d.event_id AND e.tenant_id = d.tenant_id
      LEFT JOIN public.event_people p ON p.id = d.person_id AND p.tenant_id = d.tenant_id
      LEFT JOIN public.event_registrations r ON r.id = d.registration_id AND r.tenant_id = d.tenant_id
     WHERE d.kind = 'event_cancelled'
       AND d.channel = 'email'
       AND ((d.status = 'claimed' AND d.claimed_at < now() - interval '15 minutes' AND d.attempts < 10)
            OR (d.status = 'failed' AND d.attempts < 4))
     ORDER BY d.created_at, d.id
     LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 100))
     FOR UPDATE OF d SKIP LOCKED
  LOOP
    v_skip := CASE
      WHEN c.event_status <> 'cancelled' THEN 'event_restored'
      WHEN public._event_effective_end(c.starts_at, c.ends_at) <= now() THEN 'event_over'
      WHEN c.anonymized_at IS NOT NULL OR NULLIF(btrim(COALESCE(c.email, '')), '') IS NULL
        THEN 'no_recipient'
      WHEN c.notify_email IS FALSE THEN 'opted_out'
    END;

    UPDATE public.event_message_deliveries d
       SET status = CASE WHEN v_skip IS NULL THEN 'claimed' ELSE 'skipped' END,
           detail = v_skip,
           claimed_at = now(),
           attempts = d.attempts + 1
     WHERE d.id = c.id;
    CONTINUE WHEN v_skip IS NOT NULL;

    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'delivery_id', c.id,
      'dedupe_key', c.dedupe_key,
      'tenant_id', c.tenant_id,
      'event_id', c.event_id,
      'lang', public._event_registration_lang(c.tenant_id, c.registration_id),
      'email', c.email,
      'first_name', c.first_name,
      'event_slug', c.slug,
      'event_title_pl', c.title_pl,
      'event_title_en', c.title_en,
      'event_starts_at', c.starts_at,
      'event_timezone', public._event_safe_timezone(c.timezone)));
  END LOOP;
  RETURN v_out;
END;
$function$;

REVOKE ALL ON FUNCTION public._event_cancelled_notices_claim(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_cancelled_notices_claim(integer) TO service_role;
COMMENT ON FUNCTION public._event_cancelled_notices_claim(integer) IS
  'Porcja maili o odwolaniu wydarzenia do osob zapisanych formularzem bez konta. Tylko serwer.';

-- Cialo z 20260926183100 bez zmian poza jednym warunkiem cichego zamkniecia (pkt 3 naglowka).
CREATE OR REPLACE FUNCTION public._event_ticket_revoked_notices_claim(p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_claim timestamptz := clock_timestamp();
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 200);
  v_notices jsonb;
BEGIN
  WITH picked AS (
    SELECT reg.id,
           (COALESCE(e.ends_at, e.starts_at + interval '1 day') <= now()
            OR reg.notify_email IS FALSE
            -- Ta osoba dostaje juz mail o odwolaniu calego wydarzenia.
            OR (e.status = 'cancelled' AND EXISTS (
                  SELECT 1 FROM public.event_message_deliveries d
                   WHERE d.tenant_id = reg.tenant_id AND d.event_id = reg.event_id
                     AND d.registration_id = reg.id AND d.kind = 'event_cancelled'))) AS closes_silently
    FROM public.event_registrations reg
    JOIN public.events e ON e.id = reg.event_id AND e.tenant_id = reg.tenant_id
    WHERE reg.ticket_revoked_at IS NOT NULL
      AND (reg.ticket_revoked_notice_claimed_at IS NULL
           OR reg.ticket_revoked_notice_claimed_at < now() - interval '15 minutes')
      AND (reg.status NOT IN ('approved', 'attended', 'no_show')
           OR COALESCE(e.ends_at, e.starts_at + interval '1 day') <= now())
    ORDER BY reg.ticket_revoked_at, reg.id
    LIMIT v_limit
    FOR UPDATE OF reg SKIP LOCKED
  ), marked AS (
    UPDATE public.event_registrations reg SET
      ticket_revoked_at = CASE WHEN p.closes_silently THEN NULL ELSE reg.ticket_revoked_at END,
      ticket_revoked_notice_claimed_at = CASE WHEN p.closes_silently THEN NULL ELSE v_claim END
    FROM picked p
    WHERE reg.id = p.id
    RETURNING reg.id, reg.tenant_id, reg.event_id, reg.person_id, reg.ticket_type_id,
              reg.group_lead_registration_id, reg.ticket_revoked_at, p.closes_silently
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'registration_id', m.id,
           'tenant_id', m.tenant_id,
           'revoked_at', m.ticket_revoked_at,
           'email', p.email,
           'first_name', p.first_name,
           -- ZMIANA (PF-F): revoked-notice-lang - jezyk jak przy wydaniu biletu,
           -- wylacznie przez `_event_registration_lang` (R-1).
           'lang', public._event_registration_lang(m.tenant_id, m.id),
           'lead_first_name', lp.first_name,
           'lead_last_name', lp.last_name,
           'event_slug', e.slug,
           'event_title_pl', e.title_pl,
           'event_title_en', e.title_en,
           'event_starts_at', e.starts_at,
           'event_timezone', e.timezone,
           'ticket_name_pl', tt.name_pl,
           'ticket_name_en', tt.name_en)
         ORDER BY m.ticket_revoked_at, m.id), '[]'::jsonb)
  INTO v_notices
  FROM marked m
  JOIN public.event_people p ON p.id = m.person_id AND p.tenant_id = m.tenant_id
  JOIN public.events e ON e.id = m.event_id AND e.tenant_id = m.tenant_id
  LEFT JOIN public.event_ticket_types tt ON tt.id = m.ticket_type_id AND tt.tenant_id = m.tenant_id
  LEFT JOIN public.event_registrations lr
    ON lr.id = m.group_lead_registration_id AND lr.tenant_id = m.tenant_id
  LEFT JOIN public.event_people lp ON lp.id = lr.person_id AND lp.tenant_id = lr.tenant_id
  WHERE NOT m.closes_silently;

  RETURN jsonb_build_object('claimed_at', v_claim, 'notices', v_notices);
END $function$;

REVOKE ALL ON FUNCTION public._event_ticket_revoked_notices_claim(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_ticket_revoked_notices_claim(integer) TO service_role;
