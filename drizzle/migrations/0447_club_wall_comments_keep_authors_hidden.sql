-- migrations-mirror: supabase/migrations/20261221210000_club_wall_comments_keep_authors_hidden.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- Kluby: komentarze sciany nie odslaniaja autora po zmianie trybu podpisu
--
-- Dopelnienie 20261221120200, ktora zrobila to samo dla watkow. Podpis komentarza
-- zalezal wylacznie od BIEZACEGO trybu dzialu albo klubu wpisu:
--   * POLUZOWANIE (tryb klubu, tryb dzialu, usuniecie dzialu, po ktorym wpis
--     przechodzi na sciane klubu) podpisywalo nazwiskiem komentarze zlozone pod
--     regula Chatham House;
--   * ZAOSTRZENIE dawalo komentarzowi, ktory stal pod nazwiskiem, ten sam alias,
--     co nowym komentarzom tej osoby. Kto pamietal podpis, znal autora nowych.
--
-- ZASADA. Komentarz pamieta, czy powstal pod regula Chatham House:
--   * alias, gdy powstal pod regula ALBO gdy regula obowiazuje teraz;
--   * powstal pod regula - dotychczasowa pula aliasow, wartosci bez zmian;
--   * powstal pod nazwiskiem - osobna pula, bo czytelnicy znaja autora.
--
-- DLACZEGO FLAGA KOMENTARZA, A NIE TRYB WPISU. Watek poluzowany zostaje poufny
-- w calosci, razem z nowymi odpowiedziami. Wpis sciany ma jawnego autora i nie ma
-- wlasnego trybu, wiec nowy komentarz bierze tryb, ktory klub pokazuje dzisiaj.
--
-- Komentarze sprzed tej migracji dostaja tryb zapisany w zdarzeniu o ich powstaniu,
-- a bez zdarzenia - tryb z chwili migracji. Bez zmian sygnatur RPC klienta. Idempotentna.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Flaga komentarza
-- ----------------------------------------------------------------------------
-- Bez wartosci domyslnej: NULL znaczy "wiersz sprzed migracji", wiec drugi przebieg
-- nie przelicza komentarzy wedlug trybu, ktory zdazyl sie zmienic.
-- Limit czekania na blokady do konca sekcji: wyzwalacze nizej dotykaja tabel,
-- ktore czyta kazda strona klubu (55P03 = ponowienie).
SET lock_timeout = '5s';
ALTER TABLE public.club_post_comments ADD COLUMN IF NOT EXISTS under_chatham boolean;
ALTER TABLE public.club_post_comments ADD COLUMN IF NOT EXISTS chatham_held boolean NOT NULL DEFAULT false;

-- Zdarzenie o nowym komentarzu ma aktora tylko wtedy, gdy regula nie obowiazywala,
-- wiec tryb sprzed wczesniejszych zmian da sie odtworzyc. Zdarzen nie ma klub tajny,
-- a po 90 dniach nikt: wtedy zostaje tryb biezacy.
UPDATE public.club_post_comments pc
   SET under_chatham = COALESCE(
         (SELECT bool_and(e.actor_id IS NULL) FROM public.domain_events e
           WHERE e.tenant_id = pc.tenant_id AND e.aggregate_type = 'club_post_comment'
             AND e.aggregate_id = pc.id::text AND e.event_type = 'club_post_comment.created.v1'),
         COALESCE(g.attribution_mode, c.attribution_mode) = 'chatham')
  FROM public.club_posts po
  JOIN public.clubs c ON c.id = po.club_id
  LEFT JOIN public.club_groups g ON g.id = po.group_id
 WHERE po.id = pc.post_id AND pc.under_chatham IS NULL;

ALTER TABLE public.club_post_comments ALTER COLUMN under_chatham SET NOT NULL;

COMMENT ON COLUMN public.club_post_comments.under_chatham IS
  'Komentarz powstal pod regula Chatham House (albo czekal na akceptacje, gdy zaczela obowiazywac), wiec autor zostaje ukryty takze po zmianie trybu. false = stal pod nazwiskiem.';

