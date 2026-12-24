-- migrations-mirror: supabase/migrations/20261223230100_chat_access_gates_and_circles.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- pg-harness: exclude
-- (harness klubów nie ma `conversations` ani `expert_inmails`; zachowanie
-- sprawdza pgTAP: chat_access_rules_test.sql)
--
-- Czat: jedna reguła wejścia dla rozmów, kręgów i zapytań do ekspertów.
--
-- DLACZEGO:
--  1. KRĄG OMIJAŁ BRAMKĘ EKSPERTA. Krąg złożony z nadawcy i eksperta dawał
--     nieograniczoną rozmowę z ekspertem bez progu i bez puli zapytań.
--  2. `add_group_members` nie sprawdzało ani progu, ani limitu 50 osób.
--  3. Do kręgu dało się dopisać osobę, która wyłączyła widoczność profilu.
--  4. Para osób, które się zablokowały, wyciszała cały krąg: strażnik odrzucał
--     wiadomość każdego, kto miał blokadę z kimkolwiek z uczestników. Jedna
--     osoba mogła więc uciszyć wszystkich, blokując ich po kolei.
--  5. Wyłącznik modułu czatu (`community_modules.chat_enabled`) działał tylko
--     w interfejsie, a domyślny czas znikania wiadomości nie działał nigdzie.
--  6. Otwarcie ISTNIEJĄCEJ rozmowy przechodziło przez bramki nowej rozmowy:
--     po wygaśnięciu planu albo rozłączeniu kontaktu wątek był nieosiągalny
--     z profilu, choć leżał na liście i dało się w nim pisać.
--  7. Usunięcie konta założyciela kasowało krąg i wiadomości wszystkich osób.
--  8. Nowa osoba w kręgu czytała całą wcześniejszą rozmowę.
--  9. Krąg wydarzenia ujawniał uczestników, których lista uczestników ukrywa
--     (Chatham House, rezygnacja z listy), i mógł go założyć każdy autor.
-- 10. Kto znał adres cudzej rozmowy, mógł sprawdzać po kolei, kto w niej jest.
--
-- CO SIĘ ZMIENIA: niżej, przy każdej funkcji. Nazwy błędów zostają, nowe to
-- `chat: module disabled`, `chat: member not found` oraz
-- `events: chatham house` i `events: group already exists`.
--
-- IDEMPOTENTNA: CREATE OR REPLACE, warunkowe ALTER. BLOKADY: krótkie
-- (conversations, conversation_participants), lock_timeout 5 s.

SET lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Uprawnienia do rozpoczynania rozmów - jedno miejsce.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._chat_module_enabled(p_tenant uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.site_settings s
     WHERE s.key = 'community_modules'
       AND s.tenant_id = p_tenant
       AND s.value ->> 'chat_enabled' = 'false'
  );
$function$;
COMMENT ON FUNCTION public._chat_module_enabled(uuid) IS
  'Czy najemca ma włączony moduł czatu. Brak ustawienia = włączony (jak w interfejsie).';
