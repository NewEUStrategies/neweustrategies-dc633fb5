-- ============================================================================
-- PO CO TEN PLIK ISTNIEJE
-- Modul Wydarzen (dziesiec migracji 20260823120000..20260823190000) odwoluje
-- sie do powierzchni platformy, ktorej sam NIE TWORZY: tenantow, profili,
-- rol, tabeli `events` i jej rodzenstwa, funkcji uprawnien i szyny zdarzen.
-- Ten plik stawia te powierzchnie jako ATRAPY, zeby replay migracji na czystej
-- bazie mial na czym stanac.
--
-- FILOZOFIA ATRAPY (przejeta z scripts/pg-harness/harness.sql i obowiazujaca)
-- Z atrapy wchodzi TYLKO to, czego potrzebuje replay - i ani kolumny wiecej.
-- Kazda nadmiarowa kolumna w atrapie to nieprawda, ktora kiedys przejdzie za
-- prawde: migracja odwolujaca sie do kolumny, ktorej na produkcji nie ma,
-- przeszlaby tu na zielono. Ksztalty (nazwy kolumn, typy, sygnatury) sa
-- PRZEPISANE Z ORYGINALOW wskazanych w komentarzu przy kazdej atrapie.
--
-- CZEGO TEN PLIK NIE UDAJE
--   * nie jest replika bazy produkcyjnej - to powierzchnia styku, nic wiecej;
--   * atrapy NIE odtwarzaja logiki modulow, z ktorych pochodza. Warstwy
--     czlonkostwa, reklamy, strony i kluby maja tu ksztalt, nie zachowanie;
--   * polityki RLS atrap sa nieobecne albo trywialne - RLS-em w tym harnessie
--     sa polityki, ktore zakladaja MIGRACJE WYDARZEN, i tylko one sa testowane.
--
-- PRZESTAWIANIE AKTORA (czytaj README, sekcja "Kim jestem w tescie")
-- Funkcje-atrapy uprawnien czytaja parametry sesji (GUC), zeby jeden test
-- runtime mogl udawac po kolei administratora, redaktora, uczestnika i anonima
-- bez stawiania bazy od nowa:
--   request.jwt.claim.sub  -> auth.uid()          (kim jestem; puste = anonim)
--   nes.tenant             -> _caller_tenant()    (z jakiego hosta wchodze)
--   nes.public_tenant      -> public_tenant_id()  (najemca domyslny)
--   nes.tier_rank          -> has_tier_rank()     (ranga warstwy czlonkostwa)
--   nes.tier_features      -> has_tier_feature()  (lista cech, po przecinku)
-- Role (`admin`, `editor`, `super_admin`) NIE sa GUC-iem: siedza w prawdziwej
-- tabeli `user_roles`, bo tak dziala produkcja i bo dzieki temu `has_role`
-- moze byc atrapa o zerowej logice wlasnej.
-- ============================================================================

-- Atrapy sa zakladane defensywnie (`IF NOT EXISTS`, `DROP ... IF EXISTS`), wiec
-- na czystej bazie sypia NOTICE-ami o obiektach, ktorych nie ma. To szum, ktory
-- zasypuje realne ostrzezenia z REPLAYU migracji - a te chcemy widziec.
SET client_min_messages = warning;

-- ----------------------------------------------------------------------------
-- Rozszerzenia i schematy
--
-- btree_gist: wymagane przez 12 ograniczen EXCLUDE modulu (kolizje sesji na
--   sali, nakladanie sie spotkan) - mieszaja uuid/int z zakresem tstzrange,
--   czego czysty GiST nie obsluguje.
-- pgcrypto: `gen_random_uuid()` w DEFAULT-ach wszystkich tabel modulu.
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto  WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS unaccent  WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm   WITH SCHEMA public;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS extensions;

-- Na Supabase pgcrypto siedzi w schemacie `extensions` i modul wola stamtad
-- `gen_random_bytes` (sekrety kodow odprawy) oraz `digest`/`hmac` (trwale
-- aliasy). Harness trzyma pgcrypto w `public`, wiec zamiast drugiej kopii
-- rozszerzenia stawiamy cienkie przekierowniki pod produkcyjnymi nazwami.
CREATE OR REPLACE FUNCTION extensions.gen_random_bytes(integer) RETURNS bytea
LANGUAGE sql VOLATILE AS $$ SELECT public.gen_random_bytes($1) $$;
CREATE OR REPLACE FUNCTION extensions.digest(text, text) RETURNS bytea
LANGUAGE sql IMMUTABLE AS $$ SELECT public.digest($1, $2) $$;
CREATE OR REPLACE FUNCTION extensions.hmac(text, text, text) RETURNS bytea
LANGUAGE sql IMMUTABLE AS $$ SELECT public.hmac($1, $2, $3) $$;

-- ----------------------------------------------------------------------------
-- auth (ksztalt z platformy Supabase; z auth.users modul czyta `id`, `email`
-- i `email_confirmed_at` - reszta kolumn GoTrue nie jest tu potrzebna)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth.users (
  id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text,
  -- Potwierdzenie adresu (GoTrue). Czyta je regula wiazania konta z osoba
  -- (`_event_uid_owns_email` / `_event_bind_uid_for_email`, 20261012130500:
  -- konto wiaze sie z kartoteka TYLKO przy POTWIERDZONYM adresie) i akceptacja
  -- przekazania biletu. Kolumna stoi TU, w ksztalcie tabeli, a nie dopisana
  -- pozniej: obie funkcje sa LANGUAGE sql, a takie cialo Postgres waliduje przy
  -- CREATE - kolumna musi istniec, zanim replay dojdzie do ich migracji.
  --
  -- DEFAULT now(), bo tak wyglada produkcja dla kazdej SESJI: przy wlaczonym
  -- potwierdzaniu adresu GoTrue nie wydaje tokenu kontu bez potwierdzenia,
  -- wiec kazdy aktor `act_as` jest kontem potwierdzonym. Istniejace fixture'y
  -- wstawiaja `(id, email)` i zachowuja sie jak dotad. Fixture, ktory
  -- potrzebuje konta NIEPOTWIERDZONEGO, wstawia jawnie
  -- `email_confirmed_at = NULL` (pgTAP-owy stub platformy nie ma domyslnej
  -- wartosci i tam NULL jest stanem wyjsciowym).
  email_confirmed_at timestamptz DEFAULT now(),
  -- `app_metadata` konta (GoTrue: zmienia je wylacznie klucz serwisowy).
  -- Czyta je `_event_account_admin_provisioned` (20261012180600, przeglad
  -- R12): konto zalozone przez administratora z `email_confirm: true` niesie
  -- `provisioned_by_admin` i NIE dowodzi skrzynki. Funkcja jest LANGUAGE sql,
  -- wiec kolumna musi stac tu, zanim replay dojdzie do jej migracji.
  -- Domyslnie pusty obiekt - jak konto z rejestracji wlasnej.
  raw_app_meta_data jsonb DEFAULT '{}'::jsonb
);

-- Aktor sesji. Puste = anonim (`auth.uid()` zwraca NULL), dokladnie jak
-- w Supabase przy zapytaniu bez tokenu.
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

-- ----------------------------------------------------------------------------
-- Role platformy (ksztalt z 20260713093000 i pozniejszych; enum ma dokladnie
-- te warianty, ktorych modul uzywa w literalach `::app_role`)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin','editor','author','user','super_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.tenants (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  slug       text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Najemca publiczny MUSI istniec PRZED migracjami, nie tylko przed testami:
-- 20260823120000 seeduje katalog rodzajow wydarzen wzgledem
-- `public_tenant_id()`, wiec na pustej tabeli tenantow przewraca sie na NOT
-- NULL. Na produkcji ten wiersz istnieje od pierwszej migracji platformy.
INSERT INTO public.tenants (id, name, slug)
VALUES ('11111111-1111-1111-1111-111111111111', 'Tenant A', 'ta')
ON CONFLICT (id) DO NOTHING;

-- `tenant_id` NIE JEST OZDOBA: produkcja ma te kolumne jako NOT NULL
-- (`user_roles.tenant_id` w wygenerowanych typach), a `is_super_admin`
-- z 20260824074231 domyka sie predykatem `AND tenant_id =
-- public.current_tenant_id()`. Atrapa bez tej kolumny wywracala REPLAY na
-- „column \"tenant_id\" does not exist" - i to nie po to, zeby cos zlapac,
-- tylko dlatego, ze atrapa klamala o kształcie tabeli.
--
-- DEFAULT na jedynego najemce harnessu, bo wszystkie testy runtime wstawiaja
-- role dwukolumnowo (`INSERT INTO public.user_roles (user_id, role)`).
-- Bez defaultu NOT NULL wywrocilby te wstawki, a przepisywanie ich w kazdym
-- harnessie po to, zeby atrapa byla wierna, jest kosztem bez zysku: predykat
-- `tenant_id = current_tenant_id()` ma sie zgadzac, a zgadza sie wlasnie
-- wtedy, gdy rola siedzi w tym samym najemcy co profil wolajacego.
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id   uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role      public.app_role NOT NULL,
  tenant_id uuid NOT NULL DEFAULT '11111111-1111-1111-1111-111111111111'
              REFERENCES public.tenants(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role)
);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.is_staff() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'editor')
      OR public.has_role(auth.uid(),'author')
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin(_user_id uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles
                  WHERE user_id = _user_id AND role = 'super_admin'::public.app_role)
$$;

-- ----------------------------------------------------------------------------
-- Tozsamosc najemcy
--
-- Na produkcji `_caller_tenant()` czyta naglowek hosta z JWT/GUC-a zapytania.
-- Tutaj czyta `nes.tenant` wprost - to CALA roznica, ksztalt zwracanej
-- wartosci jest ten sam (uuid albo NULL).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.public_tenant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    NULLIF(current_setting('nes.public_tenant', true), '')::uuid,
    '11111111-1111-1111-1111-111111111111'::uuid)
$$;

