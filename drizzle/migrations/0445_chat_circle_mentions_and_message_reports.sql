-- migrations-mirror: supabase/migrations/20261221180000_chat_circle_mentions_and_message_reports.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- pg-harness: exclude
-- (harness klubow nie ma tabel `messages`, `conversations` i `user_reports`;
-- `club_report_content` i `admin_club_moderation_log` z tego pliku sprawdza pgTAP)
--
-- Kręgi (rozmowy grupowe): wzmianki @osoba oraz zgłoszenie pojedynczej
-- wiadomości do moderacji najemcy.
--
-- DLACZEGO:
--  1. Wzmianki w czacie liczył osobny wyzwalacz `trg_messages_cohesion`
--     (20260711220719) i miał dwie wady. Po pierwsze przeciek: @slug w KAŻDEJ
--     rozmowie powiadamiał każdy profil najemcy, także osobę spoza rozmowy
--     (z identyfikatorem cudzej rozmowy w adresie) i osobę z pary zablokowanej.
--     Po drugie cichą utratę: zwykłe powiadomienie o wiadomości ma ten sam
--     rodzaj i adres, więc 5-minutowy dedup `enqueue_notification` połykał
--     wzmiankę u każdego, kto nie wyciszył kręgu.
--  2. Zgłosić dało się tylko osobę, bez wskazania wiadomości. Cofnięcie
--     wiadomości kasuje treść, a tryb znikający usuwa wiersz, więc dowód ginął.
--
-- CO SIĘ ZMIENIA:
--  * wzmianki liczy `tg_messages_notify_recipients`, wyłącznie w kręgach
--    i wyłącznie dla obecnych uczestników spoza par zablokowanych; adres
--    `/messages?c=<rozmowa>&m=<wiadomość>` jest unikalny dla wiadomości;
--    wzmianka przebija wyciszenie KRĘGU, ale nie globalny wyłącznik
--    powiadomień o wiadomościach (`enabled_message`) i najwyżej pięć razy na
--    pięć minut - adres unikalny dla wiadomości zdejmuje dedup, który dotąd
--    jako jedyny chronił wyciszonego przed serią; jedna osoba dostaje jedno
--    powiadomienie na wiadomość (wzmianka ZAMIAST zwykłego);
--  * `process_mentions` i `club_mention_visible_to` pozostają bez zmian;
--  * `user_reports` dostaje opcjonalne wskazanie wiadomości i jej kopię,
--    a zgłoszenia obsługuje ta sama kolejka moderacji co dotąd;
--  * `report_user` i `club_report_content` szukają otwartego zgłoszenia tylko
--    wśród zgłoszeń OSÓB - inaczej zgłoszona wiadomość połykałaby zgłoszenie
--    osoby albo wpisu w klubie. `club_report_content` wychodzi z wersji
--    z 20261221120100 (wpis chroniony nie zdradza autora) - NIE z 20260808200000;
--  * kolejka zgłoszeń i dziennik moderacji klubu nie mówią osobie z redakcji,
--    kto zgłosił JĄ samą.
--
-- KOPIA TREŚCI A ROZMOWY ZNIKAJĄCE. Kopia zgłoszonej wiadomości ŚWIADOMIE
-- przeżywa termin znikania i cofnięcie wysłania: bez niej autor usuwa dowód,
-- zanim moderator otworzy zgłoszenie. Zakres jest najmniejszy z możliwych:
-- jedna wiadomość, wskazana przez uczestnika, który ją widział, bez ścieżki do
-- pliku, czytelna tylko dla ról, które i tak czytają wiadomości. Zgłoszenie
-- znika razem z kontem zgłaszającego albo zgłoszonego (FK CASCADE), poza tym
-- żyje tak długo jak pozostałe zgłoszenia. Pole `expires_at` w kopii oznacza
-- treść z rozmowy znikającej, więc regułę kasowania da się dodać później bez
-- zgadywania, których wierszy dotyczy.
--
-- IDEMPOTENTNA: CREATE OR REPLACE, DROP ... IF EXISTS, ADD COLUMN IF NOT EXISTS.
-- BLOKADY: ALTER TABLE na `user_reports` (mała tabela, kolumny bez wartości
-- domyślnej, więc bez przepisywania) i DROP TRIGGER na gorącej `messages` biorą
-- ACCESS EXCLUSIVE do końca partii. DROP TRIGGER stoi na KOŃCU pliku, żeby
-- trzymał czat najkrócej, a `lock_timeout` 5 s nie pozwala migracji ustawić się
-- w kolejce przed czytelnikami czatu (55P03 = właściciel ponawia, RUNBOOK §6.2).

