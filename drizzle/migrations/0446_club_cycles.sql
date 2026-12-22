-- migrations-mirror: supabase/migrations/20261221200000_club_cycles.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- supabase/migrations/20261221200000_club_cycles.sql
--
-- Cykl pracy klubu (etap E3 z docs/PROJEKT_DISCUSSION_CLUB_V3_UKLAD_2026-08-09.md, par. 5 i 6).
--
-- PRZYCZYNA. `club_milestones` ma stany, daty i wątek, ale nic nie mówi, DO CZEGO klub
--   zmierza: brakuje tytułu cyklu, pytania przewodniego, osób odpowiedzialnych i wyniku.
-- SKUTEK. Harmonogram jest listą zadań, a brak dokumentu końcowego jest niewidoczny.
-- ROZWIĄZANIE. Jedna tabela `club_cycles` i cztery RPC. Najwyżej jeden cykl w toku na klub
--   (indeks częściowy). Powiązania to pojedyncze klucze obce, tak jak `thread_id` w
--   `club_documents`, `club_events` i `club_milestones`; zgodność klubu pilnuje wyzwalacz.
-- NAZWISKA. Prowadzący i osoba opracowująca wnioski są widoczni dla członków dopiero po
--   własnej zgodzie (`*_confirmed_at`), a gość i osoba spoza klubu nie widzą ich nigdy.
--   Treść rozmowy nie jest tu nikomu przypisywana.
-- POWIĄZANIA. Tytuł i adres dokumentu, wątku lub spotkania wychodzą tylko do osoby, która
--   ma prawo odczytu TEGO obiektu, razem z działem, w którym on leży.
-- Bezpieczna do ponownego uruchomienia.

-- ---------------------------------------------------------------------------
-- 1. Tabela
-- ---------------------------------------------------------------------------
-- Klucze obce biorą SHARE ROW EXCLUSIVE na `auth.users`, `tenants`, `clubs`, dokumentach,
-- wątkach i spotkaniach. Bez limitu migracja czekałaby za dowolnie długą transakcją, a za
-- nią stałby każdy zapis do tych tabel, w tym logowanie (RUNBOOK_MIGRACJE_LOVABLE, par. 6.2).
SET lock_timeout = '5s';
CREATE TABLE IF NOT EXISTS public.club_cycles (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  club_id                 uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  title_pl                text NOT NULL,
  title_en                text NOT NULL,
  question_pl             text NOT NULL,
  question_en             text NOT NULL,
  starts_on               date NOT NULL,
  ends_on                 date NOT NULL,
  status                  text NOT NULL DEFAULT 'planned',
  moderator_id            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  moderator_confirmed_at  timestamptz,
  rapporteur_id           uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  rapporteur_confirmed_at timestamptz,
  briefing_document_id    uuid REFERENCES public.club_documents(id) ON DELETE SET NULL,
  outcome_document_id     uuid REFERENCES public.club_documents(id) ON DELETE SET NULL,
  thread_id               uuid REFERENCES public.club_threads(id) ON DELETE SET NULL,
  event_id                uuid REFERENCES public.club_events(id) ON DELETE SET NULL,
  closed_at               timestamptz,
  created_by              uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT club_cycles_status_check
    CHECK (status IN ('planned', 'active', 'synthesis', 'closed')),
  CONSTRAINT club_cycles_range_check
    CHECK (ends_on >= starts_on AND isfinite(starts_on) AND isfinite(ends_on)),
  CONSTRAINT club_cycles_title_pl_len CHECK (char_length(btrim(title_pl)) BETWEEN 2 AND 200),
  CONSTRAINT club_cycles_title_en_len CHECK (char_length(btrim(title_en)) BETWEEN 2 AND 200),
  CONSTRAINT club_cycles_question_pl_len
    CHECK (char_length(btrim(question_pl)) BETWEEN 10 AND 400),
  CONSTRAINT club_cycles_question_en_len
    CHECK (char_length(btrim(question_en)) BETWEEN 10 AND 400),
  CONSTRAINT club_cycles_closed_pair CHECK ((status = 'closed') = (closed_at IS NOT NULL))
);

