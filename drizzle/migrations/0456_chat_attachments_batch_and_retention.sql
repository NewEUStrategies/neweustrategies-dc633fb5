-- migrations-mirror: supabase/migrations/20261223230200_chat_attachments_batch_and_retention.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- pg-harness: exclude
-- (harness klubów nie ma `messages` ani magazynu plików; zachowanie sprawdza
-- pgTAP: chat_attachments_batch_and_retention_test.sql)
--
-- Czat: wysyłka wielu plików naraz i określony czas przechowywania.
--
-- DLACZEGO:
--  1. Jedna wiadomość niosła jeden plik do 30 MB. Zdjęcia z telefonu szły
--     pojedynczo, każde z osobnym powiadomieniem.
--  2. Pliki nie miały terminu. RODO, art. 5 ust. 1 lit. e: dane przechowuje się
--     nie dłużej, niż to konieczne, a uczestnik ma wiedzieć, jak długo.
--  3. „Cofnięcie wysłania" usuwało z bazy sam wpis o pliku. Instrukcja SQL nie
--     kasuje bajtów w magazynie, a API magazynu nie zna już pliku bez wpisu -
--     treść zostawała na zawsze. Kasuje je teraz zadanie w tle przez API.
--  4. ŚCIEŻKA PLIKU BYŁA DOWOLNA. Wiadomość z cudzą ścieżką, wysłana i cofnięta,
--     kasowała cudzy plik; adres https:// otwierał u odbiorcy obcą stronę.
--  5. Plik mógł czytać każdy uczestnik rozmowy, także dopisany później
--     i ten, kto wyczyścił historię. Czyta go teraz ten, kto widzi wiadomość.
--  6. Nadawca mógł podmienić plik po wysłaniu (usunąć i wgrać pod tą samą
--     ścieżką). Klient traci prawo usuwania plików; robi to cofnięcie wysłania.
--
-- MODEL: `messages.attachments` to lista 1-30 plików jednej wiadomości
-- (razem do 50 MB). Jedna paczka = jedna wiadomość, jedno powiadomienie i jedno
-- cofnięcie. Dawne kolumny `attachment_*` serwer wypełnia pierwszym plikiem,
-- więc starsze wiersze i starsze okna aplikacji działają bez zmian.
--
-- PRZECHOWYWANIE: domyślnie 90 dni, najemca wybiera 30/90/180/365 albo „bez
-- terminu" (`community_modules.attachment_retention_days`, 0 = bez terminu).
-- Termin zapisuje się przy wysłaniu, więc zmiana ustawienia nie skraca życia
-- plików już wysłanych. PLIKI SPRZED TEJ MIGRACJI NIE MAJĄ TERMINU i same nie
-- znikną. Po terminie zostaje wiadomość z nazwą pliku i informacją o wygaśnięciu.
--
-- IDEMPOTENTNA. BLOKADY: ALTER TABLE messages (szybkie, CHECK czyta tabelę),
-- lock_timeout 5 s.

SET lock_timeout = '5s';

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS attachments jsonb,
  ADD COLUMN IF NOT EXISTS attachment_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS attachment_purged_at timestamptz;
COMMENT ON COLUMN public.messages.attachments IS
  'Pliki wiadomości: [{path,name,mime,size,width?,height?}], 1-30 pozycji. Po terminie pozycje tracą `path`.';
COMMENT ON COLUMN public.messages.attachment_expires_at IS
  'Kiedy pliki zostaną usunięte. NULL = bez terminu (najemca bez limitu albo wiadomość sprzed 2026-12-23).';
