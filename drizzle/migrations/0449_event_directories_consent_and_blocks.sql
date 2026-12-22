-- migrations-mirror: supabase/migrations/20261222170000_event_directories_consent_and_blocks.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- events-harness: include
-- supabase/migrations/20261222170000_event_directories_consent_and_blocks.sql
--
-- Listy uczestników wydarzenia: jedna zgoda i jedna blokada dla obu powierzchni.
--
-- PRZYCZYNA. `event_attendees` pokazuje osobę dopiero, gdy konto jest widoczne
--   (`profiles.discoverable`) i osoba nie wypisała się z listy tego wydarzenia. Katalog giełdy
--   (`event_meeting_directory`) sprawdzał wyłącznie wypisanie się: oddawał nazwisko, konto
--   i zdjęcie osoby ukrytej, zdjęcie mimo `hide_avatar` oraz nazwiska przy regule Chatham House.
--   Żadna z list nie znała `user_blocks`, więc zablokowany widział osobę, która go zablokowała,
--   razem z e-mailem i telefonem, jeśli udostępniła je uczestnikom.
-- ROZWIĄZANIE.
--   * `event_meeting_directory`: te same warunki co `event_attendees`, zdjęcie według
--     `hide_avatar`, powód `chatham_house` bez wierszy, a w odpowiedzi stan własnej widoczności
--     (`my_discoverable`, `my_listed`), żeby ekran nie pisał „jesteś widoczny” osobie ukrytej.
--   * Obie listy podają `my_account_elsewhere`: zgłoszenie jest dowiązane do konta, które nie ma
--     profilu w tym najemcy. Bez tego ekran pisał „konto jest ukryte” osobie z widocznym kontem
--     i proponował przełącznik, który niczego tu nie zmieni.
--   * Obie listy pomijają parę z blokadą w dowolną stronę.
--   * Liczba przy Chatham House nie zależy od wyszukiwania, grupy ani blokad: filtr po nazwisku
--     potwierdzał obecność konkretnej osoby.
--   * `event_attendee_sessions` oddaje identyfikator zgłoszenia tylko uczestnikowi wydarzenia
--     i tylko dla osoby, którą ten uczestnik widzi na liście. Wcześniej niezalogowany dostawał
--     identyfikatory także ukrytych prelegentów. Identyfikator osoby, która zablokowała pytającego,
--     przy braku tej osoby na liście zdradzałby blokadę.
-- SKUTEK DLA ORGANIZATORA. Katalog giełdy pokaże mniej osób, bo `discoverable` jest domyślnie
--   wyłączone. Liczby zasięgu dokłada 20261222170200.
-- Danych nie zmienia. Bezpieczna do ponownego uruchomienia.

-- ---------------------------------------------------------------------------
-- 1. Czy zgłoszenie stoi na imiennej liście uczestników
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._event_registration_listed(
  _tenant uuid,
  _event_id uuid,
  _registration_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.event_registrations r
    JOIN public.events e
      ON e.id = r.event_id AND e.tenant_id = r.tenant_id
    JOIN public.event_people p
      ON p.id = r.person_id AND p.tenant_id = r.tenant_id
    JOIN public.profiles pr
      ON pr.id = p.user_id AND pr.tenant_id = r.tenant_id
    WHERE r.tenant_id = _tenant
      AND r.event_id = _event_id
      AND r.id = _registration_id
      AND r.status IN ('approved', 'attended')
      AND r.directory_opt_out = false
      AND pr.discoverable = true
      AND COALESCE(e.chatham_house, false) = false
  );
$function$;

