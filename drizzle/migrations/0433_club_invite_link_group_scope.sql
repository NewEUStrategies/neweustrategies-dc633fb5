-- migrations-mirror: supabase/migrations/20261130230400_club_invite_link_group_scope.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Grupa w linku zaproszenia należy do TEGO klubu i najemcy (skan bezpieczeństwa 2026-11-30).
--
-- Defekt. admin_club_invite_link_create przyjmował dowolny p_group_id. Wejście
-- przez link liczy próg jako COALESCE(g.min_tier_rank, c.min_tier_rank)
-- z club_groups złączonej tylko po g.id (club_redeem_invite_link), więc link
-- klubu A z grupą klubu B (albo innego najemcy) o niższym progu pozwalał wejść
-- do klubu A z pominięciem jego bramki planu. Istniejący grupowy identyfikator
-- z innego najemcy przechodził, nieistniejący dawał błąd klucza obcego - czyli
-- odmowa zdradzała, czy cudza grupa istnieje.
--
-- Naprawa w trzech warstwach:
--   1. funkcja odmawia grupy spoza klubu i najemcy tym samym komunikatem co dla
--      nieznanego klubu ('clubs: not found', 42501), zanim powstanie token;
--   2. linki już zapisane z cudzą grupą są unieważniane (revoked_at) i tracą
--      grupę - do tej pory działały z cudzym progiem, a administrator może
--      wystawić nowy link; interfejs nigdy nie wysyłał grupy, więc na produkcji
--      spodziewane jest zero takich wierszy (zapytanie kontrolne w opisie PR);
--   3. złożony klucz obcy (group_id, club_id) -> club_groups(id, club_id)
--      wymusza regułę dla KAŻDEGO zapisu (service_role, przyszłe RPC), więc
--      złączenie po samym g.id w club_redeem_invite_link staje się bezpieczne
--      bez przepisywania tej funkcji. Najemca wynika z klubu (wyzwalacz
--      club_child_pin_tenant przypina tenant_id grupy i linku do klubu).
--
-- Ciało funkcji = ostatnia definicja z 20260808092000_discussion_clubs_a2_invitations.sql
-- (search_path z 20260812164000) plus kontrola grupy. Sygnatura, wartości
-- domyślne, typ zwracany i granty bez zmian.
--
-- Bezpieczne do ponownego wykonania: CREATE OR REPLACE, UPDATE tylko wierszy
-- naruszających regułę, ograniczenia zakładane warunkowo (pg_constraint).

-- ---------------------------------------------------------------------------
-- 1. Funkcja
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_club_invite_link_create(
  p_club_id uuid,
  p_label text DEFAULT NULL::text,
  p_role text DEFAULT 'member'::text,
  p_max_uses integer DEFAULT NULL::integer,
  p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_requires_approval boolean DEFAULT false,
  p_group_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(id uuid, token text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  v_tenant uuid := public.current_tenant_id();
  v_token  text;
  v_id     uuid;
BEGIN
  IF NOT public.is_club_admin(auth.uid()) THEN
    RAISE EXCEPTION 'clubs: forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_role NOT IN ('moderator', 'member', 'observer') THEN
    RAISE EXCEPTION 'clubs: invalid club role %', p_role USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clubs c
                  WHERE c.id = p_club_id AND c.tenant_id = v_tenant) THEN
    RAISE EXCEPTION 'clubs: not found' USING ERRCODE = '42501';
  END IF;
  -- Grupa z innego klubu albo najemcy pozwalałaby wejść z pominięciem bramki
  -- planu klubu docelowego. Ten sam komunikat co dla nieznanego klubu, żeby
  -- odmowa nie zdradzała, czy cudza grupa istnieje.
  IF p_group_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.club_groups g
        WHERE g.id = p_group_id
          AND g.club_id = p_club_id
          AND g.tenant_id = v_tenant) THEN
    RAISE EXCEPTION 'clubs: not found' USING ERRCODE = '42501';
  END IF;
  v_token := translate(encode(gen_random_bytes(32), 'base64'), '+/=', '-_');
  INSERT INTO public.club_invite_links (
    tenant_id, club_id, group_id, token, label, club_role,
    max_uses, requires_approval, expires_at, created_by
  ) VALUES (
    v_tenant, p_club_id, p_group_id, v_token, NULLIF(btrim(p_label), ''), p_role,
    p_max_uses, COALESCE(p_requires_approval, false), p_expires_at, auth.uid()
  )
  RETURNING club_invite_links.id INTO v_id;
  id := v_id;
  token := v_token;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_club_invite_link_create(uuid, text, text, integer, timestamp with time zone, boolean, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_club_invite_link_create(uuid, text, text, integer, timestamp with time zone, boolean, uuid)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.admin_club_invite_link_create(uuid, text, text, integer, timestamp with time zone, boolean, uuid) IS
  'Tworzy link zapraszajacy z tokenem 32 B z gen_random_bytes. Token zwracany jest RAZ, przy tworzeniu. '
  'p_group_id musi byc grupa TEGO klubu i najemcy (inaczej clubs: not found, 42501).';

-- ---------------------------------------------------------------------------
-- 2. Naprawa zapisanych linków z cudzą grupą
-- ---------------------------------------------------------------------------
UPDATE public.club_invite_links l
   SET group_id   = NULL,
       revoked_at = COALESCE(l.revoked_at, now())
 WHERE l.group_id IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM public.club_groups g
      WHERE g.id = l.group_id
        AND g.club_id = l.club_id
        AND g.tenant_id = l.tenant_id);

-- ---------------------------------------------------------------------------
-- 3. Reguła w schemacie: grupa linku należy do klubu linku
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.club_groups'::regclass
       AND conname = 'club_groups_id_club_id_key') THEN
    ALTER TABLE public.club_groups
      ADD CONSTRAINT club_groups_id_club_id_key UNIQUE (id, club_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.club_invite_links'::regclass
       AND conname = 'club_invite_links_group_same_club_fkey') THEN
    ALTER TABLE public.club_invite_links
      ADD CONSTRAINT club_invite_links_group_same_club_fkey
      FOREIGN KEY (group_id, club_id)
      REFERENCES public.club_groups (id, club_id)
      ON DELETE SET NULL (group_id);
  END IF;
END $$;