COMMENT ON COLUMN public.messages.attachment_purged_at IS
  'Kiedy pliki usunięto po terminie. Ustawia wyłącznie serwer.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.messages'::regclass
                  AND conname = 'messages_attachments_check') THEN
    ALTER TABLE public.messages ADD CONSTRAINT messages_attachments_check CHECK (
      attachments IS NULL
      OR (jsonb_typeof(attachments) = 'array' AND jsonb_array_length(attachments) BETWEEN 1 AND 30));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.messages'::regclass
                  AND conname = 'messages_attachment_size_check'
                  AND pg_get_constraintdef(oid) LIKE '%52428800%') THEN
    ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_attachment_size_check;
    ALTER TABLE public.messages ADD CONSTRAINT messages_attachment_size_check CHECK (
      attachment_size IS NULL OR (attachment_size > 0 AND attachment_size <= 52428800));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.messages'::regclass
                  AND conname = 'messages_content_check'
                  AND pg_get_constraintdef(oid) LIKE '%attachment_purged_at%') THEN
    ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_content_check;
    ALTER TABLE public.messages ADD CONSTRAINT messages_content_check CHECK (
      deleted_at IS NOT NULL
      OR (kind = 'text' AND body IS NOT NULL AND btrim(body) <> '' AND char_length(body) <= 8000)
      OR (kind IN ('image', 'file', 'audio')
          AND ((attachment_path IS NOT NULL AND char_length(attachment_path) <= 512)
               OR attachment_purged_at IS NOT NULL)
          AND (body IS NULL OR char_length(body) <= 2000)));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS messages_attachment_path_idx
  ON public.messages (attachment_path) WHERE attachment_path IS NOT NULL;
-- Bez `fastupdate`: prawo do pliku sprawdza się przy każdym odczycie, a lista
-- oczekujących wpisów byłaby przeglądana w całości za każdym razem.
CREATE INDEX IF NOT EXISTS messages_attachments_gin_idx
  ON public.messages USING gin (attachments jsonb_path_ops) WITH (fastupdate = off) WHERE attachments IS NOT NULL;
CREATE INDEX IF NOT EXISTS messages_attachment_expiry_idx
  ON public.messages (attachment_expires_at)
  WHERE attachment_expires_at IS NOT NULL AND attachment_purged_at IS NULL;

UPDATE storage.buckets SET file_size_limit = 52428800
 WHERE id = 'chat-attachments' AND file_size_limit IS DISTINCT FROM 52428800;

-- ---------------------------------------------------------------------------
-- 1. Czas przechowywania.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._chat_attachment_retention(p_tenant uuid)
RETURNS interval
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE COALESCE((SELECT s.value ->> 'attachment_retention_days'
                          FROM public.site_settings s
                         WHERE s.key = 'community_modules' AND s.tenant_id = p_tenant), '90')
           WHEN '0' THEN NULL
           WHEN '30' THEN interval '30 days'
           WHEN '180' THEN interval '180 days'
           WHEN '365' THEN interval '365 days'
           ELSE interval '90 days'
         END;
$function$;
COMMENT ON FUNCTION public._chat_attachment_retention(uuid) IS
  'Jak długo najemca przechowuje pliki czatu. NULL = bez terminu. Lustro: src/lib/chat/attachmentRetention.ts.';
REVOKE ALL ON FUNCTION public._chat_attachment_retention(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._chat_attachment_retention(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public._chat_attachment_paths(p_path text, p_attachments jsonb)
RETURNS SETOF text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'pg_catalog'
AS $function$
  SELECT p_path WHERE p_path IS NOT NULL
  UNION
  SELECT e ->> 'path'
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_attachments) = 'array'
                                   THEN p_attachments ELSE '[]'::jsonb END) e
   WHERE e ->> 'path' IS NOT NULL;
