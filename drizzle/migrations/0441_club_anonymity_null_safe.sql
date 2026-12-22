-- migrations-mirror: supabase/migrations/20261221120000_club_anonymity_null_safe.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- Kluby: tozsamosc chroniona nie wychodzi z RPC (cz. 1 z 3)
--
-- Bledy tej samej rodziny, potwierdzone na bazie z kompletem migracji:
--
--  1. LOGIKA TROJWARTOSCIOWA. `club_reaction_actors` maskowala reagujacych
--     warunkiem `user_id <> auth.uid()`. Gosc nie ma auth.uid(), warunek dawal
--     NULL i CASE szedl galezia ELSE z nazwiskiem, awatarem i slugiem.
--     Migracja 20260809200822 odebrala EXECUTE tylko roli PUBLIC, a domyslne
--     uprawnienia schematu nadaja je tez `anon` wprost.
--  2. TRYB PODPISU Z DWOCH POZIOMOW ZAMIAST TRZECH. 20260809212413 dodala
--     `club_threads.attribution_mode` (watek nadpisuje dzial, dzial - klub)
--     i przepisala piec funkcji. Reszta liczyla dalej dzial i klub, a
--     20260811150000 cofnela te zmiane w `club_threads_list`. Watek poufny
--     w jawnym klubie byl podpisany nazwiskiem na liscie, w strumieniu,
--     w przestrzeni watku i w powiadomieniu o wzmiance.
--  3. BRAMKA KLUBU ZAMIAST BRAMKI DZIALU. `club_reaction_actors`,
--     `club_threads_list` bez wskazanego dzialu i (cz. 2)
--     `club_workspace_stats` pytaly `club_capabilities(klub, NULL, ...)`.
--  4. JEDEN WPIS, DWA PODPISY. W watku zalozonym pod aliasem lista odpowiedzi
--     podpisuje jawna odpowiedz nazwiskiem, a `club_thread_search`
--     i `club_thread_participants` dawaly tej samej odpowiedzi ALIAS autora.
--     Zestawienie obu odpowiedzi (takze przez goscia) dawalo pare
--     alias = nazwisko dla calego watku (sekcja 6 i cz. 3).
--  5. ZAOSTRZENIE TRYBU. Alias zalezal tylko od pary (watek, osoba). Po przejsciu
--     na Chatham House wpis dotad podpisany dostawal wiec ten sam alias, co
--     anonimowe wpisy tej osoby i jej nowe wpisy poufne. Kto pamietal podpis,
--     znal autora wszystkich (sekcja 0; wyzwalacze i lista odpowiedzi w cz. 3).
--
-- ZASADA, ktorej pilnuje supabase/tests/club_anonymity_masking_test.sql:
--   * tryb wpisu = COALESCE(watek, dzial, klub);
--   * porownanie z ogladajacym wylacznie przez IS [NOT] DISTINCT FROM;
--   * prawo czytania liczone dla dzialu wpisu, nie dla samego klubu;
--   * jeden wpis ma w kazdym RPC ten sam podpis: nazwisko ALBO alias;
--   * wpis, ktory kiedys stal pod nazwiskiem, ma alias z osobnej puli.
--
-- Dwie nowe kolumny (`club_threads.chatham_since`, `chatham_held`), sygnatury RPC
-- klienta bez zmian: klient dziala przed migracja i po niej.
-- Idempotentna (CREATE OR REPLACE + pelne REVOKE/GRANT).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Alias: osobna pula dla wpisow, ktore staly juz pod nazwiskiem
-- ----------------------------------------------------------------------------
-- NULL = watek nigdy nie zostal zaostrzony (takze: poufny od poczatku), wiec
-- wszystkie dotychczasowe aliasy zostaja bez zmian. Czas wpisuja wyzwalacze z cz. 3.
-- `club_threads` czyta kazda strona klubu, a ACCESS EXCLUSIVE trwa do konca partii
-- (szesc plikow, ok. 0,2 s bez danych), stad limit czekania: 55P03 = ponowienie.
SET lock_timeout = '5s';
ALTER TABLE public.club_threads
  ADD COLUMN IF NOT EXISTS chatham_since timestamptz,
  ADD COLUMN IF NOT EXISTS chatham_held uuid[];
RESET lock_timeout;

COMMENT ON COLUMN public.club_threads.chatham_since IS
  'Chwila zaostrzenia watku do Chatham House. Wpisy podpisane do tej chwili byly publiczne pod nazwiskiem, wiec ich alias nie moze byc aliasem wpisow chronionych.';
COMMENT ON COLUMN public.club_threads.chatham_held IS
  'Podpisane wpisy, ktore w chwili zaostrzenia czekaly na akceptacje. Nie wyszly pod nazwiskiem, wiec maja alias z osobnej puli: nie laczy ich ani z dawnymi podpisami, ani z wpisami anonimowymi tej osoby.';