CREATE OR REPLACE FUNCTION public._caller_tenant() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('nes.tenant', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION public.current_tenant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(public._caller_tenant(), public.public_tenant_id())
$$;

-- Bramka zapisu panelu. Ksztalt (brak parametrow, RETURNS uuid najemcy,
-- RAISE przy braku uprawnien) przepisany z wywolan w migracjach modulu:
-- `v_tenant := public.assert_admin_tenant();`.
--
-- ODMOWA JEST TU ISTOTNA, nie dekoracyjna: asercje runtime sprawdzaja, ze
-- redaktor i anonim NIE przechodza przez ta bramke, wiec atrapa musi
-- rzeczywiscie rzucac, a nie tylko zwracac NULL.
CREATE OR REPLACE FUNCTION public.assert_admin_tenant() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_tenant uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN: brak sesji';
  END IF;
  IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')) THEN
    RAISE EXCEPTION 'FORBIDDEN: wymagana rola admin';
  END IF;
  SELECT tenant_id INTO v_tenant FROM public.profiles WHERE id = auth.uid();
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN: brak profilu najemcy';
  END IF;
  -- Najemca DOMOWY, nie najemca z naglowka hosta. Na produkcji ta roznica
  -- jest cala trescia bramki: admin najemcy A nie moze pisac do najemcy B
  -- przez samo wejscie na jego domene.
  IF public._caller_tenant() IS NOT NULL AND public._caller_tenant() <> v_tenant
     AND NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'FORBIDDEN: obcy najemca';
  END IF;
  RETURN v_tenant;
END $$;

-- ----------------------------------------------------------------------------
-- Profile (ksztalt z 20260713093000 + kolumny czytane przez modul Wydarzen:
-- display_name/first_name/last_name/slug/avatar_url/job_title/current_company)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id              uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id       uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  display_name    text,
  first_name      text,
  last_name       text,
  slug            text,
  avatar_url      text,
  job_title       text,
  current_company text,
  -- `current_company_id` czyta panel uczestnika (`event_my_event_profile`)
  -- i kartoteka firm wydarzenia: to WSKAZANIE do CRM, a `current_company`
  -- obok jest napisem wpisanym recznie. Bez tej kolumny replay pada na 42703.
  -- Odwzorowanie `20260721200229`, ale BEZ klucza obcego: `crm_companies`
  -- powstaje w tym pliku PONIZEJ, a atrapa nie testuje wiezow do CRM.
  current_company_id uuid,
  -- POWIERZCHNIA PROFILU, KTORA CZYTA PANEL UCZESTNIKA. `event_my_event_profile`
  -- i `event_attendees` skladaja z tych kolumn wizytowke osoby na wydarzeniu:
  -- kontakt, noty dwujezyczne, „czego szukam / co oferuje" i odnosniki
  -- spolecznosciowe. Wszystkie sa `text` - typy przepisane z migracji rdzenia.
  -- Bez nich replay pada na 42703 i cala ta powierzchnia jest nieprzetestowana.
  full_name       text,
  contact_email   text,
  phone           text,
  specialization  text,
  bio_pl          text,
  bio_en          text,
  offering_pl     text,
  offering_en     text,
  seeking_pl      text,
  seeking_en      text,
  linkedin_url    text,
  twitter_url     text,
  facebook_url    text,
  instagram_url   text,
  website_url     text,
  -- `email` czyta `is_nes_staff` (atrapa modulu klubow nizej): rozpoznaje
  -- pracownika po domenie adresu. Bez tej kolumny replay pada na 42703.
  email           text,
  -- `discoverable` czyta `event_attendees` (20260826182500) i to jest CALA
  -- zgoda na pokazanie osoby na liscie uczestnikow. Domyslne NIE jest tu
  -- istotne: gdyby atrapa dala DEFAULT true, test przeszedlby przy filtrze
  -- odwroconym i nie zauwazylby, ze RPC pokazuje ludzi bez zgody.
  discoverable    boolean NOT NULL DEFAULT false,
  -- `hide_avatar` czyta ta sama projekcja: osoba zgadza sie byc na liscie,
  -- a osobno decyduje, czy ze zdjeciem. Domyslne NIE (pokazuj) jest zgodne
  -- z baza; gdyby atrapa dala tu true, filtr zdjecia przechodzilby zawsze.
  hide_avatar     boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- Blokady miedzy kontami
--
-- `event_attendees`, `event_meeting_directory` i zaproszenia gieldy pytaja o pare
-- przez `is_blocked_pair` (20261222170000, 20261222170100). Kolumna `tenant_id`
-- jest w produkcji NOT NULL i nie ma wartosci domyslnej - atrapa tez jej wymaga,
-- zeby test nie zapisal wiersza, ktorego baza by nie przyjela.
-- ----------------------------------------------------------------------------
CREATE TABLE public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE FUNCTION public.is_blocked_pair(_a uuid, _b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_blocks
                  WHERE (blocker_id = _a AND blocked_id = _b)
                     OR (blocker_id = _b AND blocked_id = _a))
$$;
REVOKE ALL ON FUNCTION public.is_blocked_pair(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_blocked_pair(uuid, uuid) TO service_role;

-- ----------------------------------------------------------------------------
-- Warstwy czlonkostwa
--
-- Modul czyta z nich TRZY rzeczy: range (`has_tier_rank`), ceche
-- (`has_tier_feature`) i ranga biezaca (`current_tier_rank`). Sama tabela
-- `membership_tiers` jest celem kluczy obcych bramek warstwowych.
-- Ranga i cechy sa GUC-iem, zeby test mogl przestawic uczestnika miedzy
-- warstwami bez odtwarzania calego billingu.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.membership_tiers (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  slug      text NOT NULL,
  rank      integer NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, slug)
);

CREATE OR REPLACE FUNCTION public.current_tier_rank() RETURNS integer
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('nes.tier_rank', true), '')::integer, 0)
$$;

CREATE OR REPLACE FUNCTION public.has_tier_rank(_min integer) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT public.current_tier_rank() >= COALESCE(_min, 0)
$$;

