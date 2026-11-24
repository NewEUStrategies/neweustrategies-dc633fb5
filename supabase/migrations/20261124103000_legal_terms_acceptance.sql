-- ============================================================================
-- ZAPIS AKCEPTACJI REGULAMINU (art. 384 i 384¹ KC) - warstwa bazy.
--
-- PO CO. Regulamin (sekcja „Zmiany regulaminu”) obiecuje zmiany wyłącznie
-- z ważnych przyczyn, z 14-dniowym wyprzedzeniem i powiadomieniem posiadaczy
-- kont. Do tej pory baza nie miała ani śladu tego, KTO przyjął KTÓRĄ wersję
-- i KIEDY, ani dowodu, że powiadomienie o zmianie wyszło. Opublikowaną treść
-- dawało się też edytować w miejscu, więc nawet zapis „przyjął wersję X” nie
-- wskazywałby tekstu, który człowiek naprawdę widział.
--
-- CO ROBI MIGRACJA:
--   1) `legal_document_versions`: istotność zmiany, podsumowanie zmian,
--      skrót SHA-256 treści liczony przy publikacji, znacznik kolejkowania
--      powiadomień, status `scheduled` (wersja ogłoszona, która wchodzi
--      w życie później) i NIEZMIENNOŚĆ wersji raz opublikowanej.
--   2) `publish_legal_version`: skrót treści; zmiana istotna wymaga
--      podsumowania PL/EN i terminu wejścia w życie co najmniej 14 dni od
--      publikacji; wersja z przyszłym terminem dostaje `scheduled` i nie
--      zdejmuje obowiązującej; zmiana istotna kolejkuje powiadomienia e-mail.
--   3) `legal_acceptances` (tylko dopisywanie), `legal_notices` (dziennik
--      powiadomień i kolejka e-maili), `legal_acceptance_rollout` (moment
--      wdrożenia - granica konto nowe / istniejące).
--   4) RPC dla klienta: `legal_current_version`, `legal_terms_status`,
--      `accept_legal_document`, `record_legal_notice_displayed`.
--   5) Zapis akceptacji przy rejestracji hasłem (wyzwalacz na auth.users).
--   6) Pseudonimizacja przy usunięciu konta (BEFORE DELETE na auth.users,
--      ten sam pseudonim co dowody księgowe - `accounting_subject_ref`)
--      i czyszczenie po 6 latach od końca roku usunięcia (art. 118 KC).
--   7) Funkcje service_role dla joba `legal-terms`: promocja wersji
--      zaplanowanych, dren e-maili, wybór kont Google bez akceptacji po
--      30 dniach od wyświetlenia okna akceptacji, czyszczenie retencji.
--
-- Bez adresu IP (decyzja właściciela 2026-11-24, art. 5 ust. 1 lit. c RODO):
-- zapis niesie konto, czas serwera, wersję, skrót treści, język, źródło
-- i nagłówek User-Agent (do 512 znaków).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Wersje dokumentów: nowe kolumny i status `scheduled`
-- ----------------------------------------------------------------------------
ALTER TABLE public.legal_document_versions
  ADD COLUMN IF NOT EXISTS material_change boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS change_summary jsonb,
  ADD COLUMN IF NOT EXISTS content_sha256 text,
  ADD COLUMN IF NOT EXISTS notices_queued_at timestamptz;

COMMENT ON COLUMN public.legal_document_versions.material_change IS
  'Zmiana istotna: wymaga podsumowania PL/EN, terminu wejścia w życie >= 14 dni od publikacji i powiadomienia posiadaczy kont (sekcja „Zmiany regulaminu”, art. 384¹ KC).';
COMMENT ON COLUMN public.legal_document_versions.change_summary IS
  'Podsumowanie zmian {"pl": "...", "en": "..."} - treść powiadomienia i okna ponownej akceptacji.';
COMMENT ON COLUMN public.legal_document_versions.content_sha256 IS
  'SHA-256 z content::text liczony przy pierwszej publikacji; akceptacja kopiuje go jako dowód, KTÓRY tekst przyjęto.';
COMMENT ON COLUMN public.legal_document_versions.notices_queued_at IS
  'Chwila zakolejkowania powiadomień e-mail o zmianie istotnej - chroni przed podwójną wysyłką.';

-- Status: dochodzi `scheduled`. CHECK powstał inline, więc nazwę szukamy
-- (wzorzec z 20260915090000), zamiast polegać na konwencji Postgresa.
DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'legal_document_versions'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.legal_document_versions DROP CONSTRAINT %I',
      v_constraint
    );
  END LOOP;
END
$$;

ALTER TABLE public.legal_document_versions
  ADD CONSTRAINT legal_document_versions_status_allowed
  CHECK (status IN ('draft', 'scheduled', 'published', 'archived'));

ALTER TABLE public.legal_document_versions
  DROP CONSTRAINT IF EXISTS legal_document_versions_change_summary_shape;
ALTER TABLE public.legal_document_versions
  ADD CONSTRAINT legal_document_versions_change_summary_shape
  CHECK (change_summary IS NULL OR jsonb_typeof(change_summary) = 'object');

-- Jedna wersja zaplanowana na dokument najemcy - obok jednej obowiązującej.
CREATE UNIQUE INDEX IF NOT EXISTS idx_ldv_one_scheduled
  ON public.legal_document_versions (tenant_id, doc_key)
  WHERE status = 'scheduled';

-- Wersja zaplanowana jest ogłoszona, więc też jest publiczna: czytelnik musi
-- móc przeczytać nowy regulamin w okresie wyprzedzenia. Publiczna strona
-- dokumentu nadal filtruje `status = 'published'`, więc nie podmieni tekstu
-- przed terminem.
DROP POLICY IF EXISTS "ldv_public_read_published" ON public.legal_document_versions;
CREATE POLICY "ldv_public_read_published"
  ON public.legal_document_versions FOR SELECT TO anon, authenticated
  USING (status IN ('published', 'scheduled') AND tenant_id = public.public_tenant_id());

