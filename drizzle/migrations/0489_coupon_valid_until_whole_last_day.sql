-- migrations-mirror: supabase/migrations/20261224111200_coupon_valid_until_whole_last_day.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Kupony: istniejące kody z datą „ważne do" działają do końca tego dnia
-- (decyzja właściciela po audycie panelu, 2026-12-24).
--
-- Defekt. Formularz kuponu i kampanii zapisywał północ OTWIERAJĄCĄ wybrany dzień, więc kod
-- „ważny do 31 grudnia" gasł 31 grudnia o 00:00. Nowy panel zapisuje już 23:59:59.999
-- (`localDayEndIso`); ta migracja wyrównuje wiersze założone wcześniej.
--
-- Zakres.
--   * Tylko równa północ czasu warszawskiego, czyli ślad po wyborze samej daty. Kody z godziną
--     (np. retencyjne: teraz + pełne doby) zostają bez zmian.
--   * Kody biletowe (event_ids, ticket_type_ids, package_ids) mają pole z godziną, więc północ
--     jest tam świadomym wyborem i też zostaje.
--   * Tylko kody, które po przesunięciu jeszcze działają. Dawno wygasłych nie ruszamy, żeby nie
--     zmieniać historii i nie wysyłać zbędnych zdarzeń `coupon.changed.v1`.
--
-- Bezpieczne do ponownego wykonania: przesunięta data nie jest już północą.

UPDATE public.b2b_coupons
   SET valid_until = ((valid_until AT TIME ZONE 'Europe/Warsaw')
                      + interval '1 day' - interval '1 millisecond') AT TIME ZONE 'Europe/Warsaw'
 WHERE (valid_until AT TIME ZONE 'Europe/Warsaw')::time = time '00:00'
   AND ((valid_until AT TIME ZONE 'Europe/Warsaw') + interval '1 day') AT TIME ZONE 'Europe/Warsaw' > now()
   AND cardinality(event_ids) = 0
   AND cardinality(COALESCE(ticket_type_ids, '{}')) = 0
   AND cardinality(COALESCE(package_ids, '{}')) = 0;

UPDATE public.b2b_coupon_campaigns
   SET valid_until = ((valid_until AT TIME ZONE 'Europe/Warsaw')
                      + interval '1 day' - interval '1 millisecond') AT TIME ZONE 'Europe/Warsaw'
 WHERE (valid_until AT TIME ZONE 'Europe/Warsaw')::time = time '00:00'
   AND ((valid_until AT TIME ZONE 'Europe/Warsaw') + interval '1 day') AT TIME ZONE 'Europe/Warsaw' > now();