CREATE OR REPLACE FUNCTION public.has_tier_feature(_feature text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT _feature = ANY (
    string_to_array(COALESCE(current_setting('nes.tier_features', true), ''), ','))
$$;

-- ----------------------------------------------------------------------------
-- Szyna zdarzen domenowych
--
-- Sygnatura jest przepisana z 20260808190000 CO DO KOLEJNOSCI PARAMETROW:
-- szosta pozycja nalezy do aktora. Migracje modulu wolaja te funkcje
-- pozycyjnie, wiec przestawienie parametru w atrapie ukrylo by dokladnie ten
-- blad, ktorego szukamy (patrz historia A12/A16/A17 w module klubow).
-- Wiersze zostaja w tabeli, zeby asercje mogly sprawdzic, CO modul wyemitowal.
-- ----------------------------------------------------------------------------
-- ATRAPA MUSI MIEC OGRANICZENIE, INACZEJ HARNESS NIE WIDZI CALEJ KLASY BLEDOW.
-- Wczesniej ta atrapa nie miala `CHECK` na `event_type`, a atrapa emitera nie
-- miala `EXCEPTION WHEN OTHERS`. Zlozenie tych dwoch uproszczen znaczylo, ze
-- zdarzenie o nazwie odrzucanej NA PRODUKCJI przechodzilo tutaj bez slowa -
-- i wlasnie dlatego harness nie zauwazyl, ze szesc zdarzen `event.registration.*`
-- nigdy nie trafia na szyne. Ksztalt ponizej jest przepisany z
-- `20260711200000_domain_event_bus.sql` ZNAK W ZNAK, razem z pierwotnym,
-- DWUCZLONOWYM wzorcem: migracja `20260828205000` rozluznia go do wielu czlonow,
-- wiec replay pokazuje realnie, ze ta naprawa cos zmienia.
CREATE TABLE IF NOT EXISTS public.domain_events (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid,
  aggregate_type text NOT NULL,
  aggregate_id   text NOT NULL,
  event_type     text NOT NULL
    CHECK (event_type ~ '^[a-z0-9_]+\.[a-z0-9_]+\.v[0-9]+$'),
  payload        jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_id       uuid,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.emit_domain_event(
  p_tenant_id uuid,
  p_aggregate_type text,
  p_aggregate_id text,
  p_event_type text,
  p_payload jsonb DEFAULT '{}'::jsonb,
  p_actor_id uuid DEFAULT NULL,
  p_suppress_actor boolean DEFAULT false
) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.domain_events
    (tenant_id, aggregate_type, aggregate_id, event_type, payload, actor_id)
  VALUES (p_tenant_id, p_aggregate_type, p_aggregate_id, p_event_type,
          COALESCE(p_payload,'{}'::jsonb),
          CASE WHEN p_suppress_actor THEN NULL ELSE COALESCE(p_actor_id, auth.uid()) END)
  RETURNING id INTO v_id;
  RETURN v_id;
-- TEN BLOK JEST CZESCIA ATRAPY, NIE JEJ USTERKA. Produkcyjny emiter
-- (`20260808190000`) konczy sie dokladnie tak samo i to jest DECYZJA: zdarzenie
-- nie moze wywrocic transakcji, ktora je wywolala. Cena tej decyzji jest taka,
-- ze odrzucony zapis na szyne nie daje ZADNEGO sygnalu - trzeba go sprawdzac
-- asercja „czy wiersz faktycznie powstal" (patrz `98_domain_events.sql`).
-- Atrapa bez tego bloku klamalaby w druga strone: pokazywalaby blad tam, gdzie
-- produkcja milczy.
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- Wspolny trigger stempla `updated_at` (ksztalt z platformy; modul wiesza go
-- na kazdej swojej tabeli)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._tg_touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- ----------------------------------------------------------------------------
-- Strony (front wydarzenia jest poddrzewem `pages`)
--
-- DO 20260826120000 modul dotykal tylko `id` - przez
-- `events.root_page_id REFERENCES pages(id)` oraz `event_page_sections` - i tyle
-- mial ten stub. `event_pages` to zmienilo: mapowanie strona -> menu wydarzenia
-- czyta lancuch rodzicow (`parent_id`), status publikacji kazdego przodka
-- (`status`, `deleted_at`), tytuly na etykiety zastepcze (`title_pl`,
-- `title_en`), a `admin_event_page_create` ZAKLADA strony, wiec pisze takze
-- `editor`, `template_type` i `menu_order`. Bez tych kolumn replay modulu padal
-- na `column p.parent_id does not exist` - czyli na wlasnym niedomiarze atrapy,
-- a nie na bledzie w migracji.
--
-- Typy sa z ORYGINALOW, nie uproszczone do `text`: `status` to `post_status`
-- (20260531180217), `editor` to `editor_type` z dolozonym wariantem `builder`
-- (20260531182614) - `admin_event_page_create` wstawia dokladnie ten wariant,
-- wiec atrapa na `text` przepuscilaby literowke, ktorej baza nie przepusci.
-- Ksztalt kolumn: 20260531182153 (tabela), 20260531223436 (`parent_id`,
-- `menu_order`), 20260531183823 (`deleted_at`), 20260624182857
-- (`template_type` + jego CHECK).
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.post_status AS ENUM ('draft', 'published', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.editor_type AS ENUM ('richtext', 'markdown', 'builder', 'blocks');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.pages (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  slug          text NOT NULL,
  parent_id     uuid REFERENCES public.pages(id) ON DELETE RESTRICT,
  title_pl      text NOT NULL DEFAULT '',
  title_en      text NOT NULL DEFAULT '',
  status        public.post_status NOT NULL DEFAULT 'draft',
  editor        public.editor_type NOT NULL DEFAULT 'richtext',
  template_type text NOT NULL DEFAULT 'default',
  menu_order    int NOT NULL DEFAULT 0,
  -- `builder_data` z 20260531182614. WCHODZI, bo dwie funkcje modulu PISZA do
  -- tej kolumny: `admin_event_page_create` (20260826162459:87) wstawia dokument
  -- z szablonu, a `_event_seed_default_pages` (20260826181500) dokument strony
  -- modulowej. Bez niej replay przechodzi (cialo plpgsql nie jest sprawdzane
  -- przy CREATE FUNCTION), a KAZDE wywolanie tych dwoch pada na 42703 - czyli
  -- dokladnie ta klasa bledu, po ktora ten harness istnieje.
  builder_data  jsonb,
  deleted_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pages_template_type_check
    CHECK (template_type IN ('default','full_width','landing','archive_listing','contact')),
  UNIQUE (tenant_id, slug)
);

-- ----------------------------------------------------------------------------
-- Reklamy (ksztalt z 20260624165807)
--
-- 20260823170000 wystawia `event_ad_placements()`, ktora czyta OBIE tabele
-- reklamowe i rzutuje trzy enumy na tekst, wiec atrapa musi byc ENUMEM,
-- a nie tekstem - inaczej rzutowanie `p.position::text` przeszlo by na fikcji,
-- a blad w nazwie wariantu nie wyszedlby nigdy.
--
-- ISTOTNE: `ad_page_type` NIE MA tutaj wariantu `'event'`. Dodaje go dopiero
-- migracja 20260823170000 (`ALTER TYPE ... ADD VALUE IF NOT EXISTS 'event'`,
-- zadanie EB-937). Gdyby atrapa go zawierala, replay tamtej linijki nie
-- sprawdzalby niczego - a to jest wlasnie ta klasa zmiany, ktorej `ADD VALUE`
-- w transakcji nie wybacza.
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.ad_slot_kind AS ENUM ('html', 'script', 'image');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.ad_slot_status AS ENUM ('active', 'paused');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.ad_position AS ENUM
    ('header_banner','top_of_post','mid_post','bottom_of_post',
     'sidebar','in_feed','footer_slideup');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.ad_page_type AS ENUM
    ('all','home','post','page','category','tag','archive','search');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Z `ad_slots` funkcja czyta name/kind/status/html/script/image_*/width/height/
-- requires_consent/targeting. `notes` celowo NIE MA: komentarz migracji mowi
-- wprost, ze funkcja jej nie oddaje, wiec kolumna w atrapie byla by zaproszeniem
-- do przypadkowego `SELECT *`.
CREATE TABLE IF NOT EXISTS public.ad_slots (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name             text NOT NULL,
  kind             public.ad_slot_kind NOT NULL DEFAULT 'html',
  status           public.ad_slot_status NOT NULL DEFAULT 'active',
  html             text,
  script           text,
  image_url        text,
  image_link       text,
  image_alt        text,
  width            int,
  height           int,
  requires_consent boolean NOT NULL DEFAULT true,
  targeting        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ad_placements (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  slot_id    uuid NOT NULL REFERENCES public.ad_slots(id) ON DELETE CASCADE,
  position   public.ad_position NOT NULL,
  page_type  public.ad_page_type NOT NULL DEFAULT 'all',
  page_id    uuid,
  config     jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort_order int NOT NULL DEFAULT 0,
  active     boolean NOT NULL DEFAULT true,
  starts_at  timestamptz,
  ends_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- CRM: firmy i leady (ksztalt z 20260706201356)
--
-- 20260823150000 i 20260823160000 wiaza uczestnikow i sponsorow z firmami
-- kluczem obcym ZLOZONYM `(tenant_id, company_id)`, wiec obie migracje same
-- zakladaja na `crm_companies` ograniczenie `UNIQUE (tenant_id, id)` - i robia
-- to przez `conrelid = 'public.crm_companies'::regclass`, czyli PADAJA, jesli
-- tabeli nie ma. Atrapa jest tu warunkiem samego replayu, nie ozdoba.
--
-- `name_norm` jest kolumna GENEROWANA i modul po niej dopasowuje firmy przy
-- scalaniu duplikatow, wiec musi byc generowana rowniez tutaj - zwykla kolumna
-- tekstowa dawalaby NULL i dopasowanie nigdy by nie trafilo.
-- ----------------------------------------------------------------------------
-- KOLUMNY MARKI SA CZESCIA ATRAPY, BO MODUL PO NIE SIEGA. `crm_company_brand`
-- i kartoteka sponsorow czytaja `logo_url`, `website` i `branch`; bez nich
-- replay przewraca sie na `column c.logo_url does not exist`. Atrapa ma byc taka,
-- jakiej modul POTRZEBUJE - nie mniejsza (bo wtedy nie da sie odtworzyc migracji)
-- i nie wieksza (bo wtedy harness zaczyna testowac CRM, a nie Wydarzenia).
CREATE TABLE IF NOT EXISTS public.crm_companies (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL,
  name       text NOT NULL,
  name_norm  text GENERATED ALWAYS AS (lower(btrim(name))) STORED,
  domain     text,
  logo_url   text,
  website    text,
  branch     text,
  city       text,
  country    text,
  email      text,
  aliases    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.crm_leads (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  email      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- `events` - ATRAPA TABELY BAZOWEJ
--
-- Tabela istnieje na produkcji od 20260713093000. Harness NIE wykonuje tamtej
-- migracji (jej selektor by ja wciagnal razem z calym modulem spolecznosci,
-- warstwami i szyna powiadomien), wiec stawia atrape o dokladnie tym ksztalcie,
-- ktory modul Wydarzen czyta i rozszerza:
--   * kolumny tozsamosci i harmonogramu (`slug`, `title_*`, `starts_at`, ...);
--   * `kind` z CHECK-iem szesciu wartosci - 20260823120000 celowo zostawia go
--     jako kolumne zgodnosci i backfilluje z niego katalog `event_types`;
--   * `visibility`, `min_tier_rank`, `capacity`, `status`, `chatham_house` -
--     czytaja je bramki warstwowe i widoki publiczne modulu.
-- Kolumny cyklu zycia i przeplywu (`published_at`, `format`, `guest_mode`, ...)
-- oraz `root_page_id`/`branding` doklada 20260823120000 - i DLATEGO nie ma ich
-- tutaj. Gdyby byly, replay tamtej migracji nie sprawdzalby niczego.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT public.public_tenant_id()
    REFERENCES public.tenants(id) ON DELETE CASCADE,
  slug text NOT NULL,
  title_pl text NOT NULL,
  title_en text NOT NULL,
  description_pl text,
  description_en text,
  kind text NOT NULL DEFAULT 'webinar'
    CHECK (kind IN ('webinar', 'briefing', 'roundtable', 'ama', 'in_person', 'hybrid')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  timezone text NOT NULL DEFAULT 'Europe/Warsaw',
  location text,
  join_url text,
  recording_url text,
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'members')),
  min_tier_rank integer NOT NULL DEFAULT 0 CHECK (min_tier_rank >= 0),
  -- Okno zapisow i wczesny dostep. Nie sa ozdoba: `rsvp_event` z migracji
  -- 20260823136000, ktora ten harness REPLAYUJE, czyta oba pola przy kazdym
  -- zapisie (odmowa `events: rsvp not open` plus wyjatek dla rangi
  -- z pierwszenstwem). Bez nich replay przechodzi, ale kazda asercja o oknie
  -- zapisow musialaby dolozyc te kolumny u siebie - i jeden plik asercji
  -- naprawde to robil, mutujac WSPOLNY schemat poza transakcja, czyli takze
  -- dla plikow, ktore biegna po nim. Atrapa deklaruje to, czego modul wymaga.
  rsvp_opens_at timestamptz,
  early_rsvp_rank integer CHECK (early_rsvp_rank IS NULL OR early_rsvp_rank >= 0),
  capacity integer CHECK (capacity IS NULL OR capacity > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  host_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  chatham_house boolean NOT NULL DEFAULT false,
  cover_url text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, slug),
  CHECK (slug ~ '^[a-z0-9-]{3,120}$'),
  CHECK (btrim(title_pl) <> '' AND btrim(title_en) <> ''),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.events TO anon, authenticated;
GRANT ALL ON public.events TO service_role;

-- ---------------------------------------------------------------------------
-- JEZYK ODBIORCY MAILA - atrapy pod `_event_issue_ticket_codes` (20260923110000)
-- i `event_registration_notify_payload`. Obie funkcje wybieraja jezyk maila
-- z `profiles.prefs`, a dla goscia bez konta z `newsletter_subscribers`.
-- Ksztalt z oryginalow: `prefs` (20260601055702) i `newsletter_subscribers`
-- (20260601054247) - tylko kolumny, ktore czyta modul.
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS prefs jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  email      text NOT NULL,
  language   text NOT NULL DEFAULT 'pl',
  UNIQUE (tenant_id, email)
);

-- ---------------------------------------------------------------------------
-- KASA I SILNIK KUPONOW - atrapy pod migracje 20260824080000 (wejsciowki,
-- pakiety, kupony). Modul Wydarzen zaczal od niej zalezec od trzech rzeczy
-- spoza swojego zakresu, a harness wylapal to REPLAYEM, nie lektura:
-- "relation public.payment_orders does not exist".
--
-- Ksztalt z oryginalow: payment_orders, b2b_coupons i b2b_coupon_redemptions
-- (20260721070203), b2b_coupon_campaigns (20260721082414), verification_domains
-- plus kolumna `academic` (20260822171037). Wchodzi WYLACZNIE to, czego dotyka
-- modul - kolumny rozliczeniowe, ktorych zaden RPC wydarzen nie czyta, sa poza
-- atrapa, zgodnie z zasada calego tego pliku.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',
  amount_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'PLN',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- `updated_at` (ksztalt z 20260624172041): `payments_apply_event_ticket_outcome`
  -- stempluje nim zamowienie przy zwrocie. Bez tej kolumny asercje zwrotu
  -- przewracaly sie w harnessie na 42703, a na produkcji nie ma z tym nic
  -- wspolnego - kolumna tam jest od zalozenia tabeli.
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.b2b_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text,
  description text,
  discount_kind text NOT NULL CHECK (discount_kind IN ('percent', 'fixed')),
  discount_percent integer CHECK (discount_percent IS NULL OR discount_percent BETWEEN 1 AND 100),
  discount_cents integer CHECK (discount_cents IS NULL OR discount_cents > 0),
  currency text,
  active boolean NOT NULL DEFAULT true,
  max_redemptions integer CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  redemptions_count integer NOT NULL DEFAULT 0,
  valid_from timestamptz,
  valid_until timestamptz,
  plan_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  campaign_id uuid,
  grants_tier_key text,
  grants_duration_days integer,
  newsletter_segment text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT b2b_coupons_code_unique UNIQUE (tenant_id, code),
  CONSTRAINT b2b_coupons_discount_shape CHECK (
    (discount_kind = 'percent' AND discount_percent IS NOT NULL AND discount_cents IS NULL)
    OR (discount_kind = 'fixed' AND discount_cents IS NOT NULL AND discount_percent IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.b2b_coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  coupon_id uuid NOT NULL REFERENCES public.b2b_coupons(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.payment_orders(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  applied_cents integer NOT NULL DEFAULT 0,
  original_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'PLN',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.b2b_coupon_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  prefix text NOT NULL DEFAULT '',
  code_length integer NOT NULL DEFAULT 8 CHECK (code_length BETWEEN 4 AND 24),
  code_count integer NOT NULL CHECK (code_count > 0 AND code_count <= 10000),
  generated_count integer NOT NULL DEFAULT 0,
  discount_kind text NOT NULL CHECK (discount_kind IN ('percent', 'fixed')),
  discount_percent integer CHECK (discount_percent IS NULL OR discount_percent BETWEEN 1 AND 100),
  discount_cents integer CHECK (discount_cents IS NULL OR discount_cents > 0),
  currency text,
  max_redemptions_per_code integer DEFAULT 1,
  valid_from timestamptz,
  valid_until timestamptz,
  plan_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  grants_tier_key text,
  grants_duration_days integer,
  newsletter_segment text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'generated', 'sent', 'archived')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.verification_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  domain text NOT NULL,
  badge text NOT NULL DEFAULT 'verified',
  active boolean NOT NULL DEFAULT true,
  require_email_confirmed boolean NOT NULL DEFAULT true,
  academic boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Weryfikacja akademicka jako ATRAPA O ZEROWEJ LOGICE WLASNEJ: czyta prawdziwa
-- tabele domen i prawdziwy adres wolajacego. Gdyby zwracala stala, kazda asercja
-- o stawce akademickiej przechodzilaby zawsze i nie mierzylaby niczego.
--
-- KSZTALT JAK NA PRODUKCJI: `jsonb` z polem `automatic` (20260822171037).
-- Do 2026-10-07 atrapa zwracala `boolean` - i dlatego harness nie widzial, ze
-- `event_audience_qualifies` robila `AND` na jsonb (42804 dla KAZDEJ widowni
-- akademickiej). Atrapa o innym typie niz oryginal ukrywa usterke, ktorej
-- harness ma szukac.
CREATE OR REPLACE FUNCTION public.my_academic_domain_verification()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
  SELECT jsonb_build_object('automatic', EXISTS (
    SELECT 1
    FROM auth.users u
    JOIN public.verification_domains d
      ON d.domain = split_part(lower(btrim(u.email)), '@', 2)
    WHERE u.id = auth.uid()
      AND d.active
      AND d.academic
      AND d.tenant_id = public._caller_tenant()
  ));
$fn$;

-- POLITYKI `events` - ATRAPA, ale ATRAPA OBOWIAZKOWA (z 20260713093000).
--
-- Zadna z dziesieciu migracji modulu nie tworzy polityki na `events`; siedza
-- one w 20260713093000, ktorej harness nie wykonuje. Kusi wiec zostawic tabele
-- z wlaczonym RLS i bez polityk - i to jest PULAPKA, ktora ten harness raz
-- juz w siebie wpadl. RLS bez polityki znaczy ODMOWA WSZYSTKIEGO, a polityki
-- tabel POTOMNYCH modulu sprawdzaja wydarzenie podzapytaniem
-- `EXISTS (SELECT 1 FROM public.events e WHERE e.id = ...)`, ktore biegnie
-- z uprawnieniami WOLAJACEGO. Deny-all na `events` uniewaznia wiec KAZDA
-- polityke modulu: wszystkie asercje o izolacji przechodzilyby na pustym
-- wyniku, nie odrozniajac izolacji od blokady.
--
-- Ksztalt jest przepisany co do znaku, wraz z roznica, ktora ma znaczenie dla
-- testow: odczyt publiczny wiaze wiersz z `public_tenant_id()`, a odczyt
-- redakcyjny z `current_tenant_id()` (czyli z naglowkiem hosta).
DROP POLICY IF EXISTS "events public read" ON public.events;
CREATE POLICY "events public read" ON public.events
  FOR SELECT TO anon, authenticated
  USING (
    status = 'published'
    AND tenant_id = (SELECT public.public_tenant_id())
  );

DROP POLICY IF EXISTS "events staff read" ON public.events;
CREATE POLICY "events staff read" ON public.events
  FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
      OR public.has_role((SELECT auth.uid()), 'editor'::public.app_role)
    )
  );

DROP POLICY IF EXISTS "events staff write" ON public.events;
CREATE POLICY "events staff write" ON public.events
  FOR ALL TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
      OR public.has_role((SELECT auth.uid()), 'editor'::public.app_role)
    )
  )
  WITH CHECK (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
      OR public.has_role((SELECT auth.uid()), 'editor'::public.app_role)
    )
  );

-- ----------------------------------------------------------------------------
-- `event_rsvps` - ATRAPA (ksztalt z 20260713093000 i 20260721150000)
-- Modul Wydarzen migruje z niej dane do `event_registrations` i utrzymuje
-- zgodnosc wsteczna, wiec potrzebuje jej dokladnego ksztaltu. Lista rezerwowa
-- RSVP (20260721150000: status `waitlist` + `waitlisted_at` i spojnosc obu)
-- jest czescia ksztaltu: sprzatanie po utracie biletu
-- (`_event_legacy_rsvp_release`, 20260926153100) zwalnia tez wiersze
-- `waitlist`, a plik 13 sprawdza to na takim wierszu.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_rsvps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'going',
  reminded_at timestamptz,
  waitlisted_at timestamptz,
  CONSTRAINT event_rsvps_status_check
    CHECK (status IN ('going', 'interested', 'cancelled', 'waitlist')),
  CONSTRAINT event_rsvps_waitlist_marker_check
    CHECK (status <> 'waitlist' OR waitlisted_at IS NOT NULL),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);
ALTER TABLE public.event_rsvps ENABLE ROW LEVEL SECURITY;
-- Na produkcji `anon` NIE MA grantu na `event_rsvps` (20260713093000 daje go
-- tylko `authenticated`). Nadanie go tutaj byloby atrapa szersza od prawdy.
GRANT SELECT ON public.event_rsvps TO authenticated;
GRANT ALL ON public.event_rsvps TO service_role;

-- ----------------------------------------------------------------------------
-- `plan_ticket_claims` - ATRAPA (ksztalt z 20260822091000 / 20260822171037)
-- Pula biletow wliczonych w plan. Modul dopisuje do niej `registration_id`
-- (20260926180000), wiec replay potrzebuje TABELI - atrapa w transakcji
-- pliku asercji juz nie wystarcza. Kolumny, CHECK-i i unikat (user_id,
-- event_id) jak na produkcji; `org_id` bez klucza obcego, bo
-- `member_organizations` nie ma w atrapach (modul jej nie czyta).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plan_ticket_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  org_id uuid,
  tier_key text NOT NULL,
  period_start date NOT NULL,
  period_end date NOT NULL,
  face_value_cents integer NOT NULL DEFAULT 0 CHECK (face_value_cents >= 0),
  currency text NOT NULL DEFAULT 'PLN',
  claimed_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  CONSTRAINT plan_ticket_claims_period_check CHECK (period_end > period_start),
  CONSTRAINT plan_ticket_claims_user_event_uniq UNIQUE (user_id, event_id)
);
ALTER TABLE public.plan_ticket_claims ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.plan_ticket_claims TO authenticated;
GRANT ALL ON public.plan_ticket_claims TO service_role;

-- Polityki z 20260713093000. Ten sam powod, co przy `events`: modul czyta
-- `event_rsvps` z widokow frontu (zgodnosc wsteczna zapisow), wiec deny-all
-- na tej tabeli zamienialby asercje o zapisach w asercje o niczym.
DROP POLICY IF EXISTS "rsvps owner read" ON public.event_rsvps;
CREATE POLICY "rsvps owner read" ON public.event_rsvps
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "rsvps staff read" ON public.event_rsvps;
CREATE POLICY "rsvps staff read" ON public.event_rsvps
  FOR SELECT TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (
      public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
      OR public.has_role((SELECT auth.uid()), 'editor'::public.app_role)
    )
  );