COMMENT ON COLUMN public.club_post_comments.chatham_held IS
  'Komentarz czekal na akceptacje pod nazwiskiem, gdy zaczela obowiazywac regula Chatham House. Moderatorzy znaja autora, wiec alias ma osobna pule.';

CREATE OR REPLACE FUNCTION public.club_post_comments_stamp_mode()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Brak kontekstu = nie wiemy, jaka regula obowiazuje, wiec chronimy autora.
  NEW.under_chatham := COALESCE(
    (SELECT x.hide_actor FROM public.club_post_seam_context(NEW.post_id) x), true);
  RETURN NEW;
END;
$$;

-- Komentarz, ktory czeka na akceptacje, nie wyszedl jeszcze pod nazwiskiem. Po
-- zaostrzeniu jest wiec chroniony, ale ma trzecia pule aliasow: obok dawnych podpisow
-- alias wskazywalby autora wszystkim, a obok nowych komentarzy - moderatorom.
CREATE OR REPLACE FUNCTION public.club_post_comments_keep_chatham()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_club uuid;
BEGIN
  IF TG_TABLE_NAME = 'clubs' THEN
    v_club := NEW.id;
  ELSE
    v_club := NEW.club_id;
  END IF;

  -- Zdarzenie o nowym komentarzu zapisalo aktora, bo tryb byl wtedy jawny. Szyne
  -- czyta cala redakcja, wiec aktor laczylby alias z nazwiskiem.
  WITH kept AS (
    UPDATE public.club_post_comments pc SET under_chatham = true, chatham_held = true
      FROM public.club_posts po
      JOIN public.clubs c ON c.id = po.club_id
      LEFT JOIN public.club_groups g ON g.id = po.group_id
     WHERE po.id = pc.post_id AND pc.club_id = v_club
       -- Usuniecie dzialu budzi wyzwalacz raz na wpis, wiec kazdy pyta tylko o siebie:
       -- caly klub za kazdym razem to koszt rosnacy z kwadratem liczby wpisow.
       AND (TG_TABLE_NAME <> 'club_posts' OR pc.post_id = NEW.id)
       AND pc.status = 'pending' AND NOT pc.under_chatham
       AND COALESCE(g.attribution_mode, c.attribution_mode) = 'chatham'
    RETURNING pc.id, pc.tenant_id
  )
  UPDATE public.domain_events e SET actor_id = NULL
    FROM kept
   WHERE e.tenant_id = kept.tenant_id AND e.aggregate_type = 'club_post_comment'
     AND e.aggregate_id = kept.id::text AND e.actor_id IS NOT NULL;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.club_post_comments_stamp_mode() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.club_post_comments_keep_chatham() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS club_post_comments_stamp_mode_tg ON public.club_post_comments;
CREATE TRIGGER club_post_comments_stamp_mode_tg
  BEFORE INSERT ON public.club_post_comments
  FOR EACH ROW EXECUTE FUNCTION public.club_post_comments_stamp_mode();

DROP TRIGGER IF EXISTS clubs_wall_keep_chatham_tg ON public.clubs;
CREATE TRIGGER clubs_wall_keep_chatham_tg
  AFTER UPDATE OF attribution_mode ON public.clubs
  FOR EACH ROW WHEN (OLD.attribution_mode IS DISTINCT FROM NEW.attribution_mode)
  EXECUTE FUNCTION public.club_post_comments_keep_chatham();

DROP TRIGGER IF EXISTS club_groups_wall_keep_chatham_tg ON public.club_groups;
CREATE TRIGGER club_groups_wall_keep_chatham_tg
  AFTER UPDATE OF attribution_mode ON public.club_groups
  FOR EACH ROW WHEN (OLD.attribution_mode IS DISTINCT FROM NEW.attribution_mode)
  EXECUTE FUNCTION public.club_post_comments_keep_chatham();

-- Usuniecie dzialu przenosi wpis na sciane klubu (FK ON DELETE SET NULL).
DROP TRIGGER IF EXISTS club_posts_wall_keep_chatham_tg ON public.club_posts;
CREATE TRIGGER club_posts_wall_keep_chatham_tg
  AFTER UPDATE OF group_id ON public.club_posts
  FOR EACH ROW WHEN (OLD.group_id IS DISTINCT FROM NEW.group_id)
  EXECUTE FUNCTION public.club_post_comments_keep_chatham();
