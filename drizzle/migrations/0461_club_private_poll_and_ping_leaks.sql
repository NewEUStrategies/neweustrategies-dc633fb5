-- migrations-mirror: supabase/migrations/20261224230600_club_private_poll_and_ping_leaks.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- pg-harness: exclude
-- (harness klubów nie ma ankiet; zachowanie sprawdza pgTAP:
-- club_private_leaks_test.sql)
--
-- Kluby dyskusyjne: cztery drogi, którymi treść zamkniętego klubu albo
-- tożsamość uczestnika wychodziła na zewnątrz.
--
--  1. ANKIETA Z TAJNEGO KLUBU BYŁA PUBLICZNA. Wątkowa ankieta zapisywała się
--     jako zwykły wiersz `polls`, więc gość widział jej pytanie na /polls
--     i przez API, a każdy zalogowany mógł zagłosować. Ankieta pamięta teraz
--     swój wątek (`polls.club_thread_id`) i podlega jego prawom.
--  2. PROŚBA DO EKSPERTA ujawniała nazwisko w wątku anonimowym i na zasadzie
--     Chatham House, docierała do osoby, która zablokowała proszącego,
--     i wysyłała tytuł wątku jeszcze niezatwierdzonego.
--  3. Kto stracił dostęp do klubu, nadal dostawał tytuły i adresy wątków.
--  4. Wzmianka docierała mimo blokady, a jej podpowiedź i karta pokazywały
--     zdjęcie osoby, która je ukryła.
--
-- IDEMPOTENTNA. BLOKADY: krótkie (jedna kolumna w `polls`), lock_timeout 5 s.

SET lock_timeout = '5s';

ALTER TABLE public.polls ADD COLUMN IF NOT EXISTS club_thread_id uuid;
COMMENT ON COLUMN public.polls.club_thread_id IS
  'Wątek klubu, do którego należy ankieta. Wypełniony = ankieta podlega prawom wątku i nie jest publiczna.';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.polls'::regclass
                  AND conname = 'polls_club_thread_id_fkey') THEN
    -- CASCADE, nie SET NULL: ankieta bez wątku stałaby się na powrót publiczna.
    ALTER TABLE public.polls ADD CONSTRAINT polls_club_thread_id_fkey
      FOREIGN KEY (club_thread_id) REFERENCES public.club_threads(id) ON DELETE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS polls_club_thread_idx ON public.polls (club_thread_id) WHERE club_thread_id IS NOT NULL;

-- Ankieta podpięta pod wątek należy do klubu, także gdy ktoś wstawił ją do artykułu:
-- odpowiadają na nią tylko członkowie, więc nie wolno jej pokazać publicznie.
UPDATE public.polls p SET club_thread_id = x.thread_id
  FROM (SELECT poll_id, min(thread_id::text)::uuid AS thread_id
          FROM (SELECT tp.poll_id, tp.thread_id FROM public.club_thread_polls tp
                UNION ALL
                SELECT t.poll_id, t.id FROM public.club_threads t WHERE t.poll_id IS NOT NULL) a
         GROUP BY poll_id) x
 WHERE x.poll_id = p.id AND p.club_thread_id IS NULL;

