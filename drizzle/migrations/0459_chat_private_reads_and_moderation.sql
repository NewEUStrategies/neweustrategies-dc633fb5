-- migrations-mirror: supabase/migrations/20261224230400_chat_private_reads_and_moderation.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- pg-harness: exclude
-- (harness klubów nie ma rozmów ani zapytań do ekspertów; zachowanie sprawdza
-- pgTAP: chat_private_reads_test.sql)
--
-- Czat: prywatną rozmowę czytają jej uczestnicy. Nikt więcej.
--
-- DLACZEGO:
--  1. Redaktor, administrator i superadministrator mieli stały odczyt WSZYSTKICH
--     rozmów prywatnych najemcy - przez panel, przez API i przez kanał na żywo -
--     bez zgłoszenia, bez powodu i bez śladu. Zasady moderacji i informacja
--     o przetwarzaniu danych mówią co innego. Droga proporcjonalna już istnieje:
--     zgłoszenie niesie kopię zgłoszonej wiadomości. Zostaje ona jedyna.
--     Panel pokazuje odtąd liczby (ile rozmów, osób, wiadomości), bez treści
--     i nazwisk. Administrator usuwa tylko wiadomość ZGŁOSZONĄ, ze śladem
--     w dzienniku.
--  2. Uczestnik czytał cudze ustawienia rozmowy: wyciszenie, archiwum, moment
--     wyczyszczenia, licznik. Czyta teraz własny wiersz, a o innych dostaje rolę
--     i - gdy obie strony mają włączone potwierdzenia - czas odczytu.
--     Lista osób jest pełna także wtedy, gdy ktoś potwierdzenia wyłączył.
--  3. Metadane rozmów (kto, z kim, kiedy) trafiały do każdego endpointu
--     integracji bez listy zdarzeń i do dziennika zdarzeń widocznego redakcji.
--  4. Zapytania do ekspertów: nadawca czytał notatkę administratora, blokada nie
--     działała, a treść pól nie miała górnej granicy.
--  5. Konto z samą rolą `super_admin` (tak bywa u właściciela) widziało pustą
--     kolejkę zgłoszeń, nie mogło ich rozstrzygać i dostawało zera w liczbach sieci.
--
-- IDEMPOTENTNA. BLOKADY: krótkie (polityki, uprawnienia), lock_timeout 5 s.

SET lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Koniec stałego odczytu cudzych rozmów.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS messages_staff_read ON public.messages;
DROP POLICY IF EXISTS conversations_staff_read ON public.conversations;

DROP POLICY IF EXISTS conversation_participants_member_select ON public.conversation_participants;
CREATE POLICY conversation_participants_member_select ON public.conversation_participants
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()) AND user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS domain_events_staff_select ON public.domain_events;
CREATE POLICY domain_events_staff_select ON public.domain_events
  FOR SELECT TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_staff()
         AND aggregate_type NOT IN ('message', 'conversation'));

DROP POLICY IF EXISTS cross_references_staff_select ON public.cross_references;
CREATE POLICY cross_references_staff_select ON public.cross_references
  FOR SELECT TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_staff()
         AND source_type <> 'message');