-- ----------------------------------------------------------------------------
-- `speaker_profiles` - ATRAPA (ksztalt z 20260727200000)
-- 20260823150000 wiaze osoby wydarzenia z profilami scenicznymi; z atrapy
-- wchodzi tylko to, co czyta modul (tozsamosc, naglowek, widocznosc).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.speaker_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT public.public_tenant_id()
    REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  headline_pl text,
  headline_en text,
  bio_pl text,
  bio_en text,
  is_public boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);
ALTER TABLE public.speaker_profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.speaker_profiles TO anon, authenticated;
GRANT ALL ON public.speaker_profiles TO service_role;

-- ----------------------------------------------------------------------------
-- MODUL KLUBOW DYSKUSYJNYCH - ATRAPA
--
-- PO CO. `20260826182500_event_attendees_and_discussions.sql` przypina do
-- wydarzenia klub i grupe (`events.discussion_club_id`, `discussion_group_id`),
-- a `event_discussions` czyta `clubs`, `club_groups`, `club_threads` i wola
-- `club_capabilities`. Bez tych atrap replay wywala sie na
-- `relation "public.clubs" does not exist` i zaden test frontu nie rusza.
--
-- ZADNA SYGNATURA NIE JEST SZERSZA OD PRODUKCYJNEJ. Kazdy blok ma w komentarzu
-- migracje zrodlowa, a cialo `club_capabilities` zostalo porownane `diff`-em
-- z 20260812091500. To jest lekcja z `public.is_staff()`: wlasna atrapa
-- przyjmujaca argument przepuscila blad 42883 i migracja nie wchodzila wcale,
-- bo w bazie ta funkcja NIE MA argumentu.
-- ----------------------------------------------------------------------------

-- [20260808090000_discussion_clubs_a1_structure.sql] clubs
CREATE TABLE IF NOT EXISTS public.clubs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  slug              text NOT NULL,
  name_pl           text NOT NULL,
  name_en           text NOT NULL,
  tagline_pl        text,
  tagline_en        text,
  description_pl    text,
  description_en    text,
  icon              text NOT NULL DEFAULT 'MessagesSquare',
  accent_color      text,
  cover_image_url   text,

  visibility        text NOT NULL DEFAULT 'members'
                    CHECK (visibility IN ('public', 'members', 'private', 'secret')),
  join_policy       text NOT NULL DEFAULT 'request'
                    CHECK (join_policy IN ('open', 'request', 'invite')),
  min_tier_rank     integer NOT NULL DEFAULT 0 CHECK (min_tier_rank >= 0),
  attribution_mode  text NOT NULL DEFAULT 'attributed'
                    CHECK (attribution_mode IN ('attributed', 'chatham', 'anonymous_allowed')),
  who_can_post      text NOT NULL DEFAULT 'moderators'
                    CHECK (who_can_post IN ('members', 'moderators', 'staff_only')),
  moderation_mode   text NOT NULL DEFAULT 'trusted'
                    CHECK (moderation_mode IN ('post', 'pre', 'trusted')),

  policy_area       text,
  rules_pl          text,
  rules_en          text,

  status            text NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'active', 'archived')),

  -- Denormalizacja swiadoma: lista klubow i lista tematow to ekrany otwierane
  -- najczesciej w calym module i nie moga liczyc COUNT(*) per wiersz.
  member_count      integer NOT NULL DEFAULT 0,
  group_count       integer NOT NULL DEFAULT 0,
  thread_count      integer NOT NULL DEFAULT 0,
  last_activity_at  timestamptz,

  created_by        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT clubs_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT clubs_name_pl_len CHECK (char_length(btrim(name_pl)) BETWEEN 2 AND 120),
  CONSTRAINT clubs_name_en_len CHECK (char_length(btrim(name_en)) BETWEEN 2 AND 120)
);

-- [20260808090000_discussion_clubs_a1_structure.sql] club_groups
CREATE TABLE IF NOT EXISTS public.club_groups (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  club_id           uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  slug              text NOT NULL,
  name_pl           text NOT NULL,
  name_en           text NOT NULL,
  description_pl    text,
  description_en    text,
  icon              text,
  accent_color      text,
  sort_order        integer NOT NULL DEFAULT 0,

  -- Dziedziczenie: NULL = wez z klubu, wartosc = nadpisz.
  visibility        text CHECK (visibility IN ('members', 'private', 'secret')),
  who_can_post      text CHECK (who_can_post IN ('members', 'moderators', 'staff_only')),
  moderation_mode   text CHECK (moderation_mode IN ('post', 'pre', 'trusted')),
  min_tier_rank     integer CHECK (min_tier_rank IS NULL OR min_tier_rank >= 0),
  attribution_mode  text CHECK (attribution_mode IN ('attributed', 'chatham', 'anonymous_allowed')),

  -- Harmonogram (V2 §5). Egzekwowany przez club_capabilities, nie przez UI.
  opens_at          timestamptz,
  closes_at         timestamptz,
  status            text NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'scheduled', 'active', 'frozen', 'archived')),

  anchor_type       text CHECK (anchor_type IN ('eu_policy_item', 'post', 'event', 'research_program')),
  anchor_id         text,

  thread_count      integer NOT NULL DEFAULT 0,
  last_activity_at  timestamptz,

  created_by        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT club_groups_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT club_groups_name_pl_len CHECK (char_length(btrim(name_pl)) BETWEEN 2 AND 120),
  CONSTRAINT club_groups_name_en_len CHECK (char_length(btrim(name_en)) BETWEEN 2 AND 120),
  -- Okno dyskusji musi byc oknem, nie punktem w odwrotnej kolejnosci.
  CONSTRAINT club_groups_window_sane CHECK (opens_at IS NULL OR closes_at IS NULL OR closes_at > opens_at),
  CONSTRAINT club_groups_anchor_pair CHECK ((anchor_type IS NULL) = (anchor_id IS NULL))
);

-- [20260808090000_discussion_clubs_a1_structure.sql] club_members
CREATE TABLE IF NOT EXISTS public.club_members (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  club_id           uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id           uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  role              text NOT NULL DEFAULT 'member'
                    CHECK (role IN ('lead', 'moderator', 'member', 'observer')),
  status            text NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active', 'pending', 'invited', 'banned', 'left')),
  notify_level      text NOT NULL DEFAULT 'digest'
                    CHECK (notify_level IN ('all', 'mentions', 'digest', 'none')),

  -- Kadencja roli (V2 §5.4): moderator na kwartal wraca do 'member' bez recznej
  -- pracy admina. Wygasniecie realnie odbiera uprawnienia - patrz
  -- club_effective_member_role() ponizej, gdzie data jest czytana przy KAZDYM
  -- wyliczeniu zdolnosci, a nie dopiero przez nocny job.
  role_expires_at   timestamptz,

  rules_accepted_at timestamptz,
  invited_by        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  invite_source     text NOT NULL DEFAULT 'direct'
                    CHECK (invite_source IN ('direct', 'email', 'link', 'segment', 'auto', 'self')),
  banned_reason     text,
  joined_at         timestamptz NOT NULL DEFAULT now(),
  last_read_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT club_members_club_user_key UNIQUE (club_id, user_id)
);

