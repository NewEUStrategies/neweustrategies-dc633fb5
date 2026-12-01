-- migrations-mirror: supabase/migrations/20261130230000_content_password_only_access.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Treść chroniona HASŁEM otwiera wyłącznie hasło (skan bezpieczeństwa 2026-11-30).
--
-- Defekt. has_content_access(_entity_type, _entity_id) wracała wcześnie tylko dla
-- trybów 'public' i 'members'. Każdy inny tryb - także 'password' - spadał do
-- gałęzi trybu 'paid': aktywny zakup, aktywna subskrypcja planu z plan_ids,
-- ranga warstwy (min_tier_rank) albo cecha premium_content. Reguła przełączona
-- z 'paid' na 'password' zachowuje stare plan_ids i min_tier_rank (panel ich nie
-- czyści), więc członek z planem, zakupem albo rangą dostawał treść na hasło
-- BEZ hasła przez:
--   * get_entity_content  - SSR, klient (nawigacja SPA), następny wpis, MCP get_post;
--   * /api/public/post-tts - synteza całego tekstu do audio.
--
-- Reguła po zmianie. Hasło jest osobnym kluczem, a nie wariantem paywalla: plan,
-- zakup, warstwa ani premium_content go nie zastępują. Tę treść wydaje WYŁĄCZNIE
-- _verify_content_password (przez verify_content_password_for_tenant, tylko
-- service_role) po porównaniu bcrypt, z limitami prób. Ścieżki, które już dziś
-- odcinały 'password' osobno, zostają bez zmian: _metered_view_consume (limit
-- darmowych artykułów) i redeem_gift_link (linki podarunkowe).
--
-- Ciało funkcji = ostatnia definicja z 20261013090200_tier_entitlement_seat_status_tenant.sql
-- plus jedna gałąź 'password'. Utwardzenie przy okazji: search_path z pg_temp
-- na końcu i typy kwalifikowane schematem (funkcja jest SECURITY DEFINER),
-- jawny REVOKE od PUBLIC przed GRANT (granty bez założeń o stanie, runbook §3).
--
-- Bezpieczne do ponownego wykonania: CREATE OR REPLACE z tą samą sygnaturą,
-- REVOKE/GRANT idempotentne.

CREATE OR REPLACE FUNCTION public.has_content_access(
  _entity_type public.access_entity_type,
  _entity_id uuid
) RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mode public.access_mode;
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

  -- Hasło jest osobnym kluczem: plan, zakup ani warstwa go nie zastępują, a
  -- ewentualne plan_ids/min_tier_rank po poprzednim trybie są tu bez znaczenia.
  -- Treść wydaje wtedy wyłącznie _verify_content_password po sprawdzeniu hasła.
  IF v_mode = 'password' THEN
    RETURN false;
  END IF;

  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  v_min_rank := COALESCE(v_min_rank, 0);

  -- Tryb 'members': konto zalogowane w najemcy treści; przy ustawionym progu
  -- dodatkowo ranga W TYM SAMYM najemcy (nie w najemcy hosta wołającego).
  IF v_mode = 'members' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.profiles p
       WHERE p.id = v_uid AND p.tenant_id = v_tenant
    ) AND (v_min_rank = 0 OR public.user_tier_rank(v_uid, v_tenant) >= v_min_rank);
  END IF;

  -- Tryb 'paid'. Zakup jednorazowy zawsze otwiera daną treść.
  IF EXISTS (
    SELECT 1 FROM public.user_purchases
     WHERE user_id = v_uid
       AND entity_type = _entity_type
       AND entity_id = _entity_id
       AND status = 'active'
  ) THEN
    RETURN true;
  END IF;

  -- Konkretny plan wskazany na treści (targetowanie planem) - niezależnie od rangi.
  IF array_length(v_plans, 1) IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_subscriptions
     WHERE user_id = v_uid
       AND plan_id = ANY (v_plans)
       AND status = 'active'
       AND (current_period_end IS NULL OR current_period_end > now())
  ) THEN
    RETURN true;
  END IF;

  -- Drabinka warstw: ranga z subskrypcji + nadania + miejsca (active/grace)
  -- liczona w najemcy TREŚCI - subskrypcja najemcy A nie podnosi rangi w B.
  IF v_min_rank > 0 THEN
    RETURN public.user_tier_rank(v_uid, v_tenant) >= v_min_rank;
  END IF;

  -- Legacy (min_tier_rank = 0): binarny site-licence przez premium_content,
  -- zawężony do najemcy treści i do miejsc active/grace.
  IF public.user_has_tier_feature(v_uid, 'premium_content', v_tenant) THEN
    RETURN true;
  END IF;

  RETURN false;
END $$;

REVOKE ALL ON FUNCTION public.has_content_access(public.access_entity_type, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_content_access(public.access_entity_type, uuid)
  TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.has_content_access(public.access_entity_type, uuid) IS
  'Czy wołający może czytać treść wpisu/strony. public -> zawsze; members -> konto w najemcy treści (+ ranga); '
  'paid -> zakup, plan z plan_ids, ranga albo premium_content w najemcy treści; password -> NIGDY '
  '(plan, zakup ani warstwa nie zastępują hasła; treść wydaje wyłącznie verify_content_password_for_tenant).';