-- ---------------------------------------------------------------------------
-- 2. Skład rozmów wołającego. Jeden wiersz na ROZMOWĘ (osoby w jsonb), bo limit
--    wierszy API obcinałby skład przy wielu kręgach.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_conversation_members(p_conversation_ids uuid[])
RETURNS TABLE(conversation_id uuid, members jsonb)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  -- MATERIALIZED: jeden odczyt tożsamości i ustawień na wywołanie, nie na osobę
  -- (200 kręgów to dziesięć tysięcy osób).
  WITH me AS MATERIALIZED (
    SELECT auth.uid() AS id, public.current_tenant_id() AS tenant_id,
           public.chat_read_receipts_enabled(auth.uid()) AS receipts
  ), mine AS (
    SELECT cp.conversation_id
      FROM me JOIN public.conversation_participants cp
        ON cp.user_id = me.id AND cp.tenant_id = me.tenant_id
     WHERE cp.conversation_id = ANY (p_conversation_ids)
       AND cardinality(p_conversation_ids) <= 1000
  )
  SELECT cp.conversation_id,
         jsonb_agg(jsonb_build_object(
           'user_id', cp.user_id,
           'role', cp.role,
           'joined_at', cp.created_at,
           'last_read_at', CASE WHEN r.on_ THEN cp.last_read_at END,
           'last_delivered_at', CASE WHEN r.on_ THEN cp.last_delivered_at END
         ) ORDER BY cp.created_at, cp.id)
    FROM me
    JOIN mine ON true
    JOIN public.conversation_participants cp ON cp.conversation_id = mine.conversation_id
    -- Brak wiersza ustawień znaczy „włączone", jak w `chat_read_receipts_enabled`.
    LEFT JOIN public.notification_preferences np ON np.user_id = cp.user_id
   CROSS JOIN LATERAL (
     SELECT cp.user_id = me.id OR (me.receipts AND COALESCE(np.read_receipts_enabled, true)) AS on_
   ) r
   GROUP BY cp.conversation_id;
$function$;
COMMENT ON FUNCTION public.my_conversation_members(uuid[]) IS
  'Uczestnicy rozmów wołającego: rola i - przy włączonych potwierdzeniach po obu stronach - czas odczytu i dostarczenia.';
