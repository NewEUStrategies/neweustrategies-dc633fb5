-- migrations-mirror: supabase/migrations/20261224230000_chat_tier_entitlement_single_source.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- pg-harness: exclude
-- (harness klubów nie ma `organization_seats` ani `expert_inmails`; zachowanie
-- sprawdza pgTAP: chat_access_rules_test.sql)
--
-- Czat: jedno źródło prawdy o progu członkostwa.
--
-- DLACZEGO:
--  1. Bramki czatu (`my_effective_tier_features`, `my_expert_request_quota`,
--     `is_vip_user`) liczyły próg inaczej niż reszta serwisu
--     (`current_membership_tier`, `user_has_tier_feature`): pomijały miejsca
--     w organizacji. Osoba z miejscem Zespołu, Partnera albo Enterprise
--     widziała aktywny czat, a serwer odpowiadał `chat: tier disabled`.
--  2. Te same trzy funkcje nie patrzyły na koniec opłaconego okresu.
--     Dostawca płatności zostawia zakończoną subskrypcję ze statusem `active`
--     i samą datą `current_period_end`, więc czat, kręgi i zapytania do
--     ekspertów działały po wygaśnięciu planu bez końca.
--
-- CO SIĘ ZMIENIA:
--  * `_effective_tier_keys(najemca, osoba)` zwraca wszystkie obowiązujące progi
--    osoby: subskrypcja w opłaconym okresie, ważne nadanie, aktywne miejsce
--    w ważnej organizacji. Reguła jest 1:1 z `_membership_tier_for_user`;
--  * trzy funkcje bramek czytają progi wyłącznie stamtąd;
--  * miesięczna pula zapytań odnawia się o północy czasu polskiego, a nie UTC.
--
-- PULA ZAPYTAŃ = CENNIK. Decyzja właściciela z 2026-12-24: Członek 1, Pro 3
-- miesięcznie, także u najemców istniejących. Progi miały te liczby zapisane od
-- początku, ale dawne flagi `chat_inmail_quota_2/5` podnosiły je do 2 i 5. Flagi
-- znikają razem z funkcją, która je zakładała; zostaje samo `expert_request_quota`.
--
-- MIEJSCE W ORGANIZACJI A OCHRONA ODBIORCY. `is_vip_user` decyduje także, czy do
-- osoby trzeba pisać przez zapytanie (`is_gated_recipient`). Miejsca celowo tu nie
-- ma: kilkudziesięcioosobowa organizacja stałaby się nieosiągalna dla własnej
-- sieci kontaktów. Prawo PISANIA wprost miejsce daje przez flagę progu
-- `chat_direct_gated`, więc korzyść z cennika działa.
--
-- IDEMPOTENTNA: CREATE OR REPLACE, DROP IF EXISTS, a aktualizacja omija progi bez
-- dawnych flag. BLOKADY: kilkanaście wierszy `membership_tiers`.

CREATE OR REPLACE FUNCTION public._effective_tier_keys(p_tenant uuid, p_user uuid)
RETURNS SETOF text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT mt.key
    FROM public.user_subscriptions us
    JOIN public.access_plans ap ON ap.id = us.plan_id AND ap.tenant_id = p_tenant
    JOIN public.membership_tiers mt
      ON mt.tenant_id = ap.tenant_id AND mt.key = ap.tier_key AND mt.active
   WHERE us.user_id = p_user
     AND us.status = 'active'
     AND (us.current_period_end IS NULL OR us.current_period_end > now())
  UNION
  SELECT mt.key
    FROM public.membership_grants mg
    JOIN public.membership_tiers mt
      ON mt.tenant_id = mg.tenant_id AND mt.key = mg.tier_key AND mt.active
   WHERE mg.tenant_id = p_tenant
     AND mg.user_id = p_user
     AND mg.revoked_at IS NULL
     AND mg.starts_at <= now()
     AND (mg.expires_at IS NULL OR mg.expires_at > now())
  UNION
  SELECT mt.key
    FROM public.organization_seats os
    JOIN public.member_organizations mo ON mo.id = os.org_id AND mo.tenant_id = p_tenant
    JOIN public.membership_tiers mt
      ON mt.tenant_id = mo.tenant_id AND mt.key = mo.tier_key AND mt.active
   WHERE os.user_id = p_user
     AND (os.status = 'active'
          OR (os.status = 'grace' AND (os.grace_until IS NULL OR os.grace_until > now())))
     AND mo.status = 'active'
     AND mo.starts_at <= now()
     AND (mo.expires_at IS NULL OR mo.expires_at > now())
$function$;

COMMENT ON FUNCTION public._effective_tier_keys(uuid, uuid) IS
  'Obowiązujące progi osoby u najemcy: subskrypcja, nadanie i miejsce w organizacji. Jedyne źródło progu dla bramek czatu.';