COMMENT ON TABLE public.club_cycles IS
  'Cykl pracy klubu: pytanie przewodnie, terminy, role i dokument końcowy. Dostęp wyłącznie przez RPC club_cycle*.';
COMMENT ON COLUMN public.club_cycles.moderator_confirmed_at IS
  'Chwila, w której wskazana osoba zgodziła się na pokazanie nazwiska. NULL = brak zgody.';
COMMENT ON COLUMN public.club_cycles.rapporteur_confirmed_at IS
  'Chwila, w której wskazana osoba zgodziła się na pokazanie nazwiska. NULL = brak zgody.';

-- Jeden cykl w toku. „Opracowanie wniosków" to nadal ten sam, trwający cykl.
CREATE UNIQUE INDEX IF NOT EXISTS club_cycles_one_current_idx
  ON public.club_cycles (club_id) WHERE status IN ('active', 'synthesis');
CREATE INDEX IF NOT EXISTS club_cycles_club_idx
  ON public.club_cycles (club_id, starts_on DESC);
CREATE INDEX IF NOT EXISTS club_cycles_tenant_idx
  ON public.club_cycles (tenant_id, club_id);
-- Usunięcie wątku, dokumentu lub spotkania szuka powiązanych cykli RAZ NA WIERSZ. Bez
-- indeksu usunięcie dużego działu albo klubu czyta całą tabelę cykli tysiące razy.
CREATE INDEX IF NOT EXISTS club_cycles_thread_idx
  ON public.club_cycles (thread_id) WHERE thread_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS club_cycles_event_idx
  ON public.club_cycles (event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS club_cycles_briefing_idx
  ON public.club_cycles (briefing_document_id) WHERE briefing_document_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS club_cycles_outcome_idx
  ON public.club_cycles (outcome_document_id) WHERE outcome_document_id IS NOT NULL;
RESET lock_timeout;

ALTER TABLE public.club_cycles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.club_cycles FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.club_cycles TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Strażnik wiersza: wszystko z tego samego klubu
-- ---------------------------------------------------------------------------
-- Sprawdzamy tylko wartość NOWĄ (przy INSERT `OLD` jest puste). Osoba, która
-- odeszła z klubu, nie może zablokować zamknięcia cyklu, w którym pełniła rolę.
-- Obiekt nieistniejący i obiekt innego klubu dają ten sam błąd.
CREATE OR REPLACE FUNCTION public.club_cycles_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.club_id IS DISTINCT FROM OLD.club_id THEN
    RAISE EXCEPTION 'clubs: cycle cannot change club' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM (VALUES (NEW.briefing_document_id, OLD.briefing_document_id),
                   (NEW.outcome_document_id, OLD.outcome_document_id)) l(new_id, old_id)
     WHERE l.new_id IS NOT NULL AND l.new_id IS DISTINCT FROM l.old_id
       AND NOT EXISTS (SELECT 1 FROM public.club_documents d
                        WHERE d.id = l.new_id AND d.club_id = NEW.club_id)
  ) THEN
    RAISE EXCEPTION 'clubs: document not in this club' USING ERRCODE = '22023';
  END IF;

  IF NEW.thread_id IS NOT NULL AND NEW.thread_id IS DISTINCT FROM OLD.thread_id
     AND NOT EXISTS (SELECT 1 FROM public.club_threads t
                      WHERE t.id = NEW.thread_id AND t.club_id = NEW.club_id) THEN
    RAISE EXCEPTION 'clubs: thread not in this club' USING ERRCODE = '22023';
  END IF;

  IF NEW.event_id IS NOT NULL AND NEW.event_id IS DISTINCT FROM OLD.event_id
     AND NOT EXISTS (SELECT 1 FROM public.club_events e
                      WHERE e.id = NEW.event_id AND e.club_id = NEW.club_id) THEN
    RAISE EXCEPTION 'clubs: event not in this club' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM (VALUES (NEW.moderator_id, OLD.moderator_id),
                   (NEW.rapporteur_id, OLD.rapporteur_id)) l(new_id, old_id)
     WHERE l.new_id IS NOT NULL AND l.new_id IS DISTINCT FROM l.old_id
       AND NOT EXISTS (SELECT 1
                         FROM public.club_members m
                         JOIN public.clubs c ON c.id = m.club_id
                         JOIN public.profiles p ON p.id = m.user_id AND p.tenant_id = c.tenant_id
                        WHERE m.club_id = NEW.club_id AND m.user_id = l.new_id
                          AND m.status = 'active')
  ) THEN
    RAISE EXCEPTION 'clubs: not a member' USING ERRCODE = '22023';
  END IF;

  -- Zgoda należy do osoby, nie do roli: inna osoba w roli zaczyna bez zgody.
  -- Samowskazanie potwierdza RPC w tej samej instrukcji, więc zerujemy tylko
  -- zgodę przeniesioną z poprzedniej osoby bez zmiany.
  IF NEW.moderator_id IS NULL
     OR (TG_OP = 'UPDATE' AND NEW.moderator_id IS DISTINCT FROM OLD.moderator_id
         AND NEW.moderator_confirmed_at IS NOT DISTINCT FROM OLD.moderator_confirmed_at) THEN
    NEW.moderator_confirmed_at := NULL;
  END IF;
  IF NEW.rapporteur_id IS NULL
     OR (TG_OP = 'UPDATE' AND NEW.rapporteur_id IS DISTINCT FROM OLD.rapporteur_id
         AND NEW.rapporteur_confirmed_at IS NOT DISTINCT FROM OLD.rapporteur_confirmed_at) THEN
    NEW.rapporteur_confirmed_at := NULL;
  END IF;

  NEW.closed_at := CASE WHEN NEW.status = 'closed'
                        THEN COALESCE(NEW.closed_at, now()) END;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.club_cycles_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS club_cycles_guard_tg ON public.club_cycles;