REVOKE ALL ON FUNCTION public.my_conversation_members(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_conversation_members(uuid[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_chat_peers(p_user_ids uuid[])
RETURNS TABLE(id uuid, display_name text, avatar_url text, slug text, job_title text, current_company text, specialization text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p.id,
         COALESCE(NULLIF(btrim(p.display_name), ''),
                  NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), '')),
         CASE WHEN p.hide_avatar AND p.id <> auth.uid() THEN NULL ELSE p.avatar_url END,
         p.slug, p.job_title, p.current_company, p.specialization
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND cardinality(p_user_ids) BETWEEN 1 AND 200
    AND p.id = ANY (p_user_ids)
    AND (
      p.id = auth.uid()
      OR (
        -- Filtr tenanta obejmuje OBIE gałęzie: discoverable ORAZ wspólną
        -- konwersację (legacy cross-tenant członkostwo nie ujawnia profilu
        -- spoza tenanta wołającego).
        p.tenant_id = (SELECT pr.tenant_id FROM public.profiles pr WHERE pr.id = auth.uid())
        AND (
          p.discoverable = true
          OR EXISTS (
            SELECT 1
            FROM public.conversation_participants me
            JOIN public.conversation_participants them
              ON them.conversation_id = me.conversation_id
            WHERE me.user_id = auth.uid()
              AND them.user_id = p.id
          )
        )
      )
    );
$function$;

-- ---------------------------------------------------------------------------
-- 3. Panel: liczby bez treści, moderacja przez zgłoszenia.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_conversations(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, kind text, created_at timestamptz, last_message_at timestamptz,
              message_ttl_seconds integer, participant_count integer, message_count bigint,
              open_reports bigint, total_count bigint)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.current_tenant_id();
BEGIN
  -- Bez roli „autor", którą obejmuje `is_staff()`.
  IF auth.uid() IS NULL OR NOT (
       public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'editor')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    WITH page AS (
      SELECT c.id, c.kind, c.created_at, c.last_message_at, c.message_ttl_seconds,
             count(*) OVER () AS total
        FROM public.conversations c
       WHERE c.tenant_id = v_tenant
       ORDER BY c.last_message_at DESC NULLS LAST, c.id
       LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)
      OFFSET GREATEST(COALESCE(p_offset, 0), 0)
    )
    SELECT p.id, p.kind, p.created_at, p.last_message_at, p.message_ttl_seconds,
           (SELECT count(*)::integer FROM public.conversation_participants cp WHERE cp.conversation_id = p.id),
           (SELECT count(*) FROM public.messages m WHERE m.conversation_id = p.id),
           (SELECT count(*) FROM public.user_reports r
             WHERE r.conversation_id = p.id AND r.tenant_id = v_tenant AND r.status = 'open'),
           p.total
      FROM page p
     ORDER BY p.last_message_at DESC NULLS LAST, p.id;
END;
$function$;
COMMENT ON FUNCTION public.admin_list_conversations(integer, integer) IS
  'Rozmowy najemcy bez treści, tytułów i nazwisk: rodzaj, liczebność, aktywność, otwarte zgłoszenia.';
REVOKE ALL ON FUNCTION public.admin_list_conversations(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_conversations(integer, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_soft_delete_message(p_message_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
  v_report uuid;
BEGIN
  IF v_uid IS NULL OR NOT (
       public.has_role(v_uid, 'admin')
    OR public.has_role(v_uid, 'super_admin')
    OR public.has_role(v_uid, 'editor')
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Podstawą jest zgłoszenie uczestnika. Osoba zgłoszona nie rozstrzyga
  -- własnej sprawy, a zgłaszająca nie jest sędzią we własnej.
  SELECT r.id INTO v_report
    FROM public.user_reports r
   WHERE r.message_id = p_message_id
     AND r.tenant_id = v_tenant
     AND r.reported_id <> v_uid
     AND r.reporter_id <> v_uid
   ORDER BY r.created_at DESC LIMIT 1;
  IF v_report IS NULL THEN
    RAISE EXCEPTION 'chat: message not reported' USING ERRCODE = '42501';
  END IF;

  UPDATE public.messages SET deleted_at = now()
   WHERE id = p_message_id AND tenant_id = v_tenant AND deleted_at IS NULL;
  IF FOUND THEN
    INSERT INTO public.audit_log (tenant_id, actor_id, action, entity_type, entity_id, metadata)
    VALUES (v_tenant, v_uid, 'chat.message_removed', 'message', p_message_id,
            jsonb_build_object('report_id', v_report));
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_user_reports(p_status text DEFAULT 'open'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, reporter_id uuid, reporter_name text, reported_id uuid, reported_name text, reason text, details text, status text, created_at timestamp with time zone, resolved_at timestamp with time zone, resolution_note text, total_count bigint, message_id uuid, conversation_id uuid, message_snapshot jsonb)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Uprawnienia czytającego liczone RAZ, nie przy każdym wierszu kolejki.
  WITH viewer AS MATERIALIZED (
    SELECT p.id AS uid, p.tenant_id,
           -- Kopia zgłoszonej wiadomości to JEDYNA droga moderatora do treści
           -- prywatnej rozmowy. `is_staff()` obejmuje też autorów, którzy
           -- nie mają do niej prawa.
           (public.has_role(p.id, 'admin'::public.app_role)
             OR public.has_role(p.id, 'super_admin'::public.app_role)
             OR public.has_role(p.id, 'editor'::public.app_role)) AS reads_messages
      FROM public.profiles p
     WHERE p.id = auth.uid()
       -- `is_staff()` nie zna roli `super_admin`, a właściciel miewa tylko ją.
       AND (public.is_staff() OR public.is_super_admin())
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

CREATE OR REPLACE FUNCTION public.admin_resolve_user_report(p_report_id uuid, p_action text, p_note text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (public.is_staff() OR public.is_super_admin()) THEN
    RAISE EXCEPTION 'reports: staff role required';
  END IF;
  IF p_action NOT IN ('resolved', 'dismissed') THEN
    RAISE EXCEPTION 'reports: invalid action';
  END IF;
  UPDATE public.user_reports r
     SET status = p_action,
         resolved_by = v_uid,
         resolved_at = now(),
         resolution_note = NULLIF(left(btrim(COALESCE(p_note, '')), 1000), '')
   WHERE r.id = p_report_id
     AND r.status = 'open'
     -- Nikt nie rozstrzyga zgłoszenia na siebie ani własnego.
     AND r.reported_id <> v_uid
     AND r.reporter_id <> v_uid
     AND r.tenant_id = (SELECT p.tenant_id FROM public.profiles p WHERE p.id = v_uid);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'reports: report not found';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_network_stats()
RETURNS TABLE(connections_total bigint, pending_total bigint, invites_30d bigint, accepted_30d bigint, responded_30d bigint, members_with_connection bigint, avg_hours_to_accept_30d numeric)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH scope AS (
    SELECT c.*
      FROM public.user_connections c
     WHERE auth.uid() IS NOT NULL
       AND (public.is_staff() OR public.is_super_admin())
       AND c.tenant_id =
           (SELECT p.tenant_id FROM public.profiles p WHERE p.id = auth.uid())
  )
  SELECT
    count(*) FILTER (WHERE status = 'accepted') AS connections_total,
    count(*) FILTER (WHERE status = 'pending') AS pending_total,
    count(*) FILTER (WHERE created_at > now() - interval '30 days') AS invites_30d,
    count(*) FILTER (WHERE status = 'accepted'
                       AND responded_at > now() - interval '30 days') AS accepted_30d,
    count(*) FILTER (WHERE status IN ('accepted', 'declined')
                       AND responded_at > now() - interval '30 days') AS responded_30d,
    (SELECT count(DISTINCT u) FROM (
       SELECT requester_id AS u FROM scope WHERE status = 'accepted'
       UNION
       SELECT addressee_id FROM scope WHERE status = 'accepted'
     ) members) AS members_with_connection,
    round((EXTRACT(epoch FROM avg(responded_at - created_at)
             FILTER (WHERE status = 'accepted'
                       AND responded_at > now() - interval '30 days'))
           / 3600.0)::numeric, 1) AS avg_hours_to_accept_30d
  FROM scope
$function$;

CREATE OR REPLACE FUNCTION public.report_chat_message(p_message_id uuid, p_reason text, p_details text DEFAULT NULL::text)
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
         m.attachments, m.attachment_name, m.attachment_mime, m.attachment_size, m.attachment_duration,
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
      -- Nazwy i rozmiary całej paczki, bez ścieżek.
      'attachments', (SELECT jsonb_agg(e.v - 'path' - 'width' - 'height' ORDER BY e.n)
                        FROM jsonb_array_elements(v_msg.attachments) WITH ORDINALITY e(v, n)),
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

CREATE OR REPLACE FUNCTION public.tg_route_domain_event_to_integrations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  INSERT INTO public.integration_deliveries (
    tenant_id, endpoint_id, event_id, event_type, payload
  )
  SELECT
    NEW.tenant_id, e.id, NEW.id, NEW.event_type,
    jsonb_build_object(
      'id', NEW.id,
      'event_type', NEW.event_type,
      'aggregate_type', NEW.aggregate_type,
      'aggregate_id', NEW.aggregate_id,
      'payload', NEW.payload,
      'correlation_id', NEW.correlation_id,
      'created_at', NEW.created_at
    )
  FROM public.integration_endpoints e
  LEFT JOIN public.crm_webhook_endpoints c ON c.endpoint_id = e.id
  WHERE e.tenant_id = NEW.tenant_id
    AND e.enabled
    -- Endpoint bez listy zdarzeń dostaje wszystko POZA prywatnymi rozmowami.
    -- Kto z kim i kiedy pisze, wychodzi na zewnątrz tylko z wyraźnego wyboru.
    AND ((cardinality(e.event_types) = 0 AND NEW.aggregate_type NOT IN ('message', 'conversation'))
         OR NEW.event_type = ANY (e.event_types))
    AND (
      c.endpoint_id IS NULL
      OR NEW.event_type NOT IN
        ('crm_lead.created.v1', 'crm_lead.updated.v1', 'crm_lead.stage_changed.v1')
      OR COALESCE(NEW.payload->>'new_stage', NEW.payload->>'stage')
        = ANY (c.forward_stages::text[])
    );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Zapytania do ekspertów.
-- ---------------------------------------------------------------------------
REVOKE SELECT ON public.expert_inmails FROM authenticated, anon;
GRANT SELECT (id, tenant_id, sender_id, recipient_id, subject, reason, questions,
              expected_answers, external_links, status, decline_reason, responded_at,
              converted_conversation_id, created_at, updated_at)
  ON public.expert_inmails TO authenticated;

CREATE OR REPLACE FUNCTION public.send_expert_request(p_recipient_id uuid, p_subject text, p_reason text, p_questions text[] DEFAULT ARRAY[]::text[], p_expected_answers text DEFAULT NULL::text, p_external_links text[] DEFAULT ARRAY[]::text[])
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid         uuid := auth.uid();
  v_tenant      uuid;
  v_peer_tenant uuid;
  v_new_id      uuid;
  v_link        text;
  v_q           jsonb;
  v_quota       integer;
  v_used        integer;
  v_recent      integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'expert_request: authentication required';
  END IF;
  IF p_recipient_id IS NULL OR p_recipient_id = v_uid THEN
    RAISE EXCEPTION 'expert_request: invalid recipient';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('expert_request:' || v_uid::text));
  SELECT tenant_id INTO v_tenant      FROM public.profiles WHERE id = v_uid;
  SELECT tenant_id INTO v_peer_tenant FROM public.profiles WHERE id = p_recipient_id;
  IF v_tenant IS NULL OR v_peer_tenant IS NULL OR v_tenant <> v_peer_tenant THEN
    RAISE EXCEPTION 'expert_request: recipient not available';
  END IF;
  -- Ten sam komunikat co przy braku osoby: blokada nie ma się zdradzać.
  IF public.is_blocked_pair(v_uid, p_recipient_id) THEN
    RAISE EXCEPTION 'expert_request: recipient not available';
  END IF;
  -- Status odbiorcy liczony w obszarze roboczym NADAWCY (v_tenant), wprost
  -- w miejscu decyzji - wariant 1-arg spadałby awaryjnie na tenanta domowego
  -- ODBIORCY.
  IF NOT public.is_gated_recipient(p_recipient_id, v_tenant) THEN
    RAISE EXCEPTION 'expert_request: recipient is not gated';
  END IF;
  IF NOT COALESCE(
       (SELECT p.expert_requests_enabled FROM public.profiles p WHERE p.id = p_recipient_id),
       true) THEN
    RAISE EXCEPTION 'expert_request: recipient not accepting requests';
  END IF;
  -- Przyjęte zapytanie otwiera rozmowę, więc bez czatu przepadłoby z puli.
  IF NOT COALESCE(
       (SELECT (s.value ->> 'expert_requests_enabled')::boolean
          FROM public.site_settings s
         WHERE s.key = 'community_modules' AND s.tenant_id = v_tenant),
       true) OR NOT public._chat_module_enabled(v_tenant) THEN
    RAISE EXCEPTION 'expert_request: feature disabled';
  END IF;
  IF char_length(coalesce(p_subject, '')) < 5 OR char_length(coalesce(p_subject, '')) > 140 THEN
    RAISE EXCEPTION 'expert_request: subject length';
  END IF;
  IF char_length(coalesce(p_reason, '')) < 20 OR char_length(coalesce(p_reason, '')) > 2000 THEN
    RAISE EXCEPTION 'expert_request: reason length';
  END IF;
  IF cardinality(p_questions) > 5 THEN
    RAISE EXCEPTION 'expert_request: too many questions';
  END IF;
  -- Długości jak w formularzu. Bez nich jedno zapytanie mogło mieć megabajty.
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_questions, ARRAY[]::text[])) q WHERE char_length(q) > 500)
     OR char_length(COALESCE(p_expected_answers, '')) > 2000 THEN
    RAISE EXCEPTION 'expert_request: too long';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_external_links, ARRAY[]::text[])) l WHERE char_length(l) > 2048) THEN
    RAISE EXCEPTION 'expert_request: invalid link';
  END IF;
  IF cardinality(p_external_links) > 3 THEN
    RAISE EXCEPTION 'expert_request: too many links';
  END IF;
  IF p_external_links IS NOT NULL THEN
    FOREACH v_link IN ARRAY p_external_links LOOP
      IF v_link IS NULL OR v_link !~* '^https?://' THEN
        RAISE EXCEPTION 'expert_request: invalid link';
      END IF;
    END LOOP;
  END IF;
  v_q     := public.my_expert_request_quota();
  v_quota := COALESCE((v_q ->> 'quota')::integer, 0);
  v_used  := COALESCE((v_q ->> 'used')::integer, 0);
  IF v_quota <= 0 THEN
    RAISE EXCEPTION 'expert_request: tier disabled';
  END IF;
  IF v_used >= v_quota THEN
    RAISE EXCEPTION 'expert_request: monthly quota exceeded';
  END IF;
  SELECT count(*) INTO v_recent
    FROM public.expert_inmails ei
   WHERE ei.sender_id = v_uid
     AND ei.recipient_id = p_recipient_id
     AND ei.created_at > now() - interval '24 hours';
  IF v_recent >= 5 THEN
    RAISE EXCEPTION 'expert_request: rate limit';
  END IF;
  INSERT INTO public.expert_inmails
    (tenant_id, sender_id, recipient_id, subject, reason, questions,
     expected_answers, external_links)
  VALUES
    (v_tenant, v_uid, p_recipient_id, btrim(p_subject), btrim(p_reason),
     array_remove(COALESCE(p_questions, ARRAY[]::text[]), NULL),
     NULLIF(btrim(coalesce(p_expected_answers, '')), ''),
     COALESCE(p_external_links, ARRAY[]::text[]))
  RETURNING id INTO v_new_id;
  RETURN v_new_id;
