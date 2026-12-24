-- pgTAP: katalog członków z warstwą z bramek (20261224103400) i nadania
-- stronami (20261224103500).
--
-- CO PRZYPINA:
--   * warstwa wiersza = `_membership_tier_for_user` (subskrypcja `pending` nie
--     daje warstwy, miejsce w organizacji daje, nadanie wygasłe nie daje);
--   * podstawa: grant / subscription / organization / default;
--   * filtr warstwy działa w bazie: osoba spoza pierwszej strony jest
--     znaleziona, a `total` liczy osoby po filtrze;
--   * szukany tekst nie jest wzorcem (`%`, `_`);
--   * wpłaty: live, bez mock, minus zwroty, waluta ostatniej wpłaty pierwsza;
--   * nadania: liczniki stanów z całej tabeli, aktywne bez wygasłych, strony;
--   * najemca z sesji, redaktor i anon bez dostępu.
--
-- Uruchamianie: PGTAP_DIR=... PGTAP_PORT=... bash scripts/pgtap-local/run.sh test members_directory_tier
BEGIN;
SELECT plan(24);

ALTER TABLE auth.users DISABLE TRIGGER USER;
INSERT INTO public.tenants (id, slug, name) VALUES
  ('3e3b0000-0000-4000-8000-0000000000a0', 'katalog-a', 'Katalog A'),
  ('3e3b0000-0000-4000-8000-0000000000b0', 'katalog-b', 'Katalog B');
DELETE FROM public.membership_tiers WHERE tenant_id = '3e3b0000-0000-4000-8000-0000000000a0';
INSERT INTO public.membership_tiers (tenant_id, key, name_pl, name_en, rank, is_default, active) VALUES
  ('3e3b0000-0000-4000-8000-0000000000a0', 'reader', 'Czytelnik', 'Reader', 0, true, true),
  ('3e3b0000-0000-4000-8000-0000000000a0', 'plus', 'Plus', 'Plus', 10, false, true),
  ('3e3b0000-0000-4000-8000-0000000000a0', 'biznes', 'Biznes', 'Business', 20, false, true);
INSERT INTO public.access_plans (id, tenant_id, name_pl, name_en, tier_key, price_cents, currency) VALUES
  ('3e3b0000-0000-4000-8000-0000000000f1', '3e3b0000-0000-4000-8000-0000000000a0', 'Plus', 'Plus', 'plus', 3900, 'PLN');

INSERT INTO auth.users (id, email)
SELECT ('3e3b0000-0000-4000-8000-0000000' || lpad(n::text, 5, '0'))::uuid, 'osoba' || n || '@katalog.test'
  FROM generate_series(1, 60) n;
INSERT INTO public.profiles (id, email, display_name, tenant_id, created_at)
SELECT ('3e3b0000-0000-4000-8000-0000000' || lpad(n::text, 5, '0'))::uuid, 'osoba' || n || '@katalog.test',
       CASE n WHEN 7 THEN 'Sto % Pewny' ELSE 'Osoba ' || n END,
       CASE WHEN n = 60 THEN '3e3b0000-0000-4000-8000-0000000000b0' ELSE '3e3b0000-0000-4000-8000-0000000000a0' END::uuid,
       now() - make_interval(days => n)
  FROM generate_series(1, 60) n;
INSERT INTO public.user_roles (user_id, role, tenant_id) VALUES
  ('3e3b0000-0000-4000-8000-000000000001', 'admin', '3e3b0000-0000-4000-8000-0000000000a0'),
  ('3e3b0000-0000-4000-8000-000000000002', 'editor', '3e3b0000-0000-4000-8000-0000000000a0'),
  ('3e3b0000-0000-4000-8000-000000000060', 'admin', '3e3b0000-0000-4000-8000-0000000000b0');

