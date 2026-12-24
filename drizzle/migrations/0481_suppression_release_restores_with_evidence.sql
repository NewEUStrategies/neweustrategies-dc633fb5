-- migrations-mirror: supabase/migrations/20261224104400_suppression_release_restores_with_evidence.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ZDJĘCIE BLOKADY Z „PRZYWRÓĆ NA LISTĘ" ZOSTAWIA WPIS W REJESTRZE ZGÓD
--
-- DEFEKT (audyt 24.12.2026). `email_suppression_release(..., p_resubscribe => true)`
-- zapisywał wypisaną osobę z powrotem gołym UPDATE statusu: na liście
-- „zapisany", w `crm_consent_log` ostatni wpis „nie". Ta sama decyzja podjęta
-- na liście subskrybentów ma wpis od 20261224104200.
--
-- ZMIANA. Przywrócenie idzie przez `newsletter_subscriber_staff_restore` - jedno
-- miejsce, które zmienia status i dopisuje dowód. `resubscribed` mówi teraz, czy
-- ktoś faktycznie wrócił na listę, a nie czy pole było zaznaczone. Bramka roli,
-- najemca z sesji i zdjęcie blokady - bez zmian.

CREATE OR REPLACE FUNCTION public.email_suppression_release(
  p_id uuid, p_resubscribe boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_tenant uuid;
  v_row public.email_suppressions%ROWTYPE;
  v_subscriber uuid;
  v_restored boolean := false;
BEGIN
  IF NOT public.is_admin_or_editor() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  v_tenant := public.current_tenant_id();
  SELECT * INTO v_row FROM public.email_suppressions WHERE id = p_id;
  IF NOT FOUND OR v_row.tenant_id IS DISTINCT FROM v_tenant THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.email_suppressions
     SET released_at = now(), released_by = auth.uid(), expires_at = now()
   WHERE id = p_id;
  IF p_resubscribe THEN
    FOR v_subscriber IN
      SELECT ns.id FROM public.newsletter_subscribers ns
       WHERE ns.tenant_id = v_tenant
         AND lower(ns.email) = v_row.email_norm
         AND ns.status = 'unsubscribed'
    LOOP
      PERFORM public.newsletter_subscriber_staff_restore(v_subscriber);
      v_restored := true;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', p_id, 'resubscribed', v_restored);
END;
$fn$;

REVOKE ALL ON FUNCTION public.email_suppression_release(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_suppression_release(uuid, boolean) TO authenticated, service_role;