END $function$;

CREATE OR REPLACE FUNCTION public.resolve_expert_request(p_request_id uuid, p_action text, p_note text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid      uuid := auth.uid();
  v_tenant   uuid;
  v_row      public.expert_inmails%ROWTYPE;
  v_is_admin boolean;
  v_key      text;
  v_conv     uuid;
  v_status   text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'expert_request: authentication required';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('approve', 'decline', 'answered', 'cancel') THEN
    RAISE EXCEPTION 'expert_request: invalid action';
  END IF;

  IF char_length(COALESCE(p_note, '')) > 2000 THEN
    RAISE EXCEPTION 'expert_request: too long';
  END IF;

  SELECT tenant_id INTO v_tenant FROM public.profiles WHERE id = v_uid;

  -- Dwa kliknięcia „przyjmij" nie biegną obok siebie.
  SELECT * INTO v_row FROM public.expert_inmails WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'expert_request: not found';
  END IF;

  IF v_tenant IS NULL OR v_row.tenant_id IS DISTINCT FROM v_tenant THEN
    RAISE EXCEPTION 'expert_request: not found';
  END IF;

  v_is_admin := public.is_super_admin(v_uid);

  IF p_action = 'cancel' THEN
    IF v_uid <> v_row.sender_id AND NOT v_is_admin THEN
      RAISE EXCEPTION 'expert_request: forbidden';
    END IF;
    IF v_row.status <> 'pending' THEN
      RAISE EXCEPTION 'expert_request: invalid status transition';
    END IF;
    UPDATE public.expert_inmails
       SET status = 'cancelled', responded_at = now(),
           admin_note = CASE WHEN v_is_admin THEN COALESCE(p_note, admin_note) ELSE admin_note END
     WHERE id = p_request_id;
    RETURN jsonb_build_object('status', 'cancelled');
  END IF;

  IF v_uid <> v_row.recipient_id AND NOT v_is_admin THEN
    RAISE EXCEPTION 'expert_request: forbidden';
  END IF;

  IF p_action = 'decline' THEN
    IF v_row.status <> 'pending' THEN
      RAISE EXCEPTION 'expert_request: invalid status transition';
    END IF;
    UPDATE public.expert_inmails
       SET status = 'declined', responded_at = now(),
           decline_reason = COALESCE(p_note, decline_reason)
     WHERE id = p_request_id;
    RETURN jsonb_build_object('status', 'declined');
  END IF;

  IF p_action = 'approve' AND v_row.status <> 'pending' THEN
    RAISE EXCEPTION 'expert_request: invalid status transition';
  END IF;
  IF p_action = 'answered' AND v_row.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'expert_request: invalid status transition';
  END IF;

  -- Odpowiedź otwiera rozmowę, więc obowiązują jej warunki.
  IF NOT public._chat_module_enabled(v_row.tenant_id) THEN
    RAISE EXCEPTION 'chat: module disabled';
  END IF;
  IF public.is_blocked_pair(v_row.sender_id, v_row.recipient_id) THEN
    RAISE EXCEPTION 'expert_request: recipient not available';
  END IF;
  -- W trybie cichym nadawca nie mógłby odpisać w otwartej właśnie rozmowie.
  IF public.chat_allow_messages_from(v_row.recipient_id) = 'nobody' THEN
    RAISE EXCEPTION 'expert_request: recipient in quiet mode';
  END IF;

  v_key := v_row.tenant_id::text || ':'
        || LEAST(v_row.sender_id, v_row.recipient_id)::text || ':'
        || GREATEST(v_row.sender_id, v_row.recipient_id)::text;

  SELECT id INTO v_conv FROM public.conversations WHERE direct_key = v_key;
  IF v_conv IS NULL THEN
    INSERT INTO public.conversations (tenant_id, kind, direct_key, created_by)
    VALUES (v_row.tenant_id, 'direct', v_key, v_row.recipient_id)
    ON CONFLICT (direct_key) WHERE direct_key IS NOT NULL DO UPDATE SET updated_at = now()
    RETURNING id INTO v_conv;
    INSERT INTO public.conversation_participants (conversation_id, tenant_id, user_id)
    VALUES (v_conv, v_row.tenant_id, v_row.sender_id),
           (v_conv, v_row.tenant_id, v_row.recipient_id)
    ON CONFLICT (conversation_id, user_id) DO NOTHING;
  END IF;

  v_status := CASE WHEN p_action = 'answered' THEN 'answered' ELSE 'approved' END;

  UPDATE public.expert_inmails
     SET status = v_status,
         responded_at = now(),
         admin_note = CASE WHEN v_is_admin THEN COALESCE(p_note, admin_note) ELSE admin_note END,
         converted_conversation_id = v_conv
   WHERE id = p_request_id;

  RETURN jsonb_build_object('status', v_status, 'conversation_id', v_conv);
END $function$;

DROP FUNCTION IF EXISTS public.list_my_expert_requests(text);
CREATE FUNCTION public.list_my_expert_requests(p_box text DEFAULT 'received'::text)
RETURNS TABLE(id uuid, sender_id uuid, recipient_id uuid, subject text, reason text,
              questions text[], expected_answers text, external_links text[], status text,
              decline_reason text, responded_at timestamptz, converted_conversation_id uuid,
              created_at timestamptz, updated_at timestamptz,
              counterpart_name text, counterpart_avatar text, counterpart_slug text,
              counterpart_title text, counterpart_company text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT ei.id, ei.sender_id, ei.recipient_id, ei.subject, ei.reason,
         ei.questions, ei.expected_answers, ei.external_links, ei.status,
         ei.decline_reason, ei.responded_at,
         -- Tylko rozmowa, którą wołający nadal widzi.
         CASE WHEN EXISTS (SELECT 1 FROM public.conversation_participants cp
                            WHERE cp.conversation_id = ei.converted_conversation_id
                              AND cp.user_id = auth.uid())
              THEN ei.converted_conversation_id END,
         ei.created_at, ei.updated_at,
         COALESCE(NULLIF(btrim(p.display_name), ''),
                  NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), '')),
         CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END,
         p.slug, p.job_title, p.current_company
    FROM public.expert_inmails ei
    LEFT JOIN public.profiles p
      ON p.id = CASE WHEN p_box = 'sent' THEN ei.recipient_id ELSE ei.sender_id END
     AND p.tenant_id = ei.tenant_id
   WHERE ei.tenant_id = public.current_tenant_id()
     AND ((p_box = 'sent'     AND ei.sender_id    = auth.uid())
       OR (p_box = 'received' AND ei.recipient_id = auth.uid()))
   ORDER BY ei.created_at DESC, ei.id
   LIMIT 200;