$function$;
REVOKE ALL ON FUNCTION public._chat_attachment_paths(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._chat_attachment_paths(text, jsonb) TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Wiadomość: pieczętowanie i sprawdzanie plików.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.messages_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c_max_bytes constant bigint := 52428800;
  v_tenant uuid;
  v_ttl integer;
  v_reply uuid;
  v_prefix text;
  v_ok boolean;
  v_distinct integer;
  v_items jsonb;
  v_images boolean;
  v_total bigint;
BEGIN
  SELECT tenant_id, message_ttl_seconds INTO v_tenant, v_ttl
    FROM public.conversations WHERE id = NEW.conversation_id;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'chat: conversation missing';
  END IF;
  NEW.tenant_id := v_tenant;
  NEW.expires_at := CASE
    WHEN v_ttl IS NULL THEN NULL
    ELSE now() + make_interval(secs => v_ttl)
  END;
  IF NEW.reply_to_id IS NOT NULL THEN
    SELECT conversation_id INTO v_reply FROM public.messages WHERE id = NEW.reply_to_id;
    IF v_reply IS DISTINCT FROM NEW.conversation_id THEN
      NEW.reply_to_id := NULL;
    END IF;
  END IF;

  NEW.attachment_purged_at := NULL;
  NEW.attachment_expires_at := NULL;
  IF NEW.kind = 'text' THEN
    -- Prawo do pliku daje wiadomość, która go wymienia. Tekst z cudzą ścieżką
    -- otwierałby plik sprzed dołączenia albo jeszcze niewysłany.
    NEW.attachments := NULL;
    NEW.attachment_path := NULL;
    NEW.attachment_name := NULL;
    NEW.attachment_mime := NULL;
    NEW.attachment_size := NULL;
    NEW.attachment_duration := NULL;
    RETURN NEW;
  END IF;

  -- Plik należy do nadawcy i do tej rozmowy. Inna ścieżka to cudzy plik albo
  -- adres zewnętrzny.
  v_prefix := v_tenant::text || '/' || NEW.conversation_id::text || '/' || NEW.sender_id::text || '/';

  IF NEW.attachments IS NOT NULL THEN
    IF NEW.kind = 'audio' OR jsonb_typeof(NEW.attachments) <> 'array'
       OR jsonb_array_length(NEW.attachments) NOT BETWEEN 1 AND 30 THEN
      RAISE EXCEPTION 'chat: invalid attachments' USING ERRCODE = '23514';
    END IF;
    -- Lista jest budowana od nowa z samych znanych pól, więc klient nie dopisze
    -- własnych. Rozmiar bierzemy większy z podanego i zmierzonego przez magazyn.
    SELECT bool_and(jsonb_typeof(e.v) = 'object'
             AND starts_with(COALESCE(e.v ->> 'path', ''), v_prefix)
             AND char_length(e.v ->> 'path') <= 512
             AND char_length(COALESCE(e.v ->> 'name', '')) BETWEEN 1 AND 255
             AND char_length(COALESCE(e.v ->> 'mime', '')) BETWEEN 1 AND 127
             AND COALESCE(e.v ->> 'size', '') ~ '^[1-9][0-9]{0,8}$'
             AND COALESCE(e.v ->> 'width', '1') ~ '^[1-9][0-9]{0,4}$'
             AND COALESCE(e.v ->> 'height', '1') ~ '^[1-9][0-9]{0,4}$'),
           count(DISTINCT e.v ->> 'path')
      INTO v_ok, v_distinct
      FROM jsonb_array_elements(NEW.attachments) AS e(v);
    IF v_ok IS NOT TRUE OR v_distinct <> jsonb_array_length(NEW.attachments) THEN
      RAISE EXCEPTION 'chat: invalid attachments' USING ERRCODE = '23514';
    END IF;

    SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'path', e.v ->> 'path', 'name', e.v ->> 'name', 'mime', e.v ->> 'mime',
             'size', s.bytes,
             'width', (e.v ->> 'width')::integer, 'height', (e.v ->> 'height')::integer
           )) ORDER BY e.n),
           bool_and(e.v ->> 'mime' LIKE 'image/%'),
           sum(s.bytes)
      INTO v_items, v_images, v_total
      FROM jsonb_array_elements(NEW.attachments) WITH ORDINALITY AS e(v, n)
      LEFT JOIN storage.objects o
        ON o.bucket_id = 'chat-attachments' AND o.name = e.v ->> 'path'
      CROSS JOIN LATERAL (
        SELECT GREATEST((e.v ->> 'size')::bigint,
                        CASE WHEN o.metadata ->> 'size' ~ '^[0-9]{1,15}$'
                             THEN (o.metadata ->> 'size')::bigint ELSE 0 END) AS bytes) s;
    IF v_total > c_max_bytes THEN
      RAISE EXCEPTION 'chat: attachments too large' USING ERRCODE = '23514';
    END IF;
    NEW.attachments := v_items;
    NEW.kind := CASE WHEN v_images THEN 'image' ELSE 'file' END;
    NEW.attachment_path := v_items -> 0 ->> 'path';
    NEW.attachment_name := v_items -> 0 ->> 'name';
    NEW.attachment_mime := v_items -> 0 ->> 'mime';
    NEW.attachment_size := (v_items -> 0 ->> 'size')::bigint;
    NEW.attachment_duration := NULL;
  ELSIF NEW.attachment_path IS NOT NULL AND NOT starts_with(NEW.attachment_path, v_prefix) THEN
    RAISE EXCEPTION 'chat: invalid attachments' USING ERRCODE = '23514';
  END IF;

  -- Ponowienie po dobie wskazuje plik, który sprzątanie już usunęło albo ma na liście.
  IF EXISTS (
    SELECT 1 FROM public._chat_attachment_paths(NEW.attachment_path, NEW.attachments) AS f(path)
     WHERE NOT EXISTS (SELECT 1 FROM storage.objects o
                        WHERE o.bucket_id = 'chat-attachments' AND o.name = f.path)
        OR EXISTS (SELECT 1 FROM public.chat_attachment_gc_queue q WHERE q.path = f.path)
  ) THEN
    RAISE EXCEPTION 'chat: invalid attachments' USING ERRCODE = '23514';
  END IF;

  NEW.attachment_expires_at := now() + public._chat_attachment_retention(v_tenant);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.messages_enforce_edit_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Usunięcie plików po terminie (`chat_expire_attachments`). Klient nie ma
  -- prawa zapisu tej kolumny, więc tą drogą nie przejdzie.
  IF OLD.attachment_purged_at IS NULL AND NEW.attachment_purged_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    RAISE EXCEPTION 'chat: edit denied';
  END IF;
  -- Znacznik „edytowano" ustawia wyłącznie ten wyzwalacz.
  NEW.edited_at := OLD.edited_at;

  IF NEW.deleted_at IS NOT NULL THEN
    NEW.deleted_at := COALESCE(OLD.deleted_at, now());
    NEW.body := NULL;
    NEW.attachments := NULL;
    NEW.attachment_path := NULL;
    NEW.attachment_name := NULL;
    NEW.attachment_mime := NULL;
    NEW.attachment_size := NULL;
    NEW.attachment_duration := NULL;
    RETURN NEW;
  END IF;
  IF NEW.attachment_path IS DISTINCT FROM OLD.attachment_path
     OR NEW.attachments IS DISTINCT FROM OLD.attachments
     OR NEW.attachment_name IS DISTINCT FROM OLD.attachment_name
     OR NEW.attachment_mime IS DISTINCT FROM OLD.attachment_mime
     OR NEW.attachment_size IS DISTINCT FROM OLD.attachment_size
     OR NEW.attachment_duration IS DISTINCT FROM OLD.attachment_duration THEN
    RAISE EXCEPTION 'chat: attachments immutable';
  END IF;
  IF NEW.body IS DISTINCT FROM OLD.body THEN
    IF OLD.kind <> 'text' OR OLD.created_at < now() - interval '5 minutes' THEN
      RAISE EXCEPTION 'chat: edit denied';
    END IF;
    -- Blokada zamyka także poprawki, inaczej są drogą do osoby, która zablokowała.
    IF public._chat_direct_blocked(OLD.conversation_id, OLD.sender_id) THEN
      RAISE EXCEPTION 'chat: blocked';
    END IF;
    NEW.edited_at := now();
  END IF;
  RETURN NEW;
