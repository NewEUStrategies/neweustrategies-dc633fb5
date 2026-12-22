-- migrations-mirror: supabase/migrations/20261221120200_club_mode_change_keeps_authors_hidden.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- Kluby: zmiana trybu podpisu nie odslania autora w zadna strone (cz. 3 z 3)
--
-- POLUZOWANIE. Watek zwykle DZIEDZICZY tryb. Przeniesienie do jawnego dzialu,
-- usuniecie dzialu z przeniesieniem watkow albo poluzowanie trybu dzialu lub klubu
-- podpisywalo nazwiskiem wszystkie wpisy zlozone wczesniej pod regula Chatham House.
-- Teraz taki watek dostaje wlasny tryb 'chatham', a nowe watki biora juz tryb nowy.
--
-- COFNIECIE POMYLKI. Watek zaostrzony przed chwila, w ktorym od tej pory nikt nic nie
-- zostawil, nie ma czego chronic: wszystkie jego wpisy powstaly pod dawnym trybem.
-- Po powrocie do niego odzyskuje podpisy, zamiast zostac anonimowy na zawsze.
--
-- ZAOSTRZENIE. Wpis dotad podpisany traci nazwisko, ale czytelnicy je pamietaja.
-- Z aliasem wspolnym dla osoby i watku wskazywal wiec autora jej anonimowych wpisow
-- z tego watku oraz wszystkich, ktore dopisze juz pod regula Chatham House. Watek
-- zapamietuje chwile zaostrzenia, a wpisy podpisane do niej maja alias z osobnej
-- puli (`club_author_alias`, cz. 1) i osobny wiersz na liscie uczestnikow.
--
-- Watki zaostrzone PRZED ta migracja zostaja przy dotychczasowych aliasach: chwili
-- zmiany nikt nie zapisal, a pary alias = nazwisko z tamtych watkow sa juz znane.
--
-- Bez zmian sygnatur RPC. Idempotentna.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Wyzwalacze zmiany trybu
-- ----------------------------------------------------------------------------
-- Wyzwalacze, a nie poprawka w trzech RPC: kazda nastepna droga zmiany dzialu lub
-- trybu jest objeta od razu.

