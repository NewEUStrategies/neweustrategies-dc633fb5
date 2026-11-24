-- Powierzchnia styku zapisu akceptacji regulaminu, której nie ma w
-- scripts/pg-harness. Dokłada się do pg-harness/harness.sql, nie zastępuje go.
--
-- Wszystko poniżej jest przepisane z ORYGINALNYCH migracji albo z typów
-- `src/integrations/supabase/types.ts` (stan widziany przez kod), żeby test
-- nie przechodził na fikcji - zasada z README pg-harnessu.

-- auth.users: kolumny, których atrapa pg-harnessu nie ma, a migracja czyta
-- (data utworzenia konta, metadane rejestracji, dostawca logowania). Typy jak
-- w schemacie `auth` Supabase.
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS raw_user_meta_data jsonb;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS raw_app_meta_data jsonb;

-- `public_tenant_id()` sterowany sesją (wzorzec careers-harnessu,
-- semantyka 20260805114407): gość czyta najemcę hosta, zalogowany - domowego.
CREATE OR REPLACE FUNCTION public.public_tenant_id() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_asserted uuid := NULLIF(current_setting('request.tenant.id', true), '')::uuid;
  v_home uuid;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_home := public.current_tenant_id();
    IF v_home IS NOT NULL AND v_asserted IS DISTINCT FROM v_home THEN
      RETURN v_home;
    END IF;
  END IF;
  RETURN COALESCE(
    v_asserted,
    (SELECT id FROM public.tenants ORDER BY created_at ASC LIMIT 1)
  );
END $$;

-- Pseudonim dowodów (20260803090002, przepisany 1:1).
CREATE OR REPLACE FUNCTION public.accounting_subject_ref(p_user_id uuid)
RETURNS text
LANGUAGE sql IMMUTABLE STRICT
AS $$
  SELECT encode(sha256(convert_to('nes:accounting-subject:v1:' || p_user_id::text, 'utf8')), 'hex');
$$;

-- legal_document_versions: stan końcowy z 20260730205424 (tabela, indeksy,
-- polityki, publikacja), 20260811113510 (WITH CHECK polityki UPDATE)
-- i 20260915090000 (katalog kluczy). Migracje założycielskie są zlepkami
-- (builder_revisions, szablony, newsletter), więc tutaj stoi tylko ta część.
CREATE TABLE IF NOT EXISTS public.legal_document_versions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id uuid NOT NULL DEFAULT public.current_tenant_id(),
  doc_key text NOT NULL,
  label text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  content jsonb NOT NULL,
  note text,
  effective_from timestamptz,
  published_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.legal_document_versions
  DROP CONSTRAINT IF EXISTS legal_document_versions_doc_key_allowed;
ALTER TABLE public.legal_document_versions
  ADD CONSTRAINT legal_document_versions_doc_key_allowed
  CHECK (doc_key IN ('terms', 'privacy', 'refunds', 'subscriptions', 'rodo',
    'privacy_governance', 'data_processing', 'communications', 'clubs',
    'moderation', 'events', 'ai_transparency', 'statute'));

CREATE INDEX IF NOT EXISTS idx_ldv_tenant_doc_created
  ON public.legal_document_versions (tenant_id, doc_key, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ldv_one_published
  ON public.legal_document_versions (tenant_id, doc_key)
  WHERE status = 'published';

GRANT SELECT ON public.legal_document_versions TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.legal_document_versions TO authenticated;
GRANT ALL ON public.legal_document_versions TO service_role;
ALTER TABLE public.legal_document_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ldv_public_read_published" ON public.legal_document_versions;
CREATE POLICY "ldv_public_read_published"
  ON public.legal_document_versions FOR SELECT TO anon, authenticated
  USING (status = 'published' AND tenant_id = public.public_tenant_id());

DROP POLICY IF EXISTS "ldv_staff_read" ON public.legal_document_versions;
CREATE POLICY "ldv_staff_read"
  ON public.legal_document_versions FOR SELECT TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role)
         OR public.has_role(auth.uid(), 'editor'::app_role))
  );

DROP POLICY IF EXISTS "ldv_staff_insert" ON public.legal_document_versions;
CREATE POLICY "ldv_staff_insert"
  ON public.legal_document_versions FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role)
         OR public.has_role(auth.uid(), 'editor'::app_role))
  );

DROP POLICY IF EXISTS "ldv_staff_update" ON public.legal_document_versions;
CREATE POLICY "ldv_staff_update"
  ON public.legal_document_versions FOR UPDATE TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role)
         OR public.has_role(auth.uid(), 'editor'::app_role))
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role)
         OR public.has_role(auth.uid(), 'editor'::app_role))
  );

DROP POLICY IF EXISTS "ldv_staff_delete" ON public.legal_document_versions;
CREATE POLICY "ldv_staff_delete"
  ON public.legal_document_versions FOR DELETE TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role))
  );

DROP TRIGGER IF EXISTS trg_ldv_touch ON public.legal_document_versions;
CREATE TRIGGER trg_ldv_touch
  BEFORE UPDATE ON public.legal_document_versions
  FOR EACH ROW EXECUTE FUNCTION public._tg_touch_updated_at();

-- Publikacja w brzmieniu sprzed tej migracji (20260730205424) - migracja
-- zastępuje ją przez CREATE OR REPLACE, więc stan wyjściowy musi istnieć.
CREATE OR REPLACE FUNCTION public.publish_legal_version(_id uuid)
RETURNS public.legal_document_versions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.legal_document_versions;
  v_tenant uuid := public.current_tenant_id();
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role)
          OR public.has_role(auth.uid(), 'super_admin'::app_role)
          OR public.has_role(auth.uid(), 'editor'::app_role)) THEN
    RAISE EXCEPTION 'insufficient_privilege';
  END IF;
  SELECT * INTO v_row FROM public.legal_document_versions
   WHERE id = _id AND tenant_id = v_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'legal_version_not_found'; END IF;
  UPDATE public.legal_document_versions SET status = 'archived'
   WHERE tenant_id = v_tenant AND doc_key = v_row.doc_key AND status = 'published' AND id <> _id;
  UPDATE public.legal_document_versions
     SET status = 'published', published_at = now(), effective_from = COALESCE(effective_from, now())
   WHERE id = _id RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_legal_version(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.publish_legal_version(uuid) TO authenticated;

-- Rejestracja: produkcyjny `handle_new_user` (20260805083149) zakłada profil
-- i rolę w najemcy domyślnym. Tu atrapa robi TO SAMO w zakresie, którego
-- dotyka migracja (profil z najemcą, rola `user`) - pod tą samą nazwą
-- wyzwalacza, bo kolejność alfabetyczna wyzwalaczy jest częścią kontraktu.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tenant uuid := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'harness_tenant', '')::uuid,
    '11111111-1111-1111-1111-111111111111'::uuid);
BEGIN
  INSERT INTO public.profiles (id, tenant_id, display_name, email)
  VALUES (NEW.id, v_tenant, split_part(NEW.email, '@', 1), NEW.email);
  INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES (NEW.id, 'user', v_tenant);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Wybór kont do usunięcia sprawdza wyłącznie ISTNIENIE wiersza z `user_id`
-- (types.ts: payment_orders.user_id, user_purchases.user_id,
-- subscriptions.user_id). Te trzy tabele niosą więc tylko tę kolumnę - i test
-- twierdzi o nich wyłącznie tyle: „wiersz z tym user_id istnieje”.
CREATE TABLE IF NOT EXISTS public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS public.user_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid
);
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL
);