END;
$function$;

-- Czy w rozmowie DWÓCH osób druga strona i ta osoba mają blokadę. W kręgu
-- blokada nie zamyka rozmowy pozostałym, więc funkcja zwraca fałsz.
CREATE OR REPLACE FUNCTION public._chat_direct_blocked(p_conversation_id uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.conversations c
      JOIN public.conversation_participants cp ON cp.conversation_id = c.id
     WHERE c.id = p_conversation_id AND c.kind = 'direct'
       AND cp.user_id <> p_user
       AND public.is_blocked_pair(p_user, cp.user_id));
$function$;
REVOKE ALL ON FUNCTION public._chat_direct_blocked(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._chat_direct_blocked(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.nes_messages_search_vector()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_names text := coalesce(NEW.attachment_name, '');
BEGIN
  -- Paczka plików: znajduje się po nazwie każdego z nich, nie tylko pierwszego.
  IF NEW.attachments IS NOT NULL THEN
    SELECT string_agg(e ->> 'name', ' ') INTO v_names
      FROM jsonb_array_elements(NEW.attachments) e;
  END IF;
  -- Tombstone (cofnięcie wysłania) zeruje body -> wektor też się zeruje,
  -- więc usunięta treść znika z indeksu bez osobnego sprzątania.
  -- `unaccent` jest już w mapowaniu `public.nes_polish`, więc drugie wywołanie
  -- byłoby nie tylko zbędne, ale i szkodliwe: zdejmowałoby znaki diakrytyczne
  -- PRZED stemmerem, któremu są potrzebne do rozpoznania formy.
  NEW.search_vector :=
    setweight(to_tsvector('public.nes_polish', coalesce(NEW.body, '')), 'A') ||
    setweight(to_tsvector('public.nes_polish', coalesce(v_names, '')), 'B');
  RETURN NEW;
END;
$function$;

-- Kolumna w `UPDATE OF` musi stać w poleceniu, a wiadomość usuniętą przez
-- moderację zeruje inny wyzwalacz. Bez `deleted_at` słowa usuniętej wiadomości
-- zostawały w wektorze, który czyta każdy uczestnik.
DROP TRIGGER IF EXISTS trg_messages_search_vector ON public.messages;
CREATE TRIGGER trg_messages_search_vector
  BEFORE INSERT OR UPDATE OF body, attachment_name, deleted_at ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.nes_messages_search_vector();

-- Trafienie w nazwę dowolnego pliku pokazuje tę nazwę, a nie zawsze pierwszą.
CREATE OR REPLACE FUNCTION public.search_messages(_q text, _conversation_id uuid DEFAULT NULL::uuid, _limit integer DEFAULT 30, _offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, conversation_id uuid, sender_id uuid, kind text, snippet text, created_at timestamp with time zone, rank real, total_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH tq AS (SELECT public.nes_polish_tsquery(_q) AS q),
  hits AS (
    SELECT m.id, m.conversation_id, m.sender_id, m.kind, m.body,
           m.attachment_name, m.created_at,
           (SELECT string_agg(f ->> 'name', ' · ') FROM jsonb_array_elements(m.attachments) f) AS file_names,
           ts_rank_cd(m.search_vector, tq.q)::real AS rank
      FROM public.messages m
      JOIN public.conversation_participants cp
        ON cp.conversation_id = m.conversation_id AND cp.user_id = auth.uid()
      CROSS JOIN tq
     WHERE auth.uid() IS NOT NULL AND tq.q IS NOT NULL
       AND m.search_vector @@ tq.q
       AND m.tenant_id = (SELECT public.current_tenant_id())
       AND m.deleted_at IS NULL
       AND (m.expires_at IS NULL OR m.expires_at > now())
       AND m.created_at >= coalesce(cp.cleared_before, '-infinity'::timestamptz)
       AND (_conversation_id IS NULL OR m.conversation_id = _conversation_id)
  )
  SELECT h.id, h.conversation_id, h.sender_id, h.kind,
         ts_headline('public.nes_polish',
           CASE WHEN to_tsvector('public.nes_polish', coalesce(h.body, '')) @@ tq.q THEN left(h.body, 1000)
                ELSE concat_ws(' · ', left(h.body, 1000), coalesce(h.file_names, h.attachment_name)) END, tq.q,
           'StartSel=[[[, StopSel=]]], MaxWords=18, MinWords=8, ShortWord=2, MaxFragments=1') AS snippet,
         h.created_at, h.rank, (count(*) OVER ())::bigint AS total_count
    FROM hits h CROSS JOIN tq
   ORDER BY h.created_at DESC, h.id DESC
   LIMIT GREATEST(LEAST(coalesce(_limit, 30), 100), 1)
  OFFSET GREATEST(coalesce(_offset, 0), 0);
$function$;
UPDATE public.messages SET search_vector = ''::tsvector
 WHERE deleted_at IS NOT NULL AND search_vector <> ''::tsvector;

-- ---------------------------------------------------------------------------
-- 3. Kasowanie bajtów: kolejka dla zadania w tle (API magazynu).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_attachment_gc_queue (
  path text PRIMARY KEY CHECK (char_length(path) <= 1024),
  reason text NOT NULL CHECK (reason IN ('removed', 'expired', 'orphan')),
  enqueued_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  claimed_at timestamptz,
  last_error text
);
COMMENT ON TABLE public.chat_attachment_gc_queue IS
  'Pliki czatu do usunięcia z magazynu. Wypełnia je baza, usuwa zadanie `chat-attachments` przez API magazynu.';
ALTER TABLE public.chat_attachment_gc_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chat_attachment_gc_queue FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.chat_attachment_gc_queue TO service_role;
CREATE INDEX IF NOT EXISTS chat_attachment_gc_queue_claim_idx
  ON public.chat_attachment_gc_queue (enqueued_at) WHERE attempts < 8;

CREATE OR REPLACE FUNCTION public.tg_messages_purge_attachment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_prefix text := OLD.tenant_id::text || '/' || OLD.conversation_id::text || '/' || OLD.sender_id::text || '/';
BEGIN
  IF OLD.attachment_path IS NULL AND OLD.attachments IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  -- Prefiks sprawdzamy także tutaj: starsze wiersze powstały bez kontroli ścieżki.
  INSERT INTO public.chat_attachment_gc_queue (path, reason)
  SELECT p, CASE WHEN TG_OP = 'UPDATE' AND NEW.attachment_purged_at IS NOT NULL
                 THEN 'expired' ELSE 'removed' END
    FROM public._chat_attachment_paths(OLD.attachment_path, OLD.attachments) AS p
   WHERE starts_with(p, v_prefix)
     AND (TG_OP = 'DELETE' OR p NOT IN (
            SELECT public._chat_attachment_paths(NEW.attachment_path, NEW.attachments)))
  ON CONFLICT (path) DO NOTHING;
  RETURN COALESCE(NEW, OLD);
END;
$function$;

-- Pliki po terminie: znika ścieżka (dostęp), zostaje nazwa, rozmiar i data.
CREATE OR REPLACE FUNCTION public.chat_expire_attachments(p_limit integer DEFAULT 500)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_count integer;
BEGIN
  WITH due AS (
    SELECT m.id FROM public.messages m
     WHERE m.attachment_expires_at < now() AND m.attachment_purged_at IS NULL
     ORDER BY m.attachment_expires_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 500), 1), 5000)
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.messages m
     SET attachment_purged_at = now(),
         attachment_path = NULL,
         attachments = CASE WHEN m.attachments IS NULL THEN NULL ELSE
           (SELECT jsonb_agg(e.v - 'path' ORDER BY e.n)
              FROM jsonb_array_elements(m.attachments) WITH ORDINALITY e(v, n)) END
    FROM due WHERE m.id = due.id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;
REVOKE ALL ON FUNCTION public.chat_expire_attachments(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chat_expire_attachments(integer) TO service_role;

-- Pliki wgrane i nigdy niewysłane (zamknięta karta, przerwana wysyłka).
CREATE OR REPLACE FUNCTION public.chat_attachment_gc_scan(p_limit integer DEFAULT 200)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO public.chat_attachment_gc_queue (path, reason)
  SELECT o.name, 'orphan'
    FROM storage.objects o
   WHERE o.bucket_id = 'chat-attachments'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.attachment_path = o.name)
     AND NOT EXISTS (SELECT 1 FROM public.messages m
                      WHERE m.attachments IS NOT NULL
                        AND m.attachments @> jsonb_build_array(jsonb_build_object('path', o.name)))
     AND NOT EXISTS (SELECT 1 FROM public.chat_attachment_gc_queue q WHERE q.path = o.name)
   ORDER BY o.created_at
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 1000)
  ON CONFLICT (path) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;