-- Niezmienność: wersja raz opublikowana jest dowodem. Dozwolone są wyłącznie
-- przejścia statusu (archiwizacja, promocja zaplanowanej, ponowna publikacja
-- zarchiwizowanej), opis panelu (`label`, `note`), daty techniczne
-- i jednorazowe ustawienie `notices_queued_at`.
CREATE OR REPLACE FUNCTION public._tg_legal_version_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.published_at IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.content IS DISTINCT FROM OLD.content
     OR NEW.doc_key IS DISTINCT FROM OLD.doc_key
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256
     OR NEW.material_change IS DISTINCT FROM OLD.material_change
     OR NEW.change_summary IS DISTINCT FROM OLD.change_summary
     OR NEW.effective_from IS DISTINCT FROM OLD.effective_from THEN
    RAISE EXCEPTION 'legal_version_immutable'
      USING ERRCODE = '42501',
            DETAIL = 'Opublikowana wersja dokumentu prawnego jest dowodem - utwórz nową wersję.';
  END IF;
  IF NEW.status = 'draft' THEN
    RAISE EXCEPTION 'legal_version_immutable'
      USING ERRCODE = '42501',
            DETAIL = 'Opublikowana wersja nie wraca do szkicu.';
  END IF;
  IF OLD.notices_queued_at IS NOT NULL
     AND NEW.notices_queued_at IS DISTINCT FROM OLD.notices_queued_at THEN
    RAISE EXCEPTION 'legal_version_immutable'
      USING ERRCODE = '42501',
            DETAIL = 'Znacznik kolejkowania powiadomień ustawia się raz.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public._tg_legal_version_immutable() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ldv_immutable_after_publish ON public.legal_document_versions;
CREATE TRIGGER trg_ldv_immutable_after_publish
  BEFORE UPDATE ON public.legal_document_versions
  FOR EACH ROW EXECUTE FUNCTION public._tg_legal_version_immutable();

-- ----------------------------------------------------------------------------
-- 2) Moment wdrożenia: granica konto nowe / istniejące
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.legal_acceptance_rollout (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  started_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.legal_acceptance_rollout (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.legal_acceptance_rollout ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.legal_acceptance_rollout FROM anon, authenticated;
GRANT SELECT ON public.legal_acceptance_rollout TO service_role;

COMMENT ON TABLE public.legal_acceptance_rollout IS
  'Jeden wiersz: chwila wdrożenia zapisu akceptacji regulaminu. Konto założone później bez akceptacji dostaje okno twarde, wcześniejsze - miękkie (legacy_confirm).';

-- ----------------------------------------------------------------------------
-- 3) Akceptacje (tylko dopisywanie)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.legal_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  user_pseudonym text,
  pseudonymized_at timestamptz,
  doc_key text NOT NULL,
  version_id uuid NOT NULL REFERENCES public.legal_document_versions(id) ON DELETE RESTRICT,
  content_sha256 text NOT NULL,
  lang text NOT NULL DEFAULT 'pl' CHECK (lang IN ('pl', 'en')),
  source text NOT NULL CHECK (source IN (
    'signup_password', 'signup_google_gate', 'reaccept_dialog', 'notice_bar', 'legacy_confirm'
  )),
  user_agent text CHECK (user_agent IS NULL OR length(user_agent) <= 512),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT legal_acceptances_user_version_key UNIQUE (user_id, version_id)
);

CREATE INDEX IF NOT EXISTS idx_legal_acceptances_user_doc
  ON public.legal_acceptances (user_id, doc_key, accepted_at DESC);
CREATE INDEX IF NOT EXISTS idx_legal_acceptances_tenant_version
  ON public.legal_acceptances (tenant_id, version_id);
CREATE INDEX IF NOT EXISTS idx_legal_acceptances_pseudonymized
  ON public.legal_acceptances (pseudonymized_at)
  WHERE pseudonymized_at IS NOT NULL;

COMMENT ON TABLE public.legal_acceptances IS
  'Dowód zawarcia umowy według wzorca (art. 384 KC): kto, kiedy (zegar serwera), którą wersję i który tekst (SHA-256). Tylko dopisywanie; po usunięciu konta pseudonim (accounting_subject_ref) i usunięcie po 6 latach od końca roku usunięcia.';

ALTER TABLE public.legal_acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.legal_acceptances FROM anon, authenticated;
GRANT SELECT ON public.legal_acceptances TO authenticated;
GRANT ALL ON public.legal_acceptances TO service_role;

DROP POLICY IF EXISTS "legal_acceptances_own_read" ON public.legal_acceptances;
CREATE POLICY "legal_acceptances_own_read"
  ON public.legal_acceptances FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS "legal_acceptances_staff_read" ON public.legal_acceptances;
CREATE POLICY "legal_acceptances_staff_read"
  ON public.legal_acceptances FOR SELECT TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role)
         OR public.has_role(auth.uid(), 'editor'::app_role))
  );

-- Dozwolona jest WYŁĄCZNIE pseudonimizacja: user_id -> NULL, pseudonim
-- i data ustawiane raz, User-Agent -> NULL. Wszystko inne to fałszowanie dowodu.
CREATE OR REPLACE FUNCTION public._tg_legal_acceptances_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.doc_key IS DISTINCT FROM OLD.doc_key
     OR NEW.version_id IS DISTINCT FROM OLD.version_id
     OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256
     OR NEW.lang IS DISTINCT FROM OLD.lang
     OR NEW.source IS DISTINCT FROM OLD.source
     OR NEW.accepted_at IS DISTINCT FROM OLD.accepted_at
     OR (NEW.user_id IS NOT NULL AND NEW.user_id IS DISTINCT FROM OLD.user_id)
     OR (OLD.user_pseudonym IS NOT NULL AND NEW.user_pseudonym IS DISTINCT FROM OLD.user_pseudonym)
     OR (OLD.pseudonymized_at IS NOT NULL AND NEW.pseudonymized_at IS DISTINCT FROM OLD.pseudonymized_at)
     OR (NEW.user_agent IS NOT NULL AND NEW.user_agent IS DISTINCT FROM OLD.user_agent) THEN
    RAISE EXCEPTION 'legal_acceptance_immutable'
      USING ERRCODE = '42501',
            DETAIL = 'Akceptacja dokumentu jest dowodem - dozwolona jest wyłącznie pseudonimizacja.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public._tg_legal_acceptances_append_only() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_legal_acceptances_append_only ON public.legal_acceptances;