-- [20260808090000_discussion_clubs_a1_structure.sql] is_club_admin(uuid DEFAULT auth.uid()) -> boolean
CREATE OR REPLACE FUNCTION public.is_club_admin(_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _user_id IS NOT NULL
     AND (public.has_role(_user_id, 'admin')
          OR public.has_role(_user_id, 'super_admin'));
$$;

-- [20260807152937_619d4282-bdd4-4414-a524-75a2ed752b63.sql] club_effective_member_role(text, timestamptz) -> text
CREATE OR REPLACE FUNCTION public.club_effective_member_role(
  _role text, _role_expires_at timestamptz
)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN _role IS NULL THEN NULL
    WHEN _role IN ('lead', 'moderator')
         AND _role_expires_at IS NOT NULL
         AND _role_expires_at <= now()
      THEN 'member'
    ELSE _role
  END;
$$;

-- [20260811224504_57fa01db-327a-4989-8b32-ee0253023d7e.sql] is_nes_staff(uuid DEFAULT auth.uid()) -> boolean
CREATE OR REPLACE FUNCTION public.is_nes_staff(_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT _user_id IS NOT NULL
     AND (
       public.has_role(_user_id, 'admin')
       OR public.has_role(_user_id, 'super_admin')
       OR public.has_role(_user_id, 'editor')
       OR public.has_role(_user_id, 'author')
       OR EXISTS (
         SELECT 1 FROM public.profiles p
          WHERE p.id = _user_id
            AND lower(COALESCE(p.email, '')) LIKE '%@neweuropeanstrategies.com'
       )
     );
$function$;

-- [20260808093000_discussion_clubs_a3_threads.sql] club_threads
-- JEDNA ROZNICA WOBEC ORYGINALU: kolumna GENERATED `search_vector` odwoluje sie
-- do konfiguracji `public.nes_polish`, ktora stawia inna migracja tego samego
-- modulu. Nie jest czytana przez event_discussions, wiec atrapa jej nie ma -
-- i to jest UBYTEK, nie zmiana ksztaltu tego, co testujemy.
CREATE TABLE IF NOT EXISTS public.club_threads (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  club_id           uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  group_id          uuid NOT NULL REFERENCES public.club_groups(id) ON DELETE CASCADE,
  author_id         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  slug              text NOT NULL,

  title             text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 5 AND 200),
  body              text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 10 AND 20000),

  kind              text NOT NULL DEFAULT 'discussion'
                    CHECK (kind IN ('discussion', 'question', 'position',
                                    'resource', 'announcement', 'poll')),
  status            text NOT NULL DEFAULT 'open'
                    CHECK (status IN ('pending', 'open', 'resolved', 'dormant',
                                      'locked', 'hidden', 'deleted')),

  is_anonymous      boolean NOT NULL DEFAULT false,

  anchor_type       text CHECK (anchor_type IN ('eu_policy_item', 'post', 'event',
                                                'research_program', 'club_thread')),
  anchor_id         text,

  pinned_at         timestamptz,
  locked_at         timestamptz,
  resolved_reply_id uuid,

  -- Denormalizacja swiadoma: lista tematow jest ekranem otwieranym najczesciej
  -- w calym module i nie moze liczyc COUNT(*) per wiersz.
  reply_count       integer NOT NULL DEFAULT 0,
  participant_count integer NOT NULL DEFAULT 0,
  reaction_count    integer NOT NULL DEFAULT 0,
  last_reply_at     timestamptz,

  -- Kolumna, nie widok: lista tematow nie moze liczyc potegi per wiersz.
  hotness           numeric NOT NULL DEFAULT 0,

  -- Konfiguracja public.nes_polish - patrz sekcja 0.

  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  edited_at         timestamptz,
  edit_count        smallint NOT NULL DEFAULT 0,

  CONSTRAINT club_threads_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT club_threads_anchor_pair CHECK ((anchor_type IS NULL) = (anchor_id IS NULL)),
  -- Rozstrzygajaca odpowiedz ma sens wylacznie w pytaniu.
  CONSTRAINT club_threads_resolved_only_question
    CHECK (resolved_reply_id IS NULL OR kind = 'question')
);


-- [20260809212413_60a2e464-fda8-4bf6-ba8d-029cc30a0778.sql] club_threads.attribution_mode (nadpisanie per watek)
ALTER TABLE public.club_threads
  ADD COLUMN IF NOT EXISTS attribution_mode text
  CHECK (attribution_mode IN ('attributed','chatham','anonymous_allowed'));

-- [20260812091500_club_capabilities_group_read_scope.sql] club_capabilities(uuid, uuid, uuid) - NAJNOWSZA definicja,
-- cialo 1:1, bo to jedyne zrodlo prawdy o dostepie do grupy klubu.
CREATE OR REPLACE FUNCTION public.club_capabilities(_club_id uuid, _group_id uuid DEFAULT NULL::uuid, _user_id uuid DEFAULT auth.uid())
 RETURNS TABLE(can_read boolean, can_post_thread boolean, can_reply boolean, can_react boolean, can_moderate boolean, can_manage boolean, can_invite boolean, can_see_members boolean, can_reveal_author boolean, effective_role text, reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_club        public.clubs%ROWTYPE;
  v_group       public.club_groups%ROWTYPE;
  v_member      public.club_members%ROWTYPE;
  v_caller      uuid := auth.uid();
  v_is_admin    boolean;
  v_is_editor   boolean;
  v_is_staff    boolean;
  v_home_tenant uuid;
  v_role        text;
  v_visibility  text;
  v_who_can_post text;
  v_min_tier    integer;
  v_reason      text := NULL;
  v_read        boolean := false;
  v_group_open  boolean := true;
  v_group_visible boolean := true;
BEGIN
  SELECT * INTO v_club FROM public.clubs c WHERE c.id = _club_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, false, false, false, false, false, false, false, false,
                        'non_member'::text, 'not_found'::text;
    RETURN;
  END IF;
  IF _user_id IS DISTINCT FROM v_caller
     AND NOT (public.is_club_admin(v_caller) AND v_club.tenant_id = public.current_tenant_id())
  THEN
    _user_id := v_caller;
  END IF;
  v_is_admin  := public.is_club_admin(_user_id);
  v_is_staff  := public.is_nes_staff(_user_id);
  v_is_editor := _user_id IS NOT NULL AND (public.has_role(_user_id, 'editor') OR v_is_staff);
  SELECT p.tenant_id INTO v_home_tenant FROM public.profiles p WHERE p.id = _user_id;
  IF _user_id IS NULL THEN
    IF v_club.visibility = 'public' AND v_club.status = 'active'
       AND v_club.tenant_id = public.public_tenant_id() THEN
      RETURN QUERY SELECT true, false, false, false, false, false, false, false, false,
                          'non_member'::text, NULL::text;
    ELSE
      RETURN QUERY SELECT false, false, false, false, false, false, false, false, false,
                          'non_member'::text, 'auth_required'::text;
    END IF;
    RETURN;
  END IF;
  IF v_home_tenant IS NULL OR v_home_tenant <> v_club.tenant_id THEN
    RETURN QUERY SELECT false, false, false, false, false, false, false, false, false,
                        'non_member'::text, 'not_found'::text;
    RETURN;
  END IF;
  IF _group_id IS NOT NULL THEN
    SELECT * INTO v_group FROM public.club_groups g
     WHERE g.id = _group_id AND g.club_id = _club_id;
    IF NOT FOUND THEN
      RETURN QUERY SELECT false, false, false, false, false, false, false, false, false,
                          'non_member'::text, 'not_found'::text;
      RETURN;
    END IF;
  END IF;
  SELECT * INTO v_member FROM public.club_members m
   WHERE m.club_id = _club_id AND m.user_id = _user_id;
  IF FOUND AND v_member.status = 'banned' THEN
    RETURN QUERY SELECT false, false, false, false, false, false, false, false, false,
                        'banned'::text, 'banned'::text;
    RETURN;
  END IF;
  v_role := CASE
    WHEN v_member.id IS NULL OR v_member.status <> 'active' THEN 'non_member'
    ELSE public.club_effective_member_role(v_member.role, v_member.role_expires_at)
  END;
  IF v_club.visibility = 'secret' AND v_role = 'non_member' AND NOT v_is_admin AND NOT v_is_staff THEN
    RETURN QUERY SELECT false, false, false, false, false, false, false, false, false,
                        'non_member'::text, 'not_found'::text;
    RETURN;
  END IF;
  IF v_club.status <> 'active' AND NOT v_is_admin AND NOT v_is_staff THEN
    RETURN QUERY SELECT false, false, false, false, false, false, false, false, false,
                        v_role,
                        CASE WHEN v_club.status = 'draft' THEN 'not_open_yet' ELSE 'archived' END;
    RETURN;
  END IF;
  v_visibility   := COALESCE(v_group.visibility, v_club.visibility);
  v_who_can_post := COALESCE(v_group.who_can_post, v_club.who_can_post);
  v_min_tier     := COALESCE(v_group.min_tier_rank, v_club.min_tier_rank);
  IF _group_id IS NOT NULL AND NOT v_is_admin AND NOT v_is_staff THEN
    IF v_group.status IN ('draft', 'archived') THEN
      v_group_open := false;
      v_group_visible := v_group.status <> 'draft';
      v_reason := CASE WHEN v_group.status = 'draft' THEN 'not_open_yet' ELSE 'archived' END;
    ELSIF v_group.status = 'frozen' THEN
      v_group_open := false;
      v_reason := 'group_frozen';
    ELSIF v_group.opens_at IS NOT NULL AND v_group.opens_at > now() THEN
      v_group_open := false;
      v_group_visible := false;
      v_reason := 'not_open_yet';
    ELSIF v_group.closes_at IS NOT NULL AND v_group.closes_at <= now() THEN
      v_group_open := false;
      v_reason := 'window_closed';
    END IF;
  END IF;
  IF v_min_tier > 0 AND NOT v_is_admin AND NOT v_is_staff AND v_role = 'non_member' THEN
    IF _user_id = v_caller THEN
      IF NOT public.has_tier_rank(v_min_tier) THEN
        RETURN QUERY SELECT false, false, false, false, false, false, false, false, false,
                            v_role, 'tier_too_low'::text;
        RETURN;
      END IF;
    ELSE
      v_reason := COALESCE(v_reason, 'tier_unknown');
    END IF;
  END IF;
  v_read := CASE
    WHEN v_is_admin OR v_is_staff THEN true
    WHEN NOT v_group_visible THEN false
    WHEN v_role <> 'non_member' THEN true
    WHEN v_visibility IN ('public', 'members') THEN true
    ELSE false
  END;
  IF NOT v_read AND v_reason IS NULL THEN
    v_reason := 'not_member';
  END IF;
  IF v_reason IS NULL
     AND v_role IN ('member', 'observer')
     AND COALESCE(v_group.moderation_mode, v_club.moderation_mode) = 'pre' THEN
    v_reason := 'pre_moderation';
  END IF;
  RETURN QUERY SELECT
    v_read,
    CASE
      WHEN v_is_admin THEN true
      WHEN NOT v_read OR NOT v_group_open THEN false
      WHEN v_role IN ('lead', 'moderator') THEN true
      WHEN v_who_can_post = 'staff_only' THEN v_is_editor
      WHEN v_who_can_post = 'moderators' THEN false
      WHEN v_who_can_post = 'members' THEN v_role = 'member' OR v_is_editor
      ELSE v_is_staff
    END,
    CASE
      WHEN v_is_admin THEN true
      WHEN NOT v_read OR NOT v_group_open THEN false
      WHEN v_role IN ('lead', 'moderator', 'member') THEN true
      WHEN v_is_editor AND v_read THEN true
      ELSE false
    END,
    CASE
      WHEN v_is_admin THEN true
      WHEN NOT v_read OR NOT v_group_open THEN false
      WHEN v_role IN ('lead', 'moderator', 'member') THEN true
      WHEN v_is_editor AND v_read THEN true
      ELSE false
    END,
    (v_is_admin OR (v_read AND v_role IN ('lead', 'moderator'))),
    v_is_admin,
    (v_is_admin OR (v_read AND v_role = 'lead')),
    v_read,
    v_is_admin,
    v_role,
    v_reason;
END;
$function$;

-- ----------------------------------------------------------------------------
-- ATRAPA: `public.audit_log` - dziennik zdarzen uprzywilejowanych.
--
-- PO CO. `20260828162131` (audyt nadan uprawnien do stawek ulgowych) dopisuje
-- trigger na `event_audience_grants`, ktory pisze do `audit_log`, i zaklada na
-- tej tabeli indeks. Tabela nalezy do RDZENIA platformy (`20260531183823`),
-- a nie do modulu Wydarzen, wiec selektor harnessu jej migracji nie bierze -
-- i replay przewracal sie na `relation "public.audit_log" does not exist`.
--
-- Ksztalt przepisany z oryginalu ZNAK W ZNAK, zeby trigger modulu wstawial
-- do tych samych kolumn co na produkcji. Atrapa nie odtwarza polityk RLS
-- rdzenia - harness sprawdza modul Wydarzen, a nie dziennik audytu.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  actor_id    uuid,
  action      text NOT NULL,
  entity_type text NOT NULL,
  entity_id   uuid,
  metadata    jsonb,
  ip          inet,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_tenant_idx
  ON public.audit_log (tenant_id, created_at DESC);
GRANT SELECT, INSERT ON public.audit_log TO authenticated;

-- ============================================================================
-- FUNKCJE UCZESTNIKA F1-F5 (Foundation, spec B.4.1) - ATRAPY PLATFORMY
--
-- PO CO. Migracje uczestnika (`20260926153100_event_participant_foundation`,
-- `20260926153200_event_participant_defect_fixes` i migracje torow A/B/C)
-- dotykaja powierzchni platformy, ktorej ten harness dotad nie stawial:
-- potwierdzenia adresu konta, licznika limitow, skrzynki powiadomien
-- z bramka preferencji, starszych rezerwacji RSVP w ksztalcie koncowym,
-- pol operatora na zamowieniu i dziennika webhookow. Kazda atrapa ponizej
-- ma w komentarzu zrodlo produkcyjne. Tory NIE edytuja tego pliku (C.0.2) -
-- brak atrapy zglaszaja jako `PF-<X>-needs:`.
--
-- CZEGO TE ATRAPY NIE UDAJA. Zachowanie bramki preferencji (tlumienie
-- `event`, doreczanie `billing`, odrzucenie 'canceled') jest DOWODZONE
-- WYLACZNIE w pgTAP (`supabase/tests/event_participant_foundation_test.sql`,
-- `notification_preferences_gating_test.sql`) na PRAWDZIWEJ funkcji
-- z `20260926153300`. Harness tylko stoi na atrapie i sprawdza jej
-- tozsamosc (`obj_description` zaczyna sie od `events-harness stub`).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- auth.users.email_confirmed_at (potwierdzenie adresu konta, S8) - kolumna
-- stoi w ksztalcie `auth.users` w sekcji `auth` na poczatku pliku, razem
-- z uzasadnieniem DEFAULT now(). Dopisywana tu ALTER-em byla niewidoczna dla
-- czytajacego ksztalt tabeli, ktory glosil „tylko id".
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- public.rate_limits + public.rate_limit_hit - licznik okienkowy.
-- Zrodlo: 20260720071845 (tabela) i 20260724221149 (cialo funkcji). Kopia
-- atrapy liczacej z `runtime_test.d/20_registration.sql` (tamten plik stawia
-- ja tylko wtedy, gdy jej brak - po tej sekcji juz jej nie stawia i jej nie
-- sprzata). Atrapa LICZY naprawde: bramka, ktora zawsze przepuszcza, nie jest
-- bramka. ACL jak po `20260926153300` (S30): wylacznie service_role - kazdy
-- wolajacy SQL jest SECURITY DEFINER.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limits (
  scope        text NOT NULL,
  subject_id   text NOT NULL,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, subject_id, window_start)
);