REVOKE ALL ON FUNCTION public.chat_attachment_gc_scan(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chat_attachment_gc_scan(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.chat_attachment_gc_claim(p_limit integer DEFAULT 100)
RETURNS SETOF text
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  UPDATE public.chat_attachment_gc_queue q
     SET attempts = q.attempts + 1, claimed_at = now()
   WHERE q.path IN (
     SELECT c.path FROM public.chat_attachment_gc_queue c
      WHERE c.attempts < 8
        AND (c.claimed_at IS NULL OR c.claimed_at < now() - interval '10 minutes')
      ORDER BY c.enqueued_at
      LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500)
      FOR UPDATE SKIP LOCKED)
  RETURNING q.path;
$function$;
REVOKE ALL ON FUNCTION public.chat_attachment_gc_claim(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chat_attachment_gc_claim(integer) TO service_role;

-- `p_error` NULL = pliki usunięte, pozycje znikają z kolejki. Inaczej zostają
-- do ponowienia z opisem błędu.
CREATE OR REPLACE FUNCTION public.chat_attachment_gc_settle(p_paths text[], p_error text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF p_error IS NULL THEN
    DELETE FROM public.chat_attachment_gc_queue WHERE path = ANY (p_paths);
  ELSE
    UPDATE public.chat_attachment_gc_queue SET last_error = left(p_error, 500) WHERE path = ANY (p_paths);
  END IF;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;
REVOKE ALL ON FUNCTION public.chat_attachment_gc_settle(text[], text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chat_attachment_gc_settle(text[], text) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Magazyn: kto wgrywa i kto czyta.
-- ---------------------------------------------------------------------------
-- Limity liczy serwer: 60 plików na minutę w jednej rozmowie. Bez tego warunku
-- w polityce limit z RPC obowiązywał tylko tego, kto RPC wywołał.
CREATE OR REPLACE FUNCTION public.chat_can_upload_attachment(p_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
  v_parts text[] := string_to_array(p_name, '/');
  v_folder text;
BEGIN
  IF v_uid IS NULL OR cardinality(v_parts) <> 4
     OR v_parts[1] <> v_tenant::text OR v_parts[3] <> v_uid::text
     OR v_parts[2] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR v_parts[4] = '' THEN
    RETURN false;
  END IF;
  IF NOT public.is_tenant_conversation_member(v_parts[2]::uuid, v_uid)
     OR NOT public._chat_module_enabled(v_tenant) THEN
    RETURN false;
  END IF;
  v_folder := v_parts[1] || '/' || v_parts[2] || '/' || v_parts[3] || '/';
  RETURN (SELECT count(*) FROM (
            SELECT 1 FROM storage.objects o
             WHERE o.bucket_id = 'chat-attachments'
               AND o.name LIKE v_folder || '%'
               AND o.created_at > now() - interval '1 minute'
             LIMIT 60) recent) < 60;
END;
$function$;
REVOKE ALL ON FUNCTION public.chat_can_upload_attachment(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_can_upload_attachment(text) TO authenticated, service_role;

-- Plik widzi ten, kto widzi wiadomość: uczestnik, od chwili dołączenia albo
-- ostatniego wyczyszczenia, dopóki wiadomość istnieje. Nadawca widzi też własny
-- plik przed wysłaniem.
CREATE OR REPLACE FUNCTION public.chat_can_read_attachment(p_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
  v_parts text[] := string_to_array(p_name, '/');
  v_conv uuid;
  v_since timestamptz;
BEGIN
  IF v_uid IS NULL OR cardinality(v_parts) <> 4 OR v_parts[1] <> v_tenant::text
     OR v_parts[2] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RETURN false;
  END IF;
  v_conv := v_parts[2]::uuid;
  SELECT COALESCE(cp.cleared_before, '-infinity'::timestamptz) INTO v_since
    FROM public.conversation_participants cp
   WHERE cp.conversation_id = v_conv AND cp.user_id = v_uid AND cp.tenant_id = v_tenant;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_parts[3] = v_uid::text THEN RETURN true; END IF;
  RETURN EXISTS (
      SELECT 1 FROM public.messages m
       WHERE m.attachment_path = p_name AND m.conversation_id = v_conv
         AND m.created_at >= v_since AND (m.expires_at IS NULL OR m.expires_at > now()))
    OR EXISTS (
      SELECT 1 FROM public.messages m
       WHERE m.attachments IS NOT NULL
         AND m.attachments @> jsonb_build_array(jsonb_build_object('path', p_name))
         AND m.conversation_id = v_conv
         AND m.created_at >= v_since AND (m.expires_at IS NULL OR m.expires_at > now()));
END;
$function$;
REVOKE ALL ON FUNCTION public.chat_can_read_attachment(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_can_read_attachment(text) TO authenticated, service_role;

DROP POLICY IF EXISTS "chat attachments member read" ON storage.objects;
CREATE POLICY "chat attachments member read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'chat-attachments'
         AND (storage.foldername(name))[1] = (SELECT public.current_tenant_id())::text
         AND public.chat_can_read_attachment(name));

DROP POLICY IF EXISTS "chat attachments member upload" ON storage.objects;
CREATE POLICY "chat attachments member upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-attachments'
              AND (storage.foldername(name))[1] = (SELECT public.current_tenant_id())::text
              AND (storage.foldername(name))[3] = (SELECT auth.uid())::text
              AND public.chat_can_upload_attachment(name));

DROP POLICY IF EXISTS "chat attachments owner delete" ON storage.objects;

-- ---------------------------------------------------------------------------
-- 5. Rezerwacja wysyłki: jeden odczyt limitów na całą paczkę.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chat_reserve_upload(p_files integer, p_bytes bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c_day_kb constant integer := 1048576;  -- 1 GB na dobę
  v_uid uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'chat: authentication required'; END IF;
  IF p_files IS NULL OR p_files NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'chat: invalid attachments';
  END IF;
  IF p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 52428800 THEN
    RAISE EXCEPTION 'chat: attachments too large';
  END IF;

  INSERT INTO public.rate_limits AS r (scope, subject_id, window_start, count)
  VALUES ('chat_upload', v_uid::text, date_trunc('minute', now()), p_files)
  ON CONFLICT (scope, subject_id, window_start) DO UPDATE SET count = r.count + EXCLUDED.count
  RETURNING r.count INTO v_count;
  IF v_count > 60 THEN RAISE EXCEPTION 'chat: upload rate limited'; END IF;

  INSERT INTO public.rate_limits AS r (scope, subject_id, window_start, count)
  VALUES ('chat_upload_kb', v_uid::text, date_trunc('day', now()), ceil(p_bytes / 1024.0)::integer)
  ON CONFLICT (scope, subject_id, window_start) DO UPDATE SET count = r.count + EXCLUDED.count
  RETURNING r.count INTO v_count;
  IF v_count > c_day_kb THEN RAISE EXCEPTION 'chat: daily upload limit'; END IF;
END;
$function$;
COMMENT ON FUNCTION public.chat_reserve_upload(integer, bigint) IS
  'Limity wysyłki plików w czacie: 30 plików i 50 MB w paczce, 60 plików na minutę, 1 GB na dobę.';
REVOKE ALL ON FUNCTION public.chat_reserve_upload(integer, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_reserve_upload(integer, bigint) TO authenticated, service_role;

RESET lock_timeout;
