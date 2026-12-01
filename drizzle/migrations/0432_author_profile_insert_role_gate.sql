-- migrations-mirror: supabase/migrations/20261130230300_author_profile_insert_role_gate.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Własny profil autora zakłada tylko konto z rolą redakcyjną w najemcy
-- (skan bezpieczeństwa 2026-11-30).
--
-- Defekt. Polityka INSERT "Owners can insert own author profile" (ostatnio
-- 20260803184416) sprawdzała tylko user_id = auth.uid() i tenant_id =
-- current_tenant_id(). Sam wiersz author_profiles daje status eksperta
-- (is_expert_user = EXISTS author_profiles, 20260806184400), a ten omija bramki
-- czatu z ekspertami ('chat: tier disabled', 'expert requires inmail'
-- w get_or_create_direct_conversation). Każdy zalogowany członek mógł więc
-- nadać sobie status eksperta jednym zapisem (także z interfejsu: zapis układu
-- strony eksperta robił upsert).
--
-- Naprawa. Wiersz własnego profilu wstawia tylko osoba z rolą author, editor,
-- admin albo super_admin. has_role sprawdza rolę w najemcy z profilu wołającego
-- (current_tenant_id), a polityka i tak wymaga tenant_id wiersza = tego samego
-- najemcy, więc rola z innego najemcy nie wystarcza. Pozostałe drogi bez zmian:
-- administrator najemcy (polityka "Admins can manage tenant author profiles"),
-- zaproszenia i provisioning (service_role), edycja istniejącego wiersza przez
-- właściciela (polityka UPDATE).
--
-- Uwaga dla klienta: INSERT ... ON CONFLICT DO UPDATE sprawdza WITH CHECK tej
-- polityki na proponowanym wierszu także wtedy, gdy wygrywa gałąź UPDATE.
-- Właściciel bez roli redakcyjnej aktualizuje więc swój wiersz zwykłym UPDATE
-- (useSaveExpertLayoutOverrides robi najpierw UPDATE, INSERT tylko bez wiersza).
--
-- Istniejące wiersze założone przez tę lukę nie są usuwane automatycznie (brak
-- created_by, zaproszeni z rolą 'user' mają wiersze prawomocnie) - zapytanie
-- kontrolne do przeglądu ręcznego jest w opisie PR.
--
-- Bezpieczne do ponownego wykonania: DROP POLICY IF EXISTS przed CREATE POLICY.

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

COMMENT ON POLICY "Owners can insert own author profile" ON public.author_profiles IS
  'Własny wiersz tylko z rolą author/editor/admin/super_admin W najemcy wiersza (has_role -> current_tenant_id). '
  'Sam wiersz daje is_expert_user. INSERT ... ON CONFLICT DO UPDATE też przechodzi przez ten WITH CHECK, '
  'więc właściciel bez roli zmienia istniejący wiersz zwykłym UPDATE.';
