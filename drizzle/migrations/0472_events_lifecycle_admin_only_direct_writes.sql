-- migrations-mirror: supabase/migrations/20261225100700_events_lifecycle_admin_only_direct_writes.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Wydarzenia: bezpośredni zapis nie zmienia statusu ani limitu miejsc i nie usuwa wydarzenia
-- bez roli administratora (przegląd ról 2026-12-24).
--
-- Defekt. Cały panel wydarzeń stoi za assert_event_admin_tenant() (admin albo super_admin),
-- ale polityka "events staff write" (20260713093000) jest FOR ALL także dla redaktora.
-- Redaktor zwykłym PATCH ustawiał status = 'cancelled' (co zamyka opłacone zgłoszenia
-- i uruchamia zwroty pieniędzy), publikował szkic z pominięciem kontroli gotowości, zmieniał
-- limit miejsc (co awansuje listę rezerwową) i kasował wydarzenie.
--
-- Naprawa. Wyzwalacz, a nie zawężenie polityki: PATCH i DELETE odcięte polityką kończą się
-- po cichu zerem zmienionych wierszy, a ekran pokazałby sukces. Wyzwalacz odmawia błędem.
--   * Pilnuje tylko ZAPISU BEZPOŚREDNIEGO: funkcja jest SECURITY INVOKER, więc current_user
--     to authenticated wyłącznie poza funkcjami SECURITY DEFINER. RPC mają własną bramkę
--     roli, a cron i service_role działają jak dotąd (wzorzec tg_crm_leads_user_id_guard).
--   * published_at i cancelled_at są znacznikami statusu, dlatego idą razem z nim.
--   * Redaktor dalej zmienia pozostałe pola i wstawia szkic.
-- Nazwa z prefiksem events_00_a, żeby odmowa padła przed events_00_delete_keeps_payments:
-- redaktor ma usłyszeć o roli, a nie o płatnościach.
--
-- Bezpieczne do ponownego wykonania.

CREATE OR REPLACE FUNCTION public._tg_events_admin_only_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NOT (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_super_admin()) THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'forbidden: deleting an event requires an admin role'
        USING ERRCODE = '42501';
    ELSIF TG_OP = 'INSERT' THEN
      IF NEW.status IS DISTINCT FROM 'draft' THEN
        RAISE EXCEPTION 'forbidden: changing event status requires an admin role'
          USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.published_at IS DISTINCT FROM OLD.published_at
       OR NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at THEN
      RAISE EXCEPTION 'forbidden: changing event status requires an admin role'
        USING ERRCODE = '42501';
    ELSIF NEW.capacity IS DISTINCT FROM OLD.capacity THEN
      RAISE EXCEPTION 'forbidden: changing event capacity requires an admin role'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public._tg_events_admin_only_lifecycle() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public._tg_events_admin_only_lifecycle() IS
  'Bezpośredni zapis do events (rola authenticated) nie zmienia statusu, limitu miejsc ani nie usuwa '
  'wydarzenia bez roli admin/super_admin. SECURITY INVOKER celowo: funkcje SECURITY DEFINER mają własną bramkę.';

DROP TRIGGER IF EXISTS events_00_admin_only_lifecycle ON public.events;
CREATE TRIGGER events_00_admin_only_lifecycle
  BEFORE INSERT OR UPDATE OR DELETE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public._tg_events_admin_only_lifecycle();
