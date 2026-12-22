-- migrations-mirror: supabase/migrations/20261221150000_club_unanswered_list.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- WIDOK PROWADZACEGO: WPISY BEZ ODPOWIEDZI (club_unanswered_list)
--
-- PO CO. Odpowiedz na pierwszy wpis zwieksza szanse, ze osoba napisze drugi.
-- Prowadzacy klubu nie mial miejsca, w ktorym widac, komu nikt nie odpowiedzial:
-- sortowanie "Bez odpowiedzi" w hubie zna tylko watki z reply_count = 0, nie zna
-- wpisow sciany i nie wyroznia nowych osob.
--
-- DOSTEP. SECURITY DEFINER, wolajacy WYLACZNIE z auth.uid(). O dostepie rozstrzyga
-- club_capabilities (najemca domowy, rola, dzial). Gosc nie ma EXECUTE, a zwykly
-- czlonek, osoba zablokowana w klubie i osoba z innego najemcy dostaja PUSTY
-- zbior, nie blad - tak jak w club_posts_list. Stan i okno dzialu sprawdzamy
-- jawnie, bo administrator ma can_reply = true takze w dziale zamrozonym,
-- a lista ma prowadzic tam, gdzie wolno odpowiedziec.
--
-- ANONIMOWOSC (regula nadrzedna). Wiersz jest zamaskowany, gdy watek jest
-- anonimowy albo obowiazuje tryb chatham: watek, potem dzial, potem klub (jak
-- w 20261221120000); wpis sciany nie ma wlasnego trybu, wiec dzial, potem klub.
-- Obecnosc, kolejnosc i zawartosc takiego wiersza NIE ZALEZA od autora:
--   * autor zamaskowanego wpisu nie wychodzi poza CTE `items` (signed_by = NULL),
--     wiec nazwisko, awatar i oznaczenie nowej osoby nie maja skad powstac;
--   * wpis nie jest filtrowany po autorze (blokada, odejscie, usuniete konto,
--     bycie wolajacym) - w malym klubie sam brak na liscie wskazalby osobe,
--     a rozne listy dwojga prowadzacych wskazalyby jedno z nich;
--   * KAZDA widoczna odpowiedz jest odpowiedzia, takze autora. Regula "odpowiedzial
--     tylko autor" zamienialaby liste w sprawdzian autorstwa: administrator
--     odpowiada w imieniu osoby X (admin_club_reply_create) i patrzy, czy wpis
--     zniknal. Usuniecie konta dawaloby ten sam sygnal.
-- Przy wpisie PODPISANYM dopisek autora nie jest odpowiedzia, chyba ze jest
-- anonimowy: wtedy liczy sie jak cudzy, bo inaczej lista dowodzilaby, ze
-- anonimowa odpowiedz napisal autor watku.
--
-- NOWA OSOBA = aktywny czlonek od mniej niz 30 dni, bez roli prowadzacego i bez
-- uprawnien administratora. Nie "pierwszy wpis": liczenie pierwszych wpisow
-- zdradzaloby istnienie wpisow anonimowych. Z tego samego powodu odpadaja osoby
-- dopisane przez club_autojoin_author (invite_source 'auto' bez invited_by): ich
-- joined_at to chwila PIERWSZEGO wpisu, takze anonimowego, wiec znacznik gaslby
-- dokladnie wtedy, gdy watek anonimowy konczy 30 dni i schodzi z listy. Ta droga
-- trafia do skladu tylko redakcja, bo czlonek musi byc w klubie, zanim napisze.
-- Zgloszenie przyjete przez administratora tez ma 'auto', ale z invited_by.
--
-- OKNO 4 h - 30 dni: swiezy wpis dostaje czas na naturalna odpowiedz, a martwe
-- pozycje nie blokuja listy ulozonej od najdluzej czekajacych.
--
-- INDEKSY: bez nowych. Wystarczaja club_threads_list_new_idx,
-- club_replies_thread_idx, club_posts_club_recent_idx
-- i club_post_comments_post_recent_idx.
--
-- Bez zmian schematu tabel. Idempotentna (CREATE OR REPLACE + REVOKE/GRANT).
-- ============================================================================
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
            AND (x.masked OR pc.author_id IS DISTINCT FROM po.author_id)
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

COMMENT ON FUNCTION public.club_unanswered_list(uuid, integer) IS
  'Lista prowadzacego klubu: watki i wpisy sciany starsze niz 4 h i mlodsze niz 30 dni, na ktore nikt nie odpowiedzial (przy wpisie podpisanym dopisek autora sie nie liczy). Najpierw nowe osoby, potem najdluzej czekajace. Osoba bez can_moderate dostaje pusty zbior. Obecnosc, kolejnosc i zawartosc wiersza zamaskowanego (watek anonimowy albo tryb chatham) nie zaleza od autora.';

-- Uprawnienia: wylacznie zalogowani. REVOKE od anon jest jawny, bo domyslne
-- uprawnienia schematu nadaja EXECUTE kazdej roli klienckiej.
REVOKE ALL ON FUNCTION public.club_unanswered_list(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_unanswered_list(uuid, integer) TO authenticated;
