-- migrations-mirror: supabase/migrations/20261223230300_chat_message_integrity.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- pg-harness: exclude
-- (harness klubów nie ma `messages`; zachowanie sprawdza pgTAP:
-- chat_message_integrity_test.sql)
--
-- Czat: wiadomość jest tym, co wysłano, i nikt poza autorem jej nie zmienia.
--
-- DLACZEGO:
--  1. Klient mógł sam podać `created_at`, `edited_at` i `deleted_at`. Data
--     wsteczna omijała limit 30 wiadomości na minutę, data przyszła przypinała
--     rozmowę na górze i przedłużała okno poprawek bez końca.
--  2. Limit na minutę liczył bez blokady, więc równoległe żądania go omijały.
--  3. ADMINISTRATOR I REDAKTOR mogli zmienić treść cudzej wiadomości prywatnej
--     bez śladu i skasować całą rozmowę.
--  4. Treść cofniętej wiadomości zostawała w powiadomieniach i szła potem
--     mailem w podsumowaniu.
--  5. Przeczytanie rozmowy nie oznaczało jej powiadomień jako przeczytanych
--     (regresja z 20260712190000), a licznik nieprzeczytanych zostawał na
--     zawsze po zniknięciu wiadomości z ustawionym czasem życia.
--  6. Blokada w kręgu wyciszała cały krąg; w rozmowie dwóch osób nie zamykała
--     reakcji ani pseudonimów, więc nadal były drogą do osoby, która zablokowała.
--
-- IDEMPOTENTNA. BLOKADY: krótkie (uprawnienia, polityki), lock_timeout 5 s.

SET lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Uprawnienia kolumn: czas i znaczniki ustawia serwer.
-- ---------------------------------------------------------------------------
REVOKE INSERT, UPDATE ON public.messages FROM authenticated;
GRANT INSERT (id, conversation_id, tenant_id, sender_id, kind, body, attachments,
              attachment_path, attachment_name, attachment_mime, attachment_size,
              attachment_duration, reply_to_id, forwarded)
  ON public.messages TO authenticated;
GRANT UPDATE (body, deleted_at, attachment_path, attachment_name, attachment_mime,
              attachment_size, attachment_duration)
  ON public.messages TO authenticated;

REVOKE UPDATE ON public.message_reactions FROM authenticated;
GRANT UPDATE (emoji) ON public.message_reactions TO authenticated;

-- Wiersze z datą z przyszłości: skutek dawnej luki, zawsze na końcu wątku.
UPDATE public.messages SET created_at = now() WHERE created_at > now() + interval '5 minutes';
UPDATE public.conversations SET last_message_at = now() WHERE last_message_at > now() + interval '5 minutes';

DROP POLICY IF EXISTS messages_staff_update ON public.messages;
DROP POLICY IF EXISTS conversations_staff_delete ON public.conversations;
REVOKE DELETE ON public.conversations FROM authenticated;

-- ---------------------------------------------------------------------------
-- 2. Strażnik wysyłki.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_messages_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_recent integer;
  v_kind text;
  v_tenant uuid;
BEGIN
  SELECT c.kind, c.tenant_id INTO v_kind, v_tenant
    FROM public.conversations c WHERE c.id = NEW.conversation_id;

  IF NOT public._chat_module_enabled(v_tenant) THEN
    RAISE EXCEPTION 'chat: module disabled';
  END IF;

  -- Blokada i tryb cichy zamykają rozmowę DWÓCH osób. W kręgu jedna osoba nie
  -- może uciszyć pozostałych: para z blokadą nie dostaje od siebie
  -- powiadomień, a z kręgu można wyjść.
  IF COALESCE(v_kind, 'direct') = 'direct' THEN
    IF public._chat_direct_blocked(NEW.conversation_id, NEW.sender_id) THEN
      RAISE EXCEPTION 'chat: blocked';
    END IF;
    -- Zawężone do uczestników tenanta wiadomości: niespójny legacy wiersz spoza
    -- tenanta nie może wyciszyć cudzego wątku.
    IF EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = NEW.conversation_id
        AND cp.tenant_id = NEW.tenant_id
        AND cp.user_id <> NEW.sender_id
        AND public.chat_allow_messages_from(cp.user_id) = 'nobody'
    ) THEN
      RAISE EXCEPTION 'chat: recipient unavailable';
    END IF;
  END IF;

  -- Wysyłki jednej osoby idą jedna po drugiej, więc limitu nie omija seria
  -- równoległych żądań.
  PERFORM pg_advisory_xact_lock(hashtextextended('chat_send:' || NEW.sender_id::text, 0));
  SELECT count(*) INTO v_recent
  FROM public.messages m
  WHERE m.sender_id = NEW.sender_id
    AND m.created_at > now() - interval '60 seconds';
  IF v_recent >= 30 THEN
    RAISE EXCEPTION 'chat: rate limited';
  END IF;

  RETURN NEW;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Podgląd na liście i powiadomienie.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.messages_after_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_more integer := COALESCE(jsonb_array_length(NEW.attachments), 1) - 1;
