-- migrations-mirror: supabase/migrations/20261224100600_email_suppression_admin_or_editor.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Listę wykluczeń e-mail zmienia administrator albo redaktor (przegląd ról 2026-12-24).
--
-- Defekt. email_suppression_add i email_suppression_release sprawdzały is_staff(), czyli
-- przepuszczały też autora. Autor wołając RPC zdejmował blokadę i z p_resubscribe = true
-- przywracał wysyłkę osobie, która się wypisała. Ekran dostarczalności i jego funkcje
-- serwerowe od początku wymagają administratora albo redaktora (requireAdminEditor), więc
-- baza była luźniejsza od aplikacji.
--
-- Naprawa. is_admin_or_editor() w obu funkcjach. Najemca dalej wyłącznie z sesji.
-- Ciała z 20260725123624 (search_path wg 20260830120000), zmieniona tylko bramka roli;
-- prawa wykonania powtórzone bez zmian.

CREATE OR REPLACE FUNCTION public.email_suppression_add(
  p_email text, p_reason text DEFAULT 'manual', p_note text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_tenant uuid; v_email text := lower(btrim(COALESCE(p_email, ''))); v_id uuid;
BEGIN
  IF NOT public.is_admin_or_editor() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  v_tenant := public.current_tenant_id();
  IF v_tenant IS NULL THEN RAISE EXCEPTION 'no_tenant' USING ERRCODE = 'P0002'; END IF;
  IF v_email = '' OR position('@' in v_email) = 0 THEN
    RAISE EXCEPTION 'invalid_email' USING ERRCODE = '22023';
  END IF;
  IF p_reason NOT IN ('manual','blocked','complaint','hard_bounce','invalid','unsubscribe') THEN
    RAISE EXCEPTION 'invalid_reason' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.email_suppressions AS es (
    tenant_id, email, reason, scope, source, provider, note, created_by,
    first_seen_at, last_seen_at
  ) VALUES (
    v_tenant, v_email, p_reason, 'permanent', 'manual', 'manual',
    left(COALESCE(p_note, ''), 500), auth.uid(), now(), now()
  )
  ON CONFLICT (tenant_id, email_norm) DO UPDATE
     SET reason = CASE
           WHEN public.email_suppression_severity(EXCLUDED.reason)
                >= public.email_suppression_severity(es.reason)
           THEN EXCLUDED.reason ELSE es.reason END,
         scope = 'permanent', expires_at = NULL, released_at = NULL, released_by = NULL,
         note = COALESCE(NULLIF(EXCLUDED.note, ''), es.note), last_seen_at = now()
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$fn$;

REVOKE ALL ON FUNCTION public.email_suppression_add(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_suppression_add(text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.email_suppression_release(
  p_id uuid, p_resubscribe boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE v_tenant uuid; v_row public.email_suppressions%ROWTYPE;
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
    UPDATE public.newsletter_subscribers ns
       SET status = 'subscribed', unsubscribed_at = NULL
     WHERE ns.tenant_id = v_tenant
       AND lower(ns.email) = v_row.email_norm
       AND ns.status = 'unsubscribed';
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', p_id, 'resubscribed', p_resubscribe);
END;
$fn$;

REVOKE ALL ON FUNCTION public.email_suppression_release(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_suppression_release(uuid, boolean) TO authenticated, service_role;