CREATE OR REPLACE FUNCTION public.rate_limit_hit(
  _scope text, _subject text, _max integer, _window_minutes integer DEFAULT 1
) RETURNS TABLE(allowed boolean, hits integer, bucket_start timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $rl$
DECLARE
  v_win integer := GREATEST(1, COALESCE(_window_minutes, 1));
  v_sec integer := v_win * 60;
  v_start timestamptz := to_timestamp(
    (floor(extract(epoch FROM now()) / v_sec) * v_sec)::double precision);
  v_count integer;
BEGIN
  IF _scope IS NULL OR length(_scope) = 0 OR _subject IS NULL OR length(_subject) = 0 THEN
    RAISE EXCEPTION 'rate_limit_hit: scope/subject required';
  END IF;
  INSERT INTO public.rate_limits AS rl (scope, subject_id, window_start, count)
  VALUES (_scope, _subject, v_start, 1)
  ON CONFLICT (scope, subject_id, window_start) DO UPDATE SET count = rl.count + 1
  RETURNING rl.count INTO v_count;
  RETURN QUERY SELECT (v_count <= GREATEST(1, _max)), v_count, v_start;
END $rl$;
REVOKE ALL ON FUNCTION public.rate_limit_hit(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(text, text, integer, integer) TO service_role;

-- ----------------------------------------------------------------------------
-- public.notifications - skrzynka powiadomien (ksztalt z rdzenia platformy,
-- kolumny czytane i pisane przez `enqueue_notification`). Katalog rodzajow
-- `notifications_kind_check` = lista produkcyjna po `20260926153300`
-- (18 rodzajow z `20260812091000` + `event` + `billing`).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  kind       text NOT NULL,
  title_pl   text NOT NULL,
  title_en   text,
  body_pl    text,
  body_en    text,
  href       text,
  icon       text,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notifications_kind_check CHECK (kind IN (
    'system','comment','follow','subscription','content',
    'security','message','tracker','connection','saved_search',
    'crm_task','expert_request',
    'introduction','recommendation','endorsement',
    'profile_view','meeting_booking',
    'club','event','billing'))
);
GRANT ALL ON public.notifications TO service_role;

-- ----------------------------------------------------------------------------
-- public.notification_preferences - WYLACZNIE przelaczniki, ktore czytaja
-- producenci modulu Wydarzen (`event` z `20260926153300`, `content`, `system`)
-- oraz `push_enabled`. Pozostale kolumny produkcji sa poza atrapa.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id         uuid PRIMARY KEY,
  tenant_id       uuid,
  enabled_content boolean NOT NULL DEFAULT true,
  enabled_event   boolean NOT NULL DEFAULT true,
  enabled_system  boolean NOT NULL DEFAULT true,
  push_enabled    boolean NOT NULL DEFAULT false
);
GRANT ALL ON public.notification_preferences TO service_role;

-- ----------------------------------------------------------------------------
-- public.enqueue_notification - BEHAWIORALNE LUSTRO producenta
-- (20260812091000 + gałąź `event` i always-on `security`/`billing`
-- z 20260926153300). Bramka czyta preferencje ODBIORCY, tenant z jego profilu,
-- deduplikacja 5 minut po (user, kind, href), a kazdy blad zwraca NULL
-- (wywolanie z triggera nie moze wywrocic transakcji uzytkownika).
-- Tozsamosc atrapy jest asercja w `13_participant_foundation.sql`: gdyby replay
-- kiedys zlapal prawdziwa migracje platformy, test o tym powie.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enqueue_notification(
  p_user_id uuid, p_kind text, p_title_pl text, p_title_en text,
  p_body_pl text DEFAULT NULL::text, p_body_en text DEFAULT NULL::text,
  p_href text DEFAULT NULL::text, p_icon text DEFAULT NULL::text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE v_tenant uuid; v_id uuid; v_enabled boolean;
BEGIN
  IF p_user_id IS NULL OR p_kind IS NULL OR btrim(p_kind) = '' THEN RETURN NULL; END IF;
  IF p_kind NOT IN ('security', 'billing') THEN
    SELECT CASE p_kind
             WHEN 'content' THEN np.enabled_content
             WHEN 'system'  THEN np.enabled_system
             WHEN 'event'   THEN np.enabled_event
             ELSE true END
      INTO v_enabled FROM public.notification_preferences np WHERE np.user_id = p_user_id;
    IF v_enabled IS FALSE THEN RETURN NULL; END IF;
  END IF;
  SELECT tenant_id INTO v_tenant FROM public.profiles WHERE id = p_user_id;
  IF v_tenant IS NULL THEN
    v_tenant := COALESCE(public.public_tenant_id(), public.current_tenant_id());
  END IF;
  IF v_tenant IS NULL THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM public.notifications n
    WHERE n.user_id = p_user_id AND n.kind = p_kind
      AND COALESCE(n.href, '') = COALESCE(p_href, '')
      AND n.created_at > now() - interval '5 minutes') THEN RETURN NULL; END IF;
  INSERT INTO public.notifications (
    user_id, tenant_id, kind, title_pl, title_en, body_pl, body_en, href, icon
  ) VALUES (
    p_user_id, v_tenant, p_kind,
    COALESCE(NULLIF(btrim(p_title_pl), ''), NULLIF(btrim(p_title_en), ''), p_kind),
    NULLIF(btrim(p_title_en), ''),
    NULLIF(btrim(p_body_pl), ''),
    NULLIF(btrim(p_body_en), ''),
    NULLIF(btrim(p_href), ''),
    NULLIF(btrim(p_icon), '')
  ) RETURNING id INTO v_id;
  RETURN v_id;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END $fn$;
COMMENT ON FUNCTION public.enqueue_notification(uuid, text, text, text, text, text, text, text) IS
  'events-harness stub: enqueue_notification (source 20260812091000 + 20260926153300)';
REVOKE ALL ON FUNCTION public.enqueue_notification(uuid, text, text, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_notification(uuid, text, text, text, text, text, text, text)
  TO service_role;

-- ----------------------------------------------------------------------------
-- payment_orders - pola operatora i cyklu zycia czytane przez tor B
-- (kontekst zwrotu, klasyfikacja zamowien). Zrodlo: 20260624172041 i latki
-- rozliczen (provider*, environment, paid_at, kind). UWAGA: kolumne
-- `refunded_amount_cents` dostarcza REPLAYOWANA migracja modulu
-- `20260830090000:89-90` - atrapa jej NIE dodaje (nikt jej nie dodaje drugi raz).
-- ----------------------------------------------------------------------------
ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'stripe',
  ADD COLUMN IF NOT EXISTS provider_session_id text,
  ADD COLUMN IF NOT EXISTS provider_payment_intent_id text,
  ADD COLUMN IF NOT EXISTS provider_intent_id text,
  ADD COLUMN IF NOT EXISTS provider_customer_id text,
  ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'live',
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'one_time';

-- ----------------------------------------------------------------------------
-- public.payment_webhook_events - dziennik webhookow operatora (ksztalt
-- z rdzenia rozliczen; kolumny czytane przez widoki zamowien modulu
-- `20260828063423` i `20260830090000`).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid,
  user_id      uuid,
  customer_id  text,
  event_type   text NOT NULL,
  status       text NOT NULL DEFAULT 'processed',
  occurred_at  timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  retry_count  integer NOT NULL DEFAULT 0
);
GRANT ALL ON public.payment_webhook_events TO service_role;

