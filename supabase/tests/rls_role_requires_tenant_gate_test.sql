-- pgTAP: BRAMKA - rola w polityce RLS działa tylko razem z warunkiem najemcy.
--
-- Po co. Każda rola, także super_admin, jest nadawana W NAJEMCY (user_roles.tenant_id), a
-- is_super_admin() i has_role() liczą ją w najemcy WOŁAJĄCEGO. Polityka
--   (tenant_id = current_tenant_id() AND <rola>) OR is_super_admin()
-- wpuszcza więc super administratora każdego najemcy do wierszy wszystkich pozostałych.
-- Dziewięć takich polityk oddawało leady CRM obcym najemcom (20261225100000). Zapis wygląda
-- niewinnie, a panel Lovable odtwarza go z automatu, dlatego pilnuje go test, nie komentarz.
--
-- Jak. Test czyta KATALOG (pg_policies), czyli stan po całym łańcuchu migracji razem
-- z politykami zakładanymi dynamicznie. Warunek rozkłada po OR i AND na drogi dostępu
-- i szuka drogi, na której jest rola, a nie ma porównania z najemcą sesji lub hosta.
--   * Polityki RESTRICTIVE pominięte: zawężają dostęp, same nikogo nie wpuszczają.
--   * Fragment, którego nie da się rozłożyć (CASE, NOT, COALESCE), a zawiera rolę, liczy się
--     jako droga BEZ najemcy - taki warunek trzeba zapisać prościej.
--
-- Co zrobić, gdy test oblewa. Przenieść rolę do środka: tenant_id = current_tenant_id() AND
-- (<rola> OR is_super_admin()). Dla danych wspólnych bez tenant_id użyć is_platform_admin()
-- i dopisać politykę do `wyjatek` z powodem.
--
-- Uruchamianie: patrz supabase/tests/README.md (`supabase test db`).

BEGIN;
SELECT plan(6);

-- ── Wyjątki, każdy z powodem ─────────────────────────────────────────────────
CREATE TEMP TABLE wyjatek (tabela text, polityka text, powod text) ON COMMIT DROP;
INSERT INTO wyjatek VALUES
  ('comments', 'comments_own_update',
   'rola tylko w WITH CHECK (status komentarza); wiersz i tak należy do user_id = auth.uid()'),
  ('job_runner_settings', 'job_runner_settings super_admin read',
   'ustawienie instalacji bez tenant_id, a tabela nie ma grantu dla anon ani authenticated'),
  ('name_dictionary', 'Staff can read names',
   'wspólny słownik imion bez tenant_id i bez danych najemcy, tylko odczyt'),
  ('name_dictionary', 'Platform admins can insert names',
   'wspólny słownik bez tenant_id; is_platform_admin() wymaga najemcy domyślnego'),
  ('name_dictionary', 'Platform admins can update names',
   'wspólny słownik bez tenant_id; is_platform_admin() wymaga najemcy domyślnego'),
  ('name_dictionary', 'Platform admins can delete names',
   'wspólny słownik bez tenant_id; is_platform_admin() wymaga najemcy domyślnego'),
  ('workflow_templates', 'workflow_templates_staff_select',
   'wspólny katalog szablonów obiegu bez tenant_id, tylko odczyt');