CREATE OR REPLACE FUNCTION public.club_poll_thread_readable(p_thread_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE((SELECT a.can_read FROM public.club_thread_access(p_thread_id) a), false);
$function$;
COMMENT ON FUNCTION public.club_poll_thread_readable(uuid) IS
  'Czy wołający czyta wątek klubu, do którego należy ankieta (polityka odczytu `polls`).';
REVOKE ALL ON FUNCTION public.club_poll_thread_readable(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_poll_thread_readable(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public._club_poll_votable(p_thread_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.club_thread_access(p_thread_id) a
     CROSS JOIN LATERAL public.club_capabilities(a.club_id, a.group_id, auth.uid()) cap
     WHERE a.can_read AND NOT a.is_locked AND cap.can_react);
$function$;
REVOKE ALL ON FUNCTION public._club_poll_votable(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._club_poll_votable(uuid) TO service_role;

DROP POLICY IF EXISTS "polls public read" ON public.polls;
CREATE POLICY "polls public read" ON public.polls
  FOR SELECT TO anon, authenticated
  USING (status IN ('open', 'closed')
         AND tenant_id = (SELECT public.public_tenant_id())
         AND CASE WHEN club_thread_id IS NULL THEN true
                  ELSE public.club_poll_thread_readable(club_thread_id) END);

CREATE OR REPLACE FUNCTION public.club_thread_poll_create(p_thread_id uuid, p_question_pl text, p_question_en text, p_options jsonb, p_ends_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_label text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_acc  record;
  v_poll uuid;
BEGIN
  SELECT * INTO v_acc FROM public.club_thread_access(p_thread_id);
  IF NOT FOUND OR NOT v_acc.can_moderate THEN
    RAISE EXCEPTION 'clubs: forbidden' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_options) <> 'array'
     OR jsonb_array_length(p_options) NOT BETWEEN 2 AND 8 THEN
    RAISE EXCEPTION 'clubs: poll needs 2-8 options' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.polls (
    tenant_id, question_pl, question_en, options, status, ends_at, created_by, club_thread_id
  ) VALUES (
    v_acc.tenant_id, btrim(p_question_pl), btrim(p_question_en), p_options,
    'open', p_ends_at, auth.uid(), p_thread_id
  )
  RETURNING id INTO v_poll;

  INSERT INTO public.club_thread_polls (club_id, thread_id, poll_id, created_by, label, sort_order)
  VALUES (
    v_acc.club_id, p_thread_id, v_poll, auth.uid(),
    NULLIF(btrim(COALESCE(p_label, '')), ''),
    (SELECT COALESCE(max(sort_order), -1) + 1
       FROM public.club_thread_polls WHERE thread_id = p_thread_id)
  );

  RETURN v_poll;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_club_poll_create(p_group_id uuid, p_title text, p_body text, p_question_pl text, p_question_en text, p_options jsonb, p_ends_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_author_id uuid DEFAULT NULL::uuid)
RETURNS TABLE(thread_id uuid, thread_slug text, poll_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.current_tenant_id();
  v_group  public.club_groups%ROWTYPE;
  v_poll   uuid;
  v_thread uuid;
  v_base   text;
  v_slug   text;
  v_n      integer := 0;
BEGIN
  IF NOT public.is_club_admin(auth.uid()) THEN
    RAISE EXCEPTION 'clubs: forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT g.* INTO v_group
    FROM public.club_groups g
    JOIN public.clubs c ON c.id = g.club_id
   WHERE g.id = p_group_id AND c.tenant_id = v_tenant;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'clubs: not found' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_options) <> 'array' OR jsonb_array_length(p_options) NOT BETWEEN 2 AND 8 THEN
    RAISE EXCEPTION 'clubs: poll needs 2-8 options' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.polls (tenant_id, question_pl, question_en, options, status, ends_at, created_by)
  VALUES (v_tenant, btrim(p_question_pl), btrim(p_question_en), p_options, 'open', p_ends_at, auth.uid())
  RETURNING id INTO v_poll;

  -- Slug z tytulu, z sufiksem przy kolizji - ta sama regula, co
  -- w club_create_thread (A9). Polskie znaki przez unaccent, zeby
  -- "Rozporzadzenie" nie zamienilo sie w ciag myslnikow.
  v_base := NULLIF(regexp_replace(
              lower(unaccent(btrim(p_title))), '[^a-z0-9]+', '-', 'g'
            ), '');
  v_base := btrim(COALESCE(v_base, 'sondaz'), '-');
  v_base := left(v_base, 60);
  v_slug := v_base;
  WHILE EXISTS (SELECT 1 FROM public.club_threads
                 WHERE club_id = v_group.club_id AND club_threads.slug = v_slug) LOOP
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n::text;
  END LOOP;

  INSERT INTO public.club_threads (
    tenant_id, club_id, group_id, author_id, posted_by_admin_id,
    slug, title, body, kind, status, poll_id
  ) VALUES (
    v_tenant, v_group.club_id, p_group_id,
    COALESCE(p_author_id, auth.uid()), auth.uid(),
    v_slug, btrim(p_title), btrim(p_body), 'poll', 'open', v_poll
  )
  RETURNING id INTO v_thread;
  UPDATE public.polls SET club_thread_id = v_thread WHERE id = v_poll;

  INSERT INTO public.club_moderation_log (
    tenant_id, club_id, moderator_id, action, target_type, target_id, reason
  ) VALUES (v_tenant, v_group.club_id, auth.uid(), 'post_on_behalf', 'thread', v_thread, 'poll');

  RETURN QUERY SELECT v_thread, v_slug, v_poll;
END;
$function$;

CREATE OR REPLACE FUNCTION public.vote_poll(p_poll_id uuid, p_option_idx integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_poll public.polls%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'polls: authentication required';
  END IF;

  SELECT * INTO v_poll
    FROM public.polls
   WHERE id = p_poll_id AND tenant_id = public.public_tenant_id();
  IF NOT FOUND OR v_poll.status <> 'open'
     OR (v_poll.ends_at IS NOT NULL AND v_poll.ends_at < now()) THEN
    RAISE EXCEPTION 'polls: closed';
  END IF;
  -- Ankieta z wątku klubu: głosuje ten, kto może w tym wątku reagować.
  IF v_poll.club_thread_id IS NOT NULL AND NOT public._club_poll_votable(v_poll.club_thread_id) THEN
    RAISE EXCEPTION 'polls: not found';
  END IF;
  IF p_option_idx IS NULL OR p_option_idx < 0
     OR p_option_idx >= jsonb_array_length(v_poll.options) THEN
    RAISE EXCEPTION 'polls: invalid option';
  END IF;

  INSERT INTO public.poll_votes (poll_id, user_id, tenant_id, option_idx)
  VALUES (p_poll_id, v_user, v_poll.tenant_id, p_option_idx)
  ON CONFLICT (poll_id, user_id)
  DO UPDATE SET option_idx = EXCLUDED.option_idx, updated_at = now();

  RETURN public.get_poll_results(p_poll_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_poll_results(p_poll_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_poll public.polls%ROWTYPE;
  v_my integer;
  v_staff boolean := false;
  v_counts jsonb;
  v_total integer;
BEGIN
  SELECT * INTO v_poll
    FROM public.polls
   WHERE id = p_poll_id AND tenant_id = public.public_tenant_id();
  IF NOT FOUND OR v_poll.status = 'draft'
     OR (v_poll.club_thread_id IS NOT NULL AND NOT public.club_poll_thread_readable(v_poll.club_thread_id)) THEN
    RAISE EXCEPTION 'polls: not found';
  END IF;

  IF v_user IS NOT NULL THEN
    SELECT option_idx INTO v_my
      FROM public.poll_votes WHERE poll_id = p_poll_id AND user_id = v_user;
    v_staff := (public.has_role(v_user, 'admin'::app_role)
            OR public.has_role(v_user, 'editor'::app_role))
            AND v_poll.tenant_id = public.current_tenant_id();
  END IF;

  IF v_my IS NULL AND v_poll.status <> 'closed' AND NOT v_staff THEN
    RETURN jsonb_build_object('visible', false, 'my_vote', NULL);
  END IF;

  SELECT COALESCE(jsonb_object_agg(idx::text, cnt), '{}'::jsonb),
         COALESCE(sum(cnt), 0)::integer
    INTO v_counts, v_total
    FROM (
      SELECT option_idx AS idx, count(*)::integer AS cnt
        FROM public.poll_votes
       WHERE poll_id = p_poll_id
       GROUP BY option_idx
    ) c;

  RETURN jsonb_build_object(
    'visible', true,
    'my_vote', v_my,
    'total', v_total,
    'counts', v_counts
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_poll_results_bulk(p_poll_ids uuid[])
RETURNS TABLE(poll_id uuid, result jsonb)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p.id, public.get_poll_results(p.id)
    FROM public.polls p
   WHERE p.id = ANY (COALESCE(p_poll_ids, '{}'::uuid[]))
     AND p.tenant_id = public.public_tenant_id()
     AND p.status IN ('open', 'closed')
     AND (p.club_thread_id IS NULL OR public.club_poll_thread_readable(p.club_thread_id));
$function$;

CREATE OR REPLACE FUNCTION public.club_thread_expert_ping(p_thread_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_thread public.club_threads%ROWTYPE;
  v_caps   record;
  v_club   public.clubs%ROWTYPE;
  v_actor_pl text;
  v_actor_en text;
  v_hidden boolean;
  v_rows   integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'club_thread_expert_ping: unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'club_thread_expert_ping: self' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_thread FROM public.club_threads WHERE id = p_thread_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT * INTO v_caps FROM public.club_capabilities(v_thread.club_id, v_thread.group_id, auth.uid());
  -- Prosic o zdanie moze ten, kto sam moze sie w tym watku odezwac.
  IF NOT COALESCE(v_caps.can_reply, false) THEN
    RAISE EXCEPTION 'club_thread_expert_ping: forbidden' USING ERRCODE = '42501';
  END IF;

  -- Tylko watek, ktory adresat moze otworzyc: czekajacy na akceptacje, ukryty
  -- i zamkniety nie wychodza na zewnatrz tytulem powiadomienia.
  IF v_thread.status NOT IN ('open', 'resolved', 'dormant') OR v_thread.locked_at IS NOT NULL THEN
    RAISE EXCEPTION 'club_thread_expert_ping: forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.club_members m
     WHERE m.club_id = v_thread.club_id AND m.user_id = p_user_id AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'club_thread_expert_ping: not a member' USING ERRCODE = '22023';
  END IF;

  -- Blokada konczy sie tak samo jak prosba juz wyslana, zeby jej nie zdradzic.
  IF public.is_blocked_pair(auth.uid(), p_user_id)
     OR NOT public.club_user_can_read(v_thread.club_id, v_thread.group_id, p_user_id) THEN
    RETURN false;
  END IF;

  INSERT INTO public.club_expert_pings (thread_id, user_id, requested_by, tenant_id)
  VALUES (p_thread_id, p_user_id, auth.uid(), v_thread.tenant_id)
  ON CONFLICT (thread_id, user_id, requested_by) DO NOTHING;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    -- Prosba juz poszla. Cisza jest poprawna odpowiedzia - drugi sygnal do tej
    -- samej osoby w tym samym watku to nie jest przypomnienie, tylko spam.
    RETURN false;
  END IF;

  SELECT * INTO v_club FROM public.clubs WHERE id = v_thread.club_id;
  -- Watek anonimowy albo na zasadzie Chatham House: prosba tez jest anonimowa,
  -- tak samo jak wzmianka w tym watku.
  SELECT s.hide_actor INTO v_hidden FROM public.club_thread_seam_context(p_thread_id) s;
  v_hidden := COALESCE(v_hidden, true) OR EXISTS (
    SELECT 1 FROM public.club_replies r
     WHERE r.thread_id = p_thread_id AND r.author_id = auth.uid() AND r.is_anonymous);
  IF v_hidden THEN
    v_actor_pl := 'Uczestnik dyskusji';
    v_actor_en := 'A participant';
  ELSE
    SELECT COALESCE(NULLIF(btrim(p.display_name), ''), 'Uczestnik dyskusji'),
           COALESCE(NULLIF(btrim(p.display_name), ''), 'A participant')
      INTO v_actor_pl, v_actor_en
      FROM public.profiles p WHERE p.id = auth.uid();
  END IF;

  PERFORM public.club_notify(
    p_user_id,
    auth.uid(),
    'Poproszono Cię o zdanie',
    'You were asked to weigh in',
    format('%s prosi o Twoje zdanie w temacie "%s".', v_actor_pl, v_thread.title),
    format('%s is asking for your view on "%s".', v_actor_en, v_thread.title),
    format('/club/%s/t/%s', v_club.slug, v_thread.slug)
  );

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public._club_source_author_blocked(p_source_type text, p_source_id text, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(public.is_blocked_pair(p_user_id, CASE p_source_type
    WHEN 'club_thread' THEN (SELECT t.author_id FROM public.club_threads t WHERE t.id = p_source_id::uuid)
    WHEN 'club_reply' THEN (SELECT r.author_id FROM public.club_replies r WHERE r.id = p_source_id::uuid)
    WHEN 'club_post' THEN (SELECT po.author_id FROM public.club_posts po WHERE po.id = p_source_id::uuid)
    WHEN 'club_post_comment' THEN (SELECT pc.author_id FROM public.club_post_comments pc WHERE pc.id = p_source_id::uuid)
  END), false);
$function$;
REVOKE ALL ON FUNCTION public._club_source_author_blocked(text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._club_source_author_blocked(text, text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.club_mention_visible_to(p_source_type text, p_source_id text, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_club  uuid;
  v_group uuid;
BEGIN
  -- Źródła spoza modułu klubów nie mają tu czego rozstrzygać: `comments`,
  -- `messages` i `crm_lead_notes` rządzą się własnymi regułami i ta funkcja
  -- ich nie dotyka.
  IF p_source_type NOT IN ('club_thread', 'club_reply', 'club_post', 'club_post_comment') THEN
    RETURN true;
  END IF;
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  IF p_source_type = 'club_thread' THEN
    SELECT t.club_id, t.group_id INTO v_club, v_group
      FROM public.club_threads t WHERE t.id = p_source_id::uuid;
  ELSIF p_source_type = 'club_reply' THEN
    SELECT r.club_id, t.group_id INTO v_club, v_group
      FROM public.club_replies r
      JOIN public.club_threads t ON t.id = r.thread_id
     WHERE r.id = p_source_id::uuid;
  ELSIF p_source_type = 'club_post' THEN
    SELECT po.club_id, po.group_id INTO v_club, v_group
      FROM public.club_posts po WHERE po.id = p_source_id::uuid;
  ELSE
    SELECT pc.club_id, po.group_id INTO v_club, v_group
      FROM public.club_post_comments pc
      JOIN public.club_posts po ON po.id = pc.post_id
     WHERE pc.id = p_source_id::uuid;
  END IF;

  IF v_club IS NULL THEN
    RETURN false;
  END IF;

  -- Blokada dziala tez tutaj: wzmianka nie jest droga do osoby, ktora blokuje.
  IF public._club_source_author_blocked(p_source_type, p_source_id, p_user_id) THEN
    RETURN false;
  END IF;

  -- Prawo do czytania ODBIORCY - patrz punkt 1 nagłówka. Wzmianka nie ma
  -- prawa dotrzeć dalej, niż sięga prawo do czytania treści.
  RETURN public.club_user_can_read(v_club, v_group, p_user_id);
EXCEPTION WHEN OTHERS THEN
  -- Przy wątpliwości NIE powiadamiamy. Błąd w tę stronę kosztuje jedno
  -- niedostarczone powiadomienie; błąd w drugą - ujawnienie istnienia klubu.
  RETURN false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.club_replies_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_t    public.club_threads%ROWTYPE;
  v_club public.clubs%ROWTYPE;
  v_href text;
  v_rec  record;
BEGIN
  IF NEW.status <> 'visible' THEN
    RETURN NULL;
  END IF;
  -- Przy UPDATE powiadamiamy tylko gdy wpis WLASNIE stal sie widoczny.
  IF TG_OP = 'UPDATE' AND OLD.status = 'visible' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_t FROM public.club_threads WHERE id = NEW.thread_id;
  SELECT * INTO v_club FROM public.clubs WHERE id = v_t.club_id;
  v_href := '/club/' || v_club.slug || '/t/' || v_t.slug;

  -- Adresat musi NADAL moc czytac watek: po usunieciu z klubu albo po zmianie
  -- klubu na zamkniety tytul i adres nie moga juz do niego trafic.
  IF public.club_user_can_read(v_t.club_id, v_t.group_id, v_t.author_id)
     AND NOT EXISTS (SELECT 1 FROM public.club_thread_subscriptions s
                      WHERE s.thread_id = v_t.id AND s.user_id = v_t.author_id AND s.state = 'muted') THEN
    PERFORM public.club_notify(
      v_t.author_id, NEW.author_id,
      'Nowa odpowiedź w Twoim temacie', 'New reply in your topic',
      v_t.title, v_t.title, v_href);
  END IF;

  FOR v_rec IN
    SELECT s.user_id FROM public.club_thread_subscriptions s
     WHERE s.thread_id = NEW.thread_id AND s.state = 'subscribed'
       AND s.user_id IS DISTINCT FROM v_t.author_id
       AND public.club_user_can_read(v_t.club_id, v_t.group_id, s.user_id)
  LOOP
    PERFORM public.club_notify(
      v_rec.user_id, NEW.author_id,
      'Nowa odpowiedź w śledzonym temacie', 'New reply in a topic you follow',
      v_t.title, v_t.title, v_href);
  END LOOP;

  RETURN NULL;
END; $function$;

-- Usunięcie wiersza członkostwa (moderator, skasowane konto) sprząta tak samo
-- jak wyjście: bez subskrypcji i bez licznika.
CREATE OR REPLACE FUNCTION public.tg_club_members_deleted_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  DELETE FROM public.club_thread_subscriptions s
   USING public.club_threads t
   WHERE s.thread_id = t.id AND t.club_id = OLD.club_id AND s.user_id = OLD.user_id;
  IF COALESCE(OLD.unread_count, 0) > 0
     AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.user_id)
     AND EXISTS (SELECT 1 FROM public.tenants te WHERE te.id = OLD.tenant_id) THEN
    PERFORM public.bump_user_counter(OLD.tenant_id, OLD.user_id, 'club_unread', -OLD.unread_count);
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.tg_club_members_deleted_cleanup() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS club_members_deleted_cleanup_tg ON public.club_members;
CREATE TRIGGER club_members_deleted_cleanup_tg
  AFTER DELETE ON public.club_members
  FOR EACH ROW EXECUTE FUNCTION public.tg_club_members_deleted_cleanup();

-- Podpowiedź i karta wzmianki: zmienia się tylko ukryte zdjęcie.
CREATE OR REPLACE FUNCTION public.search_mention_targets(_q text DEFAULT NULL::text, _limit integer DEFAULT 8)
RETURNS TABLE(kind text, id uuid, slug text, label text, subtitle text, avatar_url text, logo_url text, website text, verified boolean, score real)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH ctx AS (
    SELECT COALESCE(public._caller_tenant(), public.current_tenant_id(), public.public_tenant_id()) AS tid
  ),
  nq AS (SELECT unaccent(lower(btrim(COALESCE(_q, '')))) AS q),
  -- MATERIALIZED to bariera: dopasowanie frazy zawęża profile ZANIM policzy
  -- się liczba publikacji (bez niej planista odwracał tę kolejność).
  people_matched AS MATERIALIZED (
    SELECT
      pr.id,
      pr.slug,
      pr.display_name,
      CASE WHEN pr.hide_avatar THEN NULL ELSE pr.avatar_url END AS avatar_url,
      pr.verified_at,
      COALESCE(ap.job_title, pr.job_title) AS job_title,
      COALESCE(ap.company, pr.current_company) AS company,
      COALESCE(ap.is_public, false) AS is_public_expert,
      ctx.tid,
      sc.score
    FROM public.profiles pr
    CROSS JOIN ctx
    CROSS JOIN nq
    CROSS JOIN LATERAL (SELECT unaccent(lower(COALESCE(pr.display_name, ''))) AS norm) n
    CROSS JOIN LATERAL (
      SELECT CASE WHEN nq.q = '' THEN 0.0
                  ELSE word_similarity(nq.q, n.norm)
                       + CASE WHEN starts_with(n.norm, nq.q) THEN 1.0 ELSE 0.0 END
                       + CASE WHEN strpos(n.norm, nq.q) > 0 THEN 0.5 ELSE 0.0 END
             END AS score
    ) sc
    LEFT JOIN public.author_profiles ap ON ap.user_id = pr.id AND ap.tenant_id = pr.tenant_id
    WHERE pr.tenant_id = ctx.tid
      AND pr.slug IS NOT NULL
      AND pr.discoverable = true
      AND (nq.q = '' OR length(nq.q) < 2 OR sc.score > 0.3)
  ),
  people AS (
    SELECT
      'person'::text AS kind,
      s.id,
      s.slug,
      COALESCE(s.display_name, 'Autor') AS label,
      NULLIF(concat_ws(' - ', s.job_title, s.company), '') AS subtitle,
      s.avatar_url,
      NULL::text AS logo_url,
      NULL::text AS website,
      (s.verified_at IS NOT NULL) AS verified,
      s.score,
      -- Wpisy osoby jako autora albo współautora, każdy raz (UNION). Dwa
      -- odczyty po indeksach częściowych zamiast `OR` nad złączeniem.
      (SELECT count(*)
         FROM (
           SELECT p.id
             FROM public.posts p
            WHERE p.author_id = s.id
              AND p.tenant_id = s.tid
              AND p.status = 'published'
              AND p.deleted_at IS NULL
           UNION
           SELECT p.id
             FROM public.post_authors pa
             JOIN public.posts p ON p.id = pa.post_id
            WHERE pa.user_id = s.id
              AND p.tenant_id = s.tid
              AND p.status = 'published'
              AND p.deleted_at IS NULL
         ) authored) AS post_count,
      s.is_public_expert
    FROM people_matched s
    WHERE public.user_is_editorial(s.id)
  ),
  companies AS (
    SELECT
      'organization'::text AS kind,
      c.id,
      ('org-' || c.id::text) AS slug,
      c.name AS label,
      NULLIF(c.branch, '') AS subtitle,
      NULL::text AS avatar_url,
      c.logo_url,
      c.website,
      false AS verified,
      CASE WHEN nq.q = '' THEN 0.0
           ELSE word_similarity(nq.q, n.norm)
                + CASE WHEN starts_with(n.norm, nq.q) THEN 1.0 ELSE 0.0 END
                + CASE WHEN strpos(n.norm, nq.q) > 0 THEN 0.5 ELSE 0.0 END
      END AS score,
      0::bigint AS post_count,
      false AS is_public_expert
    FROM ctx
    CROSS JOIN nq
    -- Fraza krótsza niż 2 znaki nie szuka firm wcale: najemca NULL daje pusty
    -- zbiór śladu bez czytania wpisów i sponsorów.
    CROSS JOIN LATERAL public._mention_public_company_ids(
      CASE WHEN length(nq.q) >= 2 THEN ctx.tid END
    ) pub
    JOIN public.crm_companies c
      ON c.id = pub.company_id
     AND c.tenant_id = ctx.tid
    CROSS JOIN LATERAL (SELECT unaccent(lower(c.name)) AS norm) n
    WHERE btrim(c.name) <> ''
  ),
  cand AS (
    SELECT * FROM people WHERE post_count > 0 OR is_public_expert
    UNION ALL
    SELECT * FROM companies WHERE score > 0.3
  )
  SELECT kind, id, slug, label, subtitle, avatar_url, logo_url, website, verified, score::real
  FROM cand
  ORDER BY score DESC, post_count DESC, label
  LIMIT GREATEST(LEAST(COALESCE(_limit, 8), 20), 1);
$function$;

CREATE OR REPLACE FUNCTION public.get_mention_target(_slug text)
RETURNS TABLE(kind text, id uuid, slug text, label text, subtitle text, avatar_url text, logo_url text, website text, verified boolean)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH ctx AS (
    SELECT COALESCE(public._caller_tenant(), public.current_tenant_id(), public.public_tenant_id()) AS tid
  ),
  wanted AS (SELECT lower(btrim(COALESCE(_slug, ''))) AS slug),
  wanted_company AS (
    SELECT CASE
      WHEN wanted.slug ~ '^org-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN substring(wanted.slug FROM 5)::uuid
      ELSE NULL::uuid
    END AS id
    FROM wanted
  )
  SELECT 'person'::text AS kind,
         pr.id,
         pr.slug,
         COALESCE(pr.display_name, 'Autor') AS label,
         NULLIF(concat_ws(' - ', COALESCE(ap.job_title, pr.job_title), COALESCE(ap.company, pr.current_company)), '') AS subtitle,
         CASE WHEN pr.hide_avatar THEN NULL ELSE pr.avatar_url END AS avatar_url,
         NULL::text AS logo_url,
         NULL::text AS website,
         (pr.verified_at IS NOT NULL) AS verified
    FROM public.profiles pr
    CROSS JOIN ctx
    CROSS JOIN wanted
    LEFT JOIN public.author_profiles ap ON ap.user_id = pr.id AND ap.tenant_id = pr.tenant_id
   WHERE pr.tenant_id = ctx.tid
     AND pr.slug = wanted.slug
     AND pr.discoverable = true
     AND public.user_is_editorial(pr.id)
  UNION ALL
  SELECT 'organization'::text AS kind,
         c.id,
         ('org-' || c.id::text) AS slug,
         c.name AS label,
         NULLIF(c.branch, '') AS subtitle,
         NULL::text AS avatar_url,
         c.logo_url,
         c.website,
         false AS verified
    FROM public.crm_companies c
    CROSS JOIN ctx
    CROSS JOIN wanted_company wc
   WHERE c.tenant_id = ctx.tid
     AND c.id = wc.id
     AND EXISTS (
       SELECT 1
         FROM public._mention_public_company_ids(ctx.tid) pub
        WHERE pub.company_id = c.id
     )
  LIMIT 1;
$function$;

-- Jednorazowo: subskrypcje osób, które nie są już w klubie i nie mogą go czytać.
DELETE FROM public.club_thread_subscriptions s
 USING public.club_threads t
 WHERE t.id = s.thread_id
   AND NOT EXISTS (SELECT 1 FROM public.club_members m
                    WHERE m.club_id = t.club_id AND m.user_id = s.user_id AND m.status = 'active')
   AND NOT public.club_user_can_read(t.club_id, t.group_id, s.user_id);

RESET lock_timeout;
