-- migrations-mirror: supabase/migrations/20261221220000_club_event_agenda.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- supabase/migrations/20261221220000_club_event_agenda.sql
--
-- Agenda spotkania klubu (etap E3 z docs/PROJEKT_DISCUSSION_CLUB_V3_UKLAD_2026-08-09.md, par. 6).
--
-- PRZYCZYNA. Spotkanie ma dziś tylko termin, miejsce i opis. Nie mówi, z jakich części się
--   składa ani ile czasu ma każda z nich.
-- ROZWIĄZANIE. Kolumna `club_events.agenda`: uporządkowana lista najwyżej 20 bloków
--   { title_pl, title_en, minutes }. Kolejność w tablicy jest kolejnością spotkania. Godziny
--   liczy ekran z początku spotkania, więc zmiana terminu nie wymaga ruszania bloków.
-- ZAPIS idzie przez `club_event_upsert`. Brak klucza `agenda` zostawia zapisaną listę, więc
--   klient sprzed tej zmiany nie skasuje agendy zapisem innego pola.
-- ODCZYT tylko w `club_event_view` (strona jednego spotkania). Lista kalendarza zwraca do
--   500 wierszy i agendy nie pokazuje, dlatego `club_events_list` zostaje bez zmian.
-- Bezpieczna do ponownego uruchomienia.

-- ---------------------------------------------------------------------------
-- 1. Kolumna
-- ---------------------------------------------------------------------------
-- ALTER TABLE bierze wyłączną blokadę. Bez limitu migracja czekałaby za dowolnie długą
-- transakcją, a za nią stałby każdy odczyt kalendarza (RUNBOOK_MIGRACJE_LOVABLE, par. 6.2).
SET lock_timeout = '5s';
ALTER TABLE public.club_events
  ADD COLUMN IF NOT EXISTS agenda jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Treść bloków sprawdza `club_event_agenda_normalize`. Tu zostaje to, od czego zależy sam
-- odczyt: lista i jej długość, także przy zapisie z pominięciem RPC. CASE, bo kolejność
-- warunków w AND nie jest gwarantowana, a długość liczona z obiektu kończy się błędem.
ALTER TABLE public.club_events DROP CONSTRAINT IF EXISTS club_events_agenda_check;
ALTER TABLE public.club_events ADD CONSTRAINT club_events_agenda_check
  CHECK (CASE WHEN jsonb_typeof(agenda) = 'array'
              THEN jsonb_array_length(agenda) <= 20 ELSE false END);
RESET lock_timeout;

COMMENT ON COLUMN public.club_events.agenda IS
  'Agenda spotkania: uporządkowana lista do 20 bloków {title_pl, title_en, minutes}. Zapis przez club_event_upsert, odczyt przez club_event_view.';

-- ---------------------------------------------------------------------------
-- 2. Sprawdzenie i ujednolicenie bloków
-- ---------------------------------------------------------------------------
-- Zwraca listę z dokładnie trzema kluczami w bloku; pozostałe odpadają. Pusty tytuł staje
-- się `null`, a brak agendy pustą listą. Długość bloku musi być liczbą JSON, nie napisem.
CREATE OR REPLACE FUNCTION public.club_event_agenda_normalize(p_agenda jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_block   jsonb;
  v_pl      text;
  v_en      text;
  v_minutes numeric;
  v_out     jsonb := '[]'::jsonb;
BEGIN
  IF p_agenda IS NULL OR jsonb_typeof(p_agenda) = 'null' THEN
    RETURN v_out;
  END IF;
  IF jsonb_typeof(p_agenda) <> 'array' THEN
    RAISE EXCEPTION 'clubs: agenda must be a list' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_agenda) > 20 THEN
    RAISE EXCEPTION 'clubs: agenda has too many blocks' USING ERRCODE = '22023';
  END IF;

  FOR v_block IN
    SELECT b.value FROM jsonb_array_elements(p_agenda) WITH ORDINALITY AS b(value, position_no)
     ORDER BY b.position_no
  LOOP
    IF jsonb_typeof(v_block) <> 'object'
       OR COALESCE(jsonb_typeof(v_block -> 'title_pl'), 'null') NOT IN ('string', 'null')
       OR COALESCE(jsonb_typeof(v_block -> 'title_en'), 'null') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'clubs: invalid agenda block' USING ERRCODE = '22023';
    END IF;

    v_pl := NULLIF(btrim(v_block ->> 'title_pl', E' \t\r\n'), '');
    v_en := NULLIF(btrim(v_block ->> 'title_en', E' \t\r\n'), '');
    IF v_pl IS NULL AND v_en IS NULL THEN
      RAISE EXCEPTION 'clubs: agenda block title required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_pl) > 200 OR char_length(v_en) > 200 THEN
      RAISE EXCEPTION 'clubs: agenda block title too long' USING ERRCODE = '22023';
    END IF;

    v_minutes := NULL;
    IF COALESCE(jsonb_typeof(v_block -> 'minutes'), 'null') <> 'null' THEN
      IF jsonb_typeof(v_block -> 'minutes') = 'number' THEN
        v_minutes := (v_block ->> 'minutes')::numeric;
      END IF;
      IF v_minutes IS NULL OR v_minutes <> trunc(v_minutes) OR v_minutes NOT BETWEEN 1 AND 480 THEN
        RAISE EXCEPTION 'clubs: agenda block minutes out of range' USING ERRCODE = '22023';
      END IF;
    END IF;

    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'title_pl', v_pl, 'title_en', v_en, 'minutes', v_minutes::integer));
  END LOOP;
  RETURN v_out;