REVOKE ALL ON FUNCTION public._event_registration_listed(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._event_registration_listed(uuid, uuid, uuid) TO service_role;

COMMENT ON FUNCTION public._event_registration_listed(uuid, uuid, uuid) IS
  'Czy zgloszenie stoi na imiennej liscie uczestnikow: przyjete, konto widoczne (profiles.discoverable), bez wypisania sie z listy, wydarzenie bez reguly Chatham House. Te same warunki co event_attendees i event_meeting_directory. Pomocnik wewnetrzny.';

-- ---------------------------------------------------------------------------
-- 2. Lista uczestników
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.event_attendees(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.public_tenant_id();
  v_uid uuid := auth.uid();
  v_slug text := NULLIF(btrim(COALESCE(p_payload->>'event_slug', '')), '');
  v_event_id uuid := NULLIF(p_payload->>'event_id', '')::uuid;
  v_q text := NULLIF(btrim(COALESCE(p_payload->>'q', '')), '');
  v_group_id uuid := NULLIF(p_payload->>'group_id', '')::uuid;
  v_limit integer := LEAST(GREATEST(COALESCE(NULLIF(p_payload->>'limit', '')::integer, 24), 1), 100);
  v_offset integer := GREATEST(COALESCE(NULLIF(p_payload->>'offset', '')::integer, 0), 0);
  v_event public.events;
  v_me uuid;
  v_chatham boolean := false;
  v_discoverable boolean := false;
  v_opt_out boolean := false;
  v_elsewhere boolean := false;
  v_blocked text;
  v_total integer := 0;
  v_rows jsonb := '[]'::jsonb;
  v_groups jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'auth_required: sign in to see who is attending'; END IF;
  IF v_tenant IS NULL OR (v_slug IS NULL AND v_event_id IS NULL) THEN RAISE EXCEPTION 'invalid_payload: event_slug or event_id is required'; END IF;
  SELECT e.* INTO v_event FROM public.events e WHERE e.tenant_id = v_tenant AND e.status = 'published'
    AND ((v_event_id IS NOT NULL AND e.id = v_event_id) OR (v_event_id IS NULL AND e.slug = v_slug));
  IF v_event.id IS NULL THEN RAISE EXCEPTION 'not_found: event does not exist'; END IF;
  v_chatham := COALESCE(v_event.chatham_house, false);
  v_me := public._event_meeting_caller_registration(v_tenant, v_event.id);
  IF v_me IS NULL THEN v_blocked := 'requester_not_participating'; END IF;
  IF v_me IS NOT NULL THEN
    SELECT r.directory_opt_out, COALESCE(pr.discoverable, false), pe.user_id IS NOT NULL AND pr.id IS NULL
      INTO v_opt_out, v_discoverable, v_elsewhere
    FROM public.event_registrations r JOIN public.event_people pe ON pe.id=r.person_id AND pe.tenant_id=r.tenant_id
    LEFT JOIN public.profiles pr ON pr.id=pe.user_id AND pr.tenant_id=r.tenant_id
    WHERE r.tenant_id=v_tenant AND r.id=v_me;
  END IF;
  IF v_blocked IS NULL THEN
    WITH listable AS (
      SELECT r.id registration_id, pe.last_name sort_last, pe.first_name sort_first,
        COALESCE(NULLIF(btrim(pr.display_name),''), NULLIF(btrim(concat_ws(' ',pr.first_name,pr.last_name)),''), btrim(concat_ws(' ',pe.first_name,pe.last_name))) name,
        COALESCE(NULLIF(btrim(pe.job_title),''),NULLIF(btrim(pr.job_title),'')) job_title,
        COALESCE(NULLIF(btrim(pe.company_text),''),co.name,NULLIF(btrim(pr.current_company),'')) company,
        pe.user_id, CASE WHEN pr.hide_avatar THEN NULL ELSE COALESCE(pe.photo_url,pr.avatar_url) END avatar_url,
        pr.slug profile_slug, co.logo_url company_logo_url, co.website company_website,
        CASE WHEN pe.email_visible THEN COALESCE(NULLIF(btrim(pe.email),''),NULLIF(btrim(pr.contact_email),'')) END email,
        CASE WHEN pe.phone_visible THEN COALESCE(NULLIF(btrim(pe.phone),''),NULLIF(btrim(pr.phone),'')) END phone,
        COALESCE(NULLIF(btrim(pe.industry),''),NULLIF(btrim(co.branch),'')) industry,
        COALESCE(NULLIF(btrim(pe.specialization),''),NULLIF(btrim(pr.specialization),'')) specialization,
        COALESCE(NULLIF(btrim(pe.seeking_pl),''),NULLIF(btrim(pr.seeking_pl),'')) seeking_pl,
        COALESCE(NULLIF(btrim(pe.seeking_en),''),NULLIF(btrim(pr.seeking_en),'')) seeking_en,
        COALESCE(NULLIF(btrim(pe.offering_pl),''),NULLIF(btrim(pr.offering_pl),'')) offering_pl,
        COALESCE(NULLIF(btrim(pe.offering_en),''),NULLIF(btrim(pr.offering_en),'')) offering_en,
        COALESCE(pe.social_links,'{}'::jsonb) social_links,
        COALESCE(NULLIF(btrim(pe.bio_pl),''),NULLIF(btrim(pr.bio_pl),'')) bio_pl,
        COALESCE(NULLIF(btrim(pe.bio_en),''),NULLIF(btrim(pr.bio_en),'')) bio_en
      FROM public.event_registrations r
      JOIN public.event_people pe ON pe.id=r.person_id AND pe.tenant_id=r.tenant_id
      JOIN public.profiles pr ON pr.id=pe.user_id AND pr.tenant_id=r.tenant_id
      LEFT JOIN public.crm_companies co ON co.tenant_id=pe.tenant_id AND co.id=COALESCE(pe.company_id,pr.current_company_id)
      WHERE r.tenant_id=v_tenant AND r.event_id=v_event.id AND r.status IN ('approved','attended')
        AND r.directory_opt_out=false AND pr.discoverable=true
        -- Przy Chatham House wychodzi sama liczba, wiec filtry jej nie zmieniaja: inaczej
        -- wyszukanie nazwiska albo firmy potwierdzaloby, ze dana osoba bierze udzial.
        AND (v_chatham OR NOT public.is_blocked_pair(v_uid,pe.user_id))
        AND (v_chatham OR v_group_id IS NULL OR EXISTS (SELECT 1 FROM public._event_meeting_groups(v_tenant,v_event.id,r.id) x(group_id) WHERE x.group_id=v_group_id))
        AND (v_chatham OR v_q IS NULL OR pe.full_name_norm LIKE '%'||lower(btrim(v_q))||'%' OR lower(COALESCE(NULLIF(btrim(pe.company_text),''),co.name,'')) LIKE '%'||lower(btrim(v_q))||'%')
    ), page AS (
      SELECT * FROM listable WHERE NOT v_chatham ORDER BY sort_last,sort_first,registration_id LIMIT v_limit OFFSET v_offset
    ), per_group AS (
      SELECT mg.group_id,count(*)::integer n FROM listable l CROSS JOIN LATERAL public._event_meeting_groups(v_tenant,v_event.id,l.registration_id) mg(group_id) GROUP BY mg.group_id
    )
    SELECT (SELECT count(*)::integer FROM listable),
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'registration_id',pg.registration_id,'name',pg.name,'job_title',pg.job_title,'company',pg.company,
        'user_id',pg.user_id,'avatar_url',pg.avatar_url,'profile_slug',pg.profile_slug,
        'company_logo_url',pg.company_logo_url,'company_website',pg.company_website,
        'email',pg.email,'phone',pg.phone,'industry',pg.industry,'specialization',pg.specialization,
        'seeking_pl',pg.seeking_pl,'seeking_en',pg.seeking_en,'offering_pl',pg.offering_pl,'offering_en',pg.offering_en,
        'social_links',pg.social_links,'bio_pl',pg.bio_pl,'bio_en',pg.bio_en,
        'groups',(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',g.id,'name_pl',g.name_pl,'name_en',g.name_en,'color',g.color) ORDER BY g.sort_order,g.name_pl),'[]'::jsonb)
          FROM public._event_meeting_groups(v_tenant,v_event.id,pg.registration_id) mg(group_id)
          JOIN public.event_groups g ON g.id=mg.group_id AND g.tenant_id=v_tenant)
      ) ORDER BY pg.sort_last,pg.sort_first,pg.registration_id) FROM page pg),'[]'::jsonb),
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',g.id,'name_pl',g.name_pl,'name_en',g.name_en,'color',g.color,'count',COALESCE(pgc.n,0)) ORDER BY g.sort_order,g.name_pl)
        FROM public.event_groups g LEFT JOIN per_group pgc ON pgc.group_id=g.id WHERE g.tenant_id=v_tenant AND g.event_id=v_event.id),'[]'::jsonb)
    INTO v_total,v_rows,v_groups;
    IF v_chatham THEN v_blocked := 'chatham_house'; END IF;
  END IF;
  RETURN jsonb_build_object('blocked',v_blocked,'chatham_house',v_chatham,'my_registration_id',v_me,
    'my_listed',(v_discoverable AND NOT v_opt_out),'my_discoverable',v_discoverable,'my_opt_out',v_opt_out,
    'my_account_elsewhere',v_elsewhere,
    'total_count',v_total,'rows',v_rows,'groups',v_groups);
