-- migrations-mirror: supabase/migrations/20261224102000_event_package_orders_cancellation_refunds.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- supabase/migrations/20261224102000_event_package_orders_cancellation_refunds.sql
--
-- OPLACONE PAKIETY GRUPOWE PRZY USUWANIU I ODWOLANIU WYDARZENIA.
--
-- Pakiet miejsc (`event_package_orders`) oplaca firma przelewem: pieniadze sa na zamowieniu
-- pakietu, a zgloszenia delegatow maja `payment_status = 'not_required'`. Straznik usuwania
-- i zamkniecie odwolanego wydarzenia (20261012181000) patrzyly tylko na `event_registrations`:
--   * usuniecie wydarzenia kasowalo oplacony pakiet kaskada klucza obcego, bez sladu,
--   * odwolanie nie zostawialo ani zlecenia zwrotu, ani powiadomienia organizatora.
--
-- PO TEJ MIGRACJI:
--   1. Oplacony pakiet blokuje usuniecie wydarzenia (`event_has_payments`).
--   2. Odwolanie zaklada dla kazdego oplaconego pakietu JEDNO zlecenie `needs_review` w tym samym
--      dzienniku zwrotow, z kwota zamowienia, i dolicza je do zbiorczego dzwonka. Zlecenie ma
--      `package_order_id` zamiast `registration_id`; pakiet nie ma zamowienia u operatora, wiec
--      zwrot robi czlowiek („oznacz jako zwrocone" albo „nie zwracaj").
--   3. BEZ PODWOJNEGO ZWROTU: zgloszenie przypisane do miejsca takiego pakietu, bez wlasnej wplaty
--      (ani zamowienia, ani zaksiegowanej kwoty), nie dostaje drugiego zlecenia - jego pieniadze
--      sa w zleceniu pakietu. Zgloszenie z WLASNA wplata zwracane jest osobno, jak dotad.
--      Dziennik podaje, ile miejsc pakietu ma juz osobny zwrot albo osobne zlecenie.
--   4. Pakiet oznaczony jako oplacony PO odwolaniu tez dostaje zlecenie; oznaczony jako zwrocony
--      konczy je; przywrocenie wydarzenia wycofuje zlecenia, bo pakiet dalej obowiazuje.
--
-- Danych nie zmienia. Zgodna ze starym panelem: wiersz pakietu ma `person_name`, `registration_id`
-- i `payment_order_id` jako null, co parser dziennika przyjmuje, a przyciski dzialaja.

-- 1. Zlecenie zwrotu moze dotyczyc pakietu --------------------------------------------------

ALTER TABLE public.event_registration_refund_jobs
  ADD COLUMN IF NOT EXISTS package_order_id uuid;
ALTER TABLE public.event_registration_refund_jobs
  ALTER COLUMN registration_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.event_registration_refund_jobs'::regclass
                    AND conname = 'event_refund_jobs_package_order_fkey') THEN
    ALTER TABLE public.event_registration_refund_jobs
      ADD CONSTRAINT event_refund_jobs_package_order_fkey
      FOREIGN KEY (tenant_id, event_id, package_order_id)
      REFERENCES public.event_package_orders (tenant_id, event_id, id);
  END IF;
  -- Zlecenie ma dokladnie jeden przedmiot: zgloszenie albo pakiet (pakiet zawsze bez zamowienia
  -- operatora - inaczej kolejka zwrotow wzielaby go do Stripe).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.event_registration_refund_jobs'::regclass
                    AND conname = 'event_refund_jobs_one_subject') THEN
    ALTER TABLE public.event_registration_refund_jobs
      ADD CONSTRAINT event_refund_jobs_one_subject
      CHECK ((registration_id IS NOT NULL AND package_order_id IS NULL)
          OR (registration_id IS NULL AND package_order_id IS NOT NULL AND payment_order_id IS NULL));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS event_refund_jobs_package_order_uniq
  ON public.event_registration_refund_jobs (package_order_id)
  WHERE package_order_id IS NOT NULL;

COMMENT ON COLUMN public.event_registration_refund_jobs.package_order_id IS
  'Oplacony pakiet grupowy, ktorego dotyczy zlecenie (zamiast registration_id). Zawsze do recznego rozliczenia: pakiet placi sie przelewem, poza operatorem platnosci.';

-- 2. Czy zwrot tego zgloszenia miesci sie w zleceniu pakietu --------------------------------

CREATE OR REPLACE FUNCTION public._event_refund_held_by_package(_tenant uuid, _registration_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.event_registrations r
      JOIN public.event_package_seats s
        ON s.registration_id = r.id AND s.tenant_id = r.tenant_id AND s.revoked_at IS NULL
      JOIN public.event_registration_refund_jobs j
        ON j.package_order_id = s.package_order_id AND j.tenant_id = s.tenant_id
       AND j.state IN ('needs_review', 'completed')
     WHERE r.id = _registration_id
       AND r.tenant_id = _tenant
       -- Wlasna wplata (karta albo zaksiegowany przelew) to osobne pieniadze i osobny zwrot.
       AND r.payment_order_id IS NULL
       AND r.paid_amount_cents IS NULL);