-- ---------------------------------------------------------------------------
-- 1. Powiadomienia o wiadomości: wzmianki w kręgu, potem zwykły rozdzielnik
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_messages_notify_recipients()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_sender_name text;
  v_preview text;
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

  SELECT COALESCE(NULLIF(TRIM(p.display_name), ''), 'Ktoś')
    INTO v_sender_name
    FROM public.profiles p
   WHERE p.id = NEW.sender_id;
  IF v_sender_name IS NULL THEN v_sender_name := 'Ktoś'; END IF;

  IF v_ttl IS NOT NULL THEN
    -- Znikające wiadomości: powiadomienie NIE utrwala treści (notifications
    -- nie mają TTL). Generyczny podgląd - odbiorca i tak zobaczy treść w czacie
    -- dopóki nie wygaśnie.
    v_preview := 'Nowa wiadomość';
  ELSIF NEW.kind = 'image' THEN
    v_preview := '📷 ' || COALESCE(NULLIF(TRIM(NEW.body), ''), 'Zdjęcie');
  ELSIF NEW.kind = 'file' THEN
    v_preview := '📎 ' || COALESCE(NULLIF(TRIM(NEW.body), ''), NEW.attachment_name, 'Plik');
  ELSIF NEW.kind = 'audio' THEN
    v_preview := '🎤 Wiadomość głosowa';
  ELSE
    v_preview := COALESCE(NULLIF(TRIM(NEW.body), ''), '…');
    IF length(v_preview) > 140 THEN
      v_preview := left(v_preview, 137) || '…';
    END IF;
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
    INSERT INTO public.notifications (user_id, tenant_id, kind, title_pl, title_en, body_pl, body_en, href, icon)
    SELECT cp.user_id,
           cp.tenant_id,
           'message',
           v_sender_name,
           v_sender_name,
           v_preview,
           v_preview,
           v_href,
           'MessagesSquare'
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

REVOKE ALL ON FUNCTION public.tg_messages_notify_recipients() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tg_messages_notify_recipients() TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Sprzątanie rozmów znikających obejmuje także powiadomienia o wzmiankach
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chat_purge_expired_messages()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_count integer;
  v_conv record;
  v_last record;
BEGIN
  -- Rozmowy dotknięte purgem (do przeliczenia podglądu).
  CREATE TEMP TABLE _purged_convs ON COMMIT DROP AS
  SELECT DISTINCT conversation_id
    FROM public.messages
   WHERE expires_at IS NOT NULL AND expires_at < now();

  DELETE FROM public.messages
   WHERE expires_at IS NOT NULL AND expires_at < now();
  GET DIAGNOSTICS v_count = ROW_COUNT;

  -- Przelicz denormalizowany podgląd z najnowszej OCALAŁEJ wiadomości -
  -- inaczej treść wygasłej wiadomości zostawałaby na wierszu konwersacji.
  FOR v_conv IN SELECT conversation_id FROM _purged_convs LOOP
    SELECT m.created_at, m.kind, m.sender_id, m.body, m.attachment_name
      INTO v_last
      FROM public.messages m
     WHERE m.conversation_id = v_conv.conversation_id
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
       WHERE c.id = v_conv.conversation_id;
    ELSE
      UPDATE public.conversations c
         SET last_message_kind = NULL,
             last_message_preview = NULL,
             last_message_sender = NULL
       WHERE c.id = v_conv.conversation_id;
    END IF;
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