CREATE FUNCTION pg_temp.o(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('3e3b0000-0000-4000-8000-0000000' || lpad(n::text, 5, '0'))::uuid $$;

-- 3: subskrypcja pending; 40: aktywna (daleko poza pierwszą stroną).
INSERT INTO public.user_subscriptions (tenant_id, user_id, plan_id, status, current_period_end) VALUES
  ('3e3b0000-0000-4000-8000-0000000000a0', pg_temp.o(3), '3e3b0000-0000-4000-8000-0000000000f1', 'pending', now() + interval '20 days'),
  ('3e3b0000-0000-4000-8000-0000000000a0', pg_temp.o(40), '3e3b0000-0000-4000-8000-0000000000f1', 'active', now() + interval '20 days');
-- 45: miejsce w organizacji z warstwą biznes.
INSERT INTO public.member_organizations (id, tenant_id, name, tier_key, status, starts_at)
VALUES ('3e3b0000-0000-4000-8000-0000000000c1', '3e3b0000-0000-4000-8000-0000000000a0', 'Firma', 'biznes', 'active', now() - interval '5 days');
INSERT INTO public.organization_seats (tenant_id, org_id, invited_email, user_id, status)
VALUES ('3e3b0000-0000-4000-8000-0000000000a0', '3e3b0000-0000-4000-8000-0000000000c1', 'osoba45@katalog.test', pg_temp.o(45), 'active');
-- 4: nadanie aktywne, 5: wygasłe, 6: zaplanowane, 8: cofnięte.
INSERT INTO public.membership_grants (tenant_id, user_id, tier_key, source, starts_at, expires_at, revoked_at, created_at) VALUES
  ('3e3b0000-0000-4000-8000-0000000000a0', pg_temp.o(4), 'plus', 'coupon', now() - interval '3 days', NULL, NULL, now() - interval '3 days'),
  ('3e3b0000-0000-4000-8000-0000000000a0', pg_temp.o(5), 'plus', 'manual', now() - interval '30 days', now() - interval '1 day', NULL, now() - interval '30 days'),
  ('3e3b0000-0000-4000-8000-0000000000a0', pg_temp.o(6), 'plus', 'manual', now() + interval '3 days', NULL, NULL, now() - interval '1 day'),
  ('3e3b0000-0000-4000-8000-0000000000a0', pg_temp.o(8), 'plus', 'manual', now() - interval '9 days', NULL, now(), now() - interval '9 days');

SELECT set_config('request.jwt.claim.role', 'service_role', true);
INSERT INTO public.payment_orders (tenant_id, user_id, kind, status, amount_cents, refunded_amount_cents, currency, provider, environment, paid_at) VALUES
  ('3e3b0000-0000-4000-8000-0000000000a0', pg_temp.o(4), 'subscription', 'paid', 10000, 4000, 'EUR', 'stripe', 'live', now() - interval '2 days'),
  ('3e3b0000-0000-4000-8000-0000000000a0', pg_temp.o(4), 'subscription', 'paid', 3900, 0, 'PLN', 'stripe', 'live', now() - interval '1 day'),
  ('3e3b0000-0000-4000-8000-0000000000a0', pg_temp.o(4), 'subscription', 'paid', 99900, 0, 'PLN', 'stripe', 'sandbox', now());

CREATE FUNCTION pg_temp.jako(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.o(n), 'role', 'authenticated')::text, true) $$;
CREATE FUNCTION pg_temp.wiersz(n integer) RETURNS jsonb LANGUAGE sql AS $$
  SELECT x FROM jsonb_array_elements(public.admin_members_directory('osoba' || n || '@', NULL, 25, 0)->'rows') x
   WHERE x->>'user_id' = pg_temp.o(n)::text $$;
SELECT pg_temp.jako(1);