$function$;
REVOKE ALL ON FUNCTION public.list_my_expert_requests(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_expert_requests(text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.admin_list_expert_requests(text, integer, integer);
CREATE FUNCTION public.admin_list_expert_requests(p_status text DEFAULT NULL::text, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, sender_id uuid, recipient_id uuid, subject text, reason text,
              questions text[], expected_answers text, external_links text[], status text,
              admin_note text, decline_reason text, responded_at timestamptz,
              converted_conversation_id uuid, created_at timestamptz, updated_at timestamptz,
              sender_name text, recipient_name text, total_count bigint)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid;
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'expert_request: forbidden';
  END IF;
  SELECT pr.tenant_id INTO v_tenant FROM public.profiles pr WHERE pr.id = auth.uid();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'expert_request: forbidden';
  END IF;

  RETURN QUERY
    SELECT ei.id, ei.sender_id, ei.recipient_id, ei.subject, ei.reason, ei.questions,
           ei.expected_answers, ei.external_links, ei.status, ei.admin_note,
           ei.decline_reason, ei.responded_at, ei.converted_conversation_id,
           ei.created_at, ei.updated_at,
           COALESCE(NULLIF(btrim(s.display_name), ''), NULLIF(btrim(concat_ws(' ', s.first_name, s.last_name)), '')),
           COALESCE(NULLIF(btrim(r.display_name), ''), NULLIF(btrim(concat_ws(' ', r.first_name, r.last_name)), '')),
           count(*) OVER ()
      FROM public.expert_inmails ei
      LEFT JOIN public.profiles s ON s.id = ei.sender_id AND s.tenant_id = v_tenant
      LEFT JOIN public.profiles r ON r.id = ei.recipient_id AND r.tenant_id = v_tenant
     WHERE ei.tenant_id = v_tenant
       AND (p_status IS NULL OR ei.status = p_status)
     ORDER BY ei.created_at DESC, ei.id
     OFFSET GREATEST(COALESCE(p_offset, 0), 0)
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
END $function$;
REVOKE ALL ON FUNCTION public.admin_list_expert_requests(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_expert_requests(text, integer, integer) TO authenticated, service_role;

-- Delegaty pod nazwami, które woła klient (lista zapytań, eksport danych).
-- Oddają dokładnie te same kolumny: `RETURNS SETOF expert_inmails` nie zgadza
-- się już z wynikiem funkcji domenowych i kończyło się błędem 42P13.
DROP FUNCTION IF EXISTS public.list_my_inmails(text);
CREATE FUNCTION public.list_my_inmails(p_box text DEFAULT 'received'::text)
RETURNS TABLE(id uuid, sender_id uuid, recipient_id uuid, subject text, reason text,
              questions text[], expected_answers text, external_links text[], status text,
              decline_reason text, responded_at timestamptz, converted_conversation_id uuid,
              created_at timestamptz, updated_at timestamptz,
              counterpart_name text, counterpart_avatar text, counterpart_slug text,
              counterpart_title text, counterpart_company text)
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT * FROM public.list_my_expert_requests(p_box);
$function$;
COMMENT ON FUNCTION public.list_my_inmails(text) IS
  'Delegat zgodności nazw → public.list_my_expert_requests(p_box). Kontrakt wywołań klienta.';
REVOKE ALL ON FUNCTION public.list_my_inmails(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_inmails(text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.admin_list_inmails(text, integer, integer);
CREATE FUNCTION public.admin_list_inmails(p_status text DEFAULT NULL::text, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, sender_id uuid, recipient_id uuid, subject text, reason text,
              questions text[], expected_answers text, external_links text[], status text,
              admin_note text, decline_reason text, responded_at timestamptz,
              converted_conversation_id uuid, created_at timestamptz, updated_at timestamptz,
              sender_name text, recipient_name text, total_count bigint)
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT * FROM public.admin_list_expert_requests(p_status, p_limit, p_offset);
$function$;
COMMENT ON FUNCTION public.admin_list_inmails(text, integer, integer) IS
  'Delegat zgodności nazw → public.admin_list_expert_requests(...). Kontrakt wywołań klienta.';
REVOKE ALL ON FUNCTION public.admin_list_inmails(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_inmails(text, integer, integer) TO authenticated, service_role;

RESET lock_timeout;
