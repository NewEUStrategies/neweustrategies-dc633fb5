-- migrations-mirror: supabase/migrations/20261224230900_club_triggers_static_check.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Trzy wyzwalacze klubow obsluguja po kilka tabel i czytaly z NEW pola, ktorych czesc
-- tych tabel nie ma. Galaz po TG_TABLE_NAME chronila wykonanie, ale plpgsql_check
-- sprawdza kazda tabele osobno i bramka `plpgsql_check_gate_test` padala na 42703.
-- Pole zalezne od tabeli czytamy z to_jsonb(NEW): brak kolumny to NULL, a nie blad.
-- Dzialanie bez zmian: te same warunki, zapisy i uprawnienia.

CREATE OR REPLACE FUNCTION public.club_autojoin_author()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row jsonb;
  v_hidden boolean := false;
BEGIN
  IF NEW.author_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'club_threads' THEN
    SELECT x.hide_actor INTO v_hidden FROM public.club_thread_seam_context(NEW.id) x;
  ELSIF TG_TABLE_NAME = 'club_replies' THEN
    v_row := to_jsonb(NEW);
    SELECT (v_row ->> 'is_anonymous')::boolean
           OR COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode) = 'chatham'
      INTO v_hidden
      FROM public.club_threads t
      JOIN public.club_groups g ON g.id = t.group_id
      JOIN public.clubs c ON c.id = t.club_id
     WHERE t.id = (v_row ->> 'thread_id')::uuid;
  ELSIF TG_TABLE_NAME = 'club_post_comments' THEN
    v_row := to_jsonb(NEW);
    SELECT x.hide_actor INTO v_hidden
      FROM public.club_post_seam_context((v_row ->> 'post_id')::uuid) x;
  END IF;
  -- Brak kontekstu = nie wiemy, czy wpis jest chroniony, wiec nie dolaczamy.
  IF v_hidden IS DISTINCT FROM false THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.club_members (club_id, user_id, tenant_id, role, status, invite_source)
  SELECT NEW.club_id, NEW.author_id, c.tenant_id, 'member', 'active', 'auto'
    FROM public.clubs c
   WHERE c.id = NEW.club_id
  ON CONFLICT (club_id, user_id) DO NOTHING;

  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Skladu nie ma prawa zabraknac tak, zeby wpis nie powstal.
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.club_mode_keep_chatham()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_club_mode text;
BEGIN
  IF TG_TABLE_NAME = 'clubs' THEN
    IF OLD.attribution_mode = 'chatham' AND NEW.attribution_mode IS DISTINCT FROM 'chatham' THEN
      UPDATE public.club_threads t
         SET (attribution_mode, chatham_since) = (
               SELECT CASE WHEN k.stays THEN 'chatham' END, CASE WHEN k.stays THEN t.chatham_since END
                 FROM public.club_thread_stays_chatham(t.id, t.chatham_since) k(stays))
        FROM public.club_groups g
       WHERE g.id = t.group_id AND t.club_id = NEW.id
         AND t.attribution_mode IS NULL AND g.attribution_mode IS NULL;
    ELSIF NEW.attribution_mode = 'chatham' AND OLD.attribution_mode IS DISTINCT FROM 'chatham' THEN
      UPDATE public.club_threads t SET chatham_since = clock_timestamp()
        FROM public.club_groups g
       WHERE g.id = t.group_id AND t.club_id = NEW.id
         AND t.attribution_mode IS NULL AND g.attribution_mode IS NULL;
    END IF;
  ELSE
    SELECT c.attribution_mode INTO v_club_mode
      FROM public.clubs c WHERE c.id = (to_jsonb(NEW) ->> 'club_id')::uuid;
    IF COALESCE(OLD.attribution_mode, v_club_mode) = 'chatham'
       AND COALESCE(NEW.attribution_mode, v_club_mode) IS DISTINCT FROM 'chatham' THEN
      UPDATE public.club_threads t
         SET (attribution_mode, chatham_since) = (
               SELECT CASE WHEN k.stays THEN 'chatham' END, CASE WHEN k.stays THEN t.chatham_since END
                 FROM public.club_thread_stays_chatham(t.id, t.chatham_since) k(stays))
       WHERE t.group_id = NEW.id AND t.attribution_mode IS NULL;
    ELSIF COALESCE(NEW.attribution_mode, v_club_mode) = 'chatham'
       AND COALESCE(OLD.attribution_mode, v_club_mode) IS DISTINCT FROM 'chatham' THEN
      UPDATE public.club_threads t SET chatham_since = clock_timestamp()
       WHERE t.group_id = NEW.id AND t.attribution_mode IS NULL;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.club_post_comments_keep_chatham()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_club uuid;
BEGIN
  IF TG_TABLE_NAME = 'clubs' THEN
    v_club := NEW.id;
  ELSE
    v_club := (to_jsonb(NEW) ->> 'club_id')::uuid;
  END IF;

  -- Zdarzenie o nowym komentarzu zapisalo aktora, bo tryb byl wtedy jawny. Szyne
  -- czyta cala redakcja, wiec aktor laczylby alias z nazwiskiem.
  WITH kept AS (
    UPDATE public.club_post_comments pc SET under_chatham = true, chatham_held = true
      FROM public.club_posts po
      JOIN public.clubs c ON c.id = po.club_id
      LEFT JOIN public.club_groups g ON g.id = po.group_id
     WHERE po.id = pc.post_id AND pc.club_id = v_club
       -- Usuniecie dzialu budzi wyzwalacz raz na wpis, wiec kazdy pyta tylko o siebie:
       -- caly klub za kazdym razem to koszt rosnacy z kwadratem liczby wpisow.
       AND (TG_TABLE_NAME <> 'club_posts' OR pc.post_id = NEW.id)
       AND pc.status = 'pending' AND NOT pc.under_chatham
       AND COALESCE(g.attribution_mode, c.attribution_mode) = 'chatham'
    RETURNING pc.id, pc.tenant_id
  )
  UPDATE public.domain_events e SET actor_id = NULL
    FROM kept
   WHERE e.tenant_id = kept.tenant_id AND e.aggregate_type = 'club_post_comment'
     AND e.aggregate_id = kept.id::text AND e.actor_id IS NOT NULL;
  RETURN NULL;
END;
$$;