END;
$function$;

REVOKE ALL ON FUNCTION public.event_attendees(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_attendees(jsonb) TO authenticated, service_role;

COMMENT ON FUNCTION public.event_attendees(jsonb) IS
  'Katalog uczestnikow opublikowanego wydarzenia dla ZAPISANEGO wolajacego. Osoba z listy: konto widoczne, bez wypisania sie, bez blokady z wolajacym. Kontakt (e-mail/telefon) wychodzi wylacznie, gdy wlasciciel wlaczyl event_people.email_visible / phone_visible. Chatham House: sama liczba, niezalezna od filtrow.';

-- ---------------------------------------------------------------------------
-- 3. Katalog giełdy spotkań
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.event_meeting_directory(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.public_tenant_id();
  v_uid uuid := auth.uid();
  v_slug text := NULLIF(btrim(COALESCE(p_payload->>'event_slug', '')), '');
  v_event_id uuid := NULLIF(p_payload->>'event_id', '')::uuid;
  v_q text := NULLIF(btrim(COALESCE(p_payload->>'q', '')), '');
  v_group_id uuid := NULLIF(p_payload->>'group_id', '')::uuid;
  v_limit integer := LEAST(GREATEST(COALESCE(NULLIF(p_payload->>'limit', '')::integer, 24), 1), 100);
  v_offset integer := GREATEST(COALESCE(NULLIF(p_payload->>'offset', '')::integer, 0), 0);
  v_event public.events;
  v_me uuid;
  v_opt_out boolean := false;
  v_discoverable boolean := false;
  v_elsewhere boolean := false;
  v_enabled boolean;
  v_visibility text;
  v_scope text;
  v_blocked text;
  v_total integer := 0;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'auth_required: sign in to browse the participant list';
  END IF;

  IF v_tenant IS NULL OR (v_slug IS NULL AND v_event_id IS NULL) THEN
    RAISE EXCEPTION 'invalid_payload: event_slug or event_id is required';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events e
  WHERE e.tenant_id = v_tenant
    AND e.status = 'published'
    AND (
      (v_event_id IS NOT NULL AND e.id = v_event_id)
      OR (v_event_id IS NULL AND e.slug = v_slug)
    );

  IF v_event.id IS NULL THEN
    RAISE EXCEPTION 'not_found: event does not exist';
  END IF;

  SELECT s.is_enabled, s.visibility INTO v_enabled, v_visibility
  FROM public.event_meeting_settings s
  WHERE s.tenant_id = v_tenant AND s.event_id = v_event.id;

  v_me := public._event_meeting_caller_registration(v_tenant, v_event.id);

  IF v_me IS NOT NULL THEN
    SELECT r.directory_opt_out, COALESCE(pr.discoverable, false),
           p.user_id IS NOT NULL AND pr.id IS NULL
      INTO v_opt_out, v_discoverable, v_elsewhere
    FROM public.event_registrations r
    JOIN public.event_people p
      ON p.id = r.person_id AND p.tenant_id = r.tenant_id
    LEFT JOIN public.profiles pr
      ON pr.id = p.user_id AND pr.tenant_id = r.tenant_id
    WHERE r.tenant_id = v_tenant AND r.id = v_me;
  END IF;

  v_blocked := CASE
    WHEN v_visibility IS NULL OR NOT v_enabled THEN 'meetings_disabled'
    WHEN v_visibility = 'disabled' THEN 'exchange_rule_closed'
    WHEN v_me IS NULL THEN 'requester_not_participating'
    WHEN COALESCE(v_event.chatham_house, false) THEN 'chatham_house'
    ELSE NULL
  END;

  IF v_blocked IS NULL THEN
    v_scope := public._event_meeting_directory_scope(v_tenant, v_event.id, v_me);
    IF v_scope = 'none' THEN
      v_blocked := 'directory_hidden';
    END IF;
  END IF;

  IF v_blocked IS NULL THEN
    WITH candidates AS (
      SELECT
        r.id AS registration_id,
        p.first_name,
        p.last_name,
        p.job_title,
        COALESCE(NULLIF(btrim(p.company_text), ''), co.name) AS company,
        p.user_id,
        CASE WHEN pr.hide_avatar THEN NULL ELSE p.photo_url END AS photo_url,
        p.industry,
        p.specialization,
        co.logo_url AS company_logo_url
      FROM public.event_registrations r
      JOIN public.event_people p
        ON p.id = r.person_id AND p.tenant_id = r.tenant_id
      JOIN public.profiles pr
        ON pr.id = p.user_id AND pr.tenant_id = r.tenant_id
      LEFT JOIN public.crm_companies co
        ON co.tenant_id = p.tenant_id AND co.id = p.company_id
      WHERE r.tenant_id = v_tenant
        AND r.event_id = v_event.id
        AND r.id <> v_me
        AND r.status IN ('approved', 'attended')
        AND r.directory_opt_out = false
        AND pr.discoverable = true
        AND NOT public.is_blocked_pair(v_uid, p.user_id)
        AND public._event_meeting_can_invite(v_tenant, v_event.id, v_me, r.id) IS NULL
        AND (
          v_scope <> 'own_group'
          OR EXISTS (
            SELECT 1
            FROM public._event_meeting_groups(v_tenant, v_event.id, r.id) AS theirs(group_id)
            WHERE theirs.group_id IN (
              SELECT mine.group_id
              FROM public._event_meeting_groups(v_tenant, v_event.id, v_me) AS mine(group_id)
            )
          )
        )
        AND (
          v_group_id IS NULL
          OR EXISTS (
            SELECT 1
            FROM public._event_meeting_groups(v_tenant, v_event.id, r.id) AS theirs(group_id)
            WHERE theirs.group_id = v_group_id
          )
        )
        AND (
          v_q IS NULL
          OR p.full_name_norm LIKE '%' || lower(btrim(v_q)) || '%'
          OR lower(COALESCE(NULLIF(btrim(p.company_text), ''), co.name, '')) LIKE
             '%' || lower(btrim(v_q)) || '%'
        )
    ),
    totals AS (
      SELECT count(*)::integer AS n FROM candidates
    ),
    page AS (
      SELECT c.*
      FROM candidates c
      ORDER BY c.last_name, c.first_name, c.registration_id
      LIMIT v_limit OFFSET v_offset
    )
    SELECT
      (SELECT t.n FROM totals t),
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'registration_id', pg.registration_id,
              'first_name', pg.first_name,
              'last_name', pg.last_name,
              'job_title', pg.job_title,
              'company', pg.company,
              'company_logo_url', pg.company_logo_url,
              'user_id', pg.user_id,
              'photo_url', pg.photo_url,
              'industry', pg.industry,
              'specialization', pg.specialization,
              'groups', (
                SELECT COALESCE(jsonb_agg(
                  jsonb_build_object(
                    'id', g.id,
                    'name_pl', g.name_pl,
                    'name_en', g.name_en,
                    'color', g.color
                  ) ORDER BY g.sort_order, g.name_pl
                ), '[]'::jsonb)
                FROM public._event_meeting_groups(v_tenant, v_event.id, pg.registration_id)
                  AS mg(group_id)
                JOIN public.event_groups g ON g.id = mg.group_id AND g.tenant_id = v_tenant
              ),
              'has_availability', EXISTS (
                SELECT 1 FROM public.event_meeting_availability a
                WHERE a.tenant_id = v_tenant
                  AND a.event_id = v_event.id
                  AND a.registration_id = pg.registration_id
                  AND a.is_open
              ),
              'meeting_status', (
                SELECT m.status
                FROM public.event_meetings m
                WHERE m.tenant_id = v_tenant
                  AND m.event_id = v_event.id
                  AND m.pair_low = LEAST(v_me, pg.registration_id)
                  AND m.pair_high = GREATEST(v_me, pg.registration_id)
                  AND m.status IN ('invited', 'accepted')
                ORDER BY m.starts_at
                LIMIT 1
              )
            ) ORDER BY pg.last_name, pg.first_name, pg.registration_id
          )
          FROM page pg
        ),
        '[]'::jsonb
      )
    INTO v_total, v_rows;
  END IF;

  RETURN jsonb_build_object(
    'blocked', v_blocked,
    'visibility', v_visibility,
    'scope', COALESCE(v_scope, 'none'),
    'my_registration_id', v_me,
    'directory_opt_out', v_opt_out,
    'my_discoverable', v_discoverable,
    'my_listed', (v_discoverable AND NOT v_opt_out),
    'my_account_elsewhere', v_elsewhere,
    'total_count', v_total,
    'rows', v_rows,
    'groups', (
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'id', g.id,
          'name_pl', g.name_pl,
          'name_en', g.name_en,
          'color', g.color
        ) ORDER BY g.sort_order, g.name_pl
      ), '[]'::jsonb)
      FROM public.event_groups g
      WHERE g.tenant_id = v_tenant
        AND g.event_id = v_event.id
        AND g.can_meet
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.event_meeting_directory(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_meeting_directory(jsonb) TO authenticated, service_role;

COMMENT ON FUNCTION public.event_meeting_directory(jsonb) IS
  'Katalog uczestnikow gieldy dla zalogowanego uczestnika: {"event_slug"|"event_id", "q", "group_id", "limit", "offset"}. Warunki osoby jak w event_attendees (konto widoczne, bez wypisania sie, bez blokady, hide_avatar); Chatham House zamyka katalog (blocked = chatham_house). Kazdy wiersz przechodzi przez te sama regule, co event_meeting_invite. Zakres per widz z event_groups.attendee_visibility. Bez danych kontaktowych.';

-- ---------------------------------------------------------------------------
-- 4. „W jakim panelu ta osoba występuje”
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.event_attendee_sessions(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant uuid := public.public_tenant_id();
  v_slug text := NULLIF(btrim(COALESCE(p_payload->>'event_slug','')), '');
  v_event public.events;
  v_me uuid;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_tenant IS NULL OR v_slug IS NULL THEN
    RAISE EXCEPTION 'invalid_payload: event_slug is required';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events e
  WHERE e.tenant_id = v_tenant AND e.slug = v_slug AND e.status = 'published';

  IF v_event.id IS NULL THEN
    RAISE EXCEPTION 'not_found: event does not exist';
  END IF;

  v_me := public._event_meeting_caller_registration(v_tenant, v_event.id);

  SELECT COALESCE(jsonb_agg(row_to_json(x)::jsonb), '[]'::jsonb)
    INTO v_rows
  FROM (
    SELECT
      sp.user_id,
      pe.id AS person_id,
      COALESCE((
        SELECT jsonb_agg(r.id)
        FROM public.event_registrations r
        WHERE r.tenant_id = v_tenant
          AND r.event_id = v_event.id
          AND pe.id IS NOT NULL
          AND r.person_id = pe.id
          -- Identyfikator zgloszenia pozwala zaprosic na spotkanie. Dostaje go tylko
          -- uczestnik i tylko dla osoby, ktora widzi na liscie: ten sam warunek blokady,
          -- co w event_attendees, inaczej roznica miedzy odpowiedziami zdradzalaby blokade.
          AND v_me IS NOT NULL
          AND NOT public.is_blocked_pair(auth.uid(), pe.user_id)
          AND public._event_registration_listed(v_tenant, v_event.id, r.id)
      ), '[]'::jsonb) AS registration_ids,
      jsonb_agg(jsonb_build_object(
        'session_id', s.id,
        'title_pl', s.title_pl,
        'title_en', s.title_en,
        'starts_at', s.starts_at,
        'ends_at', s.ends_at,
        'role', ess.role,
        'track_id', s.track_id
      ) ORDER BY s.starts_at NULLS LAST) AS sessions
    FROM public.event_session_speakers ess
    JOIN public.event_sessions s
      ON s.id = ess.session_id AND s.tenant_id = ess.tenant_id
     AND s.status = 'published' AND s.is_private = false AND s.cancelled_at IS NULL
    JOIN public.speaker_profiles sp
      ON sp.id = ess.speaker_profile_id AND sp.tenant_id = ess.tenant_id
    LEFT JOIN public.event_people pe
      ON pe.id = sp.person_id AND pe.tenant_id = sp.tenant_id
    WHERE ess.tenant_id = v_tenant
      AND ess.event_id = v_event.id
      AND (sp.user_id IS NOT NULL OR sp.person_id IS NOT NULL)
    GROUP BY sp.user_id, pe.id
  ) x;

  RETURN jsonb_build_object('speakers', v_rows);
END;
$function$;

REVOKE ALL ON FUNCTION public.event_attendee_sessions(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_attendee_sessions(jsonb) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.event_attendee_sessions(jsonb) IS
  'Publiczne sesje prelegentow wydarzenia do dopasowania z karta osoby. registration_ids tylko dla uczestnika wydarzenia i tylko dla osob, ktore widzi na imiennej liscie (_event_registration_listed, bez blokady).';