CREATE TRIGGER trg_legal_acceptances_append_only
  BEFORE UPDATE ON public.legal_acceptances
  FOR EACH ROW EXECUTE FUNCTION public._tg_legal_acceptances_append_only();

-- ----------------------------------------------------------------------------
-- 4) Powiadomienia: dziennik (dowód z art. 384¹ KC) i kolejka e-maili
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.legal_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  user_pseudonym text,
  pseudonymized_at timestamptz,
  version_id uuid NOT NULL REFERENCES public.legal_document_versions(id) ON DELETE RESTRICT,
  channel text NOT NULL CHECK (channel IN ('email', 'in_app')),
  -- `failed` ponad kontrakt: wysyłka, która po pięciu próbach nie wyszła,
  -- musi mieć ślad - inaczej brak `sent` nie odróżnia „jeszcze w kolejce”
  -- od „nie dotarło nigdy”, a to właśnie dowód z art. 384¹ KC.
  event text NOT NULL CHECK (event IN ('queued', 'sent', 'delivered', 'bounced', 'failed', 'displayed')),
  message_id text,
  -- Stan kolejki - wyłącznie na wierszu `email/queued`.
  attempts smallint NOT NULL DEFAULT 0,
  claimed_until timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT legal_notices_user_version_channel_event_key UNIQUE (user_id, version_id, channel, event)
);

CREATE INDEX IF NOT EXISTS idx_legal_notices_queue
  ON public.legal_notices (created_at)
  WHERE channel = 'email' AND event = 'queued';
CREATE INDEX IF NOT EXISTS idx_legal_notices_tenant_version
  ON public.legal_notices (tenant_id, version_id, event);
CREATE INDEX IF NOT EXISTS idx_legal_notices_pseudonymized
  ON public.legal_notices (pseudonymized_at)
  WHERE pseudonymized_at IS NOT NULL;

COMMENT ON TABLE public.legal_notices IS
  'Dowód powiadomienia o zmianie dokumentu (art. 384¹ KC): kolejkowanie, wysyłka, wyświetlenie w serwisie. Wiersz email/queued jest zarazem pozycją kolejki joba legal-terms.';

ALTER TABLE public.legal_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.legal_notices FROM anon, authenticated;
GRANT SELECT ON public.legal_notices TO authenticated;
GRANT ALL ON public.legal_notices TO service_role;

DROP POLICY IF EXISTS "legal_notices_own_read" ON public.legal_notices;
CREATE POLICY "legal_notices_own_read"
  ON public.legal_notices FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS "legal_notices_staff_read" ON public.legal_notices;
CREATE POLICY "legal_notices_staff_read"
  ON public.legal_notices FOR SELECT TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (public.has_role(auth.uid(), 'admin'::app_role)
         OR public.has_role(auth.uid(), 'super_admin'::app_role)
         OR public.has_role(auth.uid(), 'editor'::app_role))
  );

CREATE OR REPLACE FUNCTION public._tg_legal_notices_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.version_id IS DISTINCT FROM OLD.version_id
     OR NEW.channel IS DISTINCT FROM OLD.channel
     OR NEW.event IS DISTINCT FROM OLD.event
     OR NEW.message_id IS DISTINCT FROM OLD.message_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR (NEW.user_id IS NOT NULL AND NEW.user_id IS DISTINCT FROM OLD.user_id)
     OR (OLD.user_pseudonym IS NOT NULL AND NEW.user_pseudonym IS DISTINCT FROM OLD.user_pseudonym)
     OR (OLD.pseudonymized_at IS NOT NULL AND NEW.pseudonymized_at IS DISTINCT FROM OLD.pseudonymized_at) THEN
    RAISE EXCEPTION 'legal_notice_immutable'
      USING ERRCODE = '42501',
            DETAIL = 'Dziennik powiadomień jest dowodem - dozwolone są stan kolejki i pseudonimizacja.';
  END IF;
  IF (NEW.attempts IS DISTINCT FROM OLD.attempts
      OR NEW.claimed_until IS DISTINCT FROM OLD.claimed_until
      OR NEW.last_error IS DISTINCT FROM OLD.last_error)
     AND NOT (OLD.channel = 'email' AND OLD.event = 'queued') THEN
    RAISE EXCEPTION 'legal_notice_immutable'
      USING ERRCODE = '42501',
            DETAIL = 'Stan kolejki istnieje wyłącznie na wierszu email/queued.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public._tg_legal_notices_append_only() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_legal_notices_append_only ON public.legal_notices;
CREATE TRIGGER trg_legal_notices_append_only
  BEFORE UPDATE ON public.legal_notices
  FOR EACH ROW EXECUTE FUNCTION public._tg_legal_notices_append_only();

-- ----------------------------------------------------------------------------
-- 5) Rozstrzyganie wersji: obowiązująca i nadchodząca
--
-- Obowiązująca = najpóźniej wchodząca w życie wersja zaplanowana, której
-- termin już minął, a w jej braku wersja `published`. Dzięki temu RPC mówią
-- prawdę także między terminem a przebiegiem promocji (cron co 5 minut).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._legal_current_version_id(p_tenant uuid, p_doc_key text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT v.id
       FROM public.legal_document_versions v
      WHERE v.tenant_id = p_tenant
        AND v.doc_key = p_doc_key
        AND v.status = 'scheduled'
        AND v.effective_from <= now()
      ORDER BY v.effective_from DESC
      LIMIT 1),
    (SELECT v.id
       FROM public.legal_document_versions v
      WHERE v.tenant_id = p_tenant
        AND v.doc_key = p_doc_key
        AND v.status = 'published'
      LIMIT 1)
  );
