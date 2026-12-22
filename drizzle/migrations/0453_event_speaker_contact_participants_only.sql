-- migrations-mirror: supabase/migrations/20261222170400_event_speaker_contact_participants_only.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Karta prelegenta: e-mail i telefon tylko dla uczestników tego wydarzenia.
--
-- PRZYCZYNA. Przełączniki w „Mój profil" na stronie wydarzenia nazywają się „Pokaż e-mail
--   uczestnikom" i „Pokaż telefon uczestnikom". `event_speaker_detail` sprawdzała tylko, czy są
--   włączone, a może ją wołać każdy, także bez logowania. Kontakt prelegenta widział więc cały
--   internet, choć zgoda mówi o uczestnikach.
-- ROZWIĄZANIE. Kontakt dostaje uczestnik TEGO wydarzenia. Uczestnikiem jest osoba z potwierdzonym
--   i, jeśli trzeba, opłaconym zgłoszeniem (`_event_meeting_caller_registration`, reguła listy
--   uczestników) albo zapisana jednym kliknięciem (`event_rsvps` = `going`). To drugie jest domyślnym
--   trybem wydarzenia i nie tworzy zgłoszenia, a materiały i sekcje strony już je uznają.
--   Zgłoszenie ma pierwszeństwo: anulowane, odrzucone, oczekujące albo nieopłacone nie otworzy
--   kontaktu przez zapis, który po nim został.
--   Blokada między nią a prelegentem ukrywa kontakt w obie strony, tak jak na liście.
--   Biogram i profile społecznościowe zostają publiczne, bo prelegent jest zapowiedziany publicznie.
-- CO ZOSTAJE BEZ ZMIAN. Podgląd w studiu wymaga administratora najemcy i dalej szanuje przełączniki.
--   Odmowa nie jest błędem: pole ma wartość null, jak przy wyłączonym przełączniku.
--   Reguła Chatham House nie zmienia wyniku: zamyka listę obecnych, a prelegent jest jawny.
-- Danych nie zmienia. Bezpieczna do ponownego uruchomienia.

CREATE OR REPLACE FUNCTION public.event_speaker_detail(p_event_id uuid, p_speaker_profile_id uuid, p_preview boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_tenant uuid; v_attendee boolean; v_result jsonb;
BEGIN
  IF p_preview THEN
    v_tenant := public.assert_event_admin_tenant();
  ELSE
    v_tenant := public.public_tenant_id();
  END IF;
  IF v_tenant IS NULL THEN RETURN NULL; END IF;
  v_attendee := public._event_meeting_caller_registration(v_tenant, p_event_id) IS NOT NULL
    OR (EXISTS (SELECT 1 FROM public.event_rsvps rs
                 WHERE rs.tenant_id = v_tenant AND rs.event_id = p_event_id
                   AND rs.user_id = auth.uid() AND rs.status = 'going')
        -- Zapis jednym kliknieciem liczy sie tylko wtedy, gdy nie ma zgloszenia; inaczej rozstrzyga ono.
        AND NOT EXISTS (SELECT 1 FROM public.event_registrations r
                          JOIN public.event_people p ON p.id = r.person_id AND p.tenant_id = r.tenant_id
                         WHERE r.tenant_id = v_tenant AND r.event_id = p_event_id
                           AND p.user_id = auth.uid()));
  SELECT jsonb_build_object(
    'bio_pl', COALESCE(NULLIF(btrim(sp.bio_pl), ''), NULLIF(btrim(pe.bio_pl), ''), ap.bio_pl),
    'bio_en', COALESCE(NULLIF(btrim(sp.bio_en), ''), NULLIF(btrim(pe.bio_en), ''), ap.bio_en),
    'social_links', jsonb_strip_nulls(COALESCE(pe.social_links, '{}'::jsonb) || jsonb_build_object(
      'linkedin', COALESCE(NULLIF(ap.linkedin_url, ''), pe.social_links->>'linkedin'),
      'x', COALESCE(NULLIF(ap.x_url, ''), pe.social_links->>'x'),
      'facebook', COALESCE(NULLIF(ap.facebook_url, ''), pe.social_links->>'facebook'),
      'instagram', COALESCE(NULLIF(ap.instagram_url, ''), pe.social_links->>'instagram'),
      'website', COALESCE(NULLIF(ap.website_url, ''), pe.social_links->>'website', NULLIF(pe.social_profile_url, ''))
    )),
    'email', CASE WHEN pe.email_visible AND who.sees_contact THEN NULLIF(btrim(pe.email), '') END,
    'phone', CASE WHEN pe.phone_visible AND who.sees_contact THEN NULLIF(btrim(pe.phone), '') END
  ) INTO v_result
  FROM public.speaker_profiles sp
  JOIN public.events e ON e.id = p_event_id AND e.tenant_id = sp.tenant_id
  LEFT JOIN public.event_people pe ON pe.id = sp.person_id AND pe.tenant_id = sp.tenant_id
  LEFT JOIN public.author_profiles_public ap ON ap.user_id = sp.user_id AND ap.tenant_id = sp.tenant_id
  -- Podglad organizatora pokazuje karte taka, jaka zobaczy uczestnik.
  CROSS JOIN LATERAL (
    SELECT p_preview OR (v_attendee AND NOT public.is_blocked_pair(auth.uid(), pe.user_id)) AS sees_contact
  ) who
  WHERE sp.id = p_speaker_profile_id AND sp.tenant_id = v_tenant AND sp.is_public
    AND (p_preview OR e.status = 'published')
    AND (EXISTS (SELECT 1 FROM public.event_speaker_entries en WHERE en.event_id = e.id AND en.tenant_id = v_tenant AND en.speaker_profile_id = sp.id)
      OR EXISTS (SELECT 1 FROM public.event_speakers es WHERE es.event_id = e.id AND es.user_id = sp.user_id));
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.event_speaker_detail(uuid, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_speaker_detail(uuid, uuid, boolean) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.event_speaker_detail(uuid, uuid, boolean) IS
  'On-demand event speaker details: public tenant and published event; preview requires same-tenant event admin. Bio and links are public. E-mail and phone need event_people.email_visible / phone_visible AND a caller who takes part in this event (confirmed registration, or RSVP going without any registration), not blocked with the speaker. No author contact e-mail (20260730120000).';
