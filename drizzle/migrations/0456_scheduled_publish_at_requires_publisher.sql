-- migrations-mirror: supabase/migrations/20261224100200_scheduled_publish_at_requires_publisher.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- Termin zaplanowanego wpisu i strony zmienia tylko osoba z prawem publikacji
-- (przegląd ról 2026-12-24).
--
-- Defekt. enforce_post_workflow() sprawdzała can_publish_content() tylko przy ZMIANIE
-- statusu. Redaktor albo autor własnego wpisu przestawiał publish_at pozycji już
-- zaplanowanej na chwilę obecną, a publish_due_posts() / publish_due_pages() publikowały
-- ją w ciągu minuty - publikacja bez prawa publikacji.
--
-- Naprawa. Prawo publikacji jest wymagane także wtedy, gdy status zostaje 'scheduled',
-- a zmienia się publish_at. Ponowny zapis tej samej wartości (autozapis całego formularza)
-- przechodzi, tak samo cofnięcie do szkicu. Cron i service_role nie mają auth.uid(), więc
-- wychodzą na pierwszym warunku. Ta sama funkcja obsługuje posts_workflow_guard
-- i pages_workflow_guard.
--
-- Ciało z 20260702113027 (search_path wg 20260830120000); zmieniony wyłącznie warunek
-- uprawnień. CREATE OR REPLACE zostawia nadane prawa wykonania bez zmian.
CREATE OR REPLACE FUNCTION public.enforce_post_workflow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status IN ('published', 'scheduled')
     AND (
       TG_OP = 'INSERT'
       OR OLD.status IS DISTINCT FROM NEW.status
       OR (NEW.status = 'scheduled' AND OLD.publish_at IS DISTINCT FROM NEW.publish_at)
     )
     AND NOT public.can_publish_content(auth.uid()) THEN
    RAISE EXCEPTION 'workflow: publishing or scheduling requires an admin role'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'scheduled' AND NEW.publish_at IS NULL THEN
    RAISE EXCEPTION 'workflow: a scheduled post requires publish_at'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.enforce_post_workflow() IS
  'Strażnik obiegu redakcyjnego (posts, pages): publikacja, zaplanowanie i zmiana terminu '
  'zaplanowanej pozycji wymagają can_publish_content(). Zapis bez auth.uid() (cron, service_role) przechodzi.';