$$;

CREATE OR REPLACE FUNCTION public._legal_upcoming_version_id(p_tenant uuid, p_doc_key text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT v.id
    FROM public.legal_document_versions v
   WHERE v.tenant_id = p_tenant
     AND v.doc_key = p_doc_key
     AND v.status = 'scheduled'
     AND v.effective_from > now()
   ORDER BY v.effective_from ASC
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public._legal_version_summary(p_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
           'id', v.id,
           'doc_key', v.doc_key,
           'label', v.label,
           'status', v.status,
           'effective_from', v.effective_from,
           'published_at', v.published_at,
           'material_change', v.material_change,
           'change_summary', v.change_summary,
           'content_sha256', v.content_sha256
         )
    FROM public.legal_document_versions v
   WHERE v.id = p_id;
$$;

REVOKE ALL ON FUNCTION public._legal_current_version_id(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._legal_upcoming_version_id(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._legal_version_summary(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._legal_current_version_id(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public._legal_upcoming_version_id(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public._legal_version_summary(uuid) TO service_role;

-- ----------------------------------------------------------------------------
-- 6) Publikacja: skrót treści, zmiana istotna, wersja zaplanowana
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._legal_queue_change_notices(p_version_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid;
  v_count integer := 0;
BEGIN
  UPDATE public.legal_document_versions
     SET notices_queued_at = now()
   WHERE id = p_version_id
     AND material_change
     AND notices_queued_at IS NULL
  RETURNING tenant_id INTO v_tenant;

  IF v_tenant IS NULL THEN
    RETURN 0;
  END IF;

  INSERT INTO public.legal_notices (tenant_id, user_id, version_id, channel, event)
  SELECT v_tenant, p.id, p_version_id, 'email', 'queued'
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
   WHERE p.tenant_id = v_tenant
     AND u.email IS NOT NULL
  ON CONFLICT (user_id, version_id, channel, event) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public._legal_queue_change_notices(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._legal_queue_change_notices(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.publish_legal_version(_id uuid)
RETURNS public.legal_document_versions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.legal_document_versions;
  v_tenant uuid := public.current_tenant_id();
  v_first_publication boolean;
  v_effective timestamptz;
  v_summary jsonb;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role)
          OR public.has_role(auth.uid(), 'super_admin'::app_role)
          OR public.has_role(auth.uid(), 'editor'::app_role)) THEN
    RAISE EXCEPTION 'insufficient_privilege';
  END IF;

  SELECT * INTO v_row
  FROM public.legal_document_versions
  WHERE id = _id AND tenant_id = v_tenant
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'legal_version_not_found';
  END IF;

  v_first_publication := v_row.published_at IS NULL;
  v_effective := COALESCE(v_row.effective_from, now());
  v_summary := v_row.change_summary;

  -- Zmiana istotna (tylko przy pierwszej publikacji - ponowna publikacja
  -- zarchiwizowanej wersji to przywrócenie, a jej dane są już niezmienne).
  IF v_first_publication AND v_row.material_change THEN
    IF v_summary IS NULL
       OR length(btrim(COALESCE(v_summary->>'pl', ''))) = 0
       OR length(btrim(COALESCE(v_summary->>'en', ''))) = 0 THEN
      RAISE EXCEPTION 'legal_change_summary_required'
        USING DETAIL = 'Zmiana istotna wymaga podsumowania zmian po polsku i angielsku.';
    END IF;
    IF v_row.effective_from IS NULL OR v_row.effective_from < now() + interval '14 days' THEN
      RAISE EXCEPTION 'legal_notice_period_too_short'
        USING DETAIL = 'Zmiana istotna wchodzi w życie najwcześniej 14 dni po publikacji.';
    END IF;
  END IF;

  IF v_effective > now() THEN
    -- Ogłoszenie z terminem: obowiązująca wersja zostaje do terminu, a
    -- poprzednio zaplanowana (jeśli była) ustępuje nowej.
    UPDATE public.legal_document_versions
       SET status = 'archived'
     WHERE tenant_id = v_tenant
       AND doc_key = v_row.doc_key
       AND status = 'scheduled'
       AND id <> _id;

    UPDATE public.legal_document_versions
       SET status = 'scheduled',
           published_at = now(),
           effective_from = v_effective,
           content_sha256 = COALESCE(content_sha256,
             encode(sha256(convert_to(content::text, 'UTF8')), 'hex'))
     WHERE id = _id
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.legal_document_versions
       SET status = 'archived'
     WHERE tenant_id = v_tenant
       AND doc_key = v_row.doc_key
       AND status = 'published'
       AND id <> _id;

    UPDATE public.legal_document_versions
       SET status = 'published',
           published_at = now(),
           effective_from = v_effective,
           content_sha256 = COALESCE(content_sha256,
             encode(sha256(convert_to(content::text, 'UTF8')), 'hex'))
     WHERE id = _id
    RETURNING * INTO v_row;
  END IF;

  IF v_first_publication AND v_row.material_change THEN
    PERFORM public._legal_queue_change_notices(v_row.id);
    SELECT * INTO v_row FROM public.legal_document_versions WHERE id = _id;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_legal_version(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.publish_legal_version(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7) RPC dla klienta
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._legal_assert_doc_key(p_doc_key text)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF p_doc_key IS NULL OR p_doc_key NOT IN (
    'terms', 'privacy', 'refunds', 'subscriptions', 'rodo', 'privacy_governance',
    'data_processing', 'communications', 'clubs', 'moderation', 'events',
    'ai_transparency', 'statute'
  ) THEN
    RAISE EXCEPTION 'invalid_doc_key' USING ERRCODE = '22023';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public._legal_assert_doc_key(text) FROM PUBLIC, anon, authenticated;

-- Obowiązująca i nadchodząca wersja. Zalogowany: najemca konta (tam żyje
-- jego umowa). Gość: najemca hosta (tam czyta i się rejestruje).
CREATE OR REPLACE FUNCTION public.legal_current_version(p_doc_key text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid;
  v_current uuid;
  v_upcoming uuid;
BEGIN
  PERFORM public._legal_assert_doc_key(p_doc_key);
  IF auth.uid() IS NOT NULL THEN
    v_tenant := public.current_tenant_id();
  ELSE
    v_tenant := public.public_tenant_id();
  END IF;
  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('doc_key', p_doc_key, 'current', NULL, 'upcoming', NULL);
  END IF;
  v_current := public._legal_current_version_id(v_tenant, p_doc_key);
  v_upcoming := public._legal_upcoming_version_id(v_tenant, p_doc_key);
  RETURN jsonb_build_object(
    'doc_key', p_doc_key,
    'current', CASE WHEN v_current IS NULL THEN NULL ELSE public._legal_version_summary(v_current) END,
    'upcoming', CASE WHEN v_upcoming IS NULL THEN NULL ELSE public._legal_version_summary(v_upcoming) END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.legal_current_version(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.legal_current_version(text) TO anon, authenticated, service_role;

-- Stan akceptacji regulaminu zalogowanego użytkownika i rodzaj okna:
--   hard - konto bez żadnej akceptacji, założone po wdrożeniu (np. Google);
--   soft - konto sprzed wdrożenia bez akceptacji (legacy_confirm) albo
--          akceptacja wersji starszej niż obowiązująca zmiana istotna;
--   none - pozostałe przypadki (także brak opublikowanej wersji).
CREATE OR REPLACE FUNCTION public.legal_terms_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_current uuid;
  v_upcoming uuid;
  v_current_effective timestamptz;
  v_last record;
  v_created_at timestamptz;
  v_started_at timestamptz;
  v_provider text;
  v_gate text := 'none';
  v_reason text;
  v_source text;
  v_accepted_current boolean := false;
  v_upcoming_accepted boolean := false;
  v_upcoming_displayed boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT p.tenant_id INTO v_tenant FROM public.profiles p WHERE p.id = v_uid;
  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('gate', 'none', 'reason', 'no_profile');
  END IF;

  v_current := public._legal_current_version_id(v_tenant, 'terms');
  v_upcoming := public._legal_upcoming_version_id(v_tenant, 'terms');

  SELECT a.version_id, a.accepted_at, a.source,
         COALESCE(v.effective_from, v.published_at) AS effective_at
    INTO v_last
    FROM public.legal_acceptances a
    JOIN public.legal_document_versions v ON v.id = a.version_id
   WHERE a.user_id = v_uid
     AND a.tenant_id = v_tenant
     AND a.doc_key = 'terms'
   ORDER BY COALESCE(v.effective_from, v.published_at) DESC, a.accepted_at DESC
   LIMIT 1;

  IF v_current IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.legal_acceptances a
       WHERE a.user_id = v_uid AND a.version_id = v_current
    ) INTO v_accepted_current;
    SELECT COALESCE(v.effective_from, v.published_at) INTO v_current_effective
      FROM public.legal_document_versions v WHERE v.id = v_current;
  END IF;

  IF v_upcoming IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.legal_acceptances a
       WHERE a.user_id = v_uid AND a.version_id = v_upcoming
    ) INTO v_upcoming_accepted;
    SELECT EXISTS (
      SELECT 1 FROM public.legal_notices n
       WHERE n.user_id = v_uid AND n.version_id = v_upcoming
         AND n.channel = 'in_app' AND n.event = 'displayed'
    ) INTO v_upcoming_displayed;
  END IF;

  SELECT u.created_at,
         COALESCE(u.raw_app_meta_data->>'provider', 'email')
    INTO v_created_at, v_provider
    FROM auth.users u WHERE u.id = v_uid;
  SELECT r.started_at INTO v_started_at FROM public.legal_acceptance_rollout r WHERE r.id = 1;

  IF v_current IS NULL THEN
    v_reason := 'no_published_version';
  ELSIF v_accepted_current THEN
    v_reason := 'accepted';
  ELSIF v_last IS NULL THEN
    IF v_started_at IS NOT NULL AND v_created_at IS NOT NULL AND v_created_at >= v_started_at THEN
      v_gate := 'hard';
      v_reason := 'new_account_without_acceptance';
      v_source := CASE WHEN v_provider = 'google' THEN 'signup_google_gate' ELSE 'reaccept_dialog' END;
    ELSE
      v_gate := 'soft';
      v_reason := 'legacy_account';
      v_source := 'legacy_confirm';
    END IF;
  ELSIF EXISTS (
    SELECT 1 FROM public.legal_document_versions v
     WHERE v.tenant_id = v_tenant
       AND v.doc_key = 'terms'
       AND v.material_change
       AND v.published_at IS NOT NULL
       AND v.status IN ('published', 'archived', 'scheduled')
       AND COALESCE(v.effective_from, v.published_at) <= now()
       AND COALESCE(v.effective_from, v.published_at) > v_last.effective_at
  ) THEN
    v_gate := 'soft';
    v_reason := 'material_change';
    v_source := 'reaccept_dialog';
  ELSE
    v_reason := 'minor_change';
  END IF;

  RETURN jsonb_build_object(
    'gate', v_gate,
    'reason', v_reason,
    'suggested_source', v_source,
    'current', CASE WHEN v_current IS NULL THEN NULL ELSE public._legal_version_summary(v_current) END,
    'upcoming', CASE WHEN v_upcoming IS NULL THEN NULL ELSE public._legal_version_summary(v_upcoming) END,
    'accepted_current', v_accepted_current,
    'upcoming_accepted', v_upcoming_accepted,
    'upcoming_notice_displayed', v_upcoming_displayed,
    'last_acceptance', CASE WHEN v_last IS NULL THEN NULL ELSE jsonb_build_object(
      'version_id', v_last.version_id,
      'accepted_at', v_last.accepted_at,
      'source', v_last.source
    ) END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.legal_terms_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_terms_status() TO authenticated, service_role;

-- Akceptacja wersji przez zalogowanego. Wersja obowiązująca; nadchodząca
-- wyłącznie z belki informacyjnej (wcześniejsza akceptacja w okresie
-- wyprzedzenia). `signup_password` zapisuje tylko wyzwalacz rejestracji.
CREATE OR REPLACE FUNCTION public.accept_legal_document(
  p_version_id uuid,
  p_source text,
  p_lang text DEFAULT 'pl',
  p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_version public.legal_document_versions;
  v_current uuid;
  v_upcoming uuid;
  v_lang text;
  v_ua text;
  v_inserted uuid;
  v_accepted_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_source IS NULL OR p_source NOT IN (
    'signup_google_gate', 'reaccept_dialog', 'notice_bar', 'legacy_confirm'
  ) THEN
    RAISE EXCEPTION 'invalid_acceptance_source' USING ERRCODE = '22023';
  END IF;

  SELECT p.tenant_id INTO v_tenant FROM public.profiles p WHERE p.id = v_uid;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_version
    FROM public.legal_document_versions v
   WHERE v.id = p_version_id AND v.tenant_id = v_tenant;
  IF NOT FOUND OR v_version.published_at IS NULL OR v_version.content_sha256 IS NULL THEN
    RAISE EXCEPTION 'legal_version_not_found' USING ERRCODE = '22023';
  END IF;

  v_current := public._legal_current_version_id(v_tenant, v_version.doc_key);
  v_upcoming := public._legal_upcoming_version_id(v_tenant, v_version.doc_key);
  IF NOT (v_version.id = v_current
          OR (p_source = 'notice_bar' AND v_version.id = v_upcoming)) THEN
    RAISE EXCEPTION 'legal_version_not_current' USING ERRCODE = '22023';
  END IF;

  v_lang := CASE WHEN p_lang = 'en' THEN 'en' ELSE 'pl' END;
  v_ua := NULLIF(left(btrim(COALESCE(p_user_agent, '')), 512), '');

  INSERT INTO public.legal_acceptances (
    tenant_id, user_id, doc_key, version_id, content_sha256, lang, source, user_agent
  )
  VALUES (
    v_tenant, v_uid, v_version.doc_key, v_version.id, v_version.content_sha256,
    v_lang, p_source, v_ua
  )
  ON CONFLICT (user_id, version_id) DO NOTHING
  RETURNING id, accepted_at INTO v_inserted, v_accepted_at;

  IF v_inserted IS NULL THEN
    SELECT a.accepted_at INTO v_accepted_at
      FROM public.legal_acceptances a
     WHERE a.user_id = v_uid AND a.version_id = v_version.id;
  END IF;

  RETURN jsonb_build_object(
    'version_id', v_version.id,
    'accepted_at', v_accepted_at,
    'already', v_inserted IS NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_legal_document(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_legal_document(uuid, text, text, text) TO authenticated;

-- Wyświetlenie okna akceptacji albo belki o zmianie (raz na wersję). Dla
-- okna twardego to także początek 30-dniowego terminu konta Google.
CREATE OR REPLACE FUNCTION public.record_legal_notice_displayed(p_version_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_doc_key text;
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  SELECT p.tenant_id INTO v_tenant FROM public.profiles p WHERE p.id = v_uid;
  IF v_tenant IS NULL THEN
    RETURN false;
  END IF;
  SELECT v.doc_key INTO v_doc_key
    FROM public.legal_document_versions v
   WHERE v.id = p_version_id AND v.tenant_id = v_tenant;
  IF v_doc_key IS NULL THEN
    RAISE EXCEPTION 'legal_version_not_found' USING ERRCODE = '22023';
  END IF;
  IF p_version_id IS DISTINCT FROM public._legal_current_version_id(v_tenant, v_doc_key)
     AND p_version_id IS DISTINCT FROM public._legal_upcoming_version_id(v_tenant, v_doc_key) THEN
    RAISE EXCEPTION 'legal_version_not_current' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.legal_notices (tenant_id, user_id, version_id, channel, event)
  VALUES (v_tenant, v_uid, p_version_id, 'in_app', 'displayed')
  ON CONFLICT (user_id, version_id, channel, event) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.record_legal_notice_displayed(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_legal_notice_displayed(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8) Akceptacja przy rejestracji hasłem
--
-- Formularz przekazuje w metadanych `terms_version_id`, `terms_lang`
-- i `terms_user_agent`. Zapis powstaje z czasem serwera i TYLKO, gdy ta
-- wersja obowiązuje u najemcy nowego konta (najemcę ustawia wcześniej
-- `handle_new_user` - wyzwalacz `on_auth_user_created` odpala się przed tym,
-- bo Postgres porządkuje wyzwalacze tego samego zdarzenia alfabetycznie).
-- Każdy inny przypadek nie zapisuje nic - użytkownik zobaczy okno po
-- zalogowaniu. Błąd nigdy nie blokuje rejestracji.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._tg_auth_user_terms_acceptance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw text;
  v_version uuid;
  v_tenant uuid;
  v_sha text;
  v_lang text;
BEGIN
  v_raw := NEW.raw_user_meta_data->>'terms_version_id';
  IF v_raw IS NULL
     OR v_raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NEW;
  END IF;
  v_version := v_raw::uuid;

  SELECT p.tenant_id INTO v_tenant FROM public.profiles p WHERE p.id = NEW.id;
  IF v_tenant IS NULL
     OR v_version IS DISTINCT FROM public._legal_current_version_id(v_tenant, 'terms') THEN
    RETURN NEW;
  END IF;

  SELECT v.content_sha256 INTO v_sha
    FROM public.legal_document_versions v WHERE v.id = v_version;
  IF v_sha IS NULL THEN
    RETURN NEW;
  END IF;

  v_lang := CASE WHEN NEW.raw_user_meta_data->>'terms_lang' = 'en' THEN 'en' ELSE 'pl' END;

  INSERT INTO public.legal_acceptances (
    tenant_id, user_id, doc_key, version_id, content_sha256, lang, source, user_agent
  )
  VALUES (
    v_tenant, NEW.id, 'terms', v_version, v_sha, v_lang, 'signup_password',
    NULLIF(left(btrim(COALESCE(NEW.raw_user_meta_data->>'terms_user_agent', '')), 512), '')
  )
  ON CONFLICT (user_id, version_id) DO NOTHING;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'terms acceptance at signup skipped: %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public._tg_auth_user_terms_acceptance() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_terms_acceptance ON auth.users;
CREATE TRIGGER on_auth_user_created_terms_acceptance
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public._tg_auth_user_terms_acceptance();

-- ----------------------------------------------------------------------------
-- 9) Usunięcie konta: pseudonim zamiast identyfikatora
--
-- Ten sam pseudonim co dowody księgowe (`accounting_subject_ref`), więc
-- zachowana akceptacja łączy się z zachowanym zamówieniem tej samej osoby.
-- Aplikacja woła funkcję jawnie przed `deleteUser`; wyzwalacz domyka konta
-- usuwane poza aplikacją (panel, CLI, job kont bez akceptacji).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pseudonymize_legal_records_for_user(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acceptances integer := 0;
  v_notices integer := 0;
  v_ref text;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('acceptances', 0, 'notices', 0);
  END IF;
  v_ref := public.accounting_subject_ref(p_user_id);

  UPDATE public.legal_acceptances
     SET user_pseudonym = COALESCE(user_pseudonym, v_ref),
         pseudonymized_at = COALESCE(pseudonymized_at, now()),
         user_agent = NULL,
         user_id = NULL
   WHERE user_id = p_user_id;
  GET DIAGNOSTICS v_acceptances = ROW_COUNT;

  UPDATE public.legal_notices
     SET user_pseudonym = COALESCE(user_pseudonym, v_ref),
         pseudonymized_at = COALESCE(pseudonymized_at, now()),
         claimed_until = NULL,
         user_id = NULL
   WHERE user_id = p_user_id;
  GET DIAGNOSTICS v_notices = ROW_COUNT;

  RETURN jsonb_build_object('acceptances', v_acceptances, 'notices', v_notices);
END;
$$;

REVOKE ALL ON FUNCTION public.pseudonymize_legal_records_for_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pseudonymize_legal_records_for_user(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public._tg_auth_user_deleted_pseudonymize_legal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.pseudonymize_legal_records_for_user(OLD.id);
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public._tg_auth_user_deleted_pseudonymize_legal() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_deleted_pseudonymize_legal ON auth.users;
CREATE TRIGGER on_auth_user_deleted_pseudonymize_legal
  BEFORE DELETE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public._tg_auth_user_deleted_pseudonymize_legal();

-- Retencja: 6 lat od końca roku kalendarzowego usunięcia konta (art. 118 KC),
-- potem usunięcie. Dotyczy wyłącznie wierszy spseudonimizowanych.
CREATE OR REPLACE FUNCTION public.purge_expired_legal_records()
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acceptances integer := 0;
  v_notices integer := 0;
BEGIN
  DELETE FROM public.legal_acceptances a
   WHERE a.user_id IS NULL
     AND a.pseudonymized_at IS NOT NULL
     AND current_date >= make_date(extract(year FROM a.pseudonymized_at)::int + 7, 1, 1);
  GET DIAGNOSTICS v_acceptances = ROW_COUNT;

  DELETE FROM public.legal_notices n
   WHERE n.user_id IS NULL
     AND n.pseudonymized_at IS NOT NULL
     AND current_date >= make_date(extract(year FROM n.pseudonymized_at)::int + 7, 1, 1);
  GET DIAGNOSTICS v_notices = ROW_COUNT;

  RETURN jsonb_build_object('acceptances', v_acceptances, 'notices', v_notices);
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_legal_records() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_legal_records() TO service_role;

-- ----------------------------------------------------------------------------
-- 10) Job `legal-terms` (service_role)
-- ----------------------------------------------------------------------------

-- Promocja wersji zaplanowanych, których termin minął: publiczna strona
-- dokumentu czyta `published`, więc bez tego kroku pokazywałaby stary tekst.
CREATE OR REPLACE FUNCTION public.promote_scheduled_legal_versions()
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row record;
  v_count integer := 0;
BEGIN
  FOR v_row IN
    SELECT v.id, v.tenant_id, v.doc_key
      FROM public.legal_document_versions v
     WHERE v.status = 'scheduled'
       AND v.effective_from <= now()
     ORDER BY v.effective_from
     FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.legal_document_versions
       SET status = 'archived'
     WHERE tenant_id = v_row.tenant_id
       AND doc_key = v_row.doc_key
       AND status = 'published';
    UPDATE public.legal_document_versions
       SET status = 'published'
     WHERE id = v_row.id;
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.promote_scheduled_legal_versions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promote_scheduled_legal_versions() TO service_role;

-- Pobranie partii e-maili do wysyłki. Dzierżawa 10 minut, do pięciu prób;
-- język z ostatniej akceptacji albo z metadanych rejestracji.
CREATE OR REPLACE FUNCTION public.claim_legal_email_notices(p_limit integer DEFAULT 50)
RETURNS TABLE (
  notice_id uuid,
  recipient_tenant uuid,
  recipient_user uuid,
  recipient_email text,
  recipient_lang text,
  notice_version uuid,
  version_label text,
  version_effective_from timestamptz,
  version_change_summary jsonb,
  notice_attempts smallint
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH picked AS (
    SELECT n.id
      FROM public.legal_notices n
     WHERE n.channel = 'email'
       AND n.event = 'queued'
       AND n.user_id IS NOT NULL
       AND n.attempts < 5
       AND (n.claimed_until IS NULL OR n.claimed_until < now())
       AND NOT EXISTS (
         SELECT 1 FROM public.legal_notices s
          WHERE s.user_id = n.user_id
            AND s.version_id = n.version_id
            AND s.channel = 'email'
            AND s.event IN ('sent', 'failed')
       )
     ORDER BY n.created_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)
     FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.legal_notices n
       SET claimed_until = now() + interval '10 minutes',
           attempts = n.attempts + 1
      FROM picked
     WHERE n.id = picked.id
    RETURNING n.id AS c_id, n.tenant_id AS c_tenant, n.user_id AS c_user,
              n.version_id AS c_version, n.attempts AS c_attempts
  )
  SELECT c.c_id,
         c.c_tenant,
         c.c_user,
         u.email::text,
         COALESCE(
           (SELECT a.lang FROM public.legal_acceptances a
             WHERE a.user_id = c.c_user ORDER BY a.accepted_at DESC LIMIT 1),
           CASE WHEN u.raw_user_meta_data->>'lang' = 'en' THEN 'en' ELSE 'pl' END
         ),
         c.c_version,
         v.label,
         v.effective_from,
         v.change_summary,
         c.c_attempts
    FROM claimed c
    JOIN auth.users u ON u.id = c.c_user
    JOIN public.legal_document_versions v ON v.id = c.c_version;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_legal_email_notices(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_legal_email_notices(integer) TO service_role;

-- Wynik jednej wysyłki: `sent` z identyfikatorem wiadomości (łączy się
-- z email_send_log.message_id - tam statusy doręczenia i odbicia), albo
-- odroczenie z wykładniczą przerwą i `failed` po piątej próbie.
CREATE OR REPLACE FUNCTION public.record_legal_email_notice_result(
  p_notice_id uuid,
  p_ok boolean,
  p_message_id text DEFAULT NULL,
  p_error text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_notice public.legal_notices;
BEGIN
  SELECT * INTO v_notice
    FROM public.legal_notices n
   WHERE n.id = p_notice_id AND n.channel = 'email' AND n.event = 'queued'
   FOR UPDATE;
  IF NOT FOUND OR v_notice.user_id IS NULL THEN
    RETURN 'missing';
  END IF;

  IF p_ok THEN
    INSERT INTO public.legal_notices (tenant_id, user_id, version_id, channel, event, message_id)
    VALUES (v_notice.tenant_id, v_notice.user_id, v_notice.version_id, 'email', 'sent',
            NULLIF(left(btrim(COALESCE(p_message_id, '')), 200), ''))
    ON CONFLICT (user_id, version_id, channel, event) DO NOTHING;
    UPDATE public.legal_notices SET claimed_until = NULL, last_error = NULL WHERE id = p_notice_id;
    RETURN 'sent';
  END IF;

  IF v_notice.attempts >= 5 THEN
    INSERT INTO public.legal_notices (tenant_id, user_id, version_id, channel, event)
    VALUES (v_notice.tenant_id, v_notice.user_id, v_notice.version_id, 'email', 'failed')
    ON CONFLICT (user_id, version_id, channel, event) DO NOTHING;
    UPDATE public.legal_notices
       SET claimed_until = NULL, last_error = left(COALESCE(p_error, 'unknown'), 500)
     WHERE id = p_notice_id;
    RETURN 'failed';
  END IF;

  UPDATE public.legal_notices
     SET claimed_until = now() + (interval '15 minutes' * power(2, GREATEST(v_notice.attempts - 1, 0))),
         last_error = left(COALESCE(p_error, 'unknown'), 500)
   WHERE id = p_notice_id;
  RETURN 'retry';
END;
$$;

REVOKE ALL ON FUNCTION public.record_legal_email_notice_result(uuid, boolean, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_legal_email_notice_result(uuid, boolean, text, text) TO service_role;

-- Konta Google bez akceptacji, którym okno akceptacji pokazano ponad 30 dni
-- temu (decyzja właściciela 2026-11-24). Termin liczy się od pierwszego
-- WYŚWIETLENIA okna, nie od rejestracji: konto, które nigdy nie zobaczyło
-- okna (np. wdrożenie bazy przed interfejsem), nie może zniknąć. Bez kont
-- z jakąkolwiek historią płatności i bez kont z rolą inną niż `user`.
CREATE OR REPLACE FUNCTION public.legal_unaccepted_google_accounts_due(p_limit integer DEFAULT 20)
RETURNS TABLE (account_id uuid, gate_first_shown_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT u.id, min(n.created_at)
    FROM auth.users u
    JOIN public.legal_notices n
      ON n.user_id = u.id AND n.channel = 'in_app' AND n.event = 'displayed'
    JOIN public.legal_acceptance_rollout r ON r.id = 1
   WHERE u.created_at >= r.started_at
     AND (u.raw_app_meta_data->>'provider' = 'google'
          OR COALESCE(u.raw_app_meta_data->'providers', '[]'::jsonb) ? 'google')
     AND NOT EXISTS (SELECT 1 FROM public.legal_acceptances a WHERE a.user_id = u.id)
     AND NOT EXISTS (
       SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = u.id AND ur.role <> 'user'::app_role
     )
     AND NOT EXISTS (SELECT 1 FROM public.payment_orders o WHERE o.user_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM public.user_purchases up WHERE up.user_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = u.id)
   GROUP BY u.id
  HAVING min(n.created_at) < now() - interval '30 days'
   ORDER BY min(n.created_at)
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
END;
$$;

REVOKE ALL ON FUNCTION public.legal_unaccepted_google_accounts_due(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.legal_unaccepted_google_accounts_due(integer) TO service_role;

-- ----------------------------------------------------------------------------
-- 11) Harmonogram w bazie (gdy pg_cron jest dostępny). Job `legal-terms`
--     w aplikacji robi to samo, więc brak pg_cron niczego nie zatrzymuje.
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.schedule('promote-scheduled-legal-versions', '*/5 * * * *',
      'SELECT public.promote_scheduled_legal_versions()');
    PERFORM cron.schedule('purge-expired-legal-records', '50 3 * * *',
      'SELECT public.purge_expired_legal_records()');
  ELSE
    RAISE NOTICE 'pg_cron unavailable - legal-terms job promotes and purges';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron setup skipped: %', SQLERRM;
END $$;