SELECT is(public.admin_members_directory()->>'total', '59', 'cały najemca, bez osób drugiego');
SELECT is(jsonb_array_length(public.admin_members_directory()->'rows'), 25, 'strona 25 osób');
SELECT is(pg_temp.wiersz(3)->>'tier_key', 'reader', 'subskrypcja pending nie daje warstwy');
SELECT is(pg_temp.wiersz(3)->>'subscription_status', 'pending', '...ale jej stan jest widoczny');
SELECT is((pg_temp.wiersz(40)->>'tier_key') || '/' || (pg_temp.wiersz(40)->>'tier_source'), 'plus/subscription', 'aktywna subskrypcja');
SELECT is((pg_temp.wiersz(45)->>'tier_key') || '/' || (pg_temp.wiersz(45)->>'tier_source'), 'biznes/organization', 'miejsce w organizacji');
SELECT is((pg_temp.wiersz(4)->>'tier_source') || '/' || (pg_temp.wiersz(4)->>'grant_source'), 'grant/coupon', 'nadanie z kuponu');
SELECT is((pg_temp.wiersz(5)->>'tier_key') || '/' || (pg_temp.wiersz(5)->>'tier_source'), 'reader/default', 'nadanie wygasłe nie daje warstwy');
SELECT is((SELECT count(*)::integer FROM generate_series(1, 59) n
            WHERE pg_temp.wiersz(n)->>'tier_key' IS DISTINCT FROM
                  COALESCE(public._membership_tier_for_user('3e3b0000-0000-4000-8000-0000000000a0', pg_temp.o(n)), 'reader')),
  0, 'każdy wiersz ma dokładnie warstwę z funkcji bramek');

SELECT is(public.admin_members_directory(NULL, 'biznes')->>'total', '1', 'filtr warstwy: licznik po filtrze');
SELECT is(public.admin_members_directory(NULL, 'biznes')->'rows'->0->>'user_id', pg_temp.o(45)::text,
  'filtr znajduje osobę spoza pierwszej strony');
SELECT is(public.admin_members_directory(NULL, 'plus')->>'total', '2', 'plus: subskrypcja i nadanie, bez pending i wygasłych');
SELECT is(public.admin_members_directory(NULL, 'reader')->>'total', '56', 'warstwa domyślna = reszta osób');
SELECT is(jsonb_array_length(public.admin_members_directory(NULL, 'reader', 25, 50)->'rows'), 6, 'ostatnia strona filtra domyślnego');
SELECT is(public.admin_members_directory('%')->>'total', '1', 'znak % jest tekstem, nie wzorcem');

SELECT is(pg_temp.wiersz(4)->'payments',
  '[{"currency": "PLN", "net_minor": 3900}, {"currency": "EUR", "net_minor": 6000}]'::jsonb,
  'wpłaty: live, minus zwroty, waluta ostatniej wpłaty pierwsza');
SELECT is(pg_temp.wiersz(4)->>'payments_count', '2', 'liczba wpłat bez piaskownicy');

SELECT is(public.admin_membership_grants_page()->'counts',
  '{"active": 1, "expired": 1, "revoked": 1, "scheduled": 1}'::jsonb, 'nadania: aktywne nie obejmują wygasłych ani zaplanowanych');
SELECT is(public.admin_membership_grants_page('expired')->'rows'->0->>'user_id', pg_temp.o(5)::text, 'filtr stanu');
SELECT is(public.admin_membership_grants_page(NULL, 3, 3)->>'total', '4', 'strona druga zna całość');
SELECT is(jsonb_array_length(public.admin_membership_grants_page(NULL, 3, 3)->'rows'), 1, 'strona druga ma resztę');

SELECT pg_temp.jako(60);
SELECT is(public.admin_members_directory()->>'total', '1', 'drugi najemca widzi tylko siebie');
SELECT pg_temp.jako(2);
SELECT throws_ok($$SELECT public.admin_members_directory()$$, '42501', NULL, 'redaktor: brak uprawnień, nie pusta lista');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_members_directory(text, text, integer, integer)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.admin_membership_grants_page(text, integer, integer)', 'EXECUTE'),
  'anon bez EXECUTE');

SELECT * FROM finish();
ROLLBACK;