REVOKE ALL ON FUNCTION public.chat_purge_expired_messages() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chat_purge_expired_messages() TO service_role;

-- ---------------------------------------------------------------------------
-- 3. user_reports: opcjonalne wskazanie wiadomości i jej kopia
-- ---------------------------------------------------------------------------
-- Bez klucza obcego do messages: zgłoszenie musi przetrwać usunięcie wiersza
-- wiadomości przez tryb znikający.
SET lock_timeout = '5s';
ALTER TABLE public.user_reports
  ADD COLUMN IF NOT EXISTS message_id uuid,
  ADD COLUMN IF NOT EXISTS conversation_id uuid,
  ADD COLUMN IF NOT EXISTS message_snapshot jsonb;

ALTER TABLE public.user_reports DROP CONSTRAINT IF EXISTS user_reports_message_check;
ALTER TABLE public.user_reports ADD CONSTRAINT user_reports_message_check CHECK (
  (message_id IS NULL AND conversation_id IS NULL AND message_snapshot IS NULL)
  OR (message_id IS NOT NULL AND conversation_id IS NOT NULL
      AND message_snapshot IS NOT NULL AND jsonb_typeof(message_snapshot) = 'object')
);

CREATE UNIQUE INDEX IF NOT EXISTS user_reports_reporter_message_uidx
  ON public.user_reports (reporter_id, message_id)
  WHERE message_id IS NOT NULL;

COMMENT ON COLUMN public.user_reports.message_id IS
  'Zgłoszona wiadomość czatu (bez FK - zgłoszenie przeżywa usunięcie wiadomości).';
COMMENT ON COLUMN public.user_reports.conversation_id IS
  'Rozmowa, z której pochodzi zgłoszona wiadomość (bez FK - jak message_id).';
COMMENT ON COLUMN public.user_reports.message_snapshot IS
  'Kopia wiadomości z chwili zgłoszenia, świadomie trwalsza niż cofnięcie wysłania i tryb znikający (dowód dla moderacji; expires_at w kopii oznacza treść z rozmowy znikającej). Bez ścieżki do pliku. Odczyt wyłącznie przez admin_list_user_reports i wyłącznie dla ról czytających wiadomości.';