$function$;
REVOKE ALL ON FUNCTION public._event_refund_held_by_package(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_refund_held_by_package(uuid, uuid) TO service_role;
COMMENT ON FUNCTION public._event_refund_held_by_package(uuid, uuid) IS
  'Prawda, gdy zgloszenie siedzi na miejscu pakietu, ktory ma juz zlecenie zwrotu calosci, i nie ma wlasnej wplaty - osobne zlecenie zwrociloby te same pieniadze drugi raz.';

-- 3. Zlecenie zwrotu pakietu odwolanego wydarzenia ------------------------------------------

CREATE OR REPLACE FUNCTION public._event_package_refund_job_open(_tenant uuid, _package_order_id uuid, _actor uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_job_id uuid;
  v_event_id uuid;
BEGIN
  INSERT INTO public.event_registration_refund_jobs AS j (
    tenant_id, event_id, package_order_id, registration_id, payment_order_id,
    state, origin, review_reason, amount_cents, currency, requested_by)
  SELECT o.tenant_id, o.event_id, o.id, NULL, NULL,
         'needs_review', 'organizer_cancelled',
         -- Po koncu wydarzenia pieniadze nie sa oczywiscie nalezne - ten sam powod co zgloszenia.
         CASE WHEN now() >= public._event_effective_end(e.starts_at, e.ends_at)
              THEN 'closed_without_refund_decision' ELSE 'manual_payment' END,
         o.amount_cents, o.currency, _actor
    FROM public.event_package_orders o
    JOIN public.events e ON e.id = o.event_id AND e.tenant_id = o.tenant_id
   WHERE o.id = _package_order_id AND o.tenant_id = _tenant
     AND o.status = 'paid' AND o.amount_cents > 0
     AND e.status = 'cancelled'
  ON CONFLICT (package_order_id) WHERE package_order_id IS NOT NULL DO UPDATE SET
    state = EXCLUDED.state,
    origin = EXCLUDED.origin,
    review_reason = EXCLUDED.review_reason,
    amount_cents = EXCLUDED.amount_cents,
    currency = EXCLUDED.currency,
    requested_by = EXCLUDED.requested_by,
    review_note = NULL,
    decided_by = NULL,
    decided_at = NULL,
    updated_at = now()
  -- Wraca tylko zlecenie WYCOFANE (przywrocone wydarzenie, cofnieta wplata). Decyzja organizatora
  -- „nie zwracaj" zostaje: ta funkcja biegnie tez przy kazdej spoznionej wplacie za bilet.
  WHERE j.state = 'cancelled' AND j.review_reason IS DISTINCT FROM 'organizer_waived'
  RETURNING j.id, j.event_id INTO v_job_id, v_event_id;

  IF v_job_id IS NOT NULL THEN
    PERFORM public.emit_domain_event(
      _tenant, 'event_package_order', _package_order_id::text,
      'event.registration.refund_requested.v1',
      jsonb_build_object('event_id', v_event_id, 'job_id', v_job_id,
                         'state', 'needs_review', 'origin', 'organizer_cancelled'),
      _actor);
  END IF;
  RETURN v_job_id;
END $function$;
REVOKE ALL ON FUNCTION public._event_package_refund_job_open(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_package_refund_job_open(uuid, uuid, uuid) TO service_role;
COMMENT ON FUNCTION public._event_package_refund_job_open(uuid, uuid, uuid) IS
  'Zlecenie zwrotu calego oplaconego pakietu na odwolanym wydarzeniu (needs_review). NULL, gdy nie ma czego zakladac albo zlecenie juz jest.';

-- 4. Usuniecie wydarzenia -------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._tg_events_delete_keeps_payments()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Kaskada z usuniecia najemcy (wyzwalacz klucza obcego tenants -> events,
  -- glebokosc > 1) to operacja platformy, nie organizatora - przechodzi.
  IF pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;

  IF EXISTS (
       SELECT 1 FROM public.event_registrations r
        WHERE r.tenant_id = OLD.tenant_id
          AND r.event_id = OLD.id
          AND r.payment_status IN ('paid', 'partially_refunded'))
     -- Oplacony pakiet grupowy: klucz obcy ma ON DELETE CASCADE, wiec bez tego warunku znikal
     -- razem z wydarzeniem.
     OR EXISTS (
       SELECT 1 FROM public.event_package_orders o
        WHERE o.tenant_id = OLD.tenant_id
          AND o.event_id = OLD.id
          AND o.status = 'paid')
     OR EXISTS (
       SELECT 1 FROM public.event_registration_refund_jobs j
        WHERE j.tenant_id = OLD.tenant_id
          AND j.event_id = OLD.id) THEN
    RAISE EXCEPTION 'event_has_payments: this event has paid registrations, paid packages or refund history - cancel the event instead of deleting it';
  END IF;
  RETURN OLD;
END $function$;

-- 5. Odwolanie wydarzenia: pakiety przed zgloszeniami, jeden dzwonek -------------------------

CREATE OR REPLACE FUNCTION public._event_cancelled_event_close_paid(_tenant uuid, _event_id uuid, _actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_status text;
  v_starts timestamptz;
  v_ends timestamptz;
  v_title_pl text;
  v_title_en text;
  v_ended boolean;
  v_reg_id uuid;
  v_assess jsonb;
  v_refund jsonb;
  v_closed integer := 0;
  v_queued integer := 0;
  v_review integer := 0;
  v_package_id uuid;
  v_packages integer := 0;
BEGIN
  IF _tenant IS NULL OR _event_id IS NULL THEN
    RETURN jsonb_build_object('closed', 0, 'refunds_queued', 0, 'refunds_review', 0, 'packages_review', 0);
  END IF;

  -- Blokady w kolejnosci calego modulu: wydarzenie -> bilety -> zgloszenie.
  -- Wolajacy (trigger odwolania, wynik platnosci) zwykle juz trzyma wiersz
  -- wydarzenia - ponowna blokada w tej samej transakcji nic nie kosztuje.
  SELECT e.status, e.starts_at, e.ends_at, e.title_pl,
         COALESCE(NULLIF(btrim(e.title_en), ''), e.title_pl)
    INTO v_status, v_starts, v_ends, v_title_pl, v_title_en
    FROM public.events e
   WHERE e.id = _event_id AND e.tenant_id = _tenant
   FOR UPDATE;
  IF v_status IS DISTINCT FROM 'cancelled' THEN
    RETURN jsonb_build_object('closed', 0, 'refunds_queued', 0, 'refunds_review', 0, 'packages_review', 0);
  END IF;
  v_ended := now() >= public._event_effective_end(v_starts, v_ends);

  -- PAKIETY PRZED ZGLOSZENIAMI: zlecenie calego pakietu musi istniec, zanim zamkna sie zgloszenia
  -- na jego miejscach - po nim poznajemy, ze ich pieniadze sa juz ujete. I przed biletami:
  -- zmiana statusu zamowienia pakietu blokuje zamowienie, a dopiero potem przelicza bilet.
  FOR v_package_id IN
    SELECT o.id FROM public.event_package_orders o
     WHERE o.tenant_id = _tenant AND o.event_id = _event_id
     ORDER BY o.id
     FOR UPDATE
  LOOP
    IF public._event_package_refund_job_open(_tenant, v_package_id, _actor) IS NOT NULL THEN
      v_packages := v_packages + 1;
    END IF;
  END LOOP;

  -- Bilety w porzadku identyfikatorow: trzymamy wydarzenie, wiec zaden
  -- zapisujacy miejsca zgodny z kolejnoscia modulu nie trzyma teraz biletu.
  PERFORM 1 FROM public.event_ticket_types t
   WHERE t.tenant_id = _tenant AND t.event_id = _event_id
   ORDER BY t.id
   FOR UPDATE;

  -- Prowadzacy przed goscmi: zamkniecie prowadzacego zamyka kaskada jego
  -- gosci, a ocena wie, ze zamkna sie razem z nim (zlecenie calego zamowienia
  -- na prowadzacego). Petla czyta migawke z chwili otwarcia, wiec kazdy wiersz
  -- jest sprawdzany ponownie pod blokada (gosc mogl juz zamknac sie kaskada).
  FOR v_reg_id IN
    SELECT r.id
      FROM public.event_registrations r
     WHERE r.tenant_id = _tenant
       AND r.event_id = _event_id
       AND r.status IN ('draft', 'pending', 'waitlist', 'approved')
       AND r.payment_status IN ('paid', 'partially_refunded')
     ORDER BY (r.group_lead_registration_id IS NOT NULL), r.created_at, r.id
  LOOP
    PERFORM 1 FROM public.event_registrations r
     WHERE r.id = v_reg_id AND r.tenant_id = _tenant
       AND r.status IN ('draft', 'pending', 'waitlist', 'approved')
       AND r.payment_status IN ('paid', 'partially_refunded')
     FOR UPDATE;
    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    -- Skutek PRZED zmiana statusu: goscie kaskady sa jeszcze aktywni.
    v_assess := public._event_registration_refund_assess(_tenant, v_reg_id, 'organizer_cancelled', now());
    -- Odwolanie po koncu wydarzenia: pieniadze nie wracaja same - decyduje
    -- organizator (zlecenie w przegladzie z powodem „bez decyzji o zwrocie").
    IF v_ended AND v_assess->>'job_state' = 'pending' THEN
      v_assess := v_assess || jsonb_build_object(
        'job_state', 'needs_review',
        'review_reason', 'closed_without_refund_decision');
    END IF;
    -- Miejsce z pakietu bez wlasnej wplaty: zwrot jest w zleceniu pakietu (3. w naglowku).
    IF v_assess->>'job_state' = 'needs_review'
       AND public._event_refund_held_by_package(_tenant, v_reg_id) THEN
      v_assess := v_assess || jsonb_build_object(
        'effect', 'none', 'job_state', NULL, 'review_reason', NULL);
    END IF;

    UPDATE public.event_registrations r
       SET status = 'cancelled',
           cancelled_at = now(),
           waitlist_position = NULL,
           decided_by = _actor,
           decided_at = now(),
           decision_source = CASE WHEN _actor IS NULL THEN 'system' ELSE 'organizer' END,
           qr_token_hash = NULL,
           qr_issued_at = NULL
     WHERE r.id = v_reg_id AND r.tenant_id = _tenant;

    PERFORM public.emit_domain_event(
      _tenant,
      'event_registration',
      v_reg_id::text,
      'event.registration.cancelled.v1',
      jsonb_build_object('event_id', _event_id, 'by', 'event_cancelled',
                         'refund_effect', v_assess->>'effect'),
      _actor
    );

    -- `organizer_cancelled` nie dzwoni po jednym zgloszeniu - zbiorczy
    -- dzwonek nizej.
    v_refund := public._event_registration_cancel_refund(
      _tenant, v_reg_id, 'organizer_cancelled', _actor, v_assess);

    v_closed := v_closed + 1;
    IF v_refund->>'job_state' = 'pending' THEN
      v_queued := v_queued + 1;
    ELSIF v_refund->>'job_state' = 'needs_review' THEN
      v_review := v_review + 1;
    END IF;
  END LOOP;

  -- Jeden dzwonek na odwolanie, nie po jednym na zgloszenie. Cudzyslow
  -- tytulu doklejany `||`, nie w szablonie formatu (lekser bramki
  -- check_whitelist_writers - patrz 20261012170000:C3).
  IF v_closed > 0 OR v_packages > 0 THEN
    PERFORM public._event_refund_alert_organizers(
      _tenant, _event_id,
      CASE WHEN v_packages > 0 THEN 'Odwołane wydarzenie: zwroty za zgłoszenia i pakiety'
           ELSE 'Odwołane wydarzenie: opłacone zgłoszenia zamknięte' END,
      CASE WHEN v_packages > 0 THEN 'Event cancelled: refunds for registrations and packages'
           ELSE 'Event cancelled: paid registrations closed' END,
      format('%s: zamknięto opłaconych zgłoszeń: %s. Zwroty zlecone automatycznie: %s, czekające na decyzję w dzienniku zwrotów: %s.',
             '„' || v_title_pl || '”', v_closed, v_queued, v_review)
        || CASE WHEN v_packages > 0
                THEN format(' Opłacone pakiety grupowe do ręcznego zwrotu: %s.', v_packages) ELSE '' END,
      format('"%s": paid registrations closed: %s. Refunds queued automatically: %s, waiting for a decision in the refund journal: %s.',
             v_title_en, v_closed, v_queued, v_review)
        || CASE WHEN v_packages > 0
                THEN format(' Paid group packages to refund manually: %s.', v_packages) ELSE '' END);
  END IF;

  RETURN jsonb_build_object('closed', v_closed, 'refunds_queued', v_queued, 'refunds_review', v_review,
                            'packages_review', v_packages);
END $function$;

-- 6. Siatka bezpieczenstwa zamykanych zgloszen: bez drugiego zlecenia na pieniadze pakietu ---

CREATE OR REPLACE FUNCTION public._event_rejection_refund_queue()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_payer uuid := COALESCE(NEW.group_lead_registration_id, NEW.id);
  v_shared boolean;
  v_job uuid;
BEGIN
  -- (1) Odrzucenie przez organizatora: zwrot automatyczny.
  IF NEW.status = 'rejected' AND NEW.payment_status IN ('paid', 'partially_refunded')
     AND NEW.payment_order_id IS NOT NULL
     AND (OLD.status <> 'rejected' OR OLD.payment_status NOT IN ('paid', 'partially_refunded')) THEN
    -- R45: odrzucony gosc, ktorego prowadzacy (albo inny gosc) nadal ma
    -- miejsce, nie zleca zwrotu CALEGO zamowienia - zlecenie na odrzuconym
    -- zgloszeniu idzie do przegladu. Bez wspolnej wplaty zlecenie calego
    -- zamowienia nalezy do PLATNIKA.
    v_shared := EXISTS (
      SELECT 1 FROM public.event_registrations x
       WHERE x.tenant_id = NEW.tenant_id
         AND x.payment_order_id = NEW.payment_order_id
         AND x.id <> NEW.id
         AND x.status NOT IN ('cancelled', 'rejected'));
    -- ZMIANA (scalenie z main): wiersz wchodzi jako `pending` z CZYSTYM
    -- budzetem (INV-19c: ponowne zlecenie po przywroceniu nie dziedziczy
    -- `attempts = 10`, starego alarmu ani identyfikatora zwrotu), a wspolna
    -- wplata przechodzi do przegladu helperem eskalacji ponizej - w tej samej
    -- transakcji, wiec worker nigdy nie widzi `pending`. Zlecenie
    -- `refund_unconfirmed` (zwrot moze jeszcze dojsc) zostaje nietkniete.
    INSERT INTO public.event_registration_refund_jobs(
      tenant_id, event_id, payment_order_id, registration_id, state, origin, review_reason)
    SELECT NEW.tenant_id, NEW.event_id, o.id,
           CASE WHEN v_shared THEN NEW.id ELSE v_payer END,
           'pending', 'organizer_rejected', NULL
      FROM public.payment_orders o
     WHERE o.id = NEW.payment_order_id AND o.tenant_id = NEW.tenant_id
       AND o.metadata->>'event_id' = NEW.event_id::text
       AND o.metadata->>'registration_id' = v_payer::text
    ON CONFLICT (payment_order_id) DO UPDATE SET
      registration_id = EXCLUDED.registration_id,
      state = 'pending',
      origin = EXCLUDED.origin,
      review_reason = NULL,
      attempts = 0,
      escalated_at = NULL,
      provider_refund_id = NULL,
      claim_token = NULL,
      last_error = NULL,
      next_attempt_at = now(),
      updated_at = now()
    WHERE event_registration_refund_jobs.state IN ('needs_review', 'cancelled')
      AND event_registration_refund_jobs.review_reason IS DISTINCT FROM 'refund_unconfirmed'
    RETURNING id INTO v_job;
    IF v_job IS NOT NULL AND v_shared THEN
      PERFORM public._event_refund_job_escalate(v_job, 'active_registrations_share_payment');
    END IF;
  END IF;

  -- (2) Siatka bezpieczenstwa (REG-03): KAZDE inne przejscie oplaconego
  -- zgloszenia w zamkniete zostawia co najmniej `needs_review`.
  IF NEW.status IN ('cancelled', 'rejected')
     AND NEW.payment_status IN ('paid', 'partially_refunded')
     AND (OLD.status NOT IN ('cancelled', 'rejected')
          OR OLD.payment_status NOT IN ('paid', 'partially_refunded')) THEN
    IF NEW.payment_order_id IS NOT NULL THEN
      v_shared := EXISTS (
        SELECT 1 FROM public.event_registrations x
         WHERE x.tenant_id = NEW.tenant_id
           AND x.payment_order_id = NEW.payment_order_id
           AND x.id <> NEW.id
           AND x.status NOT IN ('cancelled', 'rejected'));
      INSERT INTO public.event_registration_refund_jobs(
        tenant_id, event_id, payment_order_id, registration_id, state, origin, review_reason)
      SELECT NEW.tenant_id, NEW.event_id, o.id,
             CASE WHEN NOT v_shared AND o.metadata->>'registration_id' = v_payer::text
                  THEN v_payer ELSE NEW.id END,
             'needs_review',
             CASE WHEN NEW.status = 'rejected' THEN 'organizer_rejected' ELSE 'system' END,
             'closed_without_refund_decision'
        FROM public.payment_orders o
       WHERE o.id = NEW.payment_order_id AND o.tenant_id = NEW.tenant_id
         AND o.status::text = 'paid'
         AND COALESCE(o.amount_cents, 0) - COALESCE(o.refunded_amount_cents, 0) > 0
      ON CONFLICT (payment_order_id) DO NOTHING;
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.plan_ticket_claims c
       WHERE c.registration_id = NEW.id
          OR (NEW.group_lead_registration_id IS NOT NULL
              AND c.registration_id = NEW.group_lead_registration_id)
    )
    -- Miejsce pakietu, ktory ma juz zlecenie zwrotu calosci (odwolane wydarzenie).
    AND NOT public._event_refund_held_by_package(NEW.tenant_id, NEW.id) THEN
      INSERT INTO public.event_registration_refund_jobs(
        tenant_id, event_id, payment_order_id, registration_id, state, origin, review_reason)
      VALUES (NEW.tenant_id, NEW.event_id, NULL, NEW.id, 'needs_review',
              CASE WHEN NEW.status = 'rejected' THEN 'organizer_rejected' ELSE 'system' END,
              'manual_payment')
      ON CONFLICT (registration_id) WHERE payment_order_id IS NULL DO NOTHING;
    END IF;
  END IF;

  -- (3) R45: zakonczenie zlecenia z zamowieniem tylko wtedy, gdy zamowienie
  -- naprawde jest zwrocone, albo gdy zwrot oznaczono na zgloszeniu zlecenia.
  IF NEW.payment_status = 'refunded' AND NEW.payment_order_id IS NOT NULL THEN
    UPDATE public.event_registration_refund_jobs j
       SET state = 'completed', claim_token = NULL, updated_at = now()
     WHERE j.payment_order_id = NEW.payment_order_id AND j.tenant_id = NEW.tenant_id
       AND (j.registration_id = NEW.id
            OR EXISTS (
              SELECT 1 FROM public.payment_orders o
               WHERE o.id = NEW.payment_order_id AND o.tenant_id = NEW.tenant_id
                 AND (o.status::text = 'refunded'
                      OR (COALESCE(o.amount_cents, 0) > 0
                          AND COALESCE(o.refunded_amount_cents, 0) >= o.amount_cents))));
  END IF;
  -- (4) REG-03: zlecenie bez zamowienia konczy reczne oznaczenie zwrotu.
  IF NEW.payment_status = 'refunded' AND OLD.payment_status IS DISTINCT FROM 'refunded' THEN
    UPDATE public.event_registration_refund_jobs SET state = 'completed', claim_token = NULL, updated_at = now()
    WHERE payment_order_id IS NULL AND registration_id = NEW.id AND tenant_id = NEW.tenant_id
      AND state <> 'completed';
  END IF;
  RETURN NULL;
END $function$;

-- 7. Zlecenie idzie za statusem pakietu i wydarzenia ----------------------------------------

CREATE OR REPLACE FUNCTION public._tg_event_package_order_refund_job()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_title_pl text;
  v_title_en text;
BEGIN
  IF NEW.status = 'refunded' THEN
    UPDATE public.event_registration_refund_jobs j
       SET state = 'completed', updated_at = now()
     WHERE j.package_order_id = NEW.id AND j.tenant_id = NEW.tenant_id
       AND j.state <> 'completed';
  ELSIF NEW.status = 'pending' THEN
    -- „Oplacone" bylo pomylka: nie ma czego zwracac.
    UPDATE public.event_registration_refund_jobs j
       SET state = 'cancelled', updated_at = now()
     WHERE j.package_order_id = NEW.id AND j.tenant_id = NEW.tenant_id
       AND j.state = 'needs_review';
  ELSIF NEW.status = 'paid'
        AND public._event_package_refund_job_open(NEW.tenant_id, NEW.id, auth.uid()) IS NOT NULL THEN
    SELECT e.title_pl, COALESCE(NULLIF(btrim(e.title_en), ''), e.title_pl)
      INTO v_title_pl, v_title_en
      FROM public.events e
     WHERE e.id = NEW.event_id AND e.tenant_id = NEW.tenant_id;
    PERFORM public._event_refund_alert_organizers(
      NEW.tenant_id, NEW.event_id,
      'Pakiet opłacony po odwołaniu wydarzenia',
      'Package paid after the event was cancelled',
      format('%s: wpłata za pakiet grupowy dotarła po odwołaniu. Zdecyduj o zwrocie w dzienniku zwrotów.', '„' || v_title_pl || '”'),
      format('"%s": a group package was paid after the cancellation. Decide on the refund in the refund journal.', v_title_en));
  END IF;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION public._tg_event_package_order_refund_job() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._tg_event_package_order_refund_job() TO service_role;

DROP TRIGGER IF EXISTS event_package_orders_zz_refund_job ON public.event_package_orders;
CREATE TRIGGER event_package_orders_zz_refund_job
  AFTER UPDATE OF status ON public.event_package_orders
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public._tg_event_package_order_refund_job();

CREATE OR REPLACE FUNCTION public._tg_event_restored_withdraws_package_refunds()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Zgloszenia zamyka odwolanie, wiec ich zlecenia wycofuje ponowne przyjecie. Pakiet zostaje
  -- oplacony i wraca razem z wydarzeniem - zwrot oddalby pieniadze za miejsca, ktore dalej dzialaja.
  -- `review_reason` NULL takze przy rezygnacji ze zwrotu: kolejne odwolanie pyta od nowa.
  UPDATE public.event_registration_refund_jobs j
     SET state = 'cancelled', review_reason = NULL, updated_at = now()
   WHERE j.tenant_id = NEW.tenant_id AND j.event_id = NEW.id
     AND j.package_order_id IS NOT NULL
     AND j.state IN ('needs_review', 'cancelled');
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION public._tg_event_restored_withdraws_package_refunds() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._tg_event_restored_withdraws_package_refunds() TO service_role;

DROP TRIGGER IF EXISTS events_zz_restored_withdraws_package_refunds ON public.events;
CREATE TRIGGER events_zz_restored_withdraws_package_refunds
  AFTER UPDATE OF status ON public.events
  FOR EACH ROW WHEN (OLD.status = 'cancelled' AND NEW.status IS DISTINCT FROM 'cancelled')
  EXECUTE FUNCTION public._tg_event_restored_withdraws_package_refunds();

-- Kolejnosc blokad modulu (wydarzenie -> zamowienie pakietu): zlecenie zwrotu zakladane przez
-- wyzwalacz wyzej siega po wiersz wydarzenia, wiec zmiana statusu bierze go pierwsza.
CREATE OR REPLACE FUNCTION public.admin_event_package_order_set_status(p_payload jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.assert_event_admin_tenant();
BEGIN
  PERFORM 1 FROM public.events e
   WHERE e.tenant_id = v_tenant
     AND e.id = (SELECT o.event_id FROM public.event_package_orders o
                  WHERE o.id = NULLIF(p_payload->>'id', '')::uuid AND o.tenant_id = v_tenant)
   FOR UPDATE;
  RETURN public._event_package_order_set_status_core(v_tenant, p_payload, false);
END;
$function$;

-- 8. Dziennik zwrotow: wiersze pakietow -----------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_event_refund_jobs(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_tenant uuid := public.assert_event_admin_tenant(); v_jobs jsonb;
BEGIN
  -- Czekajace na decyzje sa PIERWSZE: dziennik oddaje sto wierszy, a odwolanie duzego wydarzenia
  -- zaklada ich wiecej - te bez decyzji nie moga wypasc poza liste.
  SELECT COALESCE(jsonb_agg(to_jsonb(j) ORDER BY (j.state = 'needs_review') DESC, j.created_at DESC, j.id DESC), '[]'::jsonb)
  INTO v_jobs FROM (
    SELECT j.id, j.registration_id, j.payment_order_id, j.state, j.attempts, j.created_at,
      j.next_attempt_at, j.last_error, j.origin, j.review_reason, j.escalated_at,
      j.amount_cents, j.currency, j.refund_deadline_at, j.review_note, j.decided_at,
      j.package_order_id,
      CASE WHEN j.package_order_id IS NOT NULL
           THEN COALESCE(NULLIF(btrim(o.buyer_name), ''), o.buyer_email)
           ELSE concat_ws(' ', p.first_name, p.last_name) END AS person_name,
      k.name_pl AS package_name_pl, k.name_en AS package_name_en,
      o.seats_total AS package_seats_total,
      -- Miejsca pakietu rozliczane juz osobno (reczne zlecenie albo zwrot zgloszenia bez zamowienia
      -- operatora) - organizator odejmuje je od kwoty pakietu.
      CASE WHEN j.package_order_id IS NOT NULL THEN (
        SELECT count(DISTINCT sr.id)::integer
          FROM public.event_package_seats s
          JOIN public.event_registrations sr ON sr.id = s.registration_id AND sr.tenant_id = s.tenant_id
         WHERE s.package_order_id = j.package_order_id AND s.tenant_id = j.tenant_id
           AND sr.payment_order_id IS NULL AND sr.paid_amount_cents IS NULL
           AND (sr.payment_status = 'refunded'
                OR EXISTS (SELECT 1 FROM public.event_registration_refund_jobs sj
                            WHERE sj.registration_id = sr.id AND sj.tenant_id = sr.tenant_id
                              AND sj.state IN ('needs_review', 'completed')))) END AS package_seats_settled
    FROM public.event_registration_refund_jobs j
    LEFT JOIN public.event_registrations r ON r.id = j.registration_id AND r.tenant_id = j.tenant_id
    LEFT JOIN public.event_people p ON p.id = r.person_id AND p.tenant_id = r.tenant_id
    LEFT JOIN public.event_package_orders o ON o.id = j.package_order_id AND o.tenant_id = j.tenant_id
    LEFT JOIN public.event_ticket_packages k ON k.id = o.package_id AND k.tenant_id = o.tenant_id
    WHERE j.tenant_id = v_tenant AND j.event_id = p_event_id
    ORDER BY (j.state = 'needs_review') DESC, j.created_at DESC, j.id DESC LIMIT 100
  ) j;
  RETURN v_jobs;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_event_refund_job_decide(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.assert_event_admin_tenant();
  v_uid uuid := auth.uid();
  v_job_id uuid;
  v_action text := lower(btrim(COALESCE(p_payload->>'action', '')));
  v_note text := NULLIF(btrim(COALESCE(p_payload->>'note', '')), '');
  v_job public.event_registration_refund_jobs;
  v_order_status text;
  v_order_provider text;
  v_state text;
  v_package_order_id uuid;
BEGIN
  v_job_id := CASE
    WHEN COALESCE(p_payload->>'job_id', '') ~ '^[0-9a-fA-F-]{36}$' THEN (p_payload->>'job_id')::uuid
  END;
  IF v_job_id IS NULL THEN
    RAISE EXCEPTION 'invalid_request: job_id is required';
  END IF;
  IF v_action NOT IN ('refund', 'mark_refunded', 'dismiss') THEN
    RAISE EXCEPTION 'invalid_action: unknown refund decision %', v_action;
  END IF;
  IF char_length(v_note) > 2000 THEN
    RAISE EXCEPTION 'note_too_long: at most 2000 characters';
  END IF;

  -- Zlecenie pakietu: blokady w kolejnosci zmiany statusu zamowienia (wydarzenie -> kod ->
  -- zamowienie), a dopiero potem zlecenie - tak samo bierze je panel pakietow.
  SELECT j.package_order_id INTO v_package_order_id
    FROM public.event_registration_refund_jobs j
   WHERE j.id = v_job_id AND j.tenant_id = v_tenant;
  IF v_package_order_id IS NOT NULL THEN
    PERFORM 1 FROM public.events e
     WHERE e.tenant_id = v_tenant
       AND e.id = (SELECT o.event_id FROM public.event_package_orders o
                    WHERE o.id = v_package_order_id AND o.tenant_id = v_tenant)
     FOR UPDATE;
    PERFORM 1 FROM public.b2b_coupons c
     WHERE c.tenant_id = v_tenant
       AND c.id = (SELECT o.coupon_id FROM public.event_package_orders o
                    WHERE o.id = v_package_order_id AND o.tenant_id = v_tenant)
     FOR UPDATE;
    PERFORM 1 FROM public.event_package_orders o
     WHERE o.id = v_package_order_id AND o.tenant_id = v_tenant
     FOR UPDATE;
  END IF;

  SELECT j.* INTO v_job
    FROM public.event_registration_refund_jobs j
   WHERE j.id = v_job_id AND j.tenant_id = v_tenant
   FOR UPDATE;
  IF v_job.id IS NULL THEN
    RAISE EXCEPTION 'not_found: refund job does not exist in this tenant';
  END IF;
  IF v_job.state NOT IN ('needs_review', 'failed') THEN
    RAISE EXCEPTION 'invalid_transition: refund job % cannot be %', v_job.state, v_action;
  END IF;
  -- ZMIANA (scalenie z main, INV-19c): zwrot przyjety przez operatora bez
  -- potwierdzenia nie ma decyzji - `refund` zlecilby drugi zwrot tej samej
  -- wplaty, `dismiss` zamykalby zwrot, ktory moze jeszcze dojsc, a
  -- `mark_refunded` dotyczy tylko wplat poza operatorem. Rozstrzyga webhook
  -- (`charge.refunded` albo `refund.failed`); panel nie pokazuje tu przyciskow.
  IF v_job.state = 'needs_review' AND v_job.review_reason = 'refund_unconfirmed' THEN
    RAISE EXCEPTION 'invalid_transition: refund awaits provider confirmation';
  END IF;

  IF v_job.payment_order_id IS NOT NULL THEN
    SELECT o.status::text, o.provider INTO v_order_status, v_order_provider
      FROM public.payment_orders o
     WHERE o.id = v_job.payment_order_id AND o.tenant_id = v_tenant;
  END IF;

  IF v_action = 'refund' THEN
    IF v_job.payment_order_id IS NULL OR v_order_provider IS DISTINCT FROM 'stripe' THEN
      RAISE EXCEPTION 'refund_manual_payment: this payment was taken outside the payment provider';
    END IF;
    IF v_order_status IS DISTINCT FROM 'paid' THEN
      RAISE EXCEPTION 'invalid_transition: payment % cannot be refunded', COALESCE(v_order_status, 'missing');
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.event_registrations r
       WHERE r.tenant_id = v_tenant
         AND r.payment_order_id = v_job.payment_order_id
         AND r.status NOT IN ('cancelled', 'rejected')
    ) THEN
      RAISE EXCEPTION 'refund_shared_payment: other active registrations share this payment';
    END IF;
    -- ZMIANA (scalenie z main, INV-19c): czysty budzet - bez alarmu
    -- i identyfikatora zwrotu poprzedniego epizodu.
    UPDATE public.event_registration_refund_jobs j SET
      state = 'pending', review_reason = NULL, attempts = 0, claim_token = NULL,
      escalated_at = NULL, provider_refund_id = NULL,
      last_error = NULL, next_attempt_at = now(), requested_by = v_uid,
      review_note = COALESCE(v_note, j.review_note), decided_by = v_uid, decided_at = now(),
      updated_at = now()
    WHERE j.id = v_job.id;
    v_state := 'pending';

  ELSIF v_action = 'mark_refunded' THEN
    IF v_job.payment_order_id IS NOT NULL AND v_order_provider = 'stripe' THEN
      RAISE EXCEPTION 'invalid_transition: a provider payment is refunded through the provider';
    END IF;
    UPDATE public.event_registration_refund_jobs j SET
      review_note = COALESCE(v_note, j.review_note), decided_by = v_uid, decided_at = now(),
      updated_at = now()
    WHERE j.id = v_job.id;
    -- Zgloszenie oznaczone jako zwrocone - trigger kolejki konczy zlecenie
    -- (po zamowieniu albo, bez zamowienia, po zgloszeniu).
    UPDATE public.event_registrations r SET
      payment_status = 'refunded',
      paid_at = NULL,
      updated_at = now()
    WHERE r.id = v_job.registration_id AND r.tenant_id = v_tenant
      AND r.payment_status IN ('paid', 'partially_refunded');
    -- Pakiet: zwrocone zamowienie zdejmuje zaproszenia i czekajacych delegatow, a wyzwalacz
    -- zamowienia konczy zlecenie.
    IF EXISTS (SELECT 1 FROM public.event_package_orders o
                WHERE o.id = v_job.package_order_id AND o.tenant_id = v_tenant
                  AND o.status = 'paid') THEN
      PERFORM public._event_package_order_set_status_core(
        v_tenant, jsonb_build_object('id', v_job.package_order_id, 'status', 'refunded'), false);
    END IF;
    -- Zgloszenie juz bez wplaty (np. oznaczone recznie wczesniej): konczymy
    -- zlecenie wprost.
    UPDATE public.event_registration_refund_jobs j SET state = 'completed', updated_at = now()
    WHERE j.id = v_job.id AND j.state <> 'completed';
    v_state := 'completed';

  ELSE
    IF v_note IS NULL OR char_length(v_note) < 3 THEN
      RAISE EXCEPTION 'reason_required: a note is required when no refund is made';
    END IF;
    UPDATE public.event_registration_refund_jobs j SET
      state = 'cancelled', review_reason = 'organizer_waived', claim_token = NULL,
      review_note = v_note, decided_by = v_uid, decided_at = now(), updated_at = now()
    WHERE j.id = v_job.id;
    v_state := 'cancelled';
  END IF;

  PERFORM public.emit_domain_event(
    v_tenant,
    CASE WHEN v_job.package_order_id IS NULL THEN 'event_registration' ELSE 'event_package_order' END,
    COALESCE(v_job.package_order_id, v_job.registration_id)::text,
    'event.registration.refund_requested.v1',
    jsonb_build_object('event_id', v_job.event_id, 'job_id', v_job.id, 'state', v_state,
                       'origin', v_job.origin, 'decision', v_action),
    v_uid);

  RETURN jsonb_build_object('job_id', v_job.id, 'state', v_state, 'action', v_action);
END $function$;

REVOKE ALL ON FUNCTION public._tg_events_delete_keeps_payments() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._tg_events_delete_keeps_payments() TO service_role;
REVOKE ALL ON FUNCTION public._event_cancelled_event_close_paid(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_cancelled_event_close_paid(uuid, uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public._event_rejection_refund_queue() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_rejection_refund_queue() TO service_role;
REVOKE ALL ON FUNCTION public.admin_event_package_order_set_status(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_event_package_order_set_status(jsonb) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_event_refund_jobs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_event_refund_jobs(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_event_refund_job_decide(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_event_refund_job_decide(jsonb) TO authenticated, service_role;