-- Funkcje pytające wyłącznie o rolę wołającego.
CREATE TEMP TABLE funkcja_roli (nazwa text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO funkcja_roli VALUES
  ('has_role'), ('is_super_admin'), ('is_staff'), ('is_admin_or_editor'), ('is_platform_admin'),
  ('can_publish_content'), ('can_manage_profile_verification');
-- Funkcje, które same porównują najemcę obiektu z najemcą sesji.
CREATE TEMP TABLE funkcja_z_najemca (nazwa text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO funkcja_z_najemca VALUES
  ('can_edit_post'), ('can_set_content_access'), ('can_edit_seo_targets');

-- ── Rozbiór warunku ──────────────────────────────────────────────────────────
-- Podział po słowie kluczowym na najwyższym poziomie: poza nawiasami i napisami.
CREATE FUNCTION pg_temp.podziel(p_tekst text, p_slowo text) RETURNS text[]
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v_wynik text[] := '{}';
  v_nawias int := 0;
  v_napis boolean := false;
  v_od int := 1;
  i int := 1;
  c text;
BEGIN
  WHILE i <= length(p_tekst) LOOP
    c := substr(p_tekst, i, 1);
    IF c = '''' THEN
      v_napis := NOT v_napis;
    ELSIF NOT v_napis THEN
      IF c = '(' THEN
        v_nawias := v_nawias + 1;
      ELSIF c = ')' THEN
        v_nawias := v_nawias - 1;
        -- Ujemna głębokość znaczy: zdjęty nawias nie obejmował całego wyrażenia.
        IF v_nawias < 0 THEN RETURN NULL; END IF;
      ELSIF v_nawias = 0 AND substr(p_tekst, i, length(p_slowo)) = p_slowo THEN
        v_wynik := v_wynik || substr(p_tekst, v_od, i - v_od);
        i := i + length(p_slowo);
        v_od := i;
        CONTINUE;
      END IF;
    END IF;
    i := i + 1;
  END LOOP;
  RETURN v_wynik || substr(p_tekst, v_od);
END $$;

-- Zbiór rodzajów dróg dostępu jako maska bitowa; bit o numerze 2 * najemca + rola:
--   1 = ani rola, ani najemca, 2 = ROLA BEZ NAJEMCY, 4 = sam najemca, 8 = rola i najemca.
-- OR sumuje drogi, AND łączy każdą z każdą.
CREATE FUNCTION pg_temp.drogi(p_warunek text, p_role text) RETURNS int
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  e text := btrim(regexp_replace(p_warunek, '\s+', ' ', 'g'));
  v_czesci text[];
  v_czesc text;
  v_maska int;
  v_maska_czesci int;
  v_suma int;
  v_rola boolean;
  v_najemca boolean;
  a int;
  b int;
BEGIN
  WHILE left(e, 1) = '(' AND right(e, 1) = ')'
        AND pg_temp.podziel(substr(e, 2, length(e) - 2), ' OR ') IS NOT NULL LOOP
    e := btrim(substr(e, 2, length(e) - 2));
  END LOOP;

  v_czesci := pg_temp.podziel(e, ' OR ');
  IF cardinality(v_czesci) > 1 THEN
    v_maska := 0;
    FOREACH v_czesc IN ARRAY v_czesci LOOP
      v_maska := v_maska | pg_temp.drogi(v_czesc, p_role);
    END LOOP;
    RETURN v_maska;
  END IF;

  v_czesci := pg_temp.podziel(e, ' WHERE ');
  IF e ~ '^SELECT ' AND cardinality(v_czesci) = 2 THEN
    RETURN pg_temp.drogi(v_czesci[2], p_role);
  END IF;
  IF e ~ '^EXISTS \(' THEN
    RETURN pg_temp.drogi(substr(e, 8), p_role);
  END IF;

  v_czesci := pg_temp.podziel(e, ' AND ');
  IF cardinality(v_czesci) > 1 THEN
    v_maska := 1;
    FOREACH v_czesc IN ARRAY v_czesci LOOP
      v_maska_czesci := pg_temp.drogi(v_czesc, p_role);
      v_suma := 0;
      FOR a IN 0..3 LOOP
        FOR b IN 0..3 LOOP
          IF (v_maska >> a) & 1 = 1 AND (v_maska_czesci >> b) & 1 = 1 THEN
            v_suma := v_suma | (1 << (a | b));
          END IF;
        END LOOP;
      END LOOP;
      v_maska := v_suma;
    END LOOP;
    RETURN v_maska;
  END IF;

  v_rola := e ~ ('\m(' || p_role || ')\(');
  -- Najemca to porównanie z najemcą sesji albo hosta, a nie samo słowo "tenant".
  v_najemca := e !~ '^NOT ' AND e ~ ' = '
    AND (e ~ '\m(current_tenant_id|public_tenant_id|_caller_tenant)\('
         OR e ~ 'FROM profiles\M.*auth\.uid\(\)');
  RETURN CASE
    WHEN v_rola THEN 2
    WHEN v_najemca THEN 4
    ELSE 1
  END;
END $$;

CREATE FUNCTION pg_temp.polityki_bez_najemcy()
RETURNS TABLE (tabela text, polityka text, miejsce text) LANGUAGE sql STABLE AS $$
  WITH r AS (SELECT string_agg(nazwa, '|') AS role FROM funkcja_roli),
  w AS (
    SELECT p.tablename::text AS tabela, p.policyname::text AS polityka, x.miejsce, x.warunek
      FROM pg_policies p
     CROSS JOIN LATERAL (VALUES ('USING', p.qual), ('WITH CHECK', p.with_check)) AS x(miejsce, warunek)
     WHERE p.schemaname IN ('public', 'storage')
       AND p.permissive = 'PERMISSIVE'
       AND x.warunek IS NOT NULL
  )
  SELECT w.tabela, w.polityka, w.miejsce
    FROM w CROSS JOIN r
   WHERE pg_temp.drogi(w.warunek, r.role) & 2 <> 0
$$;

-- ── 1. Bramka ────────────────────────────────────────────────────────────────
SELECT is_empty(
  $$SELECT b.tabela || ': ' || b.polityka || ' [' || b.miejsce || ']' AS rola_bez_warunku_najemcy
      FROM pg_temp.polityki_bez_najemcy() b
     WHERE NOT EXISTS (SELECT 1 FROM wyjatek w WHERE w.tabela = b.tabela AND w.polityka = b.polityka)
     ORDER BY 1$$,
  'żadna polityka nie wpuszcza po samej roli, bez warunku najemcy');

-- ── 2. Lista wyjątków nie zostaje na zapas ───────────────────────────────────
SELECT is_empty(
  $$SELECT w.tabela || ': ' || w.polityka AS zbedny_wyjatek
      FROM wyjatek w
     WHERE NOT EXISTS (SELECT 1 FROM pg_temp.polityki_bez_najemcy() b
                        WHERE b.tabela = w.tabela AND b.polityka = w.polityka)
     ORDER BY 1$$,
  'każdy wyjątek opisuje politykę, która istnieje i nadal go potrzebuje');

-- ── 3. Nowa funkcja roli nie ominie rozbioru ─────────────────────────────────
SELECT is_empty(
  $$SELECT DISTINCT p.proname AS nieznana_funkcja_roli
      FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.prosrc ~ '\m(user_roles|has_role|is_staff|is_super_admin|is_admin_or_editor|is_platform_admin)\M'
       AND p.proname NOT IN (SELECT nazwa FROM funkcja_roli UNION ALL SELECT nazwa FROM funkcja_z_najemca)
       AND EXISTS (SELECT 1 FROM pg_policies q
                    WHERE q.schemaname IN ('public', 'storage')
                      AND COALESCE(q.qual, '') || ' ' || COALESCE(q.with_check, '') ~ ('\m' || p.proname || '\('))
     ORDER BY 1$$,
  'każda funkcja roli użyta w politykach jest na jednej z dwóch list powyżej');

-- ── 4. Bramka naprawdę coś ogląda ────────────────────────────────────────────
SELECT cmp_ok(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname IN ('public', 'storage')
      AND COALESCE(qual, '') || COALESCE(with_check, '') ~ '\m(has_role|is_staff|is_super_admin)\('),
  '>', 200,
  'baza ma polityki z rolami, więc zielony wynik nie bierze się z pustego katalogu');

-- ── 5-6. Próba własna: złe polityki wykryte, dobre przepuszczone ─────────────
CREATE TABLE public.rls_gate_proba (id uuid, tenant_id uuid, post_id uuid, owner_id uuid);
CREATE POLICY zla_or ON public.rls_gate_proba USING (
  (tenant_id = public.current_tenant_id() AND public.has_role(auth.uid(), 'admin')) OR public.is_super_admin());
CREATE POLICY zla_or_w_initplan ON public.rls_gate_proba USING (
  (tenant_id = (SELECT public.current_tenant_id()) AND (SELECT public.is_staff())) OR (SELECT public.is_super_admin()));
CREATE POLICY zla_sam_check ON public.rls_gate_proba FOR UPDATE
  USING (tenant_id = public.current_tenant_id() AND public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY zla_sama_rola ON public.rls_gate_proba FOR SELECT USING (public.is_super_admin());
CREATE POLICY zla_not ON public.rls_gate_proba USING (
  NOT (tenant_id = public.current_tenant_id()) AND public.is_super_admin());
CREATE POLICY zla_case ON public.rls_gate_proba USING (
  CASE WHEN public.is_super_admin() THEN true ELSE tenant_id = public.current_tenant_id() END);
CREATE POLICY zla_najemca_wiersza ON public.rls_gate_proba USING (
  EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND p.tenant_id = rls_gate_proba.tenant_id)
  AND public.is_staff());
CREATE POLICY dobra ON public.rls_gate_proba USING (
  tenant_id = (SELECT public.current_tenant_id())
  AND (public.has_role(auth.uid(), 'admin') OR (SELECT public.is_super_admin())));
CREATE POLICY dobra_rozdzielona ON public.rls_gate_proba USING (
  (tenant_id = public.current_tenant_id() AND public.is_staff())
  OR (public.is_super_admin() AND tenant_id = public.current_tenant_id()) OR owner_id = auth.uid());
CREATE POLICY dobra_przez_wpis ON public.rls_gate_proba USING (
  public.is_staff() AND EXISTS (
    SELECT 1 FROM public.posts p WHERE p.id = post_id AND p.tenant_id = public.current_tenant_id()));
CREATE POLICY dobra_restrykcyjna ON public.rls_gate_proba AS RESTRICTIVE USING (public.is_super_admin());

SELECT is(
  (SELECT string_agg(DISTINCT polityka || ' ' || miejsce, ', ' ORDER BY polityka || ' ' || miejsce)
     FROM pg_temp.polityki_bez_najemcy() WHERE tabela = 'rls_gate_proba'),
  'zla_case USING, zla_najemca_wiersza USING, zla_not USING, zla_or USING, zla_or_w_initplan USING, '
  'zla_sam_check WITH CHECK, zla_sama_rola USING',
  'bramka wykrywa każdy zły kształt i nie zgłasza dobrych');
SELECT is(
  (SELECT string_agg(pg_temp.drogi(q.qual, 'is_super_admin|has_role|is_staff')::text, ' ' ORDER BY q.policyname)
     FROM pg_policies q WHERE q.tablename = 'rls_gate_proba' AND q.policyname LIKE 'dobra%'
      AND q.permissive = 'PERMISSIVE'),
  '8 8 9',
  'dobre polityki: rola zawsze razem z najemcą (9 = dodatkowo droga właściciela wiersza)');

SELECT * FROM finish();
ROLLBACK;