-- `_signed_at` = `created_at` wpisu BEZ flagi anonimowosci; NULL = wpis anonimowy.
-- DROP, bo dochodzi parametr, a dwie wersje obok siebie zapraszaja do wolania starej.
DROP FUNCTION IF EXISTS public.club_author_alias(uuid, uuid);
CREATE OR REPLACE FUNCTION public.club_author_alias(
  _thread_id uuid,
  _author_id uuid,
  _signed_at timestamptz DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant   uuid;
  v_since    timestamptz;
  v_held     uuid[];
  v_pool     text := '';
  v_salt     text;
  v_mac      bytea;
  v_bits     bigint;
  v_alphabet text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_out      text := '';
  v_i        integer;
BEGIN
  IF _author_id IS NULL OR _thread_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT t.tenant_id, t.chatham_since, t.chatham_held INTO v_tenant, v_since, v_held
    FROM public.club_threads t WHERE t.id = _thread_id;
  IF v_tenant IS NULL THEN
    RETURN NULL;
  END IF;

  -- Funkcja jest STABLE, wiec soli tu nie zakladamy; brak soli znaczy tylko,
  -- ze tenant nie mial jeszcze zadnej rozmowy.
  SELECT s.salt INTO v_salt FROM public.club_anonymity_salts s WHERE s.tenant_id = v_tenant;
  IF v_salt IS NULL THEN
    RETURN '?????';
  END IF;

  -- Podpisany wpis, ktory czekal na akceptacje, nie wyszedl pod nazwiskiem, ale znaja
  -- je moderatorzy i osoba w nim wspomniana. Trzecia pula: ani dawny podpis, ani alias
  -- wpisow anonimowych. Chwila zaostrzenia w srodku: po cofnieciu alias staje sie jawny.
  IF _signed_at <= v_since THEN
    v_pool := CASE WHEN EXISTS (
        SELECT 1 FROM public.club_replies r
         WHERE r.id = ANY (v_held) AND r.author_id = _author_id AND r.created_at = _signed_at
        UNION ALL
        SELECT 1 FROM public.club_threads t
         WHERE t.id = _thread_id AND t.id = ANY (v_held)
           AND t.author_id = _author_id AND t.created_at = _signed_at)
      THEN 'held:' || extract(epoch FROM v_since)::text || ':' ELSE 'signed:' END;
  END IF;

  v_mac := extensions.hmac(
    'v2:' || v_pool || _thread_id::text || ':' || _author_id::text,
    v_salt, 'sha256');

  v_bits := (get_byte(v_mac, 0)::bigint << 32)
          | (get_byte(v_mac, 1)::bigint << 24)
          | (get_byte(v_mac, 2)::bigint << 16)
          | (get_byte(v_mac, 3)::bigint << 8)
          |  get_byte(v_mac, 4)::bigint;

  FOR v_i IN 0..4 LOOP
    v_out := v_out || substr(v_alphabet, 1 + ((v_bits >> (35 - v_i * 5)) & 31)::int, 1);
  END LOOP;

  RETURN v_out;
END;
$$;

REVOKE ALL ON FUNCTION public.club_author_alias(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_author_alias(uuid, uuid, timestamptz) TO service_role;

-- ----------------------------------------------------------------------------
-- 1. Reagujacy: maska odporna na NULL, bramka dzialu, bez EXECUTE dla goscia
-- ----------------------------------------------------------------------------
-- Gosc nie dostaje nazwisk (regula modulu z 20260810180000: "ANONIM NIE DOSTAJE
-- NAZWISK"); same liczniki reakcji czyta dalej z `club_reactions_for`.
CREATE OR REPLACE FUNCTION public.club_reaction_actors(
  p_target_type text,
  p_target_ids  uuid[],
  p_limit       integer DEFAULT 6
)
RETURNS TABLE (
  target_id    uuid,
  kind         text,
  user_id      uuid,
  display_name text,
  headline     text,
  avatar_url   text,
  slug         text,
  is_me        boolean,
  actor_rank   integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH targets AS (
    -- Ten sam uklad, co w `club_reactions_for`: kazdy cel sprowadzony do
    -- (klub, dzial, stan watku), plus tryb podpisu NAJBLIZSZY wpisowi.
    SELECT t.id AS target_id, t.club_id, t.group_id, t.status,
           COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) AS attribution
      FROM public.club_threads t
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE p_target_type = 'thread' AND t.id = ANY(p_target_ids[1:200])
    UNION ALL
    SELECT rp.id, rp.club_id, t.group_id, t.status,
           COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode)
      FROM public.club_replies rp
      JOIN public.club_threads t ON t.id = rp.thread_id
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE p_target_type = 'reply' AND rp.id = ANY(p_target_ids[1:200])
       AND rp.status = 'visible'
  ),
  base AS (
    SELECT x.target_id, r.kind, r.user_id, r.created_at,
           COALESCE(r.user_id = auth.uid(), false) AS mine,
           -- Trojwartosciowosc: gosc nie ma auth.uid(), a `kolumna <> NULL`
           -- daje NULL, czyli galaz ELSE z pelnym nazwiskiem. Porownanie musi
           -- byc IS DISTINCT FROM.
           (x.attribution = 'chatham' AND r.user_id IS DISTINCT FROM auth.uid()) AS masked
      FROM targets x
      JOIN public.club_reactions r
        ON r.target_type = p_target_type AND r.target_id = x.target_id
     WHERE x.status IN ('open', 'resolved', 'dormant', 'locked')
       AND (SELECT cc.can_read
              FROM public.club_capabilities(x.club_id, x.group_id, auth.uid()) cc)
  ),
  ranked AS (
    SELECT b.*,
           row_number() OVER (
             PARTITION BY b.target_id, b.kind
             ORDER BY b.mine DESC, b.created_at ASC, b.user_id ASC
           )::int AS pos
      FROM base b
  )
  SELECT
    r.target_id,
    r.kind,
    CASE WHEN r.masked THEN NULL ELSE r.user_id END,
    CASE WHEN r.masked THEN NULL
         ELSE COALESCE(NULLIF(btrim(p.display_name), ''), 'User') END,
    CASE WHEN r.masked THEN NULL ELSE NULLIF(btrim(p.job_title), '') END,
    CASE WHEN r.masked OR p.hide_avatar THEN NULL ELSE p.avatar_url END,
    CASE WHEN r.masked THEN NULL ELSE p.slug END,
    r.mine,
    r.pos
  FROM ranked r
  LEFT JOIN public.profiles p ON p.id = r.user_id
  WHERE r.pos <= LEAST(GREATEST(COALESCE(p_limit, 6), 1), 12)
  ORDER BY r.target_id, r.kind, r.pos
$$;

REVOKE ALL ON FUNCTION public.club_reaction_actors(text, uuid[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_reaction_actors(text, uuid[], integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Bramka watku i kontekst powiadomien: tryb trzypoziomowy
-- ----------------------------------------------------------------------------
-- `club_thread_access` zasila uczestnikow, dokumenty, etapy, pytania i szukanie
-- w watku - jedna poprawka zamyka piec RPC. `club_thread_seam_context` decyduje,
-- czy wzmianka i zdarzenie domenowe niosa autora.
CREATE OR REPLACE FUNCTION public.club_thread_access(p_thread_id uuid)
RETURNS TABLE (
  thread_id        uuid,
  club_id          uuid,
  group_id         uuid,
  tenant_id        uuid,
  author_id        uuid,
  attribution_mode text,
  is_locked        boolean,
  hide_identity    boolean,
  can_read         boolean,
  can_reply        boolean,
  can_moderate     boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    t.id, t.club_id, t.group_id, t.tenant_id, t.author_id,
    attr.mode,
    (t.locked_at IS NOT NULL OR t.status IN ('locked', 'hidden', 'deleted')),
    -- Tozsamosci NIE ujawniamy takze wtedy, gdy sam watek jest anonimowy:
    -- klub moze byc 'attributed', a konkretny watek zalozony pod aliasem.
    (t.is_anonymous OR attr.mode = 'chatham'),
    -- Ta sama bramka stanu, co w `club_thread_view`: ukryty, usuniety albo
    -- czekajacy na akceptacje watek nie wychodzi tylnymi drzwiami przez
    -- wyszukiwarke i panele przestrzeni roboczej.
    (cap.can_read AND (t.status IN ('open', 'resolved', 'dormant', 'locked')
                       OR cap.can_moderate
                       OR (t.status = 'pending' AND t.author_id = auth.uid()))),
    -- Wklad do przestrzeni roboczej idzie ta sama bramka, co odpowiedz:
    -- kto moze sie wypowiedziec, ten moze wniesc zrodlo i zadac pytanie.
    (cap.can_reply AND t.locked_at IS NULL AND t.status NOT IN ('locked', 'hidden', 'deleted')),
    cap.can_moderate
  FROM public.club_threads t
  JOIN public.club_groups g ON g.id = t.group_id
  JOIN public.clubs c ON c.id = t.club_id
  CROSS JOIN LATERAL (SELECT COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) AS mode) attr
  CROSS JOIN LATERAL public.club_capabilities(t.club_id, t.group_id, auth.uid()) cap
  WHERE t.id = p_thread_id
$$;

REVOKE ALL ON FUNCTION public.club_thread_access(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_thread_access(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.club_thread_seam_context(p_thread_id uuid)
RETURNS TABLE (
  emit boolean, hide_actor boolean, club_id uuid, club_slug text,
  tenant_id uuid, thread_slug text, group_id uuid
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    (c.visibility <> 'secret'),
    (t.is_anonymous OR COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) = 'chatham'),
    c.id, c.slug, c.tenant_id, t.slug, t.group_id
  FROM public.club_threads t
  JOIN public.clubs c ON c.id = t.club_id
  JOIN public.club_groups g ON g.id = t.group_id
  WHERE t.id = p_thread_id
$$;

REVOKE ALL ON FUNCTION public.club_thread_seam_context(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_thread_seam_context(uuid) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Lista watkow klubu i strumien aktywnosci
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.club_threads_list(p_club_id uuid, p_group_id uuid DEFAULT NULL::uuid, p_sort text DEFAULT 'hot'::text, p_kind text DEFAULT NULL::text, p_cursor text DEFAULT NULL::text, p_limit integer DEFAULT 20, p_status text DEFAULT NULL::text, p_anchored boolean DEFAULT NULL::boolean, p_unread_only boolean DEFAULT false, p_topic text DEFAULT NULL::text)
RETURNS TABLE(id uuid, slug text, title text, kind text, status text, group_id uuid, group_name_pl text, group_name_en text, anchor_type text, anchor_id text, anchor_label text, is_anonymous boolean, author_id uuid, author_name text, author_avatar text, author_slug text, author_alias text, posted_by_admin_name text, reply_count integer, participant_count integer, reaction_count integer, insightful_count integer, pinned_at timestamp with time zone, last_reply_at timestamp with time zone, created_at timestamp with time zone, hotness numeric, is_unread boolean, cursor_value text, excerpt text, topic text, icon text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  WITH sort AS (
    SELECT CASE
             WHEN p_sort IN ('new', 'unanswered', 'top', 'mine', 'subscribed')
               THEN p_sort
             ELSE 'hot'
           END AS mode
  ),
  cap AS (
    SELECT * FROM public.club_capabilities(p_club_id, p_group_id, auth.uid())
  ),
  -- Uprawnienia KAZDEGO dzialu, z ktorego moze pochodzic watek. Bez wskazanego
  -- dzialu `cap` pyta wylacznie o klub, wiec watek dzialu z wlasna widocznoscia
  -- wychodzil do osob, ktore tego dzialu nie czytaja (ten sam wzorzec ma
  -- `club_posts_list`). MATERIALIZED: jedno wyliczenie na dzial, nie na watek.
  gcap AS MATERIALIZED (
    SELECT g.id AS gid, cc.can_read, cc.can_moderate, cc.can_manage
      FROM public.club_groups g
      CROSS JOIN LATERAL public.club_capabilities(p_club_id, g.id, auth.uid()) cc
     WHERE g.club_id = p_club_id
       AND (p_group_id IS NULL OR g.id = p_group_id)
  ),
  seen AS (
    SELECT m.last_read_at
      FROM public.club_members m
     WHERE m.club_id = p_club_id
       AND auth.uid() IS NOT NULL
       AND m.user_id = auth.uid()
  ),
  visible AS (
    SELECT t.*, g.name_pl AS g_pl, g.name_en AS g_en,
           COALESCE(t.attribution_mode, g.attribution_mode, cl.attribution_mode) AS attribution,
           (auth.uid() IS NOT NULL
            AND t.author_id IS DISTINCT FROM auth.uid()
            AND COALESCE(t.last_reply_at, t.created_at)
                > COALESCE((SELECT last_read_at FROM seen), '-infinity'::timestamptz)
           ) AS unread,
           (CASE WHEN t.pinned_at IS NOT NULL AND s.mode IN ('hot', 'new')
                 THEN '1' ELSE '0' END) AS pin_key
      FROM public.club_threads t
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs cl ON cl.id = t.club_id
      JOIN gcap gc ON gc.gid = t.group_id
      CROSS JOIN cap
      CROSS JOIN sort s
     WHERE t.club_id = p_club_id
       AND cap.can_read
       AND gc.can_read
       AND (p_group_id IS NULL OR t.group_id = p_group_id)
       AND (p_kind IS NULL OR t.kind = p_kind)
       AND (NULLIF(btrim(COALESCE(p_topic, '')), '') IS NULL
            OR t.topic = btrim(p_topic))
       AND (t.status IN ('open','resolved','dormant','locked')
            OR gc.can_moderate
            OR (t.status = 'pending' AND t.author_id = auth.uid()))
       AND (g.status NOT IN ('draft','archived') OR gc.can_manage)
       AND (p_status IS NULL OR t.status = p_status)
       AND (p_anchored IS NULL OR (t.anchor_id IS NOT NULL) = p_anchored)
       AND (s.mode <> 'unanswered' OR t.reply_count = 0)
       AND (s.mode <> 'top' OR t.created_at > now() - interval '30 days')
       AND (s.mode <> 'mine'
            OR (auth.uid() IS NOT NULL AND t.author_id = auth.uid()))
       AND (s.mode <> 'subscribed'
            OR EXISTS (SELECT 1 FROM public.club_thread_subscriptions cs
                        WHERE cs.thread_id = t.id
                          AND cs.user_id = auth.uid()
                          AND cs.state = 'subscribed'))
  ),
  filtered AS (
    SELECT v.* FROM visible v
     WHERE NOT COALESCE(p_unread_only, false) OR v.unread
  ),
  keyed AS (
    SELECT f.*,
           f.pin_key || '|' ||
           CASE s.mode
             WHEN 'new' THEN
               to_char(COALESCE(f.last_reply_at, f.created_at), 'YYYYMMDDHH24MISSMS')
             WHEN 'subscribed' THEN
               to_char(COALESCE(f.last_reply_at, f.created_at), 'YYYYMMDDHH24MISSMS')
             WHEN 'unanswered' THEN to_char(f.created_at, 'YYYYMMDDHH24MISSMS')
             WHEN 'mine' THEN to_char(f.created_at, 'YYYYMMDDHH24MISSMS')
             WHEN 'top' THEN lpad(GREATEST(f.reaction_count, 0)::text, 10, '0')
             ELSE to_char(f.hotness, 'FM0000000000.0000000000')
           END || '|' || f.id::text AS ckey
      FROM filtered f
      CROSS JOIN sort s
  ),
  page AS (
    SELECT k.* FROM keyed k
     WHERE p_cursor IS NULL OR k.ckey < p_cursor
     ORDER BY k.ckey DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50)
  )
  SELECT
    k.id, k.slug, k.title, k.kind, k.status,
    k.group_id, k.g_pl, k.g_en,
    k.anchor_type, k.anchor_id,
    public.club_anchor_label(k.anchor_type, k.anchor_id),
    k.is_anonymous,
    CASE WHEN k.is_anonymous OR k.attribution = 'chatham' THEN NULL ELSE k.author_id END,
    CASE WHEN k.is_anonymous OR k.attribution = 'chatham' THEN NULL
         ELSE COALESCE(NULLIF(btrim(p.display_name), ''),
                       NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'User') END,
    CASE WHEN k.is_anonymous OR k.attribution = 'chatham' OR p.hide_avatar THEN NULL
         ELSE p.avatar_url END,
    CASE WHEN k.is_anonymous OR k.attribution = 'chatham' THEN NULL ELSE p.slug END,
    CASE WHEN k.is_anonymous OR k.attribution = 'chatham'
         THEN public.club_author_alias(k.id, k.author_id, CASE WHEN NOT k.is_anonymous THEN k.created_at END) ELSE NULL END,
    NULLIF(btrim(pa.display_name), ''),
    k.reply_count, k.participant_count, k.reaction_count,
    COALESCE((SELECT count(*)::int FROM public.club_reactions rx
               WHERE rx.target_type = 'thread' AND rx.target_id = k.id
                 AND rx.kind = 'insightful'), 0),
    k.pinned_at, k.last_reply_at, k.created_at, k.hotness, k.unread, k.ckey,
    left(k.body, 280),
    k.topic,
    k.icon
  FROM page k
  LEFT JOIN public.profiles p ON p.id = k.author_id
  LEFT JOIN public.profiles pa ON pa.id = k.posted_by_admin_id
  ORDER BY k.ckey DESC
$function$;

REVOKE ALL ON FUNCTION public.club_threads_list(uuid, uuid, text, text, text, integer, text, boolean, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_threads_list(uuid, uuid, text, text, text, integer, text, boolean, boolean, text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_activity_feed(p_limit integer DEFAULT 12, p_sort text DEFAULT 'new'::text, p_policy_area text DEFAULT NULL::text, p_per_club integer DEFAULT 3)
 RETURNS TABLE(thread_id uuid, thread_slug text, title text, kind text, status text, excerpt text, club_id uuid, club_slug text, club_name_pl text, club_name_en text, club_policy_area text, club_cover_image_url text, club_cover_position_y smallint, group_name_pl text, group_name_en text, is_anonymous boolean, author_name text, author_alias text, reply_count integer, participant_count integer, last_reply_at timestamp with time zone, created_at timestamp with time zone)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
  WITH lim AS (SELECT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 30) AS n, LEAST(GREATEST(COALESCE(p_per_club, 3), 1), 10) AS per_club),
  scope AS (SELECT COALESCE((SELECT p.tenant_id FROM public.profiles p WHERE p.id = auth.uid()), public.public_tenant_id()) AS tenant_id),
  candidate AS (SELECT c.id, c.slug, c.name_pl, c.name_en, c.policy_area, c.cover_image_url, c.cover_position_y, c.attribution_mode FROM public.clubs c CROSS JOIN scope s LEFT JOIN public.club_members m ON m.club_id = c.id AND m.user_id = auth.uid() AND m.status = 'active' WHERE c.tenant_id = s.tenant_id AND c.status = 'active' AND (p_policy_area IS NULL OR c.policy_area = p_policy_area) AND (c.visibility <> 'secret' OR m.user_id IS NOT NULL OR public.is_club_admin(auth.uid())) ORDER BY c.last_activity_at DESC NULLS LAST LIMIT 50),
  readable AS (SELECT c.id AS club_id, c.slug AS club_slug, c.name_pl AS club_pl, c.name_en AS club_en, c.policy_area, c.cover_image_url, c.cover_position_y, g.id AS group_id, g.name_pl AS group_pl, g.name_en AS group_en, COALESCE(g.attribution_mode, c.attribution_mode) AS attribution FROM candidate c JOIN public.club_groups g ON g.club_id = c.id CROSS JOIN LATERAL public.club_capabilities(c.id, g.id, auth.uid()) cap WHERE cap.can_read AND (g.status NOT IN ('draft', 'archived') OR cap.can_manage)),
  picked AS (SELECT r.*, t.id AS t_id, t.slug AS t_slug, t.title, t.kind, t.status, t.body, t.is_anonymous, COALESCE(t.attribution_mode, r.attribution) AS thread_attribution, t.author_id, t.reply_count, t.participant_count, t.last_reply_at, t.created_at, t.hotness FROM readable r CROSS JOIN lim JOIN LATERAL (SELECT t.* FROM public.club_threads t WHERE t.group_id = r.group_id AND t.status IN ('open', 'resolved', 'dormant', 'locked') ORDER BY CASE WHEN p_sort = 'hot' THEN t.hotness END DESC NULLS LAST, CASE WHEN p_sort = 'hot' THEN NULL ELSE COALESCE(t.last_reply_at, t.created_at) END DESC NULLS LAST, t.id DESC LIMIT lim.per_club) t ON true),
  ranked AS (SELECT k.*, row_number() OVER (PARTITION BY k.club_id ORDER BY CASE WHEN p_sort = 'hot' THEN k.hotness END DESC NULLS LAST, CASE WHEN p_sort = 'hot' THEN NULL ELSE COALESCE(k.last_reply_at, k.created_at) END DESC NULLS LAST, k.t_id DESC) AS rn FROM picked k)
  SELECT k.t_id, k.t_slug, k.title, k.kind, k.status, left(k.body, 200), k.club_id, k.club_slug, k.club_pl, k.club_en, k.policy_area, k.cover_image_url, k.cover_position_y, k.group_pl, k.group_en, k.is_anonymous,
    CASE WHEN k.is_anonymous OR k.thread_attribution = 'chatham' THEN NULL ELSE COALESCE(NULLIF(btrim(p.display_name), ''), NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'User') END,
    CASE WHEN k.is_anonymous OR k.thread_attribution = 'chatham' THEN public.club_author_alias(k.t_id, k.author_id, CASE WHEN NOT k.is_anonymous THEN k.created_at END) ELSE NULL END,
    k.reply_count, k.participant_count, k.last_reply_at, k.created_at
  FROM ranked k LEFT JOIN public.profiles p ON p.id = k.author_id WHERE k.rn <= (SELECT per_club FROM lim) ORDER BY CASE WHEN p_sort = 'hot' THEN k.hotness END DESC NULLS LAST, CASE WHEN p_sort = 'hot' THEN NULL ELSE COALESCE(k.last_reply_at, k.created_at) END DESC NULLS LAST, k.t_id DESC LIMIT (SELECT n FROM lim)
$function$;

REVOKE ALL ON FUNCTION public.club_activity_feed(integer, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_activity_feed(integer, text, text, integer) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Pytania w watku: odpowiedz chronionego autora watku
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.club_thread_questions_list(
  p_thread_id uuid,
  p_status    text DEFAULT NULL,
  p_sort      text DEFAULT 'top',
  p_limit     integer DEFAULT 100
)
RETURNS TABLE (
  id             uuid,
  body           text,
  status         text,
  answer_body    text,
  answered_at    timestamptz,
  answered_by_id uuid,
  answered_by_name text,
  vote_count     integer,
  my_vote        boolean,
  author_id      uuid,
  author_name    text,
  author_avatar  text,
  author_slug    text,
  author_alias   text,
  created_at     timestamptz,
  can_answer     boolean,
  can_edit       boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH acc AS (
    SELECT * FROM public.club_thread_access(p_thread_id) WHERE can_read
  )
  SELECT
    q.id, q.body, q.status, q.answer_body, q.answered_at,
    -- Odpowiadajacy jest WIDOCZNY takze w trybie chatham i to jest swiadome:
    -- odpowiedz prowadzacego na pytanie jest aktem oficjalnym, a anonimowa
    -- "odpowiedz klubu" nie zobowiazuje nikogo do niczego. Chroniona jest
    -- tozsamosc PYTAJACEGO, bo to on ryzykuje.
    -- WYJATEK: gdy odpowiada AUTOR WATKU, ktorego tozsamosc jest chroniona,
    -- podpis pod odpowiedzia ujawnialby, kto zalozyl temat pod aliasem.
    CASE WHEN acc.hide_identity AND q.answered_by IS NOT DISTINCT FROM acc.author_id
         THEN NULL ELSE q.answered_by END,
    CASE WHEN q.answered_by IS NULL
           OR (acc.hide_identity AND q.answered_by IS NOT DISTINCT FROM acc.author_id)
         THEN NULL
         ELSE COALESCE(NULLIF(btrim(pa.display_name), ''), 'User') END,
    q.vote_count,
    EXISTS (SELECT 1 FROM public.club_thread_question_votes v
             WHERE v.question_id = q.id AND v.user_id = auth.uid()),
    CASE WHEN acc.hide_identity OR q.is_anonymous THEN NULL ELSE q.author_id END,
    CASE WHEN acc.hide_identity OR q.is_anonymous THEN NULL
         ELSE COALESCE(NULLIF(btrim(p.display_name), ''), 'User') END,
    CASE WHEN acc.hide_identity OR q.is_anonymous OR p.hide_avatar THEN NULL
         ELSE p.avatar_url END,
    CASE WHEN acc.hide_identity OR q.is_anonymous THEN NULL ELSE p.slug END,
    -- W watku zalozonym pod aliasem pytanie nie bylo podpisane nigdy.
    CASE WHEN acc.hide_identity OR q.is_anonymous
         THEN public.club_author_alias(acc.thread_id, q.author_id,
                CASE WHEN NOT (q.is_anonymous OR t.is_anonymous) THEN q.created_at END)
         ELSE NULL END,
    q.created_at,
    -- Na pytanie odpowiada moderacja albo autor watku: to jego dyskusja
    -- i on jest adresatem pytan, nawet gdy nie moderuje klubu.
    (acc.can_moderate OR (acc.author_id IS NOT NULL AND acc.author_id = auth.uid())),
    (acc.can_moderate OR (q.author_id IS NOT NULL AND q.author_id = auth.uid()))
  FROM acc
  JOIN public.club_threads t ON t.id = acc.thread_id
  JOIN public.club_thread_questions q ON q.thread_id = acc.thread_id
  LEFT JOIN public.profiles p ON p.id = q.author_id
  LEFT JOIN public.profiles pa ON pa.id = q.answered_by
  WHERE (q.status <> 'hidden' OR acc.can_moderate)
    AND (p_status IS NULL OR q.status = p_status)
  ORDER BY
    CASE WHEN p_sort = 'top' THEN q.vote_count END DESC NULLS LAST,
    CASE WHEN p_sort = 'unanswered' AND q.status = 'open' THEN 0 ELSE 1 END,
    q.created_at DESC,
    q.id DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 100), 300))
$$;

REVOKE ALL ON FUNCTION public.club_thread_questions_list(uuid, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_thread_questions_list(uuid, text, text, integer) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Panel administracji: etykieta ochrony i maska z trybu watku
-- ----------------------------------------------------------------------------
-- `admin_club_threads` dalej podaje autora administratorowi (decyzja A8), ale
-- `attribution_mode` mowi teraz prawde, wiec panel pokaze ostrzezenie.
-- W odpowiedziach i kolejce nazwisko ujawnia wylacznie audytowane
-- `club_moderator_reveal_author`.
CREATE OR REPLACE FUNCTION public.admin_club_threads(
  p_club_id  uuid,
  p_group_id uuid DEFAULT NULL,
  p_status   text DEFAULT NULL,
  p_kind     text DEFAULT NULL,
  p_search   text DEFAULT NULL,
  p_limit    integer DEFAULT 50,
  p_offset   integer DEFAULT 0
)
RETURNS TABLE (
  id uuid, slug text, title text, kind text, status text,
  group_id uuid, group_name_pl text, group_name_en text,
  author_id uuid, author_name text, posted_by_admin_name text,
  is_anonymous boolean, attribution_mode text,
  reply_count integer, participant_count integer, reaction_count integer,
  pinned_at timestamptz, locked_at timestamptz,
  last_reply_at timestamptz, created_at timestamptz,
  total_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH rows AS (
    SELECT
      t.id, t.slug, t.title, t.kind, t.status,
      t.group_id, g.name_pl AS g_pl, g.name_en AS g_en,
      t.author_id,
      COALESCE(NULLIF(btrim(p.display_name), ''), 'User') AS a_name,
      NULLIF(btrim(pa.display_name), '') AS pb_name,
      t.is_anonymous,
      COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) AS attr,
      t.reply_count, t.participant_count, t.reaction_count,
      t.pinned_at, t.locked_at, t.last_reply_at, t.created_at
    FROM public.club_threads t
    JOIN public.clubs c ON c.id = t.club_id
    JOIN public.club_groups g ON g.id = t.group_id
    LEFT JOIN public.profiles p ON p.id = t.author_id
    LEFT JOIN public.profiles pa ON pa.id = t.posted_by_admin_id
    WHERE t.club_id = p_club_id
      AND public.is_club_admin(auth.uid())
      AND c.tenant_id = public.current_tenant_id()
      AND (p_group_id IS NULL OR t.group_id = p_group_id)
      AND (p_status IS NULL OR t.status = p_status)
      AND (p_kind IS NULL OR t.kind = p_kind)
      AND (p_search IS NULL OR btrim(p_search) = ''
           OR t.title ILIKE '%' || btrim(p_search) || '%')
  )
  SELECT r.*, count(*) OVER () AS total_count
  FROM rows r
  ORDER BY (r.pinned_at IS NOT NULL) DESC,
           COALESCE(r.last_reply_at, r.created_at) DESC, r.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$$;

REVOKE ALL ON FUNCTION public.admin_club_threads(uuid, uuid, text, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_club_threads(uuid, uuid, text, text, text, integer, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_club_replies(
  p_thread_id uuid, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid, parent_id uuid, depth smallint, body text, status text,
  author_id uuid, author_name text, posted_by_admin_name text,
  is_anonymous boolean, attribution_mode text, author_alias text,
  reaction_count integer,
  created_at timestamptz, edited_at timestamptz, total_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH rows AS (
    SELECT
      r.id, r.parent_id, r.depth, r.body, r.status,
      COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) AS attr,
      r.is_anonymous,
      r.reaction_count, r.created_at, r.edited_at,
      r.author_id AS raw_author,
      COALESCE(NULLIF(btrim(p.display_name), ''), 'User') AS raw_name,
      NULLIF(btrim(pa.display_name), '') AS pb_name,
      r.thread_id
    FROM public.club_replies r
    JOIN public.club_threads t ON t.id = r.thread_id
    JOIN public.club_groups g ON g.id = t.group_id
    JOIN public.clubs c ON c.id = t.club_id
    LEFT JOIN public.profiles p ON p.id = r.author_id
    LEFT JOIN public.profiles pa ON pa.id = r.posted_by_admin_id
    WHERE r.thread_id = p_thread_id
      AND public.is_club_admin(auth.uid())
      AND c.tenant_id = public.current_tenant_id()
  )
  SELECT
    r.id, r.parent_id, r.depth, r.body, r.status,
    CASE WHEN r.is_anonymous OR r.attr = 'chatham' THEN NULL ELSE r.raw_author END,
    CASE WHEN r.is_anonymous OR r.attr = 'chatham' THEN NULL ELSE r.raw_name END,
    r.pb_name, r.is_anonymous, r.attr,
    -- Alias pozwala moderatorowi sledzic, kto z kim polemizuje, nie mowiac mu
    -- KTO to jest. Dokladnie ten sam alias, co widzi czytelnik.
    CASE WHEN r.is_anonymous OR r.attr = 'chatham'
         THEN public.club_author_alias(r.thread_id, r.raw_author,
                CASE WHEN NOT r.is_anonymous THEN r.created_at END)
         ELSE NULL END,
    r.reaction_count, r.created_at, r.edited_at,
    count(*) OVER () AS total_count
  FROM rows r
  ORDER BY r.created_at ASC, r.id ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 200)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$$;

REVOKE ALL ON FUNCTION public.admin_club_replies(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_club_replies(uuid, integer, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_club_moderation_queue(
  p_club_id uuid,
  p_limit   integer DEFAULT 50,
  p_offset  integer DEFAULT 0
)
RETURNS TABLE (
  target_type text, target_id uuid, thread_slug text, title text,
  body text, author_name text, is_anonymous boolean, created_at timestamptz,
  total_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH guard AS (
    SELECT 1 FROM public.clubs c
     WHERE c.id = p_club_id
       AND c.tenant_id = public.current_tenant_id()
       AND public.is_club_admin(auth.uid())
  ),
  items AS (
    SELECT 'thread'::text AS target_type, t.id AS target_id, t.slug AS thread_slug,
           t.title,
           -- Podglad, nie pelna tresc: moderator decyduje z listy, a pelny
           -- watek otwiera w podgladzie. Dwadziescia tysiecy znakow razy
           -- rozmiar kolejki bylo tu wektorem DoS - tak samo jak w liscie
           -- odpowiedzi, ktora A8 juz z tego powodu ograniczylo.
           left(t.body, 500) AS body,
           CASE WHEN t.is_anonymous
                  OR COALESCE(t.attribution_mode, g.attribution_mode, cl.attribution_mode) = 'chatham'
                THEN NULL
                ELSE COALESCE(NULLIF(btrim(p.display_name), ''), 'User') END AS author_name,
           (t.is_anonymous OR COALESCE(t.attribution_mode, g.attribution_mode, cl.attribution_mode) = 'chatham')
             AS is_anonymous,
           t.created_at
      FROM public.club_threads t
      JOIN public.clubs cl ON cl.id = t.club_id
      JOIN public.club_groups g ON g.id = t.group_id
      LEFT JOIN public.profiles p ON p.id = t.author_id
     WHERE t.club_id = p_club_id AND t.status = 'pending'
       AND EXISTS (SELECT 1 FROM guard)
    UNION ALL
    SELECT 'reply'::text, r.id, t.slug, t.title,
           left(r.body, 500),
           CASE WHEN r.is_anonymous
                  OR COALESCE(t.attribution_mode, g.attribution_mode, cl.attribution_mode) = 'chatham'
                THEN NULL
                ELSE COALESCE(NULLIF(btrim(p.display_name), ''), 'User') END,
           (r.is_anonymous OR COALESCE(t.attribution_mode, g.attribution_mode, cl.attribution_mode) = 'chatham'),
           r.created_at
      FROM public.club_replies r
      JOIN public.club_threads t ON t.id = r.thread_id
      JOIN public.clubs cl ON cl.id = t.club_id
      JOIN public.club_groups g ON g.id = t.group_id
      LEFT JOIN public.profiles p ON p.id = r.author_id
     WHERE r.club_id = p_club_id AND r.status = 'pending'
       AND EXISTS (SELECT 1 FROM guard)
  )
  SELECT i.*, count(*) OVER () AS total_count
    FROM items i
   ORDER BY i.created_at ASC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$$;

REVOKE ALL ON FUNCTION public.admin_club_moderation_queue(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_club_moderation_queue(uuid, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. Przestrzen watku: ta sama odpowiedz ma wszedzie ten sam podpis
-- ----------------------------------------------------------------------------
-- Pytania i zrodla zostaja przy `hide_identity`: ich wlasne listy
-- (`club_thread_questions_list`, `club_thread_documents_list`) tez jej uzywaja.
-- Druga polowa tej poprawki, `club_thread_participants`, stoi w cz. 3.
CREATE OR REPLACE FUNCTION public.club_thread_search(p_thread_id uuid, p_query text, p_limit integer DEFAULT 30)
RETURNS TABLE(section text, item_id uuid, title text, snippet text, occurred_at timestamp with time zone, author_label text, rank real)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH acc AS (
    SELECT * FROM public.club_thread_access(p_thread_id) WHERE can_read
  ),
  q AS (
    SELECT websearch_to_tsquery('public.nes_polish', btrim(COALESCE(p_query, ''))) AS tsq
  ),
  hits AS (
    SELECT
      'reply'::text AS section, r.id AS item_id,
      NULL::text AS title,
      ts_headline('public.nes_polish', r.body, q.tsq,
                  'MaxWords=28, MinWords=10, ShortWord=2, MaxFragments=1') AS snippet,
      r.created_at AS occurred_at,
      -- Tryb watku ORAZ flaga tej odpowiedzi, nie `hide_identity`: ta obejmuje
      -- takze alias autora watku, a jawna odpowiedz stoi pod nazwiskiem.
      CASE WHEN acc.attribution_mode = 'chatham' OR r.is_anonymous
           THEN public.club_author_alias(acc.thread_id, r.author_id,
                  CASE WHEN NOT r.is_anonymous THEN r.created_at END)
           ELSE COALESCE(NULLIF(btrim(pr.display_name), ''), 'User') END AS author_label,
      ts_rank(r.search_vector, q.tsq) AS rank
    FROM acc CROSS JOIN q
    JOIN public.club_replies r ON r.thread_id = acc.thread_id
    LEFT JOIN public.profiles pr ON pr.id = r.author_id
    WHERE (r.status = 'visible'
           OR (r.status = 'pending' AND (acc.can_moderate OR r.author_id = auth.uid())))
      AND r.search_vector @@ q.tsq

    UNION ALL

    SELECT 'document', d.id, d.title,
           ts_headline('public.nes_polish',
                       COALESCE(d.description, d.source_label, d.title), q.tsq,
                       'MaxWords=28, MinWords=10, ShortWord=2, MaxFragments=1'),
           d.created_at,
           CASE WHEN acc.hide_identity THEN NULL
                ELSE COALESCE(NULLIF(btrim(pd.display_name), ''), 'User') END,
           ts_rank(d.search_vector, q.tsq)
    FROM acc CROSS JOIN q
    JOIN public.club_thread_documents d ON d.thread_id = acc.thread_id
    LEFT JOIN public.profiles pd ON pd.id = d.added_by
    WHERE d.status = 'visible' AND d.search_vector @@ q.tsq

    UNION ALL

    SELECT 'milestone', m.id, m.title,
           ts_headline('public.nes_polish', COALESCE(m.description, m.title), q.tsq,
                       'MaxWords=28, MinWords=10, ShortWord=2, MaxFragments=1'),
           m.starts_at, NULL,
           ts_rank(m.search_vector, q.tsq)
    FROM acc CROSS JOIN q
    JOIN public.club_thread_milestones m ON m.thread_id = acc.thread_id
    WHERE m.search_vector @@ q.tsq

    UNION ALL

    SELECT 'question', qq.id, NULL,
           ts_headline('public.nes_polish', qq.body, q.tsq,
                       'MaxWords=28, MinWords=10, ShortWord=2, MaxFragments=1'),
           qq.created_at,
           CASE WHEN acc.hide_identity OR qq.is_anonymous
                THEN public.club_author_alias(acc.thread_id, qq.author_id,
                       CASE WHEN NOT (qq.is_anonymous OR tq.is_anonymous) THEN qq.created_at END)
                ELSE COALESCE(NULLIF(btrim(pq.display_name), ''), 'User') END,
           ts_rank(qq.search_vector, q.tsq)
    FROM acc CROSS JOIN q
    JOIN public.club_threads tq ON tq.id = acc.thread_id
    JOIN public.club_thread_questions qq ON qq.thread_id = acc.thread_id
    LEFT JOIN public.profiles pq ON pq.id = qq.author_id
    WHERE qq.status <> 'hidden' AND qq.search_vector @@ q.tsq
  )
  SELECT section, item_id, title, snippet, occurred_at, author_label, rank
  FROM hits
  -- Pusta fraza daje pusty tsquery, ktory nie dopasowuje niczego - zbior
  -- wychodzi pusty bez zadnego warunku dodatkowego.
  ORDER BY rank DESC, occurred_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 30), 100))
$$;

REVOKE ALL ON FUNCTION public.club_thread_search(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_thread_search(uuid, text, integer) TO anon, authenticated, service_role;