REVOKE ALL ON FUNCTION public._effective_tier_keys(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._effective_tier_keys(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.my_effective_tier_features()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(jsonb_object_agg(feat.key, true), '{}'::jsonb)
    FROM public.profiles me
    CROSS JOIN LATERAL public._effective_tier_keys(me.tenant_id, me.id) AS k(tier_key)
    JOIN public.membership_tiers mt
      ON mt.tenant_id = me.tenant_id AND mt.key = k.tier_key
    CROSS JOIN LATERAL jsonb_each(COALESCE(mt.features, '{}'::jsonb)) AS feat(key, value)
   WHERE me.id = auth.uid()
     AND feat.value = 'true'::jsonb
$function$;

CREATE OR REPLACE FUNCTION public.is_vip_user(_uid uuid, _tenant uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT _uid IS NOT NULL AND _tenant IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.membership_grants g
       WHERE g.user_id = _uid
         AND g.tenant_id = _tenant
         AND g.revoked_at IS NULL
         AND g.starts_at <= now()
         AND (g.expires_at IS NULL OR g.expires_at > now())
         AND g.tier_key IN ('vip','corporate','partner','partner_general','presidents_circle')
    ) OR EXISTS (
      SELECT 1 FROM public.user_subscriptions us
        JOIN public.access_plans ap ON ap.id = us.plan_id
       WHERE us.user_id = _uid
         AND us.tenant_id = _tenant
         AND ap.tenant_id = _tenant
         AND us.status = 'active'
         AND (us.current_period_end IS NULL OR us.current_period_end > now())
         AND ap.tier_key IN ('vip','corporate','partner','partner_general','presidents_circle')
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.my_expert_request_quota()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_tenant uuid;
  v_direct boolean := false;
  v_quota  integer := 0;
  v_used   integer := 0;
BEGIN
  SELECT p.tenant_id INTO v_tenant FROM public.profiles p WHERE p.id = v_uid;
  IF v_uid IS NULL OR v_tenant IS NULL THEN
    RETURN jsonb_build_object('quota', 0, 'used', 0, 'remaining', 0,
                              'unlimited', false, 'direct', false);
  END IF;

  SELECT
    COALESCE(bool_or(COALESCE((mt.features ->> 'chat_direct_gated')::boolean, false)), false),
    COALESCE(max(NULLIF(mt.features ->> 'expert_request_quota', '')::integer), 0)
  INTO v_direct, v_quota
  FROM public._effective_tier_keys(v_tenant, v_uid) AS k(tier_key)
  JOIN public.membership_tiers mt
    ON mt.tenant_id = v_tenant AND mt.key = k.tier_key;

  IF public.is_super_admin(v_uid) OR public.is_expert_user(v_uid, v_tenant) THEN
    v_direct := true;
  END IF;

  SELECT count(*) INTO v_used
    FROM public.expert_inmails ei
   WHERE ei.sender_id = v_uid
     AND ei.tenant_id = v_tenant
     AND ei.created_at >=
         date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw') AT TIME ZONE 'Europe/Warsaw';

  IF v_direct THEN
    RETURN jsonb_build_object('quota', 100000, 'used', v_used, 'remaining', 100000,
                              'unlimited', true, 'direct', true);
  END IF;
  RETURN jsonb_build_object('quota', v_quota, 'used', v_used,
                            'remaining', GREATEST(v_quota - v_used, 0),
                            'unlimited', false, 'direct', false);
END $function$;

COMMENT ON FUNCTION public.my_expert_request_quota() IS
  'Miesięczna pula zapytań do eksperta (quota/used/remaining/unlimited/direct) u najemcy osoby. Pula = największe features.expert_request_quota z obowiązujących progów.';

-- Próg z samą flagą, bez liczby, dostaje liczbę z cennika. Liczby wpisanej
-- w panelu nic nie zmienia.
UPDATE public.membership_tiers mt
   SET features = CASE
         WHEN mt.features ? 'expert_request_quota' THEN '{}'::jsonb
         WHEN mt.features -> 'chat_inmail_quota_5' = 'true'::jsonb THEN '{"expert_request_quota": 3}'::jsonb
         WHEN mt.features -> 'chat_inmail_quota_2' = 'true'::jsonb THEN '{"expert_request_quota": 1}'::jsonb
         ELSE '{}'::jsonb
       END || (mt.features - 'chat_inmail_quota_5' - 'chat_inmail_quota_2')
 WHERE mt.features ?| ARRAY['chat_inmail_quota_5', 'chat_inmail_quota_2'];

DROP FUNCTION IF EXISTS public.seed_chat_tier_flags(uuid);