CREATE TRIGGER club_cycles_guard_tg
  BEFORE INSERT OR UPDATE ON public.club_cycles
  FOR EACH ROW EXECUTE FUNCTION public.club_cycles_guard();

-- Najemca zawsze pochodzi z klubu. Wystarczy `UPDATE OF`: inne zmiany wiersza, w tym
-- zerowanie powiązań przez klucze obce, nie dotykają ani klubu, ani najemcy.
DROP TRIGGER IF EXISTS club_cycles_pin_tenant_tg ON public.club_cycles;
CREATE TRIGGER club_cycles_pin_tenant_tg
  BEFORE INSERT OR UPDATE OF club_id, tenant_id ON public.club_cycles
  FOR EACH ROW EXECUTE FUNCTION public.club_child_pin_tenant();

DROP TRIGGER IF EXISTS club_cycles_set_updated_tg ON public.club_cycles;
CREATE TRIGGER club_cycles_set_updated_tg
  BEFORE UPDATE ON public.club_cycles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Zdarzenie domenowe (unieważnienie pamięci podręcznej)
-- ---------------------------------------------------------------------------
-- Wyłącznie identyfikatory i stan. Bez tytułu, pytania i nazwisk. Klub tajny
-- nie nadaje nic. Aktor jest wytłumiony w trybie Chatham House oraz wtedy, gdy
-- osoba w roli zgadza się albo rezygnuje: zdarzenia czyta redakcja, a sam aktor
-- powiedziałby jej, komu zaproponowano rolę, zanim ta osoba wyrazi zgodę.
CREATE OR REPLACE FUNCTION public.tg_club_cycles_seams()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row         public.club_cycles%ROWTYPE;
  v_previous    text;
  v_visibility  text;
  v_attribution text;
  v_own_answer  boolean := false;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_row := OLD;
    v_previous := OLD.status;
  ELSE
    v_row := NEW;
    IF TG_OP = 'UPDATE' THEN
      v_previous := OLD.status;
      v_own_answer := COALESCE(auth.uid() IN (OLD.moderator_id, OLD.rapporteur_id), false)
        AND (NEW.moderator_id, NEW.moderator_confirmed_at,
             NEW.rapporteur_id, NEW.rapporteur_confirmed_at)
            IS DISTINCT FROM
            (OLD.moderator_id, OLD.moderator_confirmed_at,
             OLD.rapporteur_id, OLD.rapporteur_confirmed_at);
    END IF;
  END IF;

  SELECT c.visibility, c.attribution_mode INTO v_visibility, v_attribution
    FROM public.clubs c WHERE c.id = v_row.club_id;
  -- Brak klubu oznacza kaskadowe usunięcie całego klubu.
  IF NOT FOUND OR v_visibility = 'secret' THEN
    RETURN NULL;
  END IF;

  PERFORM public.emit_domain_event(
    v_row.tenant_id, 'club_cycle', v_row.id::text, 'club_cycle.changed.v1',
    jsonb_build_object(
      'club_id', v_row.club_id,
      'status', v_row.status,
      'previous_status', v_previous,
      'op', lower(TG_OP)
    ),
    auth.uid(),
    p_suppress_actor => (v_attribution = 'chatham' OR v_own_answer)
  );
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Zdarzenie jest dodatkiem. Nie może cofnąć zapisu cyklu.
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.tg_club_cycles_seams() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS club_cycles_seams_tg ON public.club_cycles;
CREATE TRIGGER club_cycles_seams_tg
  AFTER INSERT OR UPDATE OR DELETE ON public.club_cycles
  FOR EACH ROW EXECUTE FUNCTION public.tg_club_cycles_seams();

