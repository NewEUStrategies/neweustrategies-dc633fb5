-- Utwardzenie trzech ścieżek wskazanych przez skan bezpieczeństwa (2026-11-30).
-- Plik jest bezpieczny do ponownego wykonania: CREATE OR REPLACE, DROP POLICY
-- IF EXISTS przed CREATE POLICY, granty bez założeń o stanie.
--
-- 1. has_content_access: treść chroniona HASŁEM otwiera wyłącznie hasło
--    (verify_content_password). Dotąd aktywna subskrypcja, zakup albo cecha
--    premium_content zwracały true także w trybie 'password', więc
--    get_entity_content oddawał treść bez hasła.
-- 2. author_profiles: profil autora może założyć sobie tylko konto, które ma
--    już rolę redakcyjną nadaną przez administratora. Dotąd wystarczało być
--    zalogowanym, a sam wiersz profilu daje status eksperta (is_expert_user),
--    czyli omija bramkę czatu z ekspertami.
-- 3. admin_club_invite_link_create: grupa zaproszenia musi należeć do TEGO
--    klubu i TEGO najemcy. Dotąd przyjmowany był dowolny identyfikator grupy.

-- ---------------------------------------------------------------------------
-- 1. Treść na hasło
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_content_access(_entity_type public.access_entity_type, _entity_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_mode access_mode;
  v_plans uuid[];
  v_tenant uuid;
  v_min_rank integer;
  v_uid uuid := auth.uid();
BEGIN
  SELECT mode, plan_ids, tenant_id, min_tier_rank
    INTO v_mode, v_plans, v_tenant, v_min_rank
    FROM public.content_access
   WHERE entity_type = _entity_type AND entity_id = _entity_id;

  IF NOT FOUND OR v_mode = 'public' THEN
    RETURN true;
  END IF;

  -- Hasło jest osobnym kluczem: plan, zakup ani tier go nie zastępują. Treść
  -- wydaje wtedy wyłącznie verify_content_password po sprawdzeniu hasła.
  IF v_mode = 'password' THEN
    RETURN false;
  END IF;

  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  v_min_rank := COALESCE(v_min_rank, 0);

  IF v_mode = 'members' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.profiles p
       WHERE p.id = v_uid AND p.tenant_id = v_tenant
    ) AND (v_min_rank = 0 OR public.user_tier_rank(v_uid, v_tenant) >= v_min_rank);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_purchases
     WHERE user_id = v_uid
       AND entity_type = _entity_type
       AND entity_id = _entity_id
       AND status = 'active'
  ) THEN
    RETURN true;
  END IF;

  IF array_length(v_plans, 1) IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_subscriptions
     WHERE user_id = v_uid
       AND plan_id = ANY (v_plans)
       AND status = 'active'
       AND (current_period_end IS NULL OR current_period_end > now())
  ) THEN
    RETURN true;
  END IF;

  IF v_min_rank > 0 THEN
    RETURN public.user_tier_rank(v_uid, v_tenant) >= v_min_rank;
  END IF;

  IF public.user_has_tier_feature(v_uid, 'premium_content', v_tenant) THEN
    RETURN true;
  END IF;

  RETURN false;
END $function$;

GRANT EXECUTE ON FUNCTION public.has_content_access(public.access_entity_type, uuid) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Profil autora tylko dla kont z rolą nadaną przez administratora
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Owners can insert own author profile" ON public.author_profiles;
CREATE POLICY "Owners can insert own author profile"
  ON public.author_profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND tenant_id = (SELECT public.current_tenant_id())
    AND (
      (SELECT public.has_role(auth.uid(), 'author'::public.app_role))
      OR (SELECT public.has_role(auth.uid(), 'editor'::public.app_role))
      OR (SELECT public.has_role(auth.uid(), 'admin'::public.app_role))
      OR (SELECT public.has_role(auth.uid(), 'super_admin'::public.app_role))
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Grupa zaproszenia związana z klubem i najemcą
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_club_invite_link_create(p_club_id uuid, p_label text DEFAULT NULL::text, p_role text DEFAULT 'member'::text, p_max_uses integer DEFAULT NULL::integer, p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_requires_approval boolean DEFAULT false, p_group_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, token text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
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

REVOKE ALL ON FUNCTION public.admin_club_invite_link_create(uuid, text, text, integer, timestamp with time zone, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_club_invite_link_create(uuid, text, text, integer, timestamp with time zone, boolean, uuid) TO authenticated, service_role;