-- ---------------------------------------------------------------------------
-- 4. Zgłoszenie wiadomości
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.report_chat_message(
  p_message_id uuid,
  p_reason text,
  p_details text DEFAULT NULL
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_msg record;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'reports: authentication required';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN
     ('spam', 'harassment', 'impersonation', 'inappropriate', 'other') THEN
    RAISE EXCEPTION 'reports: invalid reason';
  END IF;

  SELECT p.tenant_id INTO v_tenant FROM public.profiles p WHERE p.id = v_uid;
  IF p_message_id IS NULL OR v_tenant IS NULL THEN
    RAISE EXCEPTION 'reports: message not available';
  END IF;

  -- Szeregujemy zgłoszenia jednej osoby: limit i duplikat liczą się bez wyścigu.
  PERFORM pg_advisory_xact_lock(hashtextextended('user_reports:' || v_uid::text, 0));

  -- Ta sama osoba zgłasza tę samą wiadomość raz, także po rozstrzygnięciu.
  SELECT r.id INTO v_id
    FROM public.user_reports r
   WHERE r.reporter_id = v_uid AND r.message_id = p_message_id;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  -- Widoczność jak w polityce messages_member_select. Jeden komunikat na każdy
  -- powód odmowy, żeby wywołanie nie służyło do sprawdzania cudzych wiadomości.
  SELECT m.id, m.conversation_id, m.sender_id, m.kind, m.body,
         m.attachment_name, m.attachment_mime, m.attachment_size, m.attachment_duration,
         m.created_at, m.edited_at, m.expires_at, m.forwarded, c.kind AS conversation_kind
    INTO v_msg
    FROM public.messages m
    JOIN public.conversations c
      ON c.id = m.conversation_id AND c.tenant_id = v_tenant
    JOIN public.conversation_participants cp
      ON cp.conversation_id = m.conversation_id
     AND cp.user_id = v_uid
     AND cp.tenant_id = v_tenant
   WHERE m.id = p_message_id
     AND m.tenant_id = v_tenant
     AND m.deleted_at IS NULL
     AND (m.expires_at IS NULL OR m.expires_at > now())
     AND m.created_at >= COALESCE(cp.cleared_before, '-infinity'::timestamptz);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'reports: message not available';
  END IF;
  IF v_msg.sender_id = v_uid THEN
    RAISE EXCEPTION 'reports: invalid target';
  END IF;

  -- Osobny limit od zgłoszeń osób: jedna fala spamu to zwykle kilka wiadomości.
  IF (SELECT count(*) FROM public.user_reports r
       WHERE r.reporter_id = v_uid
         AND r.message_id IS NOT NULL
         AND r.created_at > now() - interval '1 day') >= 10 THEN
    RAISE EXCEPTION 'reports: rate limited';
  END IF;

  -- Bez ścieżki w magazynie plików: plik znika razem z cofnięciem wiadomości,
  -- a moderator spoza rozmowy i tak nie ma do niego prawa odczytu.
  INSERT INTO public.user_reports
    (tenant_id, reporter_id, reported_id, reason, details,
     message_id, conversation_id, message_snapshot)
  VALUES (
    v_tenant, v_uid, v_msg.sender_id, p_reason,
    NULLIF(left(btrim(COALESCE(p_details, ''), E' \t\r\n'), 1000), ''),
    v_msg.id, v_msg.conversation_id,
    jsonb_strip_nulls(jsonb_build_object(
      'kind', v_msg.kind,
      'body', v_msg.body,
      'attachment_name', v_msg.attachment_name,
      'attachment_mime', v_msg.attachment_mime,
      'attachment_size', v_msg.attachment_size,
      'attachment_duration', v_msg.attachment_duration,
      'sent_at', v_msg.created_at,
      'edited_at', v_msg.edited_at,
      'expires_at', v_msg.expires_at,
      'forwarded', v_msg.forwarded,
      'conversation_kind', v_msg.conversation_kind
    ))
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.report_chat_message(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_chat_message(uuid, text, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.report_chat_message(uuid, text, text) IS
  'Zgłoszenie jednej wiadomości czatu do moderacji najemcy: tylko uczestnik rozmowy, tylko cudza widoczna wiadomość, kopia treści w user_reports, 10 na dobę.';

-- ---------------------------------------------------------------------------
-- 5. report_user: zgłoszenia wiadomości nie zjadają limitu ani duplikatu osób
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.report_user(p_user_id uuid, p_reason text, p_details text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_target_tenant uuid;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'reports: authentication required';
  END IF;
  IF p_user_id IS NULL OR p_user_id = v_uid THEN
    RAISE EXCEPTION 'reports: invalid target';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN
     ('spam', 'harassment', 'impersonation', 'inappropriate', 'other') THEN
    RAISE EXCEPTION 'reports: invalid reason';
  END IF;

  SELECT tenant_id INTO v_tenant FROM public.profiles WHERE id = v_uid;
  SELECT tenant_id INTO v_target_tenant FROM public.profiles WHERE id = p_user_id;
  IF v_tenant IS NULL OR v_target_tenant IS NULL OR v_tenant <> v_target_tenant THEN
    RAISE EXCEPTION 'reports: target not available';
  END IF;

  -- Dedup: jedno otwarte zgłoszenie pary wystarczy (zwracamy istniejące).
  SELECT id INTO v_id FROM public.user_reports
   WHERE reporter_id = v_uid AND reported_id = p_user_id AND status = 'open'
     AND message_id IS NULL;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  IF (SELECT count(*) FROM public.user_reports
       WHERE reporter_id = v_uid
         AND message_id IS NULL
         AND created_at > now() - interval '1 day') >= 5 THEN
    RAISE EXCEPTION 'reports: rate limited';
  END IF;

  INSERT INTO public.user_reports (tenant_id, reporter_id, reported_id, reason, details)
  VALUES (v_tenant, v_uid, p_user_id, p_reason,
          NULLIF(left(btrim(COALESCE(p_details, '')), 1000), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.report_user(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_user(uuid, text, text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. club_report_content: zgłoszona wiadomość nie połyka zgłoszenia wpisu
-- ---------------------------------------------------------------------------
-- Jedyna zmiana wobec 20261221120100: `ur.message_id IS NULL` w szukaniu
-- otwartego zgłoszenia pary. Bez niej wpis w klubie zgłoszony po wiadomości
-- tej samej osoby nie trafiałby do kolejki, a wołający dostawałby identyfikator
-- zgłoszenia prywatnej wiadomości. Starsze ciało (20260808200000) oddawałoby
-- zgłaszającemu autora wpisu z aliasem - kto kopiuje tę funkcję, kopiuje stąd.
CREATE OR REPLACE FUNCTION public.club_report_content(p_target_type text, p_target_id uuid, p_reason text, p_details text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_tenant   uuid;
  v_club     uuid;
  v_group    uuid;
  v_author   uuid;
  v_caps     record;
  v_report   uuid;
  v_hidden   boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'clubs: authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_target_type NOT IN ('thread', 'reply') THEN
    RAISE EXCEPTION 'clubs: invalid target' USING ERRCODE = '22023';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN
     ('spam', 'harassment', 'impersonation', 'inappropriate', 'other') THEN
    RAISE EXCEPTION 'clubs: invalid reason' USING ERRCODE = '22023';
  END IF;

  IF p_target_type = 'thread' THEN
    SELECT t.tenant_id, t.club_id, t.group_id, t.author_id,
           t.is_anonymous
           OR COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) = 'chatham'
      INTO v_tenant, v_club, v_group, v_author, v_hidden
      FROM public.club_threads t
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE t.id = p_target_id;
  ELSE
    SELECT r.tenant_id, r.club_id, t.group_id, r.author_id,
           r.is_anonymous
           OR COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) = 'chatham'
      INTO v_tenant, v_club, v_group, v_author, v_hidden
      FROM public.club_replies r
      JOIN public.club_threads t ON t.id = r.thread_id
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE r.id = p_target_id;
  END IF;

  IF v_club IS NULL THEN
    RAISE EXCEPTION 'clubs: forbidden' USING ERRCODE = '42501';
  END IF;

  -- Zglaszac moze wylacznie ktos, kto ma prawo TO PRZECZYTAC. Bez tego
  -- zgloszenie bylo by wyrocznia istnienia tresci w klubie zamknietym.
  SELECT * INTO v_caps FROM public.club_capabilities(v_club, v_group, v_uid);
  IF NOT COALESCE(v_caps.can_read, false) THEN
    RAISE EXCEPTION 'clubs: forbidden' USING ERRCODE = '42501';
  END IF;

  -- Zgloszenie wlasnego wpisu nie jest zgloszeniem.
  IF v_author IS NOT NULL AND v_author = v_uid THEN
    RAISE EXCEPTION 'clubs: invalid target' USING ERRCODE = '22023';
  END IF;

  -- Kolejka staffu. Wpis osierocony (autor usunal konto) nie ma kogo zglosic,
  -- ale nadal ma byc widoczny dla prowadzacych - dlatego dziennik nizej jest
  -- bezwarunkowy, a ten INSERT nie.
  -- Tak samo wpis z CHRONIONYM autorem: `user_reports` wiaze zgloszenie z osoba
  -- (`reported_id`), a zglaszajacy czyta swoje zgloszenia w eksporcie danych.
  -- Prowadzacy maja wpis w dzienniku klubu, a nazwisko - jak zawsze - wylacznie
  -- przez `club_moderator_reveal_author`, ktore zostawia slad.
  IF v_author IS NOT NULL AND NOT v_hidden THEN
    SELECT ur.id INTO v_report FROM public.user_reports ur
     WHERE ur.reporter_id = v_uid AND ur.reported_id = v_author AND ur.status = 'open'
       AND ur.message_id IS NULL
       AND NOT public.club_report_hides_author(ur.reporter_id, ur.created_at)
     LIMIT 1;
    IF v_report IS NULL THEN
      INSERT INTO public.user_reports (tenant_id, reporter_id, reported_id, reason, details)
      VALUES (v_tenant, v_uid, v_author, p_reason,
              NULLIF(btrim(COALESCE(p_details, '')), ''))
      RETURNING id INTO v_report;
    END IF;
  END IF;

  INSERT INTO public.club_moderation_log (
    tenant_id, club_id, moderator_id, action, target_type, target_id, reason
  ) VALUES (
    v_tenant, v_club, v_uid, 'report', p_target_type, p_target_id,
    p_reason || COALESCE(': ' || NULLIF(btrim(COALESCE(p_details, '')), ''), '')
  );

  RETURN v_report;
END;
$$;

REVOKE ALL ON FUNCTION public.club_report_content(text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_report_content(text, uuid, text, text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Kolejka moderacji: kopia wiadomości i ochrona osoby zgłaszającej
-- ---------------------------------------------------------------------------
-- Zmienia się typ zwracany, więc DROP + CREATE. Nowe kolumny są na końcu.
DROP FUNCTION IF EXISTS public.admin_list_user_reports(text, integer, integer);
CREATE FUNCTION public.admin_list_user_reports(
  p_status text DEFAULT 'open'::text,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
 RETURNS TABLE(
   id uuid, reporter_id uuid, reporter_name text, reported_id uuid, reported_name text,
   reason text, details text, status text, created_at timestamp with time zone,
   resolved_at timestamp with time zone, resolution_note text, total_count bigint,
   message_id uuid, conversation_id uuid, message_snapshot jsonb
 )
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Uprawnienia czytającego liczone RAZ, nie przy każdym wierszu kolejki.
  WITH viewer AS MATERIALIZED (
    SELECT p.id AS uid, p.tenant_id,
           -- Te same role co polityki conversations_staff_read
           -- i messages_staff_read. `is_staff()` obejmuje też autorów, którzy
           -- prywatnych rozmów czytać nie mogą.
           (public.has_role(p.id, 'admin'::public.app_role)
             OR public.has_role(p.id, 'super_admin'::public.app_role)
             OR public.has_role(p.id, 'editor'::public.app_role)) AS reads_messages
      FROM public.profiles p
     WHERE p.id = auth.uid()
       AND public.is_staff()
  )
  SELECT
    r.id,
    -- Osoba z redakcji, której dotyczy zgłoszenie, widzi sam fakt zgłoszenia.
    -- Nie poznaje zgłaszającego: ani wprost, ani z dopisku, ani z cudzej
    -- notatki o rozstrzygnięciu, ani ze wskazania wiadomości (w rozmowie dwóch
    -- osób wskazanie wiadomości JEST wskazaniem osoby, która ją zgłosiła).
    CASE WHEN r.reported_id <> v.uid THEN r.reporter_id END AS reporter_id,
    CASE WHEN r.reported_id <> v.uid
         THEN COALESCE(NULLIF(btrim(pr.display_name), ''), 'User') END AS reporter_name,
    r.reported_id,
    COALESCE(NULLIF(btrim(pd.display_name), ''), 'User') AS reported_name,
    r.reason,
    CASE WHEN r.reported_id <> v.uid THEN r.details END AS details,
    r.status,
    r.created_at,
    r.resolved_at,
    CASE WHEN r.reported_id <> v.uid OR r.resolved_by = v.uid THEN r.resolution_note END AS resolution_note,
    count(*) OVER () AS total_count,
    CASE WHEN r.reported_id <> v.uid THEN r.message_id END AS message_id,
    CASE WHEN r.reported_id <> v.uid AND v.reads_messages THEN r.conversation_id END AS conversation_id,
    CASE WHEN r.reported_id <> v.uid AND v.reads_messages THEN r.message_snapshot END AS message_snapshot
  FROM viewer v
  JOIN public.user_reports r ON r.tenant_id = v.tenant_id
  LEFT JOIN public.profiles pr ON pr.id = r.reporter_id
  LEFT JOIN public.profiles pd ON pd.id = r.reported_id
  WHERE COALESCE(btrim(p_status), '') = '' OR r.status = p_status
  -- `id` rozstrzyga remisy: strony kolejki nie gubią ani nie powtarzają wierszy.
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$function$;

REVOKE ALL ON FUNCTION public.admin_list_user_reports(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_user_reports(text, integer, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.admin_list_user_reports(text, integer, integer) IS
  'Kolejka zgłoszeń najemcy dla redakcji. Rozmowa i kopia wiadomości tylko dla admin/super_admin/editor (jak messages_staff_read); osoba, której dotyczy zgłoszenie, nie widzi zgłaszającego, dopisku, cudzej notatki ani wskazania wiadomości.';

-- Dziennik klubu niesie zgłaszającego i dopisek przy każdym zgłoszeniu wątku
-- i odpowiedzi, o jedną zakładkę dalej niż kolejka. Ta sama ochrona: autor
-- zgłoszonego wpisu widzi fakt i kategorię, bez nazwiska (NULL) i bez dopisku.
CREATE OR REPLACE FUNCTION public.admin_club_moderation_log(
  p_club_id uuid, p_limit integer DEFAULT 100
)
RETURNS TABLE (
  id uuid, action text, target_type text, target_id uuid,
  moderator_name text, reason text, created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT l.id, l.action, l.target_type, l.target_id,
         CASE WHEN about.me THEN NULL
              ELSE COALESCE(NULLIF(btrim(p.display_name), ''), 'User') END,
         -- `club_report_content` zapisuje "kategoria: dopisek".
         CASE WHEN about.me THEN split_part(l.reason, ':', 1) ELSE l.reason END,
         l.created_at
    FROM public.club_moderation_log l
    JOIN public.clubs c ON c.id = l.club_id
    LEFT JOIN public.profiles p ON p.id = l.moderator_id
   CROSS JOIN LATERAL (
     SELECT l.action = 'report' AND (
              EXISTS (SELECT 1 FROM public.club_threads t
                       WHERE l.target_type = 'thread' AND t.id = l.target_id AND t.author_id = auth.uid())
              OR EXISTS (SELECT 1 FROM public.club_replies r
                          WHERE l.target_type = 'reply' AND r.id = l.target_id AND r.author_id = auth.uid())
            ) AS me
   ) about
   WHERE l.club_id = p_club_id
     AND public.is_club_admin(auth.uid())
     AND c.tenant_id = public.current_tenant_id()
   ORDER BY l.created_at DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500)
$$;

REVOKE ALL ON FUNCTION public.admin_club_moderation_log(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_club_moderation_log(uuid, integer) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Stary wyzwalacz wzmianek (zastępuje go sekcja 1) - na końcu, patrz BLOKADY
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_messages_cohesion ON public.messages;
DROP FUNCTION IF EXISTS public.tg_messages_cohesion();
RESET lock_timeout;