BEGIN
  UPDATE public.conversations
     SET last_message_at = NEW.created_at,
         last_message_kind = NEW.kind,
         last_message_preview = CASE
           WHEN NEW.kind = 'text' THEN left(NEW.body, 140)
           WHEN NEW.kind = 'audio' THEN NULL
           ELSE COALESCE(NULLIF(left(NEW.body, 140), ''),
                         left(NEW.attachment_name, 130) || CASE WHEN v_more > 0 THEN ' +' || v_more ELSE '' END)
         END,
         last_message_sender = NEW.sender_id,
         updated_at = now()
   WHERE id = NEW.conversation_id;
  UPDATE public.conversation_participants
     SET unread_count = CASE WHEN user_id = NEW.sender_id THEN 0 ELSE unread_count + 1 END,
         last_read_at = CASE WHEN user_id = NEW.sender_id THEN NEW.created_at ELSE last_read_at END,
         updated_at = now()
   WHERE conversation_id = NEW.conversation_id;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.tg_messages_notify_recipients()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_sender_name text;
  v_body text;
  v_body_pl text;
  v_body_en text;
  v_files integer := COALESCE(jsonb_array_length(NEW.attachments), 1);
  v_href text;
  v_mention_href text;
  v_mentions text;
  v_kind text;
  v_ttl integer;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT c.kind, c.message_ttl_seconds INTO v_kind, v_ttl
    FROM public.conversations c WHERE c.id = NEW.conversation_id;

  SELECT COALESCE(NULLIF(TRIM(p.display_name), ''),
                  NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'Ktoś')
    INTO v_sender_name
    FROM public.profiles p
   WHERE p.id = NEW.sender_id;
  IF v_sender_name IS NULL THEN v_sender_name := 'Ktoś'; END IF;

  v_body := NULLIF(TRIM(NEW.body), '');
  IF length(v_body) > 140 THEN v_body := left(v_body, 137) || '…'; END IF;
  IF v_ttl IS NOT NULL THEN
    -- Znikające wiadomości: powiadomienie NIE utrwala treści (notifications
    -- nie mają TTL). Generyczny podgląd - odbiorca i tak zobaczy treść w czacie
    -- dopóki nie wygaśnie.
    v_body_pl := 'Nowa wiadomość';
    v_body_en := 'New message';
  ELSIF NEW.kind = 'image' THEN
    v_body_pl := '📷 ' || COALESCE(v_body, CASE WHEN v_files > 1 THEN 'Zdjęcia: ' || v_files ELSE 'Zdjęcie' END);
    v_body_en := '📷 ' || COALESCE(v_body, CASE WHEN v_files > 1 THEN 'Photos: ' || v_files ELSE 'Photo' END);
  ELSIF NEW.kind = 'file' THEN
    v_body_pl := '📎 ' || COALESCE(v_body, CASE WHEN v_files > 1 THEN 'Pliki: ' || v_files END, NEW.attachment_name, 'Plik');
    v_body_en := '📎 ' || COALESCE(v_body, CASE WHEN v_files > 1 THEN 'Files: ' || v_files END, NEW.attachment_name, 'File');
  ELSIF NEW.kind = 'audio' THEN
    v_body_pl := '🎤 Wiadomość głosowa';
    v_body_en := '🎤 Voice message';
  ELSE
    v_body_pl := COALESCE(v_body, '…');
    v_body_en := v_body_pl;
  END IF;

  v_href := '/messages?c=' || NEW.conversation_id::text;
  v_mention_href := v_href || '&m=' || NEW.id::text;

  -- Wzmianki tylko w kręgu: w rozmowie dwóch osób jedyny możliwy adresat i tak
  -- dostaje powiadomienie o wiadomości, a wzmianka omijałaby jego wyciszenie.
  -- Do `process_mentions` trafia lista slugów OBECNYCH uczestników, nigdy
  -- surowa treść - osoba spoza kręgu nie dostaje ani powiadomienia, ani
  -- krawędzi w grafie, ani zdarzenia na szynie.
  IF v_kind = 'group' AND NEW.body IS NOT NULL AND position('@' in NEW.body) > 0 THEN
    BEGIN
      SELECT string_agg('@' || t.slug, ' ') INTO v_mentions
        FROM (
          SELECT p.slug
            FROM regexp_matches(
                   NEW.body,
                   '(?:^|[^a-zA-Z0-9@._-])@([a-zA-Z0-9][a-zA-Z0-9_-]{1,63})',
                   'g'
                 ) WITH ORDINALITY AS m(parts, n)
            JOIN public.profiles p
              ON p.slug = lower(m.parts[1])
             AND p.tenant_id = NEW.tenant_id
            JOIN public.conversation_participants cp
              ON cp.conversation_id = NEW.conversation_id
             AND cp.user_id = p.id
             AND cp.tenant_id = NEW.tenant_id
           WHERE p.id <> NEW.sender_id
             AND NOT public.is_blocked_pair(NEW.sender_id, p.id)
             -- Kto wyciszył krąg, dostaje najwyżej pięć wzmianek z niego na
             -- pięć minut. Bez tego jedna osoba zasypuje wyciszonego tyloma
             -- powiadomieniami, ile wyśle wiadomości.
             AND (cp.muted_until IS NULL OR cp.muted_until <= now()
                  OR (SELECT count(*) FROM public.notifications n
                       WHERE n.user_id = cp.user_id
                         AND n.tenant_id = cp.tenant_id
                         AND n.created_at > now() - interval '5 minutes'
                         AND n.kind = 'message'
                         AND n.icon = 'at-sign'
                         AND split_part(n.href, '&m=', 1) = v_href) < 5)
           GROUP BY p.slug
           -- `process_mentions` obsługuje dziesięć slugów bez ustalonej
           -- kolejności, więc dziesięć PIERWSZYCH w treści wybieramy tutaj.
           ORDER BY min(m.n)
           LIMIT 10
        ) t;

      IF v_mentions IS NOT NULL THEN
        PERFORM public.process_mentions(
          NEW.tenant_id, 'message', NEW.id::text, v_mentions, NEW.sender_id,
          'message', v_mention_href
        );
      END IF;
    EXCEPTION WHEN OTHERS THEN
      -- Wzmianka nie może zatrzymać wysłania wiadomości.
      RAISE WARNING 'chat: mention fan-out failed: %', SQLERRM;
    END;
  END IF;

  BEGIN
    INSERT INTO public.notifications
      (user_id, tenant_id, kind, title_pl, title_en, body_pl, body_en, href, icon, meta)
    SELECT cp.user_id,
           cp.tenant_id,
           'message',
           v_sender_name,
           v_sender_name,
           v_body_pl,
           v_body_en,
           v_href,
           'MessagesSquare',
           -- Po tym cofnięcie wysłania i skasowanie konta znajdują swoje wiersze.
           jsonb_build_object('message_id', NEW.id, 'actor_id', NEW.sender_id)
      FROM public.conversation_participants cp
      JOIN public.profiles pr
        ON pr.id = cp.user_id
       AND pr.tenant_id = cp.tenant_id
      LEFT JOIN public.notification_preferences np ON np.user_id = cp.user_id
     WHERE cp.conversation_id = NEW.conversation_id
       AND cp.tenant_id = NEW.tenant_id
       AND cp.user_id <> NEW.sender_id
       AND (cp.muted_until IS NULL OR cp.muted_until <= now())
       AND COALESCE(np.enabled_message, true) = true
       -- W kręgu osoby z blokadą nie dostają od siebie powiadomień.
       AND (v_kind <> 'group' OR NOT public.is_blocked_pair(NEW.sender_id, cp.user_id))
       -- Jedno powiadomienie na osobę i wiadomość: kto dostał wzmiankę, nie
       -- dostaje drugiego wiersza. Okno czasu trzyma zapytanie na indeksie
       -- (user_id, tenant_id, created_at).
       AND NOT EXISTS (
         SELECT 1 FROM public.notifications n
          WHERE n.user_id = cp.user_id
            AND n.tenant_id = cp.tenant_id
            AND n.created_at >= now() - interval '1 minute'
            AND n.kind = 'message'
            AND n.href = v_mention_href
       );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'chat: message notification fan-out failed: %', SQLERRM;
  END;

  RETURN NEW;
