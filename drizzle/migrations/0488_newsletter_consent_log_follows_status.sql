-- migrations-mirror: supabase/migrations/20261225104100_newsletter_consent_log_follows_status.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- REJESTR ZGÓD NEWSLETTERA IDZIE ZA STANEM ZAPISU
--
-- DEFEKT (audyt 24.12.2026). `newsletter_to_lead` zapisywał w `crm_consent_log`
-- „tak" przy KAŻDYM INSERT - także osoby oczekującej na potwierdzenie i osoby
-- wstawionej od razu jako wypisana (import). Rejestr mówił „zgoda", a lista
-- „brak zapisu". `tg_newsletter_consents_log` robił to samo przy ponownym
-- zapisie, który nie został jeszcze potwierdzony.
--
-- ZMIANA. Wpis powstaje, gdy adres jest zapisany: przy INSERT ze statusem
-- `subscribed` albo przy potwierdzeniu oczekującego. Treść, wersja, źródło i
-- pominięcie kluczy pomiaru - bez zmian. Historycznych wpisów nie ruszamy:
-- rejestr to dowód, a nie stan.

CREATE OR REPLACE FUNCTION public.newsletter_to_lead()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c_fallback constant text := 'Zapisuję się do newslettera i akceptuję otrzymywanie wiadomości marketingowych.';
  v_ua   text;
  v_ip   text;
  v_n    integer;
BEGIN
  PERFORM public.crm_upsert_lead(
    NEW.tenant_id, NEW.email, NEW.first_name, NEW.last_name,
    NULL, NULL, true, (NEW.status = 'subscribed')
  );
  UPDATE public.crm_leads
     SET newsletter_status = NEW.status
   WHERE tenant_id = NEW.tenant_id AND email_norm = lower(NEW.email);

  -- Wpis „tak" powstaje, gdy osoba JEST zapisana: przy założeniu wiersza od razu
  -- zapisanego albo gdy oczekujący zapis zostaje potwierdzony. Przejście
  -- `unsubscribed -> subscribed` go nie daje: stare `consents` to zgoda, którą
  -- osoba wycofała (nowe pozycje dopisuje `tg_newsletter_consents_log`, decyzję
  -- personelu - `newsletter_subscriber_staff_restore`).
  IF NEW.status IN ('subscribed', 'confirmed')
     AND (TG_OP = 'INSERT' OR OLD.status = 'pending' OR (NEW.status = 'confirmed' AND OLD.status IS DISTINCT FROM 'confirmed')) THEN
    v_ua := NEW.user_agent;
    v_ip := CASE WHEN NEW.ip IS NULL THEN NULL ELSE host(NEW.ip) END;

    v_n := public._newsletter_log_consents(NEW.tenant_id, NEW.email, NEW.id, NEW.source_form_id, NEW.source_form_name,
                                           NEW.language, v_ip, v_ua, NEW.consents);
    IF v_n = 0 AND (jsonb_typeof(NEW.consents) IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.consents) = 0) THEN
      INSERT INTO public.crm_consent_log (
        tenant_id, email, source_type, source_id, form_id, form_name,
        consent_key, consent_text, consent_version, given, ip, user_agent, lang
      ) VALUES (
        NEW.tenant_id, NEW.email, 'newsletter'::public.crm_source_type, NEW.id,
        NEW.source_form_id, NEW.source_form_name,
        'newsletter', c_fallback, public._consent_text_version(c_fallback),
        true, v_ip, v_ua, NEW.language
      );
    END IF;
  END IF;

  RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION public.newsletter_to_lead() FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON FUNCTION public.newsletter_to_lead() IS
  'Newsletter -> CRM (I9d-Y2b): lead i status newslettera; wpisy rejestru zgód z consents (bez kluczy pomiaru) przy INSERT ze statusem subscribed i przy potwierdzeniu oczekującego (pending -> subscribed), zastępczy wpis newsletter tylko przy PUSTYM consents. Oczekujący i wypisani nie dostają wpisu „tak". Wyzwalacz.';

CREATE OR REPLACE FUNCTION public.tg_newsletter_consents_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_new jsonb;
BEGIN
  -- Bez zapisu nie ma zgody do odnotowania: pozycje oczekującego (albo
  -- wypisanego) wejdą do rejestru przy potwierdzeniu.
  IF NEW.status NOT IN ('subscribed', 'confirmed') THEN
    RETURN NULL;
  END IF;
  -- To przejście loguje w całości `newsletter_to_lead`.
  IF OLD.status = 'pending' OR (NEW.status = 'confirmed' AND OLD.status IS DISTINCT FROM 'confirmed') THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(NEW.consents) IS DISTINCT FROM 'array' THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(jsonb_agg(e.item ORDER BY e.ord), '[]'::jsonb) INTO v_new
    FROM jsonb_array_elements(NEW.consents) WITH ORDINALITY AS e(item, ord)
   WHERE NOT (jsonb_typeof(OLD.consents) = 'array' AND OLD.consents @> jsonb_build_array(e.item));
  PERFORM public._newsletter_log_consents(NEW.tenant_id, NEW.email, NEW.id, NEW.source_form_id, NEW.source_form_name,
                                          NEW.language, CASE WHEN NEW.ip IS NULL THEN NULL ELSE host(NEW.ip) END,
                                          NEW.user_agent, v_new);
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.tg_newsletter_consents_log() FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON FUNCTION public.tg_newsletter_consents_log() IS
  'Zgoda i pomiar (I9d-Y2): nowe pozycje consents ZAPISANEGO subskrybenta trafiają do rejestru zgód z wersją. Pozycje oczekującego i wypisanego czekają na potwierdzenie - przejście pending -> subscribed loguje newsletter_to_lead.';