REVOKE ALL ON FUNCTION public._chat_module_enabled(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._chat_module_enabled(uuid) TO service_role;

-- can_start: wolno zacząć rozmowę albo krąg.
-- can_reach_gated: wolno pisać wprost do eksperta i członka VIP (bez zapytania).
CREATE OR REPLACE FUNCTION public._chat_access(p_tenant uuid, p_user uuid)
RETURNS TABLE (can_start boolean, can_reach_gated boolean)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH standing AS (
    SELECT public.is_super_admin(p_user)
        OR public.is_expert_user(p_user, p_tenant)
        OR public.is_vip_user(p_user, p_tenant) AS privileged
  ), tier AS (
    SELECT COALESCE(bool_or(mt.features ->> 'chat_enabled' = 'true'), false) AS chat,
           COALESCE(bool_or(mt.features ->> 'chat_direct_gated' = 'true'), false) AS gated
      FROM public._effective_tier_keys(p_tenant, p_user) AS k(tier_key)
      JOIN public.membership_tiers mt
        ON mt.tenant_id = p_tenant AND mt.key = k.tier_key
  )
  SELECT s.privileged OR t.chat, s.privileged OR t.gated
    FROM standing s CROSS JOIN tier t;
$function$;
COMMENT ON FUNCTION public._chat_access(uuid, uuid) IS
  'Prawo osoby do rozpoczynania rozmów i do pisania wprost do odbiorców chronionych (ekspert, VIP).';
REVOKE ALL ON FUNCTION public._chat_access(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._chat_access(uuid, uuid) TO service_role;

-- To samo dla przycisków w interfejsie: przycisk pokazuje dokładnie to, co
-- rozstrzygnie serwer (dotąd ekspert bez planu widział kłódkę).
CREATE OR REPLACE FUNCTION public.my_chat_access()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(
    (SELECT jsonb_build_object(
              'module_enabled', public._chat_module_enabled(p.tenant_id),
              'can_start', a.can_start,
              'can_reach_gated', a.can_reach_gated)
       FROM public.profiles p
       CROSS JOIN LATERAL public._chat_access(p.tenant_id, p.id) a
      WHERE p.id = auth.uid()),
    jsonb_build_object('module_enabled', false, 'can_start', false, 'can_reach_gated', false)
  );
$function$;
COMMENT ON FUNCTION public.my_chat_access() IS
  'Uprawnienia wołającego w czacie - te same reguły, które egzekwują funkcje zakładające rozmowy.';
REVOKE ALL ON FUNCTION public.my_chat_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_chat_access() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Rozmowa dwóch osób.
-- ---------------------------------------------------------------------------
-- Kolejność: sesja -> najemca -> moduł -> blokada -> ISTNIEJĄCY wątek ->
-- sieć kontaktów -> próg -> odbiorca chroniony -> ustawienia odbiorcy.
-- Widoczność w katalogu przestaje być warunkiem: rozmowę zaczyna się tylko
-- z zaakceptowanym kontaktem, a kto może pisać, ustawia `allow_messages_from`.
CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation(p_peer_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_peer_tenant uuid;
  v_key text;
  v_conversation uuid;
  v_access record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'chat: authentication required'; END IF;
  IF p_peer_id IS NULL OR p_peer_id = v_uid THEN RAISE EXCEPTION 'chat: invalid peer'; END IF;
  IF public.is_blocked_pair(v_uid, p_peer_id) THEN RAISE EXCEPTION 'chat: blocked'; END IF;

  SELECT tenant_id INTO v_tenant FROM public.profiles WHERE id = v_uid;
  SELECT tenant_id INTO v_peer_tenant FROM public.profiles WHERE id = p_peer_id;
  IF v_tenant IS NULL OR v_peer_tenant IS NULL OR v_tenant <> v_peer_tenant THEN
    RAISE EXCEPTION 'chat: peer not available';
  END IF;
  IF NOT public._chat_module_enabled(v_tenant) THEN
    RAISE EXCEPTION 'chat: module disabled';
  END IF;

  v_key := v_tenant::text || ':' || LEAST(v_uid, p_peer_id)::text || ':' || GREATEST(v_uid, p_peer_id)::text;
  SELECT c.id INTO v_conversation
    FROM public.conversations c
    JOIN public.conversation_participants cp
      ON cp.conversation_id = c.id AND cp.user_id = v_uid
   WHERE c.direct_key = v_key;
  IF v_conversation IS NOT NULL THEN
    UPDATE public.conversation_participants
       SET archived_at = NULL, updated_at = now()
     WHERE conversation_id = v_conversation
       AND user_id = v_uid
       AND archived_at IS NOT NULL;
    RETURN v_conversation;
  END IF;

  IF NOT public.is_super_admin(v_uid) THEN
    IF NOT public.is_connected_pair(v_uid, p_peer_id) THEN
      RAISE EXCEPTION 'chat: not in your network';
    END IF;
    SELECT * INTO v_access FROM public._chat_access(v_tenant, v_uid);
    IF NOT v_access.can_start THEN
      RAISE EXCEPTION 'chat: tier disabled';
    END IF;
    IF NOT v_access.can_reach_gated AND public.is_gated_recipient(p_peer_id, v_tenant) THEN
      RAISE EXCEPTION 'chat: expert requires inmail';
    END IF;
    IF NOT public.chat_accepts_new_thread(v_uid, p_peer_id) THEN
      RAISE EXCEPTION 'chat: peer not available';
    END IF;
  END IF;

  INSERT INTO public.conversations (tenant_id, kind, direct_key, created_by)
  VALUES (v_tenant, 'direct', v_key, v_uid)
  ON CONFLICT (direct_key) WHERE direct_key IS NOT NULL DO UPDATE SET updated_at = now()
  RETURNING id INTO v_conversation;
  INSERT INTO public.conversation_participants (conversation_id, tenant_id, user_id)
  VALUES (v_conversation, v_tenant, v_uid), (v_conversation, v_tenant, p_peer_id)
  ON CONFLICT (conversation_id, user_id) DO NOTHING;
  RETURN v_conversation;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Kręgi: dobór osób, dopisywanie, usuwanie.
-- ---------------------------------------------------------------------------
-- Osoba kwalifikuje się do kręgu, gdy: jest z tego samego najemcy, widać ją
-- w katalogu albo jest kontaktem zapraszającego, nie ma między nimi blokady,
-- jej ustawienia pozwalają na nową rozmowę, a odbiorcę chronionego (ekspert,
-- VIP) może dopisać tylko ktoś, kto wolno mu pisać wprost - albo ma już z nim
-- rozmowę. Bez ostatniego warunku krąg był obejściem puli zapytań.
CREATE OR REPLACE FUNCTION public.filter_group_candidates(p_inviter uuid, p_candidates uuid[])
RETURNS uuid[]
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH inviter AS MATERIALIZED (
    SELECT p.id, p.tenant_id, public.is_super_admin(p.id) AS super, a.can_reach_gated
      FROM public.profiles p
      CROSS JOIN LATERAL public._chat_access(p.tenant_id, p.id) a
     WHERE p.id = p_inviter
  ), wanted AS (
    SELECT u.id, min(u.n) AS n
      FROM unnest(p_candidates) WITH ORDINALITY AS u(id, n)
     GROUP BY u.id
  )
  SELECT COALESCE(array_agg(p.id ORDER BY w.n), '{}'::uuid[])
    FROM wanted w
    JOIN inviter inv ON true
    JOIN public.profiles p ON p.id = w.id
   WHERE p.id <> inv.id
     AND p.tenant_id = inv.tenant_id
     AND (inv.super OR p.discoverable OR public.is_connected_pair(inv.id, p.id))
     AND NOT public.is_blocked_pair(inv.id, p.id)
     AND public.chat_accepts_new_thread(inv.id, p.id)
     AND (inv.can_reach_gated
          OR NOT public.is_gated_recipient(p.id, p.tenant_id)
          OR EXISTS (
            SELECT 1 FROM public.conversations c
             WHERE c.direct_key = p.tenant_id::text || ':' || LEAST(inv.id, p.id)::text
                                  || ':' || GREATEST(inv.id, p.id)::text));
$function$;

-- Wspólna droga dopisania osób: założenie kręgu, dopraszanie, krąg wydarzenia.
-- Zwraca liczbę dopisanych. `p_hide_history`: osoba dopisana później widzi
-- rozmowę od chwili dołączenia - uczestnicy pisali do znanego sobie grona.
CREATE OR REPLACE FUNCTION public._chat_add_members(
  p_conversation_id uuid, p_actor uuid, p_members uuid[], p_hide_history boolean)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c_max constant integer := 50;
  v_conv public.conversations%ROWTYPE;
  v_count integer;
  v_added integer := 0;
  v_m uuid;
  v_joined timestamptz;
BEGIN
  -- Blokada wiersza szereguje równoległe dopraszanie, więc limit jest twardy.
  SELECT * INTO v_conv FROM public.conversations
   WHERE id = p_conversation_id AND kind = 'group' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'chat: group not found'; END IF;
  SELECT count(*) INTO v_count FROM public.conversation_participants
   WHERE conversation_id = p_conversation_id;

  FOREACH v_m IN ARRAY COALESCE(p_members, '{}'::uuid[]) LOOP
    -- Para z blokadą nie trafia do jednego kręgu. Pominięcie jest ciche: liczba
    -- dopisanych nie zdradza, kto kogo zablokował.
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.conversation_participants cp
       WHERE cp.conversation_id = p_conversation_id
         AND (cp.user_id = v_m OR public.is_blocked_pair(cp.user_id, v_m)));
    IF v_count >= c_max THEN RAISE EXCEPTION 'chat: too many members'; END IF;

    -- Dołączenie i granica historii to ta sama chwila: `created_at` mówi potem,
    -- czego nowa osoba nie widzi, także gdy sama wyczyści rozmowę.
    v_joined := CASE WHEN p_hide_history THEN clock_timestamp() END;
    INSERT INTO public.conversation_participants
      (conversation_id, user_id, tenant_id, role, created_at, cleared_before)
    VALUES (p_conversation_id, v_m, v_conv.tenant_id, 'member', COALESCE(v_joined, now()), v_joined)
    ON CONFLICT (conversation_id, user_id) DO NOTHING;
    CONTINUE WHEN NOT FOUND;

    v_count := v_count + 1;
    v_added := v_added + 1;
    PERFORM public.enqueue_notification(
      v_m, 'message',
      'Dodano Cię do kręgu: ' || COALESCE(v_conv.title, 'Krąg'),
      'You were added to the circle: ' || COALESCE(v_conv.title, 'Circle'),
      NULL, NULL,
      '/messages?c=' || p_conversation_id::text,
      'UsersRound'
    );
  END LOOP;

  IF v_added > 0 THEN
    -- Podgląd na liście to też historia: do 140 znaków wiadomości, której nowa
    -- osoba nie ma prawa przeczytać. Wiersz jest wspólny, więc dotychczasowi
    -- członkowie dostają w tym miejscu informację o dołączeniu.
    IF p_hide_history THEN
      UPDATE public.conversations
         SET last_message_kind = 'joined', last_message_preview = NULL, last_message_sender = NULL
       WHERE id = p_conversation_id AND last_message_at IS NOT NULL;
    END IF;
    PERFORM public._chat_touch(p_conversation_id);
  END IF;
  RETURN v_added;
END;
$function$;
REVOKE ALL ON FUNCTION public._chat_add_members(uuid, uuid, uuid[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._chat_add_members(uuid, uuid, uuid[], boolean) TO service_role;

-- Sygnał „rozmowa się zmieniła": otwarte okna słuchają wiersza rozmowy, lista
-- rozmów słucha własnego wiersza uczestnictwa.
CREATE OR REPLACE FUNCTION public._chat_touch(p_conversation_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  UPDATE public.conversations SET updated_at = now() WHERE id = p_conversation_id;
  UPDATE public.conversation_participants SET updated_at = now()
   WHERE conversation_id = p_conversation_id;
$function$;
REVOKE ALL ON FUNCTION public._chat_touch(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._chat_touch(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.create_group_conversation(p_title text, p_member_ids uuid[])
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_tenant uuid;
  v_title text := btrim(COALESCE(p_title, ''));
  v_conv uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'chat: authentication required'; END IF;
  IF length(v_title) < 2 OR length(v_title) > 80 THEN
    RAISE EXCEPTION 'chat: invalid group title';
  END IF;
  IF COALESCE(cardinality(p_member_ids), 0) = 0 THEN
    RAISE EXCEPTION 'chat: members required';
  END IF;
  IF cardinality(p_member_ids) > 49 THEN
    RAISE EXCEPTION 'chat: too many members';
  END IF;

  SELECT tenant_id INTO v_tenant FROM public.profiles WHERE id = v_user;
  IF v_tenant IS NULL THEN RAISE EXCEPTION 'chat: profile missing'; END IF;
  IF NOT public._chat_module_enabled(v_tenant) THEN
    RAISE EXCEPTION 'chat: module disabled';
  END IF;
  IF NOT (SELECT a.can_start FROM public._chat_access(v_tenant, v_user) a) THEN
    RAISE EXCEPTION 'chat: tier disabled';
  END IF;

  INSERT INTO public.conversations (tenant_id, kind, created_by, title, last_message_at)
  VALUES (v_tenant, 'group', v_user, v_title, now())
  RETURNING id INTO v_conv;
  INSERT INTO public.conversation_participants (conversation_id, user_id, tenant_id, role)
  VALUES (v_conv, v_user, v_tenant, 'owner');

  IF public._chat_add_members(
       v_conv, v_user, public.filter_group_candidates(v_user, p_member_ids), false) = 0 THEN
    RAISE EXCEPTION 'chat: no eligible members';
  END IF;
  RETURN v_conv;
END;
$function$;

CREATE OR REPLACE FUNCTION public.add_group_members(p_conversation_id uuid, p_member_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'chat: authentication required'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.conversations c
     WHERE c.id = p_conversation_id AND c.kind = 'group' AND c.tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'chat: group not found';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.conversation_participants cp
     WHERE cp.conversation_id = p_conversation_id AND cp.user_id = v_user AND cp.role = 'owner'
  ) THEN
    RAISE EXCEPTION 'chat: owner required';
  END IF;
  IF COALESCE(cardinality(p_member_ids), 0) > 49 THEN
    RAISE EXCEPTION 'chat: too many members';
  END IF;
  IF NOT public._chat_module_enabled(v_tenant) THEN
    RAISE EXCEPTION 'chat: module disabled';
  END IF;
  IF NOT (SELECT a.can_start FROM public._chat_access(v_tenant, v_user) a) THEN
    RAISE EXCEPTION 'chat: tier disabled';
  END IF;

  RETURN public._chat_add_members(
    p_conversation_id, v_user, public.filter_group_candidates(v_user, p_member_ids), true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.remove_group_member(p_conversation_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'chat: authentication required'; END IF;
  IF p_user_id = v_user THEN RAISE EXCEPTION 'chat: invalid peer'; END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM public.conversation_participants cp
      JOIN public.conversations c ON c.id = cp.conversation_id
     WHERE cp.conversation_id = p_conversation_id AND cp.user_id = v_user
       AND cp.role = 'owner' AND c.kind = 'group' AND c.tenant_id = public.current_tenant_id()
  ) THEN
    RAISE EXCEPTION 'chat: owner required';
  END IF;
  -- Rozmowa przed uczestnikiem: ta sama kolejność blokad co przy wysyłaniu.
  PERFORM 1 FROM public.conversations WHERE id = p_conversation_id FOR UPDATE;
  DELETE FROM public.conversation_participants
   WHERE conversation_id = p_conversation_id AND user_id = p_user_id AND role <> 'owner';
  IF NOT FOUND THEN RAISE EXCEPTION 'chat: member not found'; END IF;
END;
$function$;
COMMENT ON FUNCTION public.remove_group_member(uuid, uuid) IS
  'Właściciel usuwa osobę z kręgu. Jej wcześniejsze wiadomości zostają, dostęp do rozmowy znika od razu.';
REVOKE ALL ON FUNCTION public.remove_group_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_group_member(uuid, uuid) TO authenticated, service_role;

-- Każde odejście z rozmowy (wyjście, usunięcie z kręgu, skasowanie konta)
-- przechodzi tędy: krąg bez właściciela dostaje następnego w kolejności
-- dołączenia, a rozmowa bez uczestników znika. Gdy usuwana jest sama rozmowa,
-- jej wiersza już nie ma i wyzwalacz nic nie robi.
CREATE OR REPLACE FUNCTION public.tg_chat_group_continuity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_kind text;
BEGIN
  SELECT c.kind INTO v_kind
    FROM public.conversations c WHERE c.id = OLD.conversation_id FOR UPDATE;
  IF NOT FOUND THEN RETURN OLD; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.conversation_participants
                  WHERE conversation_id = OLD.conversation_id) THEN
    DELETE FROM public.conversations WHERE id = OLD.conversation_id;
    RETURN OLD;
  END IF;

  IF v_kind = 'group' THEN
    UPDATE public.conversation_participants
       SET role = 'owner'
     WHERE id = (SELECT cp.id FROM public.conversation_participants cp
                  WHERE cp.conversation_id = OLD.conversation_id
                  ORDER BY cp.created_at, cp.id LIMIT 1)
       AND NOT EXISTS (SELECT 1 FROM public.conversation_participants o
                        WHERE o.conversation_id = OLD.conversation_id AND o.role = 'owner');
  END IF;

  -- Kto stracił rozmowę, traci też jej treść w swoich powiadomieniach.
  -- Przy kasowaniu konta usuwa je kaskada, a tu każda rozmowa czytałaby je od nowa.
  IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id) THEN
    DELETE FROM public.notifications n
     WHERE n.user_id = OLD.user_id AND n.tenant_id = OLD.tenant_id
       AND n.kind = 'message'
       AND split_part(n.href, '&m=', 1) = '/messages?c=' || OLD.conversation_id::text;
  END IF;

  PERFORM public._chat_touch(OLD.conversation_id);
  RETURN OLD;
END;
$function$;
REVOKE ALL ON FUNCTION public.tg_chat_group_continuity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS chat_group_continuity ON public.conversation_participants;
CREATE TRIGGER chat_group_continuity
  AFTER DELETE ON public.conversation_participants
  FOR EACH ROW EXECUTE FUNCTION public.tg_chat_group_continuity();

CREATE OR REPLACE FUNCTION public.leave_group_conversation(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'chat: authentication required'; END IF;
  -- Blokada rozmowy przed uczestnikiem: dwie osoby wychodzące naraz (albo wyjście
  -- w chwili nowej wiadomości) inaczej się zakleszczają.
  PERFORM 1 FROM public.conversations
    WHERE id = p_conversation_id AND kind = 'group' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'chat: group not found'; END IF;
  DELETE FROM public.conversation_participants
   WHERE conversation_id = p_conversation_id AND user_id = v_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'chat: not a participant'; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rename_group_conversation(p_conversation_id uuid, p_title text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_title text := btrim(COALESCE(p_title, ''));
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'chat: authentication required'; END IF;
  IF length(v_title) < 2 OR length(v_title) > 80 THEN
    RAISE EXCEPTION 'chat: invalid group title';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.conversation_participants
     WHERE conversation_id = p_conversation_id AND user_id = v_user AND role = 'owner'
       AND tenant_id = public.current_tenant_id()
  ) THEN
    RAISE EXCEPTION 'chat: owner required';
  END IF;
  UPDATE public.conversations SET title = v_title
   WHERE id = p_conversation_id AND kind = 'group';
  PERFORM public._chat_touch(p_conversation_id);
END;
$function$;

-- Klient ma EXECUTE, bo wołają ją polityki kanału na żywo. Odpowiada więc tylko
-- o wołającym - pytana o inną osobę zdradzałaby skład rozmowy po jej adresie.
CREATE OR REPLACE FUNCTION public.is_tenant_conversation_member(_conv uuid, _user uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.conversation_participants cp
      JOIN public.conversations c ON c.id = cp.conversation_id
     WHERE cp.conversation_id = _conv
       AND cp.user_id = _user
       AND cp.user_id = auth.uid()
       AND c.tenant_id = public.current_tenant_id()
  );
$function$;

CREATE OR REPLACE FUNCTION public.chat_set_message_ttl(p_conversation_id uuid, p_ttl_seconds integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'chat: authentication required'; END IF;
  IF p_ttl_seconds IS NOT NULL AND p_ttl_seconds NOT IN (86400, 604800, 7776000) THEN
    RAISE EXCEPTION 'chat: invalid ttl';
  END IF;
  IF NOT public.is_tenant_conversation_member(p_conversation_id, v_uid) THEN
    RAISE EXCEPTION 'chat: not a member';
  END IF;
  IF public._chat_direct_blocked(p_conversation_id, v_uid) THEN
    RAISE EXCEPTION 'chat: blocked';
  END IF;
  UPDATE public.conversations SET message_ttl_seconds = p_ttl_seconds
   WHERE id = p_conversation_id;
  PERFORM public._chat_touch(p_conversation_id);
END;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Nowa rozmowa dziedziczy domyślny czas znikania ustawiony przez najemcę.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_conversations_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_raw text;
BEGIN
  IF NEW.message_ttl_seconds IS NULL THEN
    SELECT s.value ->> 'default_message_ttl_seconds' INTO v_raw
      FROM public.site_settings s
     WHERE s.key = 'community_modules' AND s.tenant_id = NEW.tenant_id;
    IF v_raw IN ('86400', '604800', '7776000') THEN
      NEW.message_ttl_seconds := v_raw::integer;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.tg_conversations_defaults() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS conversations_defaults ON public.conversations;
CREATE TRIGGER conversations_defaults
  BEFORE INSERT ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.tg_conversations_defaults();

-- ---------------------------------------------------------------------------
-- 5. Usunięcie konta założyciela nie kasuje cudzych rozmów.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_attribute
              WHERE attrelid = 'public.conversations'::regclass
                AND attname = 'created_by' AND attnotnull) THEN
    ALTER TABLE public.conversations ALTER COLUMN created_by DROP NOT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.conversations'::regclass
                    AND conname = 'conversations_created_by_fkey' AND confdeltype = 'n') THEN
    ALTER TABLE public.conversations DROP CONSTRAINT IF EXISTS conversations_created_by_fkey;
    ALTER TABLE public.conversations
      ADD CONSTRAINT conversations_created_by_fkey
      FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;
COMMENT ON COLUMN public.conversations.created_by IS
  'Kto założył rozmowę. NULL po usunięciu konta: rozmowa należy do pozostałych uczestników.';

-- ---------------------------------------------------------------------------
-- 6. Krąg wydarzenia nie ujawnia więcej niż lista uczestników.
-- ---------------------------------------------------------------------------
-- Zakłada go gospodarz albo redakcja (admin, editor, super_admin), nigdy samo
-- „author". Przy Chatham House kręgu nie ma. Uczestnicy: RSVP „going" oraz
-- zgłoszenia przyjęte bez rezygnacji z listy; resztę odsiewa wspólny filtr
-- (widoczność profilu, blokady, ustawienia czatu, odbiorca chroniony).
CREATE OR REPLACE FUNCTION public.create_event_group(p_event_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_members uuid[];
  v_title text;
  v_conv uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'events: authentication required'; END IF;

  SELECT * INTO v_event FROM public.events
   WHERE id = p_event_id
   FOR UPDATE;                       -- serializacja podwójnego kliknięcia
  IF NOT FOUND
     OR v_event.tenant_id IS DISTINCT FROM
        (SELECT p.tenant_id FROM public.profiles p WHERE p.id = v_uid) THEN
    RAISE EXCEPTION 'events: event not found';
  END IF;
  IF v_event.status = 'draft' THEN RAISE EXCEPTION 'events: event not published'; END IF;
  IF v_event.host_user_id IS DISTINCT FROM v_uid
     AND NOT (public.has_role(v_uid, 'admin'::public.app_role)
              OR public.has_role(v_uid, 'super_admin'::public.app_role)
              OR public.has_role(v_uid, 'editor'::public.app_role)) THEN
    RAISE EXCEPTION 'events: host or staff role required';
  END IF;

  IF v_event.conversation_id IS NOT NULL THEN
    -- Osoba spoza kręgu dostałaby puste okno: serwer mówi wprost, że krąg jest.
    IF NOT public.is_conversation_member(v_event.conversation_id, v_uid) THEN
      RAISE EXCEPTION 'events: group already exists';
    END IF;
    RETURN v_event.conversation_id;  -- idempotencja
  END IF;
  IF COALESCE(v_event.chatham_house, false) THEN
    RAISE EXCEPTION 'events: chatham house';
  END IF;

  WITH opted_out AS (
    SELECT pe.user_id
      FROM public.event_registrations r
      JOIN public.event_people pe ON pe.id = r.person_id AND pe.tenant_id = r.tenant_id
     WHERE r.tenant_id = v_event.tenant_id AND r.event_id = p_event_id
       AND r.directory_opt_out AND pe.user_id IS NOT NULL
  ), attending AS (
    SELECT v_event.host_user_id AS user_id, '-infinity'::timestamptz AS since
    UNION ALL
    SELECT r.user_id, r.created_at FROM public.event_rsvps r
     WHERE r.event_id = p_event_id AND r.status = 'going'
    UNION ALL
    SELECT pe.user_id, r.created_at
      FROM public.event_registrations r
      JOIN public.event_people pe ON pe.id = r.person_id AND pe.tenant_id = r.tenant_id
     WHERE r.tenant_id = v_event.tenant_id AND r.event_id = p_event_id
       AND r.status IN ('approved', 'attended')
  ), ranked AS (
    SELECT a.user_id, min(a.since) AS since
      FROM attending a
     WHERE a.user_id IS NOT NULL AND a.user_id <> v_uid
       AND a.user_id NOT IN (SELECT o.user_id FROM opted_out o)
     GROUP BY a.user_id
  )
  SELECT array_agg(q.user_id ORDER BY q.since) INTO v_members
    FROM (SELECT user_id, since FROM ranked ORDER BY since, user_id LIMIT 49) q;
  IF COALESCE(cardinality(v_members), 0) = 0 THEN
    RAISE EXCEPTION 'events: no attendees to invite';
  END IF;

  v_title := left(btrim(COALESCE(NULLIF(v_event.title_pl, ''), v_event.title_en, 'Event')), 80);
  IF length(v_title) < 2 THEN v_title := 'Event'; END IF;
  v_conv := public.create_group_conversation(v_title, v_members);
  UPDATE public.events SET conversation_id = v_conv WHERE id = p_event_id;
  RETURN v_conv;
END;
$function$;

RESET lock_timeout;
