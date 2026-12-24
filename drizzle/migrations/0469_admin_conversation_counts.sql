-- migrations-mirror: supabase/migrations/20261224102500_admin_conversation_counts.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- supabase/migrations/20261224102500_admin_conversation_counts.sql
--
-- LICZNIKI ROZMOW DLA MODERACJI CZATU.
--
-- Polityka `conversation_participants` pokazuje uczestnikow tylko uczestnikom, wiec panel czatu
-- mial „Uczestn.: 0" przy kazdej rozmowie, w ktorej moderator nie bierze udzialu. Wiadomosci
-- liczyl klient z pobranych wierszy, a PostgREST oddaje ich najwyzej tysiac na odpowiedz -
-- przy stu rozmowach licznik po prostu sie urywal.
--
-- Liczby liczy baza, dla wskazanych rozmow WLASNEGO najemcy, za ta sama bramka co odczyt
-- rozmow przez zespol (`conversations_staff_read`: administrator, super administrator, redaktor).
-- Uczestnicy zostaja prywatni: funkcja oddaje liczbe, nie osoby.

CREATE OR REPLACE FUNCTION public.admin_conversation_counts(p_conversation_ids uuid[])
 RETURNS TABLE(conversation_id uuid, participants_count integer, messages_count integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid := public.current_tenant_id();
BEGIN
  IF v_uid IS NULL OR v_tenant IS NULL OR NOT (
       public.has_role(v_uid, 'admin'::public.app_role)
    OR public.has_role(v_uid, 'super_admin'::public.app_role)
    OR public.has_role(v_uid, 'editor'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'forbidden: staff role required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT c.id,
         (SELECT count(*)::integer FROM public.conversation_participants p
           WHERE p.conversation_id = c.id AND p.tenant_id = v_tenant),
         (SELECT count(*)::integer FROM public.messages m
           WHERE m.conversation_id = c.id AND m.tenant_id = v_tenant AND m.deleted_at IS NULL)
    FROM public.conversations c
   WHERE c.id = ANY (p_conversation_ids) AND c.tenant_id = v_tenant;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_conversation_counts(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_conversation_counts(uuid[]) TO authenticated, service_role;
COMMENT ON FUNCTION public.admin_conversation_counts(uuid[]) IS
  'Liczba uczestnikow i nieusunietych wiadomosci wskazanych rozmow wlasnego najemcy - dla zespolu moderacji.';