-- ---------------------------------------------------------------------------
-- 4. Odczyt
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.club_cycles_list(
  p_club_id uuid,
  p_limit   integer DEFAULT 24
)
RETURNS TABLE (
  id uuid, club_id uuid,
  title_pl text, title_en text, question_pl text, question_en text,
  starts_on date, ends_on date, status text, closed_at timestamptz,
  moderator jsonb, rapporteur jsonb,
  briefing jsonb, outcome jsonb, thread jsonb, event jsonb,
  my_role_pending boolean, can_manage boolean
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH cap AS (
    -- `can_see_members` jest prawdą także dla zalogowanego spoza klubu
    -- publicznego, dlatego o nazwiska pytamy przez członkostwo.
    -- `LIMIT 1` jest dla planisty: funkcja zawsze daje jeden wiersz, a szacowany
    -- jest tysiąc. Z tysiąca wychodził milion wierszy wyniku, kompilacja JIT przy
    -- każdym wejściu do klubu (około 2 s) i pełny odczyt wszystkich spotkań.
    SELECT c.can_read, c.can_moderate, c.can_manage,
           (c.can_read AND c.effective_role NOT IN ('non_member', 'banned')) AS is_member
      FROM public.club_capabilities(p_club_id, NULL, auth.uid()) c
     LIMIT 1
  ),
  page AS (
    SELECT y.*,
           row_number() OVER (
             ORDER BY CASE y.status WHEN 'active' THEN 0 WHEN 'synthesis' THEN 0
                                    WHEN 'planned' THEN 1 ELSE 2 END,
                      CASE WHEN y.status = 'planned' THEN y.starts_on END ASC NULLS LAST,
                      y.starts_on DESC, y.id) AS position_no
      FROM public.club_cycles y
     CROSS JOIN cap
     WHERE y.club_id = p_club_id
       AND cap.can_read
     ORDER BY position_no
     LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 24), 100))
  )
  SELECT
    y.id, y.club_id, y.title_pl, y.title_en, y.question_pl, y.question_en,
    y.starts_on, y.ends_on, y.status, y.closed_at,
    people.cards -> 'moderator', people.cards -> 'rapporteur',
    docs.cards -> 'briefing', docs.cards -> 'outcome',
    thread_card.card, event_card.card,
    cap.is_member AND COALESCE(
      (y.moderator_id = auth.uid() AND y.moderator_confirmed_at IS NULL)
      OR (y.rapporteur_id = auth.uid() AND y.rapporteur_confirmed_at IS NULL), false),
    cap.can_moderate
  FROM page y
  CROSS JOIN cap
  -- Osoba znika z cyklu (także archiwalnego), gdy przestaje być członkiem.
  -- Przed zgodą nazwisko widzi ona sama i prowadzenie. Osobę ukrytą w katalogu
  -- widzi wtedy tylko administrator, tak jak w `club_members_list`; reszta
  -- prowadzenia dostaje kartę bez nazwiska, czyli „rola zaproponowana".
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(r.role, jsonb_build_object(
             'user_id', CASE WHEN v.named THEN p.id END,
             'name', CASE WHEN v.named THEN
                       COALESCE(NULLIF(btrim(p.display_name), ''),
                                NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
                                'User') END,
             'confirmed', r.confirmed_at IS NOT NULL)) AS cards
      FROM (VALUES ('moderator', y.moderator_id, y.moderator_confirmed_at),
                   ('rapporteur', y.rapporteur_id, y.rapporteur_confirmed_at))
           AS r(role, user_id, confirmed_at)
      JOIN public.club_members m
        ON m.club_id = y.club_id AND m.user_id = r.user_id AND m.status = 'active'
      JOIN public.profiles p ON p.id = m.user_id AND p.tenant_id = y.tenant_id
     CROSS JOIN LATERAL (
       SELECT r.confirmed_at IS NOT NULL
              OR r.user_id IS NOT DISTINCT FROM auth.uid()
              OR p.discoverable OR cap.can_manage AS named) v
     WHERE (cap.is_member OR cap.can_moderate)
       AND (r.confirmed_at IS NOT NULL
            OR r.user_id IS NOT DISTINCT FROM auth.uid()
            OR cap.can_moderate)
  ) people ON true
  -- Dokument: reguła z `club_documents_list` i dodatkowo prawo odczytu działu.
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(l.slot, jsonb_build_object(
             'id', d.id, 'title_pl', d.title_pl, 'title_en', d.title_en,
             'file_url', d.file_url, 'external_url', d.external_url,
             'kind', d.kind, 'status', d.status, 'visibility', d.visibility)) AS cards
      FROM (VALUES ('briefing', y.briefing_document_id),
                   ('outcome', y.outcome_document_id)) AS l(slot, document_id)
      JOIN public.club_documents d ON d.id = l.document_id AND d.club_id = y.club_id
     WHERE cap.can_moderate
        OR (d.visibility = 'club' AND d.status = 'published'
            AND (d.group_id IS NULL
                 OR (SELECT gc.can_read
                       FROM public.club_capabilities(d.club_id, d.group_id, auth.uid()) gc)))
  ) docs ON true
  -- Wątek może leżeć w dziale zamkniętym: pytamy o prawa do TEGO działu.
  LEFT JOIN LATERAL (
    SELECT jsonb_build_object('id', t.id, 'slug', t.slug, 'title', t.title) AS card
      FROM public.club_threads t
     CROSS JOIN LATERAL public.club_capabilities(t.club_id, t.group_id, auth.uid()) tc
     WHERE t.id = y.thread_id AND t.club_id = y.club_id
       AND t.status IN ('open', 'resolved', 'dormant', 'locked')
       AND tc.can_read
  ) thread_card ON true
  -- Spotkanie: próg planu z `club_events_list` i prawo odczytu działu.
  LEFT JOIN LATERAL (
    SELECT jsonb_build_object(
             'id', e.id, 'slug', e.slug, 'title_pl', e.title_pl, 'title_en', e.title_en,
             'starts_at', e.starts_at, 'status', e.status) AS card
      FROM public.club_events e
     WHERE e.id = y.event_id AND e.club_id = y.club_id
       AND (cap.can_moderate
            OR ((e.min_tier_rank = 0 OR (SELECT public.current_tier_rank()) >= e.min_tier_rank)
                AND (e.group_id IS NULL
                     OR (SELECT gc.can_read
                           FROM public.club_capabilities(e.club_id, e.group_id, auth.uid()) gc))))
  ) event_card ON true
  ORDER BY y.position_no