-- Czy poluzowany watek zostaje poufny. `p_since` NULL = poufny od poczatku. Liczy sie
-- kazdy slad, ktory klub pokazuje z osoba, a pod regula Chatham House bez niej: takze
-- poprawka, stanowisko i reakcja.
CREATE OR REPLACE FUNCTION public.club_thread_stays_chatham(p_thread uuid, p_since timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT p_since IS NULL
      OR EXISTS (SELECT 1 FROM public.club_threads t
                  WHERE t.id = p_thread AND t.edited_at > p_since)
      OR EXISTS (SELECT 1 FROM public.club_replies r
                  WHERE r.thread_id = p_thread AND GREATEST(r.created_at, r.edited_at) > p_since)
      OR EXISTS (SELECT 1 FROM public.club_thread_questions q
                  WHERE q.thread_id = p_thread AND GREATEST(q.created_at, q.answered_at) > p_since)
      OR EXISTS (SELECT 1 FROM public.club_thread_documents d
                  WHERE d.thread_id = p_thread AND d.created_at > p_since)
      OR EXISTS (SELECT 1 FROM public.club_thread_milestones m
                  WHERE m.thread_id = p_thread AND m.created_at > p_since)
      OR EXISTS (SELECT 1 FROM public.club_stances s
                  WHERE s.thread_id = p_thread AND s.updated_at > p_since)
      OR EXISTS (SELECT 1 FROM public.club_reactions x
                  WHERE x.target_type = 'thread' AND x.target_id = p_thread AND x.created_at > p_since)
      OR EXISTS (SELECT 1 FROM public.club_replies r
                   JOIN public.club_reactions x ON x.target_type = 'reply' AND x.target_id = r.id
                  WHERE r.thread_id = p_thread AND x.created_at > p_since)
$$;

CREATE OR REPLACE FUNCTION public.club_threads_keep_chatham()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_was  text;
  v_will text;
BEGIN
  SELECT COALESCE(OLD.attribution_mode, g.attribution_mode, c.attribution_mode) INTO v_was
    FROM public.club_groups g JOIN public.clubs c ON c.id = g.club_id WHERE g.id = OLD.group_id;
  SELECT COALESCE(NEW.attribution_mode, g.attribution_mode, c.attribution_mode) INTO v_will
    FROM public.club_groups g JOIN public.clubs c ON c.id = g.club_id WHERE g.id = NEW.group_id;
  IF v_was = 'chatham' AND v_will IS DISTINCT FROM 'chatham' THEN
    IF public.club_thread_stays_chatham(OLD.id, OLD.chatham_since) THEN
      NEW.attribution_mode := 'chatham';
    ELSE
      NEW.chatham_since := NULL;
    END IF;
  ELSIF v_will = 'chatham' AND v_was IS DISTINCT FROM 'chatham'
     AND NEW.group_id IS DISTINCT FROM OLD.group_id THEN
    -- Tylko przeniesienie. Przy poluzowaniu trybu klub ma tu juz nowy tryb, a przesunieta
    -- chwila zaostrzenia wlozylaby poufne wpisy do puli tych, ktore wyszly z nazwiskiem.
    -- Zegar, a nie now(): wpis z transakcji zaczetej przed nasza tez byl podpisany.
    NEW.chatham_since := clock_timestamp();
  END IF;

  -- Podpisane wpisy, ktore czekaja na akceptacje, biora alias z osobnej puli
  -- (`club_author_alias`). Lista, a nie zmiana wpisow: cofniecie oddaje im podpis samo,
  -- a akceptacja, ktora trzyma juz odpowiedz i czeka na watek, nie zakleszcza sie z nami.
  IF NEW.chatham_since IS DISTINCT FROM OLD.chatham_since THEN
    NEW.chatham_held := CASE WHEN NEW.chatham_since IS NOT NULL THEN
      (SELECT array_agg(r.id) FROM public.club_replies r
        WHERE r.thread_id = NEW.id AND r.status = 'pending' AND NOT r.is_anonymous)
      || CASE WHEN NEW.status = 'pending' AND NOT NEW.is_anonymous THEN ARRAY[NEW.id] END END;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.club_mode_keep_chatham()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_club_mode text;
BEGIN
  IF TG_TABLE_NAME = 'clubs' THEN
    IF OLD.attribution_mode = 'chatham' AND NEW.attribution_mode IS DISTINCT FROM 'chatham' THEN
      UPDATE public.club_threads t
         SET (attribution_mode, chatham_since) = (
               SELECT CASE WHEN k.stays THEN 'chatham' END, CASE WHEN k.stays THEN t.chatham_since END
                 FROM public.club_thread_stays_chatham(t.id, t.chatham_since) k(stays))
        FROM public.club_groups g
       WHERE g.id = t.group_id AND t.club_id = NEW.id
         AND t.attribution_mode IS NULL AND g.attribution_mode IS NULL;
    ELSIF NEW.attribution_mode = 'chatham' AND OLD.attribution_mode IS DISTINCT FROM 'chatham' THEN
      UPDATE public.club_threads t SET chatham_since = clock_timestamp()
        FROM public.club_groups g
       WHERE g.id = t.group_id AND t.club_id = NEW.id
         AND t.attribution_mode IS NULL AND g.attribution_mode IS NULL;
    END IF;
  ELSE
    SELECT c.attribution_mode INTO v_club_mode FROM public.clubs c WHERE c.id = NEW.club_id;
    IF COALESCE(OLD.attribution_mode, v_club_mode) = 'chatham'
       AND COALESCE(NEW.attribution_mode, v_club_mode) IS DISTINCT FROM 'chatham' THEN
      UPDATE public.club_threads t
         SET (attribution_mode, chatham_since) = (
               SELECT CASE WHEN k.stays THEN 'chatham' END, CASE WHEN k.stays THEN t.chatham_since END
                 FROM public.club_thread_stays_chatham(t.id, t.chatham_since) k(stays))
       WHERE t.group_id = NEW.id AND t.attribution_mode IS NULL;
    ELSIF COALESCE(NEW.attribution_mode, v_club_mode) = 'chatham'
       AND COALESCE(OLD.attribution_mode, v_club_mode) IS DISTINCT FROM 'chatham' THEN
      UPDATE public.club_threads t SET chatham_since = clock_timestamp()
       WHERE t.group_id = NEW.id AND t.attribution_mode IS NULL;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.club_thread_stays_chatham(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_thread_stays_chatham(uuid, timestamptz) TO service_role;
REVOKE ALL ON FUNCTION public.club_threads_keep_chatham() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.club_mode_keep_chatham() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS club_threads_keep_chatham_tg ON public.club_threads;
CREATE TRIGGER club_threads_keep_chatham_tg
  BEFORE UPDATE OF group_id, chatham_since ON public.club_threads
  FOR EACH ROW EXECUTE FUNCTION public.club_threads_keep_chatham();

DROP TRIGGER IF EXISTS club_groups_keep_chatham_tg ON public.club_groups;
CREATE TRIGGER club_groups_keep_chatham_tg
  AFTER UPDATE OF attribution_mode ON public.club_groups
  FOR EACH ROW EXECUTE FUNCTION public.club_mode_keep_chatham();

DROP TRIGGER IF EXISTS clubs_keep_chatham_tg ON public.clubs;
CREATE TRIGGER clubs_keep_chatham_tg
  AFTER UPDATE OF attribution_mode ON public.clubs
  FOR EACH ROW EXECUTE FUNCTION public.club_mode_keep_chatham();

-- ----------------------------------------------------------------------------
-- 2. Tresc watku i odpowiedzi: alias z wlasciwej puli
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.club_thread_view(p_club_id uuid, p_slug text)
RETURNS TABLE(id uuid, club_id uuid, group_id uuid, slug text, title text, body text, kind text, status text, anchor_type text, anchor_id text, is_anonymous boolean, author_id uuid, author_name text, author_avatar text, author_slug text, author_alias text, posted_by_admin_name text, reply_count integer, participant_count integer, reaction_count integer, pinned_at timestamp with time zone, locked_at timestamp with time zone, resolved_reply_id uuid, created_at timestamp with time zone, edited_at timestamp with time zone, attribution_mode text, poll_id uuid, can_reply boolean, can_moderate boolean, reason text, topic text, icon text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT
    t.id, t.club_id, t.group_id, t.slug,
    t.title, t.body, t.kind, t.status,
    t.anchor_type, t.anchor_id,
    t.is_anonymous,
    CASE WHEN t.is_anonymous OR attr.mode = 'chatham' THEN NULL ELSE t.author_id END,
    CASE WHEN t.is_anonymous OR attr.mode = 'chatham' THEN NULL
         ELSE COALESCE(NULLIF(btrim(p.display_name), ''), 'User') END,
    CASE WHEN t.is_anonymous OR attr.mode = 'chatham' OR p.hide_avatar THEN NULL
         ELSE p.avatar_url END,
    CASE WHEN t.is_anonymous OR attr.mode = 'chatham' THEN NULL ELSE p.slug END,
    CASE WHEN t.is_anonymous OR attr.mode = 'chatham'
         THEN public.club_author_alias(t.id, t.author_id,
                CASE WHEN NOT t.is_anonymous THEN t.created_at END)
         ELSE NULL END,
    NULLIF(btrim(pa.display_name), ''),
    t.reply_count, t.participant_count, t.reaction_count,
    t.pinned_at, t.locked_at, t.resolved_reply_id,
    t.created_at, t.edited_at,
    attr.mode,
    CASE WHEN t.kind = 'poll' THEN t.poll_id ELSE NULL END,
    (cap.can_reply AND t.locked_at IS NULL AND t.status NOT IN ('locked', 'hidden', 'deleted')),
    cap.can_moderate,
    cap.reason,
    t.topic,
    t.icon
  FROM public.club_threads t
  JOIN public.club_groups g ON g.id = t.group_id
  JOIN public.clubs c ON c.id = t.club_id
  CROSS JOIN LATERAL (SELECT COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) AS mode) attr
  CROSS JOIN LATERAL public.club_capabilities(t.club_id, t.group_id, auth.uid()) cap
  LEFT JOIN public.profiles p ON p.id = t.author_id
  LEFT JOIN public.profiles pa ON pa.id = t.posted_by_admin_id
  WHERE t.club_id = p_club_id
    AND t.slug = p_slug
    AND cap.can_read
    AND (
      t.status IN ('open', 'resolved', 'dormant', 'locked')
      OR cap.can_moderate
      OR (t.status = 'pending' AND t.author_id = auth.uid())
    )
$function$;

REVOKE ALL ON FUNCTION public.club_thread_view(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_thread_view(uuid, text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_replies_list(p_thread_id uuid, p_sort text DEFAULT 'chronological'::text, p_limit integer DEFAULT 200, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, parent_id uuid, depth smallint, body text, status text, is_anonymous boolean, author_id uuid, author_name text, author_avatar text, author_slug text, author_alias text, posted_by_admin_name text, reaction_count integer, created_at timestamp with time zone, edited_at timestamp with time zone, is_resolution boolean, author_stance text, total_count bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  WITH thread AS (
    SELECT t.*, COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) AS attribution
      FROM public.club_threads t
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE t.id = p_thread_id
  ),
  cap AS (
    SELECT * FROM public.club_capabilities(
      (SELECT club_id FROM thread), (SELECT group_id FROM thread), auth.uid())
  ),
  rows AS (
    SELECT
      r.id, r.parent_id, r.depth, r.body, r.status, r.is_anonymous,
      CASE WHEN r.is_anonymous OR th.attribution = 'chatham' THEN NULL ELSE r.author_id END AS a_id,
      CASE WHEN r.is_anonymous OR th.attribution = 'chatham' THEN NULL
           ELSE COALESCE(NULLIF(btrim(p.display_name), ''), 'User') END AS a_name,
      CASE WHEN r.is_anonymous OR th.attribution = 'chatham' OR p.hide_avatar THEN NULL
           ELSE p.avatar_url END AS a_avatar,
      CASE WHEN r.is_anonymous OR th.attribution = 'chatham' THEN NULL ELSE p.slug END AS a_slug,
      CASE WHEN r.is_anonymous OR th.attribution = 'chatham'
           THEN public.club_author_alias(r.thread_id, r.author_id,
                  CASE WHEN NOT r.is_anonymous THEN r.created_at END)
           ELSE NULL END AS a_alias,
      NULLIF(btrim(pa.display_name), '') AS pb_name,
      r.reaction_count, r.created_at, r.edited_at,
      (th.resolved_reply_id = r.id) AS is_res,
      -- Stanowisko ma sens wylacznie w watku typu 'position' i wylacznie przy
      -- autorstwie jawnym (patrz naglowek sekcji).
      CASE WHEN th.kind = 'position'
                AND NOT r.is_anonymous
                AND th.attribution IS DISTINCT FROM 'chatham'
           THEN st.stance ELSE NULL END AS a_stance
    FROM public.club_replies r
    CROSS JOIN thread th
    CROSS JOIN cap
    LEFT JOIN public.profiles p ON p.id = r.author_id
    LEFT JOIN public.profiles pa ON pa.id = r.posted_by_admin_id
    LEFT JOIN public.club_stances st
           ON st.thread_id = r.thread_id AND st.user_id = r.author_id
    WHERE r.thread_id = p_thread_id
      AND cap.can_read
      -- Status WATKU, nie tylko odpowiedzi. club_moderate('thread', ..., 'hide')
      -- zmienia wylacznie club_threads.status i nie dotyka odpowiedzi, wiec bez
      -- tego warunku ukrycie watku zabieralo naglowek, a tresc zostawiala
      -- czytelna kazdemu czlonkowi - dokladnie odwrotnie, niz brzmi ta akcja.
      AND (th.status IN ('open', 'resolved', 'dormant', 'locked')
           OR cap.can_moderate
           OR (th.status = 'pending' AND th.author_id = auth.uid()))
      AND (r.status = 'visible' OR cap.can_moderate
           OR (r.status = 'pending' AND r.author_id = auth.uid()))
  )
  SELECT r.*, count(*) OVER () AS total_count
  FROM rows r
  ORDER BY
    r.is_res DESC NULLS LAST,
    CASE WHEN p_sort = 'best' THEN r.reaction_count ELSE 0 END DESC,
    -- 'stance' grupuje: najpierw poparcie, potem sprzeciw, potem wstrzymanie,
    -- na koncu glosy bez zadeklarowanego stanowiska. To jest MAPA SPORU -
    -- czytelnik widzi dwa obozy, a nie kolejnosc wpisywania.
    CASE WHEN p_sort = 'stance' THEN
      CASE r.a_stance WHEN 'support' THEN 0 WHEN 'oppose' THEN 1
                      WHEN 'abstain' THEN 2 ELSE 3 END
      ELSE 0 END ASC,
    r.created_at ASC, r.id ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$function$;

REVOKE ALL ON FUNCTION public.club_replies_list(uuid, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_replies_list(uuid, text, integer, integer) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Uczestnicy: jeden podpis = jeden wiersz, wpis bez akceptacji nie wychodzi
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.club_thread_participants(p_thread_id uuid, p_limit integer DEFAULT 50)
RETURNS TABLE(participant_key text, user_id uuid, display_name text, avatar_url text, profile_slug text, alias text, club_role text, is_thread_author boolean, reply_count integer, question_count integer, document_count integer, reactions_received integer, stance text, first_at timestamp with time zone, last_at timestamp with time zone)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH acc AS (
    SELECT a.*, t.is_anonymous AS thread_anonymous, t.chatham_since, t.chatham_held,
           t.created_at AS thread_at
      FROM public.club_thread_access(p_thread_id) a
      JOIN public.club_threads t ON t.id = a.thread_id
     WHERE a.can_read
  ),
  -- Wklad zbieramy z czterech zrodel, KAZDE ze swoja wlasna flaga anonimowosci.
  -- `signed` = wklad zlozony bez aliasu; po zaostrzeniu trybu taki sprzed zmiany
  -- dostaje wlasny wiersz, bo czytelnicy znaja jego nazwisko. `held` = podpisany,
  -- ale czekal wtedy na akceptacje: trzeci alias, wiec trzeci wiersz.
  -- Autor watku wchodzi z licznikiem wypowiedzi zero - inaczej osoba, ktora
  -- otworzyla dyskusje i nie wrocila, znikalaby z listy uczestnikow wlasnej
  -- dyskusji.
  contributions AS (
    SELECT
      acc.author_id AS uid,
      acc.hide_identity AS anon,
      NOT acc.thread_anonymous AS signed,
      COALESCE(acc.thread_id = ANY (acc.chatham_held), false) AS held,
      true  AS author_post,
      0 AS replies, 0 AS questions, 0 AS documents, 0 AS reactions,
      acc.thread_at AS at
      FROM acc
     WHERE acc.author_id IS NOT NULL
    UNION ALL
    -- Odpowiedz idzie za WLASNA flaga (i trybem chatham), tak jak podpisuje ja
    -- `club_replies_list`. Z `hide_identity` jawna odpowiedz dokladala sie do
    -- wiersza aliasu, a jej godzina i licznik wskazywaly nazwisko.
    -- Odpowiedz czekajaca na akceptacje liczy sie jej autorowi i moderacji, tak
    -- jak w `club_thread_search`; inaczej gosc poznawal nazwisko i godzine.
    SELECT r.author_id, (acc.attribution_mode = 'chatham' OR r.is_anonymous), NOT r.is_anonymous,
           COALESCE(r.id = ANY (acc.chatham_held), false), false,
           1, 0, 0, r.reaction_count, r.created_at
      FROM acc JOIN public.club_replies r ON r.thread_id = acc.thread_id
     WHERE (r.status = 'visible'
            OR (r.status = 'pending' AND (acc.can_moderate OR r.author_id = auth.uid())))
       AND r.author_id IS NOT NULL
    UNION ALL
    SELECT q.author_id, (acc.hide_identity OR q.is_anonymous),
           NOT (acc.thread_anonymous OR q.is_anonymous), false, false,
           0, 1, 0, 0, q.created_at
      FROM acc JOIN public.club_thread_questions q ON q.thread_id = acc.thread_id
     WHERE q.status <> 'hidden' AND q.author_id IS NOT NULL
    UNION ALL
    -- Zrodlo nie ma wlasnej flagi: wniesienie dokumentu nie jest aktem
    -- anonimowym, wiec chowa je wylacznie tryb chatham calego watku.
    SELECT d.added_by, acc.hide_identity, NOT acc.thread_anonymous, false, false,
           0, 0, 1, 0, d.created_at
      FROM acc JOIN public.club_thread_documents d ON d.thread_id = acc.thread_id
     WHERE d.status = 'visible' AND d.added_by IS NOT NULL
  ),
  -- Grupowanie po (osoba, podpis) - patrz naglowek sekcji. To jest jedyny
  -- powod, dla ktorego `anon` i `was_open` sa w kluczu grupowania.
  grouped AS (
    SELECT
      uid,
      anon,
      (anon AND signed AND COALESCE(at <= (SELECT acc.chatham_since FROM acc), false)) AS was_open,
      held,
      bool_or(author_post)  AS author_post,
      sum(replies)::int     AS replies,
      sum(questions)::int   AS questions,
      sum(documents)::int   AS documents,
      sum(reactions)::int   AS reactions,
      min(at)               AS first_at,
      max(at)               AS last_at
    FROM contributions
    GROUP BY 1, 2, 3, 4
  ),
  -- `first_at` wiersza `was_open` lezy przed zaostrzeniem, wiec wybiera osobna pule.
  rolled AS (
    SELECT grouped.*,
           CASE WHEN grouped.anon
                THEN public.club_author_alias(acc.thread_id, grouped.uid,
                       CASE WHEN grouped.was_open THEN grouped.first_at END) END AS alias
      FROM acc CROSS JOIN grouped
  )
  SELECT
    -- Klucz listy: identyfikator dla wierszy jawnych, alias dla anonimowych.
    -- Identyfikator NIGDY nie trafia do klucza wiersza aliasowego - klucz idzie
    -- do atrybutu w DOM, wiec byloby to ujawnienie przez tylne drzwi.
    CASE WHEN rolled.anon THEN 'alias:' || rolled.alias ELSE 'user:' || rolled.uid::text END,
    CASE WHEN rolled.anon THEN NULL ELSE rolled.uid END,
    CASE WHEN rolled.anon THEN NULL
         ELSE COALESCE(NULLIF(btrim(p.display_name), ''), 'User') END,
    CASE WHEN rolled.anon OR p.hide_avatar THEN NULL ELSE p.avatar_url END,
    CASE WHEN rolled.anon THEN NULL ELSE p.slug END,
    rolled.alias,
    -- Rola takze pod ochrona - patrz naglowek sekcji.
    CASE WHEN rolled.anon THEN NULL
         ELSE public.club_effective_member_role(cm.role, cm.role_expires_at) END,
    -- Znacznik autora laduje na tym wierszu, ktory NIESIE post otwierajacy -
    -- jawnym albo aliasowym. Alias autora i tak stoi juz nad trescia watku,
    -- wiec nie ujawnia niczego nowego.
    rolled.author_post,
    rolled.replies, rolled.questions, rolled.documents, rolled.reactions,
    -- Stanowisko jest deklaracja IMIENNA (jedna na osobe i watek), wiec stoi
    -- wylacznie przy wierszu jawnym - przy aliasie wiazaloby anonimowy wklad
    -- z publiczna deklaracja tej samej osoby.
    CASE WHEN rolled.anon THEN NULL ELSE st.stance END,
    rolled.first_at,
    rolled.last_at
  FROM acc
  JOIN rolled ON true
  LEFT JOIN public.profiles p ON p.id = rolled.uid
  LEFT JOIN public.club_members cm
         ON cm.club_id = acc.club_id AND cm.user_id = rolled.uid AND cm.status = 'active'
  LEFT JOIN public.club_stances st
         ON st.thread_id = acc.thread_id AND st.user_id = rolled.uid
  ORDER BY rolled.author_post DESC, rolled.replies DESC, rolled.last_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200))
$$;

REVOKE ALL ON FUNCTION public.club_thread_participants(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_thread_participants(uuid, integer) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Zapis dzialu nie zakleszcza sie z odpowiedziami w jego watkach
-- ----------------------------------------------------------------------------
-- Cialo z 20260808091000 z jedna zmiana: blokada wiersza klubu przed UPDATE.
CREATE OR REPLACE FUNCTION public.admin_club_group_upsert(p_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_tenant  uuid := public.current_tenant_id();
  v_id      uuid := NULLIF(p_payload->>'id', '')::uuid;
  v_club_id uuid := NULLIF(p_payload->>'club_id', '')::uuid;
  v_exists  boolean;
BEGIN
  IF NOT public.is_club_admin(v_uid) THEN
    RAISE EXCEPTION 'clubs: forbidden' USING ERRCODE = '42501';
  END IF;

  -- Klub musi nalezec do tenanta wolajacego. Bez tego sprawdzenia admin
  -- tenanta A dopisalby grupe do klubu tenanta B, podajac samo club_id.
  IF v_id IS NOT NULL THEN
    SELECT g.club_id INTO v_club_id
      FROM public.club_groups g
      JOIN public.clubs c ON c.id = g.club_id
     WHERE g.id = v_id AND c.tenant_id = v_tenant;
    IF v_club_id IS NULL THEN
      RAISE EXCEPTION 'clubs: not found' USING ERRCODE = '42501';
    END IF;
  ELSE
    SELECT true INTO v_exists FROM public.clubs
     WHERE id = v_club_id AND tenant_id = v_tenant;
    IF NOT COALESCE(v_exists, false) THEN
      RAISE EXCEPTION 'clubs: not found' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_id IS NULL THEN
    IF NULLIF(btrim(p_payload->>'slug'), '') IS NULL
       OR NULLIF(btrim(p_payload->>'name_pl'), '') IS NULL THEN
      RAISE EXCEPTION 'clubs: slug and name_pl are required' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.club_groups (
      tenant_id, club_id, slug, name_pl, name_en,
      description_pl, description_en, icon, accent_color, sort_order,
      visibility, who_can_post, moderation_mode, min_tier_rank, attribution_mode,
      opens_at, closes_at, status, anchor_type, anchor_id, created_by
    ) VALUES (
      v_tenant, v_club_id,
      btrim(p_payload->>'slug'),
      btrim(p_payload->>'name_pl'),
      COALESCE(NULLIF(btrim(p_payload->>'name_en'), ''), btrim(p_payload->>'name_pl')),
      NULLIF(btrim(p_payload->>'description_pl'), ''),
      NULLIF(btrim(p_payload->>'description_en'), ''),
      NULLIF(btrim(p_payload->>'icon'), ''),
      NULLIF(btrim(p_payload->>'accent_color'), ''),
      COALESCE((p_payload->>'sort_order')::integer,
               (SELECT COALESCE(max(sort_order), -1) + 1
                  FROM public.club_groups WHERE club_id = v_club_id)),
      -- NULL = dziedzicz z klubu. Pusty string tez znaczy dziedzicz, bo
      -- droplista "dziedziczone" wysyla wlasnie pusta wartosc.
      NULLIF(p_payload->>'visibility', ''),
      NULLIF(p_payload->>'who_can_post', ''),
      NULLIF(p_payload->>'moderation_mode', ''),
      (p_payload->>'min_tier_rank')::integer,
      NULLIF(p_payload->>'attribution_mode', ''),
      (NULLIF(p_payload->>'opens_at', ''))::timestamptz,
      (NULLIF(p_payload->>'closes_at', ''))::timestamptz,
      COALESCE(NULLIF(p_payload->>'status', ''), 'draft'),
      NULLIF(p_payload->>'anchor_type', ''),
      NULLIF(btrim(p_payload->>'anchor_id'), ''),
      v_uid
    )
    RETURNING id INTO v_id;
  ELSE
    -- Zmiana trybu dzialu blokuje jego wiersz, a potem watki; odpowiedz blokuje watek,
    -- a potem dzial. Klucz obcy odpowiedzi czeka na ten wiersz klubu, zanim ruszy watek.
    PERFORM 1 FROM public.clubs WHERE id = v_club_id FOR UPDATE;

    UPDATE public.club_groups SET
      slug             = COALESCE(NULLIF(btrim(p_payload->>'slug'), ''), slug),
      name_pl          = COALESCE(NULLIF(btrim(p_payload->>'name_pl'), ''), name_pl),
      name_en          = COALESCE(NULLIF(btrim(p_payload->>'name_en'), ''), name_en),
      description_pl   = CASE WHEN p_payload ? 'description_pl'
                              THEN NULLIF(btrim(p_payload->>'description_pl'), '') ELSE description_pl END,
      description_en   = CASE WHEN p_payload ? 'description_en'
                              THEN NULLIF(btrim(p_payload->>'description_en'), '') ELSE description_en END,
      icon             = CASE WHEN p_payload ? 'icon'
                              THEN NULLIF(btrim(p_payload->>'icon'), '') ELSE icon END,
      accent_color     = CASE WHEN p_payload ? 'accent_color'
                              THEN NULLIF(btrim(p_payload->>'accent_color'), '') ELSE accent_color END,
      sort_order       = COALESCE((p_payload->>'sort_order')::integer, sort_order),
      visibility       = CASE WHEN p_payload ? 'visibility'
                              THEN NULLIF(p_payload->>'visibility', '') ELSE visibility END,
      who_can_post     = CASE WHEN p_payload ? 'who_can_post'
                              THEN NULLIF(p_payload->>'who_can_post', '') ELSE who_can_post END,
      moderation_mode  = CASE WHEN p_payload ? 'moderation_mode'
                              THEN NULLIF(p_payload->>'moderation_mode', '') ELSE moderation_mode END,
      min_tier_rank    = CASE WHEN p_payload ? 'min_tier_rank'
                              THEN (p_payload->>'min_tier_rank')::integer ELSE min_tier_rank END,
      attribution_mode = CASE WHEN p_payload ? 'attribution_mode'
                              THEN NULLIF(p_payload->>'attribution_mode', '') ELSE attribution_mode END,
      opens_at         = CASE WHEN p_payload ? 'opens_at'
                              THEN (NULLIF(p_payload->>'opens_at', ''))::timestamptz ELSE opens_at END,
      closes_at        = CASE WHEN p_payload ? 'closes_at'
                              THEN (NULLIF(p_payload->>'closes_at', ''))::timestamptz ELSE closes_at END,
      status           = COALESCE(NULLIF(p_payload->>'status', ''), status),
      anchor_type      = CASE WHEN p_payload ? 'anchor_type'
                              THEN NULLIF(p_payload->>'anchor_type', '') ELSE anchor_type END,
      anchor_id        = CASE WHEN p_payload ? 'anchor_id'
                              THEN NULLIF(btrim(p_payload->>'anchor_id'), '') ELSE anchor_id END
    WHERE id = v_id;
  END IF;

  RETURN v_id;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'clubs: slug already taken' USING ERRCODE = '23505';
END;
$$;

COMMENT ON FUNCTION public.admin_club_group_upsert(jsonb) IS
  'Tworzy albo aktualizuje grupe. NULL/pusty string w kolumnie ustawienia = dziedzicz z klubu (droplista "dziedziczone" wysyla pusta wartosc).';

REVOKE ALL ON FUNCTION public.admin_club_group_upsert(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_club_group_upsert(jsonb) TO authenticated, service_role;

-- To samo od strony moderacji: akceptacja i ukrycie blokuja odpowiedz albo watek,
-- a licznik na koncu klub. Bez wiersza klubu na poczatku czekaly na zmiane trybu, a ona
-- na nie. Cialo z 20260808095000 z jedna zmiana: blokada klubu przed UPDATE.
CREATE OR REPLACE FUNCTION public.club_moderate(
  p_target_type text,
  p_target_id   uuid,
  p_action      text,
  p_reason      text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_club  uuid;
  v_group uuid;
  v_caps  record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'clubs: authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_target_type NOT IN ('thread', 'reply') THEN
    RAISE EXCEPTION 'clubs: invalid target type' USING ERRCODE = '22023';
  END IF;
  IF p_action NOT IN ('approve','hide','delete','lock','unlock','pin','unpin') THEN
    RAISE EXCEPTION 'clubs: invalid moderation action %', p_action USING ERRCODE = '22023';
  END IF;
  -- Przypiecie i zamkniecie dotycza WATKU; odpowiedzi da sie tylko
  -- zatwierdzic, ukryc albo usunac.
  IF p_target_type = 'reply' AND p_action IN ('lock','unlock','pin','unpin') THEN
    RAISE EXCEPTION 'clubs: action not applicable to a reply' USING ERRCODE = '22023';
  END IF;

  IF p_target_type = 'thread' THEN
    SELECT club_id, group_id INTO v_club, v_group FROM public.club_threads WHERE id = p_target_id;
  ELSE
    SELECT t.club_id, t.group_id INTO v_club, v_group
      FROM public.club_replies r JOIN public.club_threads t ON t.id = r.thread_id
     WHERE r.id = p_target_id;
  END IF;
  IF v_club IS NULL THEN
    RAISE EXCEPTION 'clubs: not found' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_caps FROM public.club_capabilities(v_club, v_group, v_uid);
  IF NOT COALESCE(v_caps.can_moderate, false) THEN
    RAISE EXCEPTION 'clubs: forbidden' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.clubs WHERE id = v_club FOR KEY SHARE;

  IF p_target_type = 'thread' THEN
    UPDATE public.club_threads SET
      status = CASE p_action
                 WHEN 'approve' THEN 'open'
                 WHEN 'hide'    THEN 'hidden'
                 WHEN 'delete'  THEN 'deleted'
                 WHEN 'lock'    THEN 'locked'
                 WHEN 'unlock'  THEN 'open'
                 ELSE status END,
      locked_at = CASE p_action
                    WHEN 'lock'   THEN now()
                    WHEN 'unlock' THEN NULL
                    ELSE locked_at END,
      pinned_at = CASE p_action
                    WHEN 'pin'   THEN now()
                    WHEN 'unpin' THEN NULL
                    ELSE pinned_at END
    WHERE id = p_target_id;
  ELSE
    UPDATE public.club_replies SET
      status = CASE p_action
                 WHEN 'approve' THEN 'visible'
                 WHEN 'hide'    THEN 'hidden'
                 WHEN 'delete'  THEN 'deleted'
                 ELSE status END
    WHERE id = p_target_id;
  END IF;

  INSERT INTO public.club_moderation_log (
    tenant_id, club_id, moderator_id, action, target_type, target_id, reason
  )
  SELECT c.tenant_id, v_club, v_uid, p_action, p_target_type, p_target_id,
         NULLIF(btrim(COALESCE(p_reason, '')), '')
    FROM public.clubs c WHERE c.id = v_club;

  RETURN true;
END;
$$;

COMMENT ON FUNCTION public.club_moderate(text, uuid, text, text) IS
  'Akcja moderacyjna na tresci. Kazda zostawia slad w club_moderation_log; przypiecie i zamkniecie dotycza wylacznie watku.';

REVOKE ALL ON FUNCTION public.club_moderate(text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_moderate(text, uuid, text, text) TO authenticated, service_role;