-- === f0: most osoba wydarzenia -> kontakt CRM (_event_person_crm_sync) ===
-- PO CO. Migracja 20260926090000 stawia JEDYNE wejscie modulu Wydarzen do
-- `crm_leads`: most wola `crm_upsert_from_form`, pisze `crm_consent_log`
-- i `audit_log`, a jego asercje (runtime_test.d/14_crm_bridge.sql) mierza
-- zachowanie na PRAWDZIWYM ksztalcie kartoteki. Atrapa `crm_leads` wyzej ma
-- tylko `id/tenant_id/email` - wystarczala replayowi, ale most na takim
-- ksztalcie nie wykonalby ani jednego zapisu. Ponizej wchodzi dokladnie to,
-- czego most dotyka, PRZEPISANE Z ORYGINALOW:
--   * enumy `crm_stage` i `crm_source_type` (20260630053403) - w PIERWOTNYM
--     skladzie, bo wartosc `event` dopisuje migracja 20260926085900 i replay ma
--     to pokazac, a nie zastac gotowe;
--   * kolumny `crm_leads` (20260630053403, 20260630060254, 20260706201356,
--     20260722094744) z unikalnym `(tenant_id, email_norm)`, czesciowo
--     unikalnym `(tenant_id, phone_norm)` i CHECK-iem segmentu w ostatnim
--     skladzie SPRZED modulu (20260814122512) - 20260926090000 go podmienia;
--   * trigger normalizacji `crm_normalize_lead` (20260725182103), bo to on
--     wylicza `email_norm`, po ktorym most i `crm_upsert_from_form` dopasowuja;
--   * `jsonb_append_distinct` (20260706201356) i `crm_upsert_from_form`
--     11-argumentowa (20260706215313) ZNAK W ZNAK, z ACL z 20260708120000;
--   * `crm_consent_log` (20260630053403) - bez polityk rdzenia, RLS wlaczony.
-- CZEGO NIE UDAJE: triggerow zdarzen domenowych i scoringu `crm_leads`
-- (`trg_crm_leads_emit_events`, `trg_score_on_lead_change`) - to zachowanie
-- CRM, nie mostu. Wszystko `IF NOT EXISTS`/`OR REPLACE`, bo 30_sponsors.sql
-- doklada czesc tych kolumn sam (tez `IF NOT EXISTS`).
DO $$ BEGIN
  CREATE TYPE public.crm_stage AS ENUM ('new','contacted','qualified','proposal','won','lost','archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE public.crm_source_type AS ENUM ('contact_form','newsletter','comment','webinar','import','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.crm_leads
  ADD COLUMN IF NOT EXISTS email_norm        text NOT NULL,
  ADD COLUMN IF NOT EXISTS first_name        text,
  ADD COLUMN IF NOT EXISTS last_name         text,
  ADD COLUMN IF NOT EXISTS phone             text,
  ADD COLUMN IF NOT EXISTS company           text,
  ADD COLUMN IF NOT EXISTS stage             public.crm_stage NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS owner_id          uuid,
  ADD COLUMN IF NOT EXISTS tags              text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS follow_up_at      timestamptz,
  ADD COLUMN IF NOT EXISTS last_activity_at  timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS source_count      int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS newsletter_status text,
  ADD COLUMN IF NOT EXISTS marketing_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS phone_norm        text,
  ADD COLUMN IF NOT EXISTS aliases           jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS company_id        uuid,
  ADD COLUMN IF NOT EXISTS position          text,
  ADD COLUMN IF NOT EXISTS linkedin_url      text,
  ADD COLUMN IF NOT EXISTS country           text,
  ADD COLUMN IF NOT EXISTS source_type       text NOT NULL DEFAULT 'manual';

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.crm_leads'::regclass
       AND conname = 'crm_leads_tenant_id_email_norm_key'
  ) THEN
    ALTER TABLE public.crm_leads
      ADD CONSTRAINT crm_leads_tenant_id_email_norm_key UNIQUE (tenant_id, email_norm);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.crm_leads'::regclass
       AND conname = 'crm_leads_source_type_check'
  ) THEN
    ALTER TABLE public.crm_leads ADD CONSTRAINT crm_leads_source_type_check
      CHECK (source_type IN ('registered','paid_subscriber','event_participant',
        'speaker','expert','contact_form','newsletter','manual','club_application',
        'careers'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS crm_leads_tenant_phone_norm_uniq
  ON public.crm_leads (tenant_id, phone_norm)
  WHERE phone_norm IS NOT NULL;

CREATE OR REPLACE FUNCTION public.crm_normalize_lead()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.email_norm := lower(trim(NEW.email));
  IF NEW.phone IS NOT NULL AND length(trim(NEW.phone)) > 0 THEN
    NEW.phone_norm := lower(regexp_replace(trim(NEW.phone), '[^0-9+]', '', 'g'));
  ELSE
    NEW.phone_norm := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS crm_leads_normalize_trg ON public.crm_leads;
CREATE TRIGGER crm_leads_normalize_trg
  BEFORE INSERT OR UPDATE ON public.crm_leads
  FOR EACH ROW
  EXECUTE FUNCTION public.crm_normalize_lead();

CREATE OR REPLACE FUNCTION public.jsonb_append_distinct(_obj jsonb, _key text, _val text)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN _val IS NULL OR btrim(_val) = '' THEN _obj
    WHEN _obj ? _key AND EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(_obj->_key) x WHERE x = _val
    ) THEN _obj
    ELSE jsonb_set(_obj, ARRAY[_key],
      COALESCE(_obj->_key, '[]'::jsonb) || to_jsonb(_val), true)
  END
$$;

CREATE OR REPLACE FUNCTION public.crm_upsert_from_form(
  _tenant uuid,
  _email text,
  _first_name text,
  _last_name text,
  _phone text,
  _company text,
  _position text,
  _linkedin text,
  _country text,
  _source text,
  _custom jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_email_norm text := lower(btrim(coalesce(_email, '')));
  v_phone_norm text := regexp_replace(coalesce(_phone,''), '[^0-9+]', '', 'g');
  v_company_id uuid;
  v_lead_id uuid;
  v_existing public.crm_leads%ROWTYPE;
  v_key text;
  v_val text;
  v_aliases jsonb;
BEGIN
  IF v_email_norm = '' THEN RETURN NULL; END IF;
  IF v_phone_norm = '' THEN v_phone_norm := NULL; END IF;

  IF _company IS NOT NULL AND btrim(_company) <> '' THEN
    INSERT INTO public.crm_companies (tenant_id, name)
    VALUES (_tenant, btrim(_company))
    ON CONFLICT (tenant_id, name_norm) DO UPDATE SET updated_at = now()
    RETURNING id INTO v_company_id;
  END IF;

  SELECT * INTO v_existing FROM public.crm_leads
   WHERE tenant_id = _tenant AND email_norm = v_email_norm LIMIT 1;

  IF v_existing.id IS NULL AND _first_name IS NOT NULL AND _last_name IS NOT NULL
     AND btrim(_first_name) <> '' AND btrim(_last_name) <> '' THEN
    SELECT * INTO v_existing FROM public.crm_leads
     WHERE tenant_id = _tenant
       AND lower(btrim(coalesce(first_name,''))) = lower(btrim(_first_name))
       AND lower(btrim(coalesce(last_name,'')))  = lower(btrim(_last_name))
       AND (v_company_id IS NULL OR company_id IS NULL OR company_id = v_company_id)
     LIMIT 1;
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.crm_leads SET
      first_name    = COALESCE(NULLIF(first_name,''), _first_name),
      last_name     = COALESCE(NULLIF(last_name,''),  _last_name),
      phone         = COALESCE(NULLIF(phone,''),      _phone),
      phone_norm    = COALESCE(phone_norm,            v_phone_norm),
      company       = COALESCE(NULLIF(company,''),    _company),
      position      = COALESCE(NULLIF(position,''),   _position),
      linkedin_url  = COALESCE(NULLIF(linkedin_url,''), _linkedin),
      country       = COALESCE(NULLIF(country,''),    _country),
      company_id    = COALESCE(company_id,            v_company_id),
      aliases = public.jsonb_append_distinct(
                  public.jsonb_append_distinct(
                    public.jsonb_append_distinct(
                      public.jsonb_append_distinct(
                        public.jsonb_append_distinct(
                          public.jsonb_append_distinct(
                            public.jsonb_append_distinct(aliases, 'emails',
                              CASE WHEN v_email_norm <> lower(btrim(coalesce(v_existing.email,''))) THEN v_email_norm END),
                            'phones', CASE WHEN _phone IS NOT NULL AND v_existing.phone IS DISTINCT FROM _phone THEN _phone END),
                          'companies', CASE WHEN _company IS NOT NULL AND v_existing.company IS DISTINCT FROM _company THEN _company END),
                        'positions', CASE WHEN _position IS NOT NULL AND v_existing.position IS DISTINCT FROM _position THEN _position END),
                      'linkedins', CASE WHEN _linkedin IS NOT NULL AND v_existing.linkedin_url IS DISTINCT FROM _linkedin THEN _linkedin END),
                    'countries', CASE WHEN _country IS NOT NULL AND v_existing.country IS DISTINCT FROM _country THEN _country END),
                  'sources', _source),
      source_count = source_count + 1,
      last_activity_at = now(),
      updated_at = now()
    WHERE id = v_existing.id
    RETURNING id, aliases INTO v_lead_id, v_aliases;
  ELSE
    INSERT INTO public.crm_leads (
      tenant_id, email_norm, email, first_name, last_name,
      phone, phone_norm, company, company_id, position, linkedin_url, country,
      stage, tags, aliases, newsletter_status, marketing_consent, source_count, last_activity_at
    ) VALUES (
      _tenant, v_email_norm, _email, NULLIF(btrim(coalesce(_first_name,'')),''), NULLIF(btrim(coalesce(_last_name,'')),''),
      _phone, v_phone_norm, _company, v_company_id, _position, _linkedin, _country,
      'new', ARRAY[]::text[],
      CASE WHEN _source IS NOT NULL THEN jsonb_build_object('sources', jsonb_build_array(_source)) ELSE '{}'::jsonb END,
      'pending', false, 1, now()
    ) RETURNING id, aliases INTO v_lead_id, v_aliases;
  END IF;

  -- Append custom field values (append-only history under aliases.custom.<field>)
  IF _custom IS NOT NULL AND jsonb_typeof(_custom) = 'object' THEN
    FOR v_key, v_val IN
      SELECT key, value::text FROM jsonb_each_text(_custom)
    LOOP
      IF v_val IS NULL OR btrim(v_val) = '' THEN CONTINUE; END IF;
      -- Ensure aliases.custom is an object
      IF v_aliases IS NULL OR NOT (v_aliases ? 'custom') OR jsonb_typeof(v_aliases->'custom') <> 'object' THEN
        v_aliases := jsonb_set(COALESCE(v_aliases, '{}'::jsonb), '{custom}', '{}'::jsonb, true);
      END IF;
      -- Append distinct into aliases.custom.<key> array
      IF NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(
          COALESCE(v_aliases#>ARRAY['custom', v_key], '[]'::jsonb)
        ) x WHERE x = v_val
      ) THEN
        v_aliases := jsonb_set(
          v_aliases,
          ARRAY['custom', v_key],
          COALESCE(v_aliases#>ARRAY['custom', v_key], '[]'::jsonb) || to_jsonb(v_val),
          true
        );
      END IF;
    END LOOP;

    UPDATE public.crm_leads SET aliases = v_aliases, updated_at = now()
     WHERE id = v_lead_id;
  END IF;

  RETURN v_lead_id;
END $function$;

REVOKE ALL ON FUNCTION public.crm_upsert_from_form(
  uuid, text, text, text, text, text, text, text, text, text, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_upsert_from_form(
  uuid, text, text, text, text, text, text, text, text, text, jsonb
) TO service_role;

CREATE TABLE IF NOT EXISTS public.crm_consent_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL DEFAULT public.public_tenant_id(),
  email text NOT NULL,
  source_type public.crm_source_type NOT NULL,
  source_id uuid,
  form_id text,
  form_name text,
  consent_key text NOT NULL,
  consent_text text NOT NULL,
  consent_version text,
  given boolean NOT NULL,
  ip text,
  user_agent text,
  lang text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.crm_consent_log ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.crm_consent_log TO service_role;
-- === /f0 ===

-- === f2: faktury wydarzen (20260927000200) - kartoteka firm, kasa, plaszczyzna rozliczen ===
-- PO CO. Migracja faktur wydarzen czyta i uzupelnia trzy powierzchnie spoza
-- modulu, ktorych atrapy wyzej nie znaja. Wchodzi dokladnie to, czego dotyka
-- replay i asercje runtime_test.d/27_invoices.sql, PRZEPISANE Z ORYGINALOW:
--   * `crm_companies`: `tax_id` (20260907145450), `address`, `postal_code`,
--     `phone`, `created_by` (20260721200229) - resolver firmy nabywcy dopasowuje
--     po NIP-ie i uzupelnia WYLACZNIE puste pola;
--   * `crm_member_company_key` + `crm_ensure_member_company` (20260912100000)
--     ZNAK W ZNAK - zakladanie firmy po nazwie z blokada doradcza;
--   * `payment_orders.paid_at`, `refunded_amount_cents` (20260624172041,
--     20260814221337) - kwota brutto zamowienia z karty po zwrotach;
--   * `checkout_settings` (20260721063638) - `tenant_id`, `automatic_tax`
--     (plaszczyzna rozliczen, `checkoutBillingPlane()`: brak wiersza =
--     operator jest sprzedawca), `invoice_creation` (Stripe wystawia fakture
--     za platnosc jednorazowa) i `updated_at` (zmiana ustawien po zamowieniu
--     = niepewna plaszczyzna); te same typy i DEFAULT-y co oryginal.
ALTER TABLE public.crm_companies
  ADD COLUMN IF NOT EXISTS tax_id      text,
  ADD COLUMN IF NOT EXISTS address     text,
  ADD COLUMN IF NOT EXISTS postal_code text,
  ADD COLUMN IF NOT EXISTS phone       text,
  ADD COLUMN IF NOT EXISTS created_by  uuid;

CREATE OR REPLACE FUNCTION public.crm_member_company_key(p_name text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT btrim(regexp_replace(
    regexp_replace(regexp_replace(lower(btrim(p_name)), '[[:space:]]+', ' ', 'g'), '[.,]', '', 'g'),
    '\m(sp ?z ?o ?o|sa|ltd|llc|inc|gmbh)\M', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.crm_ensure_member_company(
  p_tenant_id uuid, p_name text, p_actor_id uuid DEFAULT NULL
)
RETURNS TABLE(id uuid, created boolean) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_key text := public.crm_member_company_key(p_name);
  v_id uuid;
  v_created boolean := false;
BEGIN
  IF p_tenant_id IS NULL THEN RAISE EXCEPTION 'crm: tenant required'; END IF;
  IF v_key IS NULL OR v_key = '' THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':company:' || v_key, 0));
  SELECT c.id INTO v_id FROM public.crm_companies AS c
    WHERE c.tenant_id = p_tenant_id AND public.crm_member_company_key(c.name) = v_key
    ORDER BY c.created_at, c.id LIMIT 1;
  IF v_id IS NULL THEN
    INSERT INTO public.crm_companies (tenant_id, name, created_by)
      VALUES (p_tenant_id, btrim(p_name), p_actor_id) RETURNING crm_companies.id INTO v_id;
    v_created := true;
  END IF;
  RETURN QUERY SELECT v_id, v_created;
END;
$$;
REVOKE ALL ON FUNCTION public.crm_ensure_member_company(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_ensure_member_company(uuid, text, uuid) TO service_role;

ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS paid_at               timestamptz,
  ADD COLUMN IF NOT EXISTS refunded_amount_cents integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.checkout_settings (
  tenant_id        uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  automatic_tax    boolean NOT NULL DEFAULT false,
  invoice_creation boolean NOT NULL DEFAULT true,
  updated_at       timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.checkout_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.checkout_settings TO anon, authenticated;
GRANT ALL ON public.checkout_settings TO service_role;
-- === /f2 ===

-- === f3: lejek Google Ads - kolumny rozliczenia zamowienia ===
-- PO CO. Raport lejka i eksport konwersji offline (migracja 20260927000300)
-- licza przychod NETTO zamowienia i czas konwersji: `payment_orders.paid_at`
-- (20260624172041) i `payment_orders.refunded_amount_cents`
-- (20260828055725). Ksztalt przepisany z oryginalow. Blok f2 wyzej dodaje
-- DOKLADNIE te same dwie kolumny (ten sam typ i DEFAULT) - IF NOT EXISTS
-- czyni powtorzenie no-opem, a blok zostaje, zeby lejek nie zalezal od
-- obecnosci ani kolejnosci bloku faktur (integracja f2 + f3).
ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS refunded_amount_cents integer NOT NULL DEFAULT 0;
-- === /f3 ===

-- === f5: klon edycji (20260927000800) - powierzchnie platformy czytane i pisane przez admin_event_clone ===
-- PO CO. Klon przepisuje wiersz `events` i konfiguracje modulu, a przy okazji
-- dotyka powierzchni spoza modulu, ktorych atrapy wyzej nie znaja. Ciala
-- plpgsql nie sa sprawdzane przy CREATE FUNCTION, wiec bez tych atrap replay
-- przechodzi, a KAZDE wywolanie klonu pada na 42703/42P01. Ksztalt PRZEPISANY
-- Z ORYGINALOW, tylko kolumny, ktore klon czyta albo pisze:
--   * `events`: `ticket_price_cents`, `ticket_currency` (20260729174905),
--     `program_id`, `region_id` (20260713175104), `conversation_id`
--     (20260717170000) - kolumny sprzed modulu, ktore atrapa `events` pomija;
--   * `pages`: tresc, skrot i wnioski (20260601071326), SEO (20260702130000),
--     publikacja planowana (20260720123000) - klon przepisuje tresc stron
--     wydarzenia (typy kolumn jak w src/integrations/supabase/types.ts);
--   * `b2b_coupons`: `assigned_company_id`, `assigned_lead_id`, `prefix`
--     (20260721082414), `lead_score_bonus` (20260725090300),
--     `organization_id` (20260721070203) - kopia kodow zachowuje przypisanie CRM;
--   * `command_idempotency` + `request_correlation_id()` (20260711203000,
--     20260711200000) ZNAK W ZNAK - idempotencja komendy klonu;
--   * `crm_tasks` (20260721120000) - zadania odnowienia partnerstwa;
--   * legacy `event_speakers` (20260714130000:287-292) - PK (event_id,
--     user_id), bez tenant_id; RLS wlaczone jak na produkcji (00_smoke).
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS ticket_price_cents integer,
  ADD COLUMN IF NOT EXISTS ticket_currency    text NOT NULL DEFAULT 'PLN',
  ADD COLUMN IF NOT EXISTS program_id         uuid,
  ADD COLUMN IF NOT EXISTS region_id          uuid,
  ADD COLUMN IF NOT EXISTS conversation_id    uuid;

ALTER TABLE public.pages
  ADD COLUMN IF NOT EXISTS author_id              uuid,
  ADD COLUMN IF NOT EXISTS content_pl             text,
  ADD COLUMN IF NOT EXISTS content_en             text,
  ADD COLUMN IF NOT EXISTS excerpt_pl             text,
  ADD COLUMN IF NOT EXISTS excerpt_en             text,
  ADD COLUMN IF NOT EXISTS cover_image_url        text,
  ADD COLUMN IF NOT EXISTS header_override        text,
  ADD COLUMN IF NOT EXISTS layout_overrides       jsonb,
  ADD COLUMN IF NOT EXISTS toc_override           jsonb,
  ADD COLUMN IF NOT EXISTS takeaways_pl           text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS takeaways_en           text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS takeaways_variant      text,
  ADD COLUMN IF NOT EXISTS template_id            uuid,
  ADD COLUMN IF NOT EXISTS seo_title_pl           text,
  ADD COLUMN IF NOT EXISTS seo_title_en           text,
  ADD COLUMN IF NOT EXISTS seo_description_pl     text,
  ADD COLUMN IF NOT EXISTS seo_description_en     text,
  ADD COLUMN IF NOT EXISTS seo_noindex            boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS seo_og_image_url       text,
  ADD COLUMN IF NOT EXISTS seo_canonical_url      text,
  ADD COLUMN IF NOT EXISTS og_image_generated_url text,
  ADD COLUMN IF NOT EXISTS publish_at             timestamptz,
  ADD COLUMN IF NOT EXISTS published_at           timestamptz;

ALTER TABLE public.b2b_coupons
  ADD COLUMN IF NOT EXISTS assigned_company_id uuid,
  ADD COLUMN IF NOT EXISTS assigned_lead_id    uuid,
  ADD COLUMN IF NOT EXISTS lead_score_bonus    integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS organization_id     uuid,
  ADD COLUMN IF NOT EXISTS prefix              text;

CREATE TABLE IF NOT EXISTS public.command_idempotency (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  command text NOT NULL,
  actor_id uuid,
  correlation_id uuid,
  status text NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'succeeded', 'failed')),
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  PRIMARY KEY (tenant_id, idempotency_key),
  CHECK (btrim(idempotency_key) <> '' AND btrim(command) <> '')
);
GRANT ALL ON public.command_idempotency TO service_role;
ALTER TABLE public.command_idempotency ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.request_correlation_id()
RETURNS uuid
LANGUAGE plpgsql STABLE
SET search_path = public
AS $$
DECLARE
  v_raw text;
BEGIN
  v_raw := current_setting('request.headers', true)::jsonb ->> 'x-correlation-id';
  IF v_raw IS NULL OR v_raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;
  RETURN v_raw::uuid;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

CREATE TABLE IF NOT EXISTS public.crm_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.crm_leads(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (btrim(title) <> ''),
  note text,
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
  assignee_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  reminded_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.crm_tasks ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.crm_tasks TO service_role;

CREATE TABLE IF NOT EXISTS public.event_speakers (
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, user_id)
);
ALTER TABLE public.event_speakers ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.event_speakers TO anon, authenticated;
GRANT ALL ON public.event_speakers TO service_role;
-- === /f5 ===

-- === f6: lejek Google Ads - poprawki po przegladzie (20260927001100) ===
-- PO CO. Eksport konwersji offline pomija platnika albo posiadacza biletu,
-- ktory cofnal zgode na cookies marketingowe - czyta rejestr zgod RODO
-- `user_consents` (20260717095322, klucz (user_id, consent_key); stempel
-- tenanta z 20260803140001). Z atrapy wchodzi to, co czyta eksport i co
-- seeduje runtime_test.d/28_ads_funnel_review.sql.
CREATE TABLE IF NOT EXISTS public.user_consents (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  consent_key text NOT NULL CHECK (length(consent_key) BETWEEN 1 AND 64),
  given boolean NOT NULL,
  version text NOT NULL CHECK (length(version) BETWEEN 1 AND 32),
  given_at timestamptz,
  withdrawn_at timestamptz,
  gpc boolean NOT NULL DEFAULT false,
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, consent_key)
);
ALTER TABLE public.user_consents ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_consents TO authenticated;
GRANT ALL ON public.user_consents TO service_role;
-- === /f6 ===

-- === f7: dziennik wysylek poczty - sygnal przegladu przejec (20261012180650) ===
-- PO CO. `event_people_account_binding_review` (przeglad R12, ustalenie 3)
-- szuka maili wyslanych dla zgloszen osoby na adres INNY niz obecny adres
-- kartoteki (przejecie z podmiana adresu). Funkcja jest LANGUAGE sql, wiec
-- tabela musi istniec przy replayu. Ksztalt: kolumny, ktore czyta przeglad
-- (najemca, adresat, klucz idempotencji w metadanych), z produkcji
-- 20260728212941 + `tenant_id` z 20260913101000. Bez triggerow i polityk -
-- pisze tu wylacznie fixture harnessu.
CREATE TABLE IF NOT EXISTS public.email_send_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id text,
  template_name text NOT NULL,
  recipient_email text NOT NULL,
  status text NOT NULL,
  error_message text,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE
);
ALTER TABLE public.email_send_log ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.email_send_log TO service_role;
-- === /f7 ===