RESET lock_timeout;

-- ----------------------------------------------------------------------------
-- 2. Alias: osobna pula dla komentarzy, ktore staly pod nazwiskiem
-- ----------------------------------------------------------------------------
-- Trzeci parametr bez wartosci domyslnej: pominiety laczylby dawny podpis
-- z komentarzami chronionymi. DROP, bo sygnatura jest nowa.
DROP FUNCTION IF EXISTS public.club_post_author_alias(uuid, uuid);
CREATE OR REPLACE FUNCTION public.club_post_author_alias(
  _post_id   uuid,
  _author_id uuid,
  _signed    boolean
)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_tenant   uuid;
  v_salt     text;
  v_mac      bytea;
  v_bits     bigint;
  v_alphabet text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_out      text := '';
  v_i        integer;
BEGIN
  IF _author_id IS NULL OR _post_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT po.tenant_id INTO v_tenant FROM public.club_posts po WHERE po.id = _post_id;
  IF v_tenant IS NULL THEN
    RETURN NULL;
  END IF;

  -- Funkcja jest STABLE, wiec soli tu nie zakladamy (sieje ja trigger klubu).
  SELECT s.salt INTO v_salt FROM public.club_anonymity_salts s WHERE s.tenant_id = v_tenant;
  IF v_salt IS NULL THEN
    RETURN '?????';
  END IF;

  v_mac := extensions.hmac(
    'post:v1:' || CASE _signed WHEN true THEN 'signed:' WHEN false THEN '' ELSE 'held:' END
               || _post_id::text || ':' || _author_id::text,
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

COMMENT ON FUNCTION public.club_post_author_alias(uuid, uuid, boolean) IS
  'Pseudonim Chatham House w komentarzach wpisu: HMAC-SHA256 z sola najemcy, zakres post:v1:<wpis>. Stabilny pod jednym wpisem, rozny miedzy wpisami i wzgledem pseudonimow watkow. _signed = komentarz stal pod nazwiskiem, wiec bierze osobna pule; NULL = czekal wtedy na akceptacje (chatham_held), pula trzecia.';

REVOKE ALL ON FUNCTION public.club_post_author_alias(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_post_author_alias(uuid, uuid, boolean) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Lista komentarzy: podpis liczony dla kazdego komentarza osobno
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.club_post_comments_list(
  p_post_id   uuid,
  p_limit     integer DEFAULT 3,
  p_before    timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid, post_id uuid, body text, link_preview jsonb, status text,
  author_id uuid, author_name text, author_avatar text, author_slug text,
  author_alias text, created_at timestamptz, edited_at timestamptz,
  can_manage boolean, can_approve boolean, total_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH post AS (
    SELECT po.id, po.club_id, po.group_id,
           COALESCE(g.attribution_mode, c.attribution_mode) AS attribution
      FROM public.club_posts po
      JOIN public.clubs c ON c.id = po.club_id
      LEFT JOIN public.club_groups g ON g.id = po.group_id
     WHERE po.id = p_post_id
       AND po.status = 'published'
  ),
  cap AS (
    SELECT cc.can_read, cc.can_moderate
      FROM post
      CROSS JOIN LATERAL public.club_capabilities(post.club_id, post.group_id, auth.uid()) cc
  ),
  visible AS (
    SELECT pc.*, (pc.under_chatham OR post.attribution = 'chatham') AS hide_author
      FROM public.club_post_comments pc
      CROSS JOIN post
      CROSS JOIN cap
     WHERE pc.post_id = post.id
       AND cap.can_read
       -- pending widzi autor i moderacja; hidden/deleted - nikt.
       AND (pc.status = 'visible'
            OR (pc.status = 'pending'
                AND auth.uid() IS NOT NULL
                AND (pc.author_id = auth.uid() OR cap.can_moderate)))
  ),
  page AS (
    SELECT v.* FROM visible v
     WHERE p_before IS NULL
        OR (p_before_id IS NULL AND v.created_at < p_before)
        OR (p_before_id IS NOT NULL AND (v.created_at, v.id) < (p_before, p_before_id))
     ORDER BY v.created_at DESC, v.id DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 3), 1), 50)
  )
  SELECT
    v.id, v.post_id, v.body, v.link_preview, v.status,
    CASE WHEN v.hide_author THEN NULL ELSE v.author_id END,
    CASE WHEN v.hide_author THEN NULL
         ELSE COALESCE(NULLIF(btrim(p.display_name), ''),
                       NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'User')
    END,
    CASE WHEN v.hide_author OR p.hide_avatar THEN NULL ELSE p.avatar_url END,
    CASE WHEN v.hide_author THEN NULL ELSE p.slug END,
    CASE WHEN v.hide_author
         THEN public.club_post_author_alias(v.post_id, v.author_id,
                CASE WHEN NOT v.chatham_held THEN NOT v.under_chatham END) ELSE NULL END,
    v.created_at, v.edited_at,
    (auth.uid() IS NOT NULL AND (v.author_id = auth.uid() OR cap.can_moderate)),
    (v.status = 'pending' AND auth.uid() IS NOT NULL AND COALESCE(cap.can_moderate, false)),
    (SELECT count(*) FROM visible)
  FROM page v
  CROSS JOIN cap
  LEFT JOIN public.profiles p ON p.id = v.author_id
  ORDER BY v.created_at DESC, v.id DESC