END;
$function$;

COMMENT ON FUNCTION public.club_event_agenda_normalize(jsonb) IS
  'Wewnętrzna: sprawdza agendę spotkania i zwraca ją w jednej postaci. Błędy 22023 z komunikatem "clubs: agenda…".';
REVOKE ALL ON FUNCTION public.club_event_agenda_normalize(jsonb)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Zapis: `club_event_upsert` z 20260822171037 i klucz `agenda`
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.club_event_upsert(p_club_id uuid, p_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.club_require_curator(p_club_id);
  v_id     uuid := NULLIF(p_payload->>'id', '')::uuid;
  v_slug   text := NULLIF(btrim(COALESCE(p_payload->>'slug', '')), '');
BEGIN
  IF v_id IS NULL THEN
    IF v_slug IS NULL THEN
      RAISE EXCEPTION 'clubs: slug required' USING ERRCODE = '22023';
    END IF;
    IF NULLIF(p_payload->>'starts_at', '') IS NULL THEN
      RAISE EXCEPTION 'clubs: starts_at required' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.club_events (
      tenant_id, club_id, group_id, thread_id, anchor_event_id, slug,
      title_pl, title_en, description_pl, description_en, kind,
      starts_at, ends_at, all_day, location, meeting_url, status,
      rsvp_enabled, capacity, min_tier_rank, agenda, created_by
    ) VALUES (
      v_tenant, p_club_id,
      NULLIF(p_payload->>'group_id', '')::uuid,
      NULLIF(p_payload->>'thread_id', '')::uuid,
      NULLIF(p_payload->>'anchor_event_id', '')::uuid,
      v_slug,
      COALESCE(p_payload->>'title_pl', ''),
      COALESCE(p_payload->>'title_en', ''),
      NULLIF(p_payload->>'description_pl', ''),
      NULLIF(p_payload->>'description_en', ''),
      COALESCE(NULLIF(p_payload->>'kind', ''), 'meeting'),
      (p_payload->>'starts_at')::timestamptz,
      NULLIF(p_payload->>'ends_at', '')::timestamptz,
      COALESCE((p_payload->>'all_day')::boolean, false),
      NULLIF(p_payload->>'location', ''),
      NULLIF(p_payload->>'meeting_url', ''),
      COALESCE(NULLIF(p_payload->>'status', ''), 'scheduled'),
      COALESCE((p_payload->>'rsvp_enabled')::boolean, false),
      NULLIF(p_payload->>'capacity', '')::integer,
      GREATEST(COALESCE(NULLIF(p_payload->>'min_tier_rank', '')::integer, 0), 0),
      public.club_event_agenda_normalize(p_payload->'agenda'),
      auth.uid()
    )
    RETURNING id INTO v_id;
    RETURN v_id;
  END IF;

  UPDATE public.club_events e SET
    group_id        = CASE WHEN p_payload ? 'group_id'
                           THEN NULLIF(p_payload->>'group_id', '')::uuid ELSE e.group_id END,
    thread_id       = CASE WHEN p_payload ? 'thread_id'
                           THEN NULLIF(p_payload->>'thread_id', '')::uuid ELSE e.thread_id END,
    anchor_event_id = CASE WHEN p_payload ? 'anchor_event_id'
                           THEN NULLIF(p_payload->>'anchor_event_id', '')::uuid ELSE e.anchor_event_id END,
    slug            = COALESCE(v_slug, e.slug),
    title_pl        = COALESCE(NULLIF(p_payload->>'title_pl', ''), e.title_pl),
    title_en        = COALESCE(NULLIF(p_payload->>'title_en', ''), e.title_en),
    description_pl  = CASE WHEN p_payload ? 'description_pl'
                           THEN NULLIF(p_payload->>'description_pl', '') ELSE e.description_pl END,
    description_en  = CASE WHEN p_payload ? 'description_en'
                           THEN NULLIF(p_payload->>'description_en', '') ELSE e.description_en END,
    kind            = COALESCE(NULLIF(p_payload->>'kind', ''), e.kind),
    starts_at       = COALESCE(NULLIF(p_payload->>'starts_at', '')::timestamptz, e.starts_at),
    ends_at         = CASE WHEN p_payload ? 'ends_at'
                           THEN NULLIF(p_payload->>'ends_at', '')::timestamptz ELSE e.ends_at END,
    all_day         = COALESCE((p_payload->>'all_day')::boolean, e.all_day),
    location        = CASE WHEN p_payload ? 'location'
                           THEN NULLIF(p_payload->>'location', '') ELSE e.location END,
    meeting_url     = CASE WHEN p_payload ? 'meeting_url'
                           THEN NULLIF(p_payload->>'meeting_url', '') ELSE e.meeting_url END,
    status          = COALESCE(NULLIF(p_payload->>'status', ''), e.status),
    rsvp_enabled    = COALESCE((p_payload->>'rsvp_enabled')::boolean, e.rsvp_enabled),
    capacity        = CASE WHEN p_payload ? 'capacity'
                           THEN NULLIF(p_payload->>'capacity', '')::integer ELSE e.capacity END,
    min_tier_rank   = CASE WHEN p_payload ? 'min_tier_rank'
                           THEN GREATEST(COALESCE(NULLIF(p_payload->>'min_tier_rank', '')::integer, 0), 0)
                           ELSE e.min_tier_rank END,
    agenda          = CASE WHEN p_payload ? 'agenda'
                           THEN public.club_event_agenda_normalize(p_payload->'agenda') ELSE e.agenda END
  WHERE e.id = v_id AND e.club_id = p_club_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'clubs: not found' USING ERRCODE = '42501';
  END IF;
  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.club_event_upsert(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_event_upsert(uuid, jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Odczyt: `club_event_view` z kolumną `agenda` na końcu
-- ---------------------------------------------------------------------------
-- Postgres nie zmienia typu wyniku przez CREATE OR REPLACE, więc funkcja schodzi i wraca
-- w tej samej transakcji, z tymi samymi grantami. Reguła dostępu się nie zmienia: agendę
-- czyta każdy, kto może otworzyć stronę spotkania.
DROP FUNCTION IF EXISTS public.club_event_view(uuid, text);
CREATE FUNCTION public.club_event_view(p_club_id uuid, p_slug text)
RETURNS TABLE (
  id uuid, club_id uuid, group_id uuid, thread_id uuid, anchor_event_id uuid,
  slug text, title_pl text, title_en text, description_pl text, description_en text,
  kind text, starts_at timestamptz, ends_at timestamptz, all_day boolean,
  location text, meeting_url text, status text, rsvp_enabled boolean,
  capacity integer, going_count integer, my_rsvp text,
  thread_slug text, group_name_pl text, group_name_en text,
  created_at timestamptz, can_manage boolean, agenda jsonb
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH cap AS (
    SELECT * FROM public.club_capabilities(p_club_id, NULL, auth.uid())
  )
  SELECT
    e.id, e.club_id, e.group_id, e.thread_id, e.anchor_event_id,
    e.slug, e.title_pl, e.title_en, e.description_pl, e.description_en,
    e.kind, e.starts_at, e.ends_at, e.all_day,
    e.location,
    CASE WHEN cap.can_reply OR cap.can_moderate THEN e.meeting_url ELSE NULL END,
    e.status,
    e.rsvp_enabled, e.capacity, e.going_count,
    r.state,
    t.slug, g.name_pl, g.name_en,
    e.created_at, cap.can_moderate, e.agenda
  FROM public.club_events e
  CROSS JOIN cap
  LEFT JOIN public.club_event_rsvps r ON r.event_id = e.id AND r.user_id = auth.uid()
  LEFT JOIN public.club_threads t ON t.id = e.thread_id
  LEFT JOIN public.club_groups  g ON g.id = e.group_id
  WHERE e.club_id = p_club_id
    AND e.slug = p_slug
    AND cap.can_read
$function$;

COMMENT ON FUNCTION public.club_event_view(uuid, text) IS
  'Jedno wydarzenie klubu po slugu razem z agendą. Poza agendą projekcja jak w club_events_list, łącznie z zerowaniem meeting_url dla nieuczestników.';
REVOKE ALL ON FUNCTION public.club_event_view(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_event_view(uuid, text) TO anon, authenticated, service_role;