END;
$function$;

-- Cofnięta wiadomość znika też z powiadomień (i z podsumowania e-mail).
-- Powiadomienie powstaje w tej samej transakcji co wiadomość, więc ma ten sam
-- czas - równość trzyma odczyt na indeksie i łapie wiersze sprzed `meta`.
CREATE OR REPLACE FUNCTION public.messages_after_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
    UPDATE public.conversations
    SET last_message_kind = 'deleted', last_message_preview = NULL, updated_at = now()
    WHERE id = NEW.conversation_id
      AND last_message_at = NEW.created_at
      AND last_message_sender = NEW.sender_id;
    IF FOUND THEN
      UPDATE public.conversation_participants SET updated_at = now()
      WHERE conversation_id = NEW.conversation_id;
    END IF;

    DELETE FROM public.notifications n
     USING public.conversation_participants cp
     WHERE cp.conversation_id = NEW.conversation_id
       AND n.user_id = cp.user_id
       AND n.tenant_id = cp.tenant_id
       AND n.created_at = NEW.created_at
       AND n.kind = 'message'
       AND split_part(n.href, '&m=', 1) = '/messages?c=' || NEW.conversation_id::text
       AND COALESCE(n.meta ->> 'message_id', NEW.id::text) = NEW.id::text;
  END IF;
  RETURN NEW;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Przeczytane i dostarczone.