$$;

COMMENT ON FUNCTION public.club_post_comments_list(uuid, integer, timestamptz, uuid) IS
  'Komentarze wpisu ściany, najnowsze pierwsze, kursor (p_before, p_before_id). visible dla czytających, pending dla autora i moderacji. Autor ukryty (author_alias = pseudonim per wpis), gdy komentarz powstał pod regułą Chatham House albo reguła obowiązuje teraz. can_approve = pending i can_moderate wołającego. total_count bez kursora.';

REVOKE ALL ON FUNCTION public.club_post_comments_list(uuid, integer, timestamptz, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_post_comments_list(uuid, integer, timestamptz, uuid)
  TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Powiadomienie, wzmianki i szyna zdarzen
-- ----------------------------------------------------------------------------
-- Komentarz z kolejki bywa zatwierdzany dopiero po poluzowaniu trybu, a biezacy
-- tryb wpisu podawal wtedy nazwisko autorowi wpisu i osobom wzmiankowanym.
CREATE OR REPLACE FUNCTION public.club_post_comments_notify()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx     record;
  v_href    text;
  v_name    text;
  v_who_pl  text;
  v_who_en  text;
  v_excerpt text;
BEGIN
  IF NEW.status <> 'visible' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM 'pending' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_ctx FROM public.club_post_seam_context(NEW.post_id);
  IF NOT FOUND OR v_ctx.post_status <> 'published' OR v_ctx.post_author_id IS NULL
     OR v_ctx.post_author_id = NEW.author_id THEN
    RETURN NULL;
  END IF;
  IF NOT public.club_user_can_read(v_ctx.club_id, v_ctx.group_id, v_ctx.post_author_id) THEN
    RETURN NULL;
  END IF;

  v_href := '/club/' || v_ctx.club_slug || '?post=' || NEW.post_id::text;

  IF v_ctx.hide_actor OR NEW.under_chatham THEN
    v_who_pl := 'Uczestnik dyskusji';
    v_who_en := 'A participant';
  ELSE
    SELECT NULLIF(btrim(p.display_name), '') INTO v_name
      FROM public.profiles p WHERE p.id = NEW.author_id;
    v_who_pl := COALESCE(v_name, 'Ktoś');
    v_who_en := COALESCE(v_name, 'Someone');
  END IF;

  v_excerpt := regexp_replace(btrim(NEW.body), '\s+', ' ', 'g');
  IF char_length(v_excerpt) > 140 THEN
    v_excerpt := left(v_excerpt, 139) || '…';
  END IF;

  PERFORM public.club_notify(
    v_ctx.post_author_id, NEW.author_id,
    v_who_pl || ' skomentował(a) Twój wpis', v_who_en || ' commented on your post',
    v_excerpt, v_excerpt, v_href);

  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.club_post_comments_notify() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_club_post_comments_seams()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx  record;
  v_href text;
  v_hide boolean;
BEGIN
  SELECT * INTO v_ctx FROM public.club_post_seam_context(NEW.post_id);
  IF NOT FOUND OR NOT v_ctx.emit THEN
    RETURN NEW;
  END IF;

  v_href := '/club/' || v_ctx.club_slug || '?post=' || NEW.post_id::text;
  v_hide := v_ctx.hide_actor OR NEW.under_chatham;

  IF NEW.status = 'visible'
     AND v_ctx.post_status = 'published'
     AND (TG_OP = 'INSERT' OR OLD.status = 'pending') THEN
    PERFORM public.process_mentions(
      NEW.tenant_id, 'club_post_comment', NEW.id::text, NEW.body,
      NEW.author_id, 'club', v_href,
      CASE WHEN v_hide THEN 'Uczestnik dyskusji' ELSE NULL END,
      NOT v_hide
    );
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.emit_domain_event(
      NEW.tenant_id, 'club_post_comment', NEW.id::text, 'club_post_comment.created.v1',
      jsonb_build_object(
        'club_id', v_ctx.club_id, 'post_id', NEW.post_id, 'status', NEW.status
      ),
      p_suppress_actor => v_hide
    );
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Awaria szyny ani wzmianek nie może wywrócić zapisu komentarza.
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_club_post_comments_seams() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Lista prowadzacego: chroniony komentarz liczy sie jak cudzy
-- ----------------------------------------------------------------------------
-- Pod wpisem podpisanym komentarz jego autora nie jest odpowiedzia. Po poluzowaniu
-- wpis z jednym komentarzem pod aliasem zostawal wiec na liscie dokladnie wtedy,
-- gdy alias nalezal do autora wpisu. Reszta ciala bez zmian (20261221150000).
CREATE OR REPLACE FUNCTION public.club_unanswered_list(
  p_club_id uuid,
  p_limit   integer DEFAULT 5
)
RETURNS TABLE (
  item_type     text,
  item_id       uuid,
  thread_slug   text,
  title         text,
  excerpt       text,
  group_name_pl text,
  group_name_en text,
  is_masked     boolean,
  author_name   text,
  author_avatar text,
  is_newcomer   boolean,
  created_at    timestamptz,
  total_count   bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  -- Sciana klubu (gid NULL) i kazdy dzial, w ktorym wolajacy moderuje i w ktorym
  -- wolno teraz odpowiedziec. MATERIALIZED: jedno wyliczenie na dzial, nie na wpis.
  WITH scope AS MATERIALIZED (
    SELECT gs.gid, gs.g_pl, gs.g_en, gs.group_mode, gs.club_mode
      FROM (
        SELECT NULL::uuid AS gid, NULL::text AS g_pl, NULL::text AS g_en,
               NULL::text AS group_mode, c.attribution_mode AS club_mode
          FROM public.clubs c
         WHERE c.id = p_club_id AND c.status = 'active'
        UNION ALL
        SELECT g.id, g.name_pl, g.name_en, g.attribution_mode, c.attribution_mode
          FROM public.club_groups g
          JOIN public.clubs c ON c.id = g.club_id
         WHERE g.club_id = p_club_id AND c.status = 'active'
           AND g.status NOT IN ('draft', 'archived', 'frozen')
           AND (g.opens_at  IS NULL OR g.opens_at  <= now())
           AND (g.closes_at IS NULL OR g.closes_at >  now())
      ) gs
     WHERE auth.uid() IS NOT NULL
       -- Podzapytanie skalarne, nie LATERAL: planista zaklada 250 wierszy z funkcji,
       -- ktora zawsze oddaje jeden, a zawyzony koszt wlaczal JIT (4 s zamiast 0,3 s).
       AND (SELECT cc.can_moderate AND cc.can_reply
              FROM public.club_capabilities(p_club_id, gs.gid, auth.uid()) cc)
  ),
  items AS (
    SELECT 'thread'::text AS item_type, t.id, t.slug, t.title, t.body,
           s.g_pl, s.g_en, x.masked,
           CASE WHEN x.masked THEN NULL ELSE t.author_id END AS signed_by,
           -- Tresc wstawiona przez administratora w imieniu osoby nie jest jej glosem.
           (t.posted_by_admin_id IS NULL) AS own_voice, t.created_at
      FROM public.club_threads t
      JOIN scope s ON s.gid = t.group_id
      CROSS JOIN LATERAL (
        SELECT (t.is_anonymous
                OR COALESCE(t.attribution_mode, s.group_mode, s.club_mode) = 'chatham') AS masked
      ) x
     WHERE t.club_id = p_club_id
       AND t.status = 'open'
       AND t.locked_at IS NULL
       AND t.kind NOT IN ('announcement', 'poll')
       AND (x.masked OR t.author_id IS DISTINCT FROM auth.uid())
       AND t.created_at <= now() - interval '4 hours'
       AND t.created_at >  now() - interval '30 days'
       AND NOT EXISTS (
         SELECT 1
           FROM public.club_replies r
          WHERE r.thread_id = t.id
            AND r.status = 'visible'
            AND (x.masked OR r.is_anonymous OR r.author_id IS DISTINCT FROM t.author_id)
       )
    UNION ALL
    SELECT 'post'::text, po.id, NULL::text, NULL::text, po.body,
           s.g_pl, s.g_en, x.masked,
           CASE WHEN x.masked THEN NULL ELSE po.author_id END,
           true, po.created_at
      FROM public.club_posts po
      JOIN scope s ON s.gid IS NOT DISTINCT FROM po.group_id
      CROSS JOIN LATERAL (
        SELECT (COALESCE(s.group_mode, s.club_mode) = 'chatham') AS masked
      ) x
     WHERE po.club_id = p_club_id
       AND po.status = 'published'
       AND (x.masked OR po.author_id IS DISTINCT FROM auth.uid())
       AND po.created_at <= now() - interval '4 hours'
       AND po.created_at >  now() - interval '30 days'
       AND NOT EXISTS (
         SELECT 1
           FROM public.club_post_comments pc
          WHERE pc.post_id = po.id
            AND pc.status = 'visible'
            AND (x.masked OR pc.under_chatham OR pc.author_id IS DISTINCT FROM po.author_id)
       )
  ),
  queue AS (
    SELECT i.*,
           COALESCE(
             i.own_voice
             AND m.status = 'active'
             AND m.joined_at > now() - interval '30 days'
             AND NOT (m.invite_source = 'auto' AND m.invited_by IS NULL)
             AND public.club_effective_member_role(m.role, m.role_expires_at) IN ('member', 'observer')
             AND NOT public.is_club_admin(i.signed_by),
             false
           ) AS newcomer
      FROM items i
      LEFT JOIN public.club_members m
        ON m.club_id = p_club_id
       AND m.user_id = i.signed_by
     WHERE i.masked
        OR (i.signed_by IS NOT NULL AND COALESCE(m.status, 'active') NOT IN ('banned', 'left'))
  ),
  page AS (
    SELECT q.*, count(*) OVER () AS total
      FROM queue q
     ORDER BY q.newcomer DESC, q.created_at ASC, q.id ASC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 5), 1), 20)
  )
  SELECT k.item_type,
         k.id,
         k.slug,
         k.title,
         -- Jeden wiersz podgladu; 2000 znakow zapasu, zeby nie mielic calej tresci.
         NULLIF(btrim(left(btrim(regexp_replace(left(k.body, 2000), '\s+', ' ', 'g')), 160)), ''),
         k.g_pl,
         k.g_en,
         k.masked,
         -- NULL wylacznie w wierszu zamaskowanym. Podpisany bez nazwy albo bez
         -- profilu to 'User', tak samo jak w club_threads_list i club_posts_list.
         CASE WHEN k.masked THEN NULL
              ELSE COALESCE(NULLIF(btrim(p.display_name), ''),
                            NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'User')
         END,
         CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END,
         k.newcomer,
         k.created_at,
         k.total
    FROM page k
    LEFT JOIN public.profiles p ON p.id = k.signed_by
   ORDER BY k.newcomer DESC, k.created_at ASC, k.id ASC
$$;

REVOKE ALL ON FUNCTION public.club_unanswered_list(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_unanswered_list(uuid, integer) TO authenticated;