$function$;

COMMENT ON FUNCTION public.club_cycles_list(uuid, integer) IS
  'Cykle klubu: bieżący, zaplanowane (od najbliższego), zamknięte (od najnowszego). Nazwiska po zgodzie i tylko dla członków oraz prowadzenia; powiązania tylko z prawem odczytu obiektu.';
REVOKE ALL ON FUNCTION public.club_cycles_list(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_cycles_list(uuid, integer)
  TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Zapis (prowadzenie klubu)
-- ---------------------------------------------------------------------------
-- Pominięty klucz zostawia wartość. Pusty czyści pole nieobowiązkowe, a dla
-- tytułu, pytania i dat jest błędem. Klucze spoza listy (najemca, klub, autor,
-- zgody) są ignorowane.
CREATE OR REPLACE FUNCTION public.club_cycle_upsert(p_club_id uuid, p_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant     uuid := public.club_require_curator(p_club_id);
  v_uid        uuid := auth.uid();
  v_id         uuid;
  v_patch      jsonb;
  v_old        public.club_cycles%ROWTYPE;
  v_row        public.club_cycles%ROWTYPE;
  v_slug       text;
  v_constraint text;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'clubs: invalid payload' USING ERRCODE = '22023';
  END IF;

  v_id := NULLIF(p_payload->>'id', '')::uuid;
  IF v_id IS NOT NULL THEN
    -- Wiersz MUSI należeć do klubu z bramki, inaczej prowadzący klubu A
    -- zmieniłby cykl klubu B, podając jego id.
    SELECT * INTO v_old FROM public.club_cycles y
     WHERE y.id = v_id AND y.club_id = p_club_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'clubs: not found' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT COALESCE(jsonb_object_agg(e.key, NULLIF(btrim(e.value), '')), '{}'::jsonb)
    INTO v_patch
    FROM jsonb_each_text(p_payload) e
   WHERE e.key IN ('title_pl', 'title_en', 'question_pl', 'question_en',
                   'starts_on', 'ends_on', 'status', 'moderator_id', 'rapporteur_id',
                   'briefing_document_id', 'outcome_document_id', 'thread_id', 'event_id');
  v_row := jsonb_populate_record(v_old, v_patch);
  v_row.status := COALESCE(v_row.status, v_old.status, 'planned');

  IF char_length(COALESCE(v_row.title_pl, '')) NOT BETWEEN 2 AND 200
     OR char_length(COALESCE(v_row.title_en, '')) NOT BETWEEN 2 AND 200 THEN
    RAISE EXCEPTION 'clubs: cycle title must have 2 to 200 characters' USING ERRCODE = '22023';
  END IF;
  IF char_length(COALESCE(v_row.question_pl, '')) NOT BETWEEN 10 AND 400
     OR char_length(COALESCE(v_row.question_en, '')) NOT BETWEEN 10 AND 400 THEN
    RAISE EXCEPTION 'clubs: cycle question must have 10 to 400 characters' USING ERRCODE = '22023';
  END IF;
  IF NOT COALESCE(isfinite(v_row.starts_on) AND isfinite(v_row.ends_on), false) THEN
    RAISE EXCEPTION 'clubs: cycle dates required' USING ERRCODE = '22023';
  END IF;
  IF v_row.ends_on < v_row.starts_on THEN
    RAISE EXCEPTION 'clubs: cycle ends before it starts' USING ERRCODE = '22023';
  END IF;
  IF v_row.status NOT IN ('planned', 'active', 'synthesis', 'closed') THEN
    RAISE EXCEPTION 'clubs: unknown cycle status' USING ERRCODE = '22023';
  END IF;

  -- Blokada między dwiema osobami działa tak samo jak w `club_invite`:
  -- wskazanie do roli wysyła powiadomienie z treścią od wskazującego.
  IF (v_row.moderator_id IS DISTINCT FROM v_old.moderator_id
      AND public.is_blocked_pair(v_uid, v_row.moderator_id))
     OR (v_row.rapporteur_id IS DISTINCT FROM v_old.rapporteur_id
         AND public.is_blocked_pair(v_uid, v_row.rapporteur_id)) THEN
    RAISE EXCEPTION 'clubs: user not available' USING ERRCODE = '42501';
  END IF;

  -- Zgodę wyraża osoba, nie prowadzenie. Jedyny wyjątek to wskazanie siebie.
  IF v_row.moderator_id IS DISTINCT FROM v_old.moderator_id THEN
    v_row.moderator_confirmed_at :=
      CASE WHEN v_row.moderator_id = v_uid THEN clock_timestamp() END;
  END IF;
  IF v_row.rapporteur_id IS DISTINCT FROM v_old.rapporteur_id THEN
    v_row.rapporteur_confirmed_at :=
      CASE WHEN v_row.rapporteur_id = v_uid THEN clock_timestamp() END;
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.club_cycles (
      tenant_id, club_id, title_pl, title_en, question_pl, question_en,
      starts_on, ends_on, status,
      moderator_id, moderator_confirmed_at, rapporteur_id, rapporteur_confirmed_at,
      briefing_document_id, outcome_document_id, thread_id, event_id, created_by
    ) VALUES (
      v_tenant, p_club_id, v_row.title_pl, v_row.title_en, v_row.question_pl, v_row.question_en,
      v_row.starts_on, v_row.ends_on, v_row.status,
      v_row.moderator_id, v_row.moderator_confirmed_at,
      v_row.rapporteur_id, v_row.rapporteur_confirmed_at,
      v_row.briefing_document_id, v_row.outcome_document_id, v_row.thread_id, v_row.event_id, v_uid
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.club_cycles y SET
      title_pl                = v_row.title_pl,
      title_en                = v_row.title_en,
      question_pl             = v_row.question_pl,
      question_en             = v_row.question_en,
      starts_on               = v_row.starts_on,
      ends_on                 = v_row.ends_on,
      status                  = v_row.status,
      moderator_id            = v_row.moderator_id,
      moderator_confirmed_at  = v_row.moderator_confirmed_at,
      rapporteur_id           = v_row.rapporteur_id,
      rapporteur_confirmed_at = v_row.rapporteur_confirmed_at,
      briefing_document_id    = v_row.briefing_document_id,
      outcome_document_id     = v_row.outcome_document_id,
      thread_id               = v_row.thread_id,
      event_id                = v_row.event_id
    WHERE y.id = v_id AND y.club_id = p_club_id;
  END IF;

  -- Prośba o zgodę, jedna na osobę, także gdy dostała obie role naraz.
  -- Siebie nie powiadamiamy: `club_notify` pomija aktora.
  SELECT c.slug INTO v_slug FROM public.clubs c WHERE c.id = p_club_id;
  PERFORM public.club_notify(
    nominee.user_id, v_uid,
    'Zaproponowano Ci rolę w cyklu pracy klubu',
    'You have been offered a role in a club work cycle',
    v_row.title_pl, v_row.title_en,
    '/club/' || v_slug || '/schedule'
  )
  FROM (
    SELECT v_row.moderator_id AS user_id
     WHERE v_row.moderator_id IS DISTINCT FROM v_old.moderator_id
    UNION
    SELECT v_row.rapporteur_id
     WHERE v_row.rapporteur_id IS DISTINCT FROM v_old.rapporteur_id
  ) nominee
  WHERE nominee.user_id IS NOT NULL;

  RETURN v_id;
EXCEPTION WHEN unique_violation THEN
  GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
  IF v_constraint = 'club_cycles_one_current_idx' THEN
    RAISE EXCEPTION 'clubs: another cycle is in progress' USING ERRCODE = '23505';
  END IF;
  RAISE;
END;
$function$;

COMMENT ON FUNCTION public.club_cycle_upsert(uuid, jsonb) IS
  'Zakłada lub zmienia cykl klubu. Tylko prowadzenie klubu (club_require_curator). Wskazana osoba dostaje prośbę o zgodę na pokazanie nazwiska.';
REVOKE ALL ON FUNCTION public.club_cycle_upsert(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_cycle_upsert(uuid, jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Zgoda albo rezygnacja osoby wskazanej
-- ---------------------------------------------------------------------------
-- Odpowiedź dotyczy całego cyklu, więc także obu ról naraz. Zgoda wymaga
-- członkostwa. Rezygnacja nie: działa po wcześniejszej zgodzie, po zamknięciu
-- cyklu i po odejściu z klubu, bo wycofać zgodę wolno zawsze.
CREATE OR REPLACE FUNCTION public.club_cycle_respond_role(p_cycle_id uuid, p_accept boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'clubs: authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'clubs: decision required' USING ERRCODE = '22023';
  END IF;

  -- Zgodę po rezygnacji zeruje strażnik wiersza.
  UPDATE public.club_cycles y SET
    moderator_id = CASE WHEN y.moderator_id = v_uid AND NOT p_accept
                        THEN NULL ELSE y.moderator_id END,
    moderator_confirmed_at = CASE WHEN y.moderator_id = v_uid AND p_accept
                        THEN COALESCE(y.moderator_confirmed_at, clock_timestamp())
                        ELSE y.moderator_confirmed_at END,
    rapporteur_id = CASE WHEN y.rapporteur_id = v_uid AND NOT p_accept
                        THEN NULL ELSE y.rapporteur_id END,
    rapporteur_confirmed_at = CASE WHEN y.rapporteur_id = v_uid AND p_accept
                        THEN COALESCE(y.rapporteur_confirmed_at, clock_timestamp())
                        ELSE y.rapporteur_confirmed_at END
  WHERE y.id = p_cycle_id
    AND v_uid IN (y.moderator_id, y.rapporteur_id)
    AND (NOT p_accept
         OR (EXISTS (SELECT 1 FROM public.club_members m
                      WHERE m.club_id = y.club_id AND m.user_id = v_uid AND m.status = 'active')
             AND (SELECT c.can_read FROM public.club_capabilities(y.club_id, NULL, v_uid) c)));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'clubs: not found' USING ERRCODE = '42501';
  END IF;
  RETURN true;
END;
$function$;

COMMENT ON FUNCTION public.club_cycle_respond_role(uuid, boolean) IS
  'Osoba wskazana do roli w cyklu wyraża zgodę na pokazanie nazwiska albo rezygnuje (także po wcześniejszej zgodzie).';
REVOKE ALL ON FUNCTION public.club_cycle_respond_role(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_cycle_respond_role(uuid, boolean) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Usunięcie: tylko cykl, który się nie rozpoczął
-- ---------------------------------------------------------------------------
-- Cykl nieistniejący i cykl klubu, którego wołający nie prowadzi, dają ten sam
-- błąd, więc funkcja nie potwierdza istnienia cudzych cykli.
CREATE OR REPLACE FUNCTION public.club_cycle_delete(p_cycle_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'clubs: authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT y.status INTO v_status
    FROM public.club_cycles y
   WHERE y.id = p_cycle_id
     AND (SELECT c.can_moderate FROM public.club_capabilities(y.club_id, NULL, v_uid) c)
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'clubs: not found' USING ERRCODE = '42501';
  END IF;
  IF v_status <> 'planned' THEN
    RAISE EXCEPTION 'clubs: only a planned cycle can be deleted' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.club_cycles y WHERE y.id = p_cycle_id;
  RETURN true;
END;
$function$;

COMMENT ON FUNCTION public.club_cycle_delete(uuid) IS
  'Usuwa cykl zaplanowany. Rozpoczęty lub zamknięty cykl zostaje w archiwum klubu.';
REVOKE ALL ON FUNCTION public.club_cycle_delete(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_cycle_delete(uuid) TO authenticated, service_role;