-- ---------------------------------------------------------------------------
-- Otwarte okna rozmówców słuchają wiersza rozmowy, nie cudzych wierszy
-- uczestnictwa. Kto wyłączył potwierdzenia, nie wysyła żadnego sygnału.
CREATE OR REPLACE FUNCTION public.mark_conversation_read(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
BEGIN
  UPDATE public.conversation_participants cp
  SET unread_count = 0, last_read_at = now(), updated_at = now()
  WHERE cp.conversation_id = p_conversation_id
    AND cp.user_id = v_uid
    AND cp.tenant_id = v_tenant
    AND (cp.unread_count > 0
         OR cp.last_read_at IS NULL
         OR cp.last_read_at < (SELECT c.last_message_at FROM public.conversations c WHERE c.id = p_conversation_id));
  IF FOUND AND public.chat_read_receipts_enabled(v_uid) THEN
    UPDATE public.conversations SET updated_at = now() WHERE id = p_conversation_id;
  END IF;

  UPDATE public.notifications n
     SET read_at = now()
   WHERE n.user_id = v_uid
     AND n.tenant_id = v_tenant
     AND n.read_at IS NULL
     AND n.kind = 'message'
     AND split_part(n.href, '&m=', 1) = '/messages?c=' || p_conversation_id::text;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_conversations_delivered()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ids uuid[];
BEGIN
  WITH acked AS (
    UPDATE public.conversation_participants cp
       SET last_delivered_at = c.last_message_at,
           updated_at = now()
      FROM public.conversations c
     WHERE c.id = cp.conversation_id
       AND cp.user_id = v_uid
       AND cp.tenant_id = public.current_tenant_id()
       AND c.last_message_at IS NOT NULL
       AND (cp.last_delivered_at IS NULL OR cp.last_delivered_at < c.last_message_at)
    RETURNING cp.conversation_id, c.last_message_sender
  )
  SELECT array_agg(a.conversation_id) INTO v_ids
    FROM acked a WHERE a.last_message_sender IS DISTINCT FROM v_uid;
  IF v_ids IS NOT NULL AND public.chat_read_receipts_enabled(v_uid) THEN
    UPDATE public.conversations SET updated_at = now() WHERE id = ANY (v_ids);
  END IF;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Znikające wiadomości: licznik i pliki.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chat_purge_expired_messages()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_count integer;
  v_conv uuid;
  v_convs uuid[];
  v_last record;
BEGIN
  -- Pliki po terminie przechowywania - ten sam rytm (co 15 minut).
  PERFORM public.chat_expire_attachments(500);

  WITH gone AS (
    DELETE FROM public.messages
     WHERE expires_at IS NOT NULL AND expires_at < now()
    RETURNING conversation_id
  )
  SELECT count(*), array_agg(DISTINCT conversation_id) INTO v_count, v_convs FROM gone;

  -- Przelicz denormalizowany podgląd z najnowszej OCALAŁEJ wiadomości -
  -- inaczej treść wygasłej wiadomości zostawałaby na wierszu konwersacji.
  FOREACH v_conv IN ARRAY COALESCE(v_convs, '{}'::uuid[]) LOOP
    SELECT m.created_at, m.kind, m.sender_id, m.body, m.attachment_name
      INTO v_last
      FROM public.messages m
     WHERE m.conversation_id = v_conv
       AND m.deleted_at IS NULL
       AND (m.expires_at IS NULL OR m.expires_at >= now())
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT 1;

    IF FOUND THEN
      UPDATE public.conversations c
         SET last_message_at = v_last.created_at,
             last_message_kind = v_last.kind,
             last_message_sender = v_last.sender_id,
             last_message_preview = CASE
               WHEN v_last.kind = 'text' THEN left(v_last.body, 140)
               WHEN v_last.kind = 'audio' THEN NULL
               ELSE COALESCE(NULLIF(left(v_last.body, 140), ''), v_last.attachment_name)
             END
       WHERE c.id = v_conv;
    ELSE
      UPDATE public.conversations c
         SET last_message_kind = NULL,
             last_message_preview = NULL,
             last_message_sender = NULL
       WHERE c.id = v_conv;
    END IF;

    -- Nieprzeczytane, których już nie ma, nie trzymają licznika.
    UPDATE public.conversation_participants cp
       SET unread_count = LEAST(cp.unread_count, (
             SELECT count(*) FROM public.messages m
              WHERE m.conversation_id = cp.conversation_id
                AND m.sender_id <> cp.user_id
                AND m.created_at > GREATEST(cp.last_read_at, cp.cleared_before, '-infinity'::timestamptz))),
           updated_at = now()
     WHERE cp.conversation_id = v_conv AND cp.unread_count > 0;
  END LOOP;

  -- Notyfikacje 'message' rozmów z włączonym TTL nie powinny przetrwać dłużej
  -- niż samo okno znikania (obrona w głąb - fan-out i tak już nie zapisuje
  -- treści dla takich rozmów). Wzmianki mają w adresie dodatkowo `&m=<id>`;
  -- porównanie części przed `&m=` zostaje równością, więc złączenie dalej może
  -- iść po haszu, a nie parami powiadomienie x rozmowa.
  DELETE FROM public.notifications n
   USING public.conversations c
   WHERE n.kind = 'message'
     AND c.message_ttl_seconds IS NOT NULL
     AND split_part(n.href, '&m=', 1) = '/messages?c=' || c.id::text
     AND n.created_at < now() - make_interval(secs => c.message_ttl_seconds);

  RETURN v_count;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Blokada zamyka też reakcje i pseudonimy w rozmowie dwóch osób.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.message_reactions_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  SELECT m.conversation_id, m.tenant_id INTO NEW.conversation_id, NEW.tenant_id
    FROM public.messages m WHERE m.id = NEW.message_id;
  IF NEW.conversation_id IS NULL THEN RAISE EXCEPTION 'chat: message missing'; END IF;
  IF public._chat_direct_blocked(NEW.conversation_id, NEW.user_id) THEN
    RAISE EXCEPTION 'chat: blocked';
  END IF;
  -- Reakcja to emoji, nie kanał na krótki tekst (litery łacińskie i cyrylica).
  IF NEW.emoji ~ '[A-Za-z\u00C0-\u024F\u0400-\u04FF]' THEN
    RAISE EXCEPTION 'chat: invalid reaction' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS message_reactions_before_insert_trg ON public.message_reactions;
CREATE TRIGGER message_reactions_before_insert_trg
  BEFORE INSERT OR UPDATE ON public.message_reactions
  FOR EACH ROW EXECUTE FUNCTION public.message_reactions_before_insert();

CREATE OR REPLACE FUNCTION public.chat_set_nickname(p_conversation_id uuid, p_user_id uuid, p_nickname text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
  v_nick text := NULLIF(btrim(COALESCE(p_nickname,'')),'');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'chat: authentication required'; END IF;
  IF v_nick IS NOT NULL AND char_length(v_nick) > 60 THEN
    RAISE EXCEPTION 'chat: nickname too long';
  END IF;
  IF NOT public.is_tenant_conversation_member(p_conversation_id, v_uid) THEN
    RAISE EXCEPTION 'chat: not a member';
  END IF;
  IF public._chat_direct_blocked(p_conversation_id, v_uid) THEN
    RAISE EXCEPTION 'chat: blocked';
  END IF;

  IF v_nick IS NULL THEN
    DELETE FROM public.conversation_nicknames
     WHERE conversation_id = p_conversation_id AND user_id = p_user_id;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.conversation_participants
     WHERE conversation_id = p_conversation_id
       AND user_id = p_user_id
       AND tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'chat: target not a member';
  END IF;

  INSERT INTO public.conversation_nicknames
    (conversation_id, user_id, tenant_id, nickname, set_by)
  VALUES
    (p_conversation_id, p_user_id, v_tenant, v_nick, v_uid)
  ON CONFLICT (conversation_id, user_id)
  DO UPDATE SET nickname = EXCLUDED.nickname,
                set_by = EXCLUDED.set_by,
                updated_at = now();
END;
$function$;

RESET lock_timeout;
