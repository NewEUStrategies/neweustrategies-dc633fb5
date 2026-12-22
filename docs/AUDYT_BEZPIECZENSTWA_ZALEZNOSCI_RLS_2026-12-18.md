# Audyt bezpieczeństwa: zależności i RLS (2026-12-18)

Dwie części. Część 1 streszcza aktualizację zależności z gałęzi
`chore/deps-security-2026-12` (szczegóły w opisie PR). Część 2 to WYŁĄCZNIE
raport: przegląd polityk RLS, bucketów storage i RPC dostępnych dla `anon`
pod kątem danych osobowych. Nic w schemacie nie zostało zmienione - każda
rekomendacja wymaga osobnej decyzji i osobnej migracji.

## Część 1. Zależności (skrót)

`bun audit`: przed 56 wpisów (2 krytyczne, 23 wysokie, 24 średnie, 7 niskich),
po 2 wpisy (1 średni, 1 niski; oba w esbuild, tylko serwer dev, ryzyko zaakceptowane). Szczegóły, tabela pakietów i wyniki bramek: opis PR #564.

## Część 2. RLS, storage i RPC - dane osobowe

### Metoda

- Stan KOŃCOWY po 1350 migracjach z `supabase/migrations` (późniejsze pliki
  zdejmują i zastępują polityki, funkcje i granty). `drizzle/` to lustro -
  pominięte.
- Przegląd automatyczny całego katalogu migracji, a potem ręczna weryfikacja
  każdego ustalenia F1-F7 w pliku, który ustala stan końcowy obiektu.
- Zakres: tylko klasy, których istniejące bramki nie pokrywają (wyniki bramek
  niżej). Poza zakresem: zmiany zrobione ręcznie w panelu Supabase (nie ma ich
  w migracjach) i stan danych na produkcji.

### Założenie, od którego zależą F1, F3 i F6

Domyślne uprawnienia platformy w schemacie `public` nadają EXECUTE na każdą
NOWĄ funkcję JAWNIE rolom `anon` i `authenticated`. `REVOKE ... FROM PUBLIC`
tych grantów nie zdejmuje, a `DROP` + `CREATE` przywraca je od nowa. Repo samo
to dokumentuje: `supabase/migrations/20261007120500_service_only_rpc_default_execute.sql:4-9`
i `20261007140100_definer_functions_without_client_path.sql:4-6`. Na żywej
bazie każde ustalenie o `anon` można potwierdzić jednym zapytaniem:

```sql
select has_function_privilege('anon', 'public.club_reaction_actors(text,uuid[],integer)', 'execute');
```

### Wyniki istniejących bramek

| Bramka                         | Wynik | Uwagi                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check:sql-tenant-scope`       | ✓     | 1963 funkcji zbadanych, 5 uzasadnionych ścieżek publicznych                                                                                                                                                                                                                                                          |
| `check:sql-owner-tenant-scope` | ✓     | 182 polityki właściciela z 701 w stanie końcowym; 3 luki pozorne, 0 pozycji znanego długu                                                                                                                                                                                                                            |
| `check:sql-anon-insert`        | ✓     | 701 polityk w stanie końcowym, 16 tabel intake chronionych                                                                                                                                                                                                                                                           |
| `check:sql-definer-views`      | ✓     | 37 instrukcji widoków, 25 znanych domkniętych naruszeń; bramka pilnuje zapisu, nie zakresu odczytu (stąd F2)                                                                                                                                                                                                         |
| `check:sql-app-role`           | ✓     | 1100 literałów `has_role`, enum: admin, author, editor, super_admin, user                                                                                                                                                                                                                                            |
| `check:client-ip-source`       | ✓     | 4963 pliki, 0 zwolnień imiennych                                                                                                                                                                                                                                                                                     |
| `check:tenant-isolation`       | ✓     | Uruchomiona na lokalnym PostgreSQL 16 (harness `scripts/tenant-isolation-harness/run.sh`): 126 asercji RLS. Z 14 migracji płaszczyzny właściciela 6 weszło w całości, 8 harness z założenia pomija jako „poza zakresem atrapy”; dodatkowo 151 instrukcji polityk czatu, stan końcowy zgodny z kontraktem statycznym. |

### Ustalenia

| #   | Obiekt                                                                                                                               | Plik:linia (stan końcowy)                                                                                                                                                                                                           | Waga                  | Rekomendacja                                                                                                                                                                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | RPC `club_reaction_actors(text, uuid[], integer)` - SECURITY DEFINER, wykonywalna przez `anon`                                       | `supabase/migrations/20260809200822_57d211d9-b6e9-4fc6-8120-b3a113c726af.sql:1` (definicja), `:54-62` (maskowanie), `:70-71` (granty: `REVOKE ... FROM public; GRANT ... TO authenticated` - `anon` zostaje z domyślnych uprawnień) | **wysoka**            | Maskować przez `r.user_id IS DISTINCT FROM auth.uid()` (albo zawsze, gdy `auth.uid() IS NULL`); liczyć tryb jako `COALESCE(t.attribution_mode, g.attribution_mode, c.attribution_mode)`; sprawdzać dostęp przez `club_thread_access` / rzeczywistą grupę zamiast `club_capabilities(club, NULL, ...)`; `REVOKE EXECUTE ... FROM PUBLIC, anon`; test pgTAP „anon + wątek Chatham = NULL". |
| F2  | Widok `personality_results_public` (DEFINER) - wyniki Big Five czytelne dla `anon`                                                   | `supabase/migrations/20260724144112_932a6613-7d7f-43d2-958c-11a6fad3880f.sql:9-21`, granty `20261012210000_public_definer_views_read_only.sql:74-75`                                                                                | średnia               | Usunąć widok albo odebrać go `anon` i `authenticated` (kod aplikacji go nie używa - jedyne odwołania to `types.ts` i rejestr `src/lib/ci/definerViewGrants.ts:203`). Jeśli funkcja ma wrócić: osobna zgoda w `personality_results`, nie sam `discoverable`.                                                                                                                              |
| F3  | RPC `search_companies_public(text, integer)` - cały katalog `crm_companies` tenanta z telefonem i adresem dla każdego zalogowanego   | `supabase/migrations/20260817220502_1afa84f8-c116-495b-a5f0-eb7f56f5fff9.sql:62-75` (granty `:74-75`)                                                                                                                               | średnia               | Zwracać tylko pola potrzebne pickerowi (bez `phone`, `address`, `postal_code`) albo przenieść wywołania na `crm_company_search` (`20260828133656`, bez telefonu i adresu, max 25); ograniczyć `LIMIT LEAST(COALESCE(_limit, 12), 25)`; `REVOKE ... FROM PUBLIC, anon`.                                                                                                                   |
| F4  | RPC `list_recommendations(uuid)` - rekomendacje dowolnego profilu, także niepublicznego, między tenantami                            | `supabase/migrations/20261002100000_profile_link_routes.sql:200-245`, granty `:255-256` (anon celowo)                                                                                                                               | niska                 | Dla wołającego spoza (odbiorca, autor, personel) wymagać `profile_is_public(p_recipient)` i dla `anon` `v_owner_tenant = public_tenant_id()`; awatar autora jako `CASE WHEN p.hide_avatar THEN NULL ELSE p.avatar_url END`.                                                                                                                                                              |
| F5  | RPC `get_public_speakers(uuid, uuid[], integer)`, tryb agendy (`p_user_ids`) - imię, slug i awatar dowolnego profilu tenanta po UUID | `supabase/migrations/20260727200000_speaker_profiles_event_widgets.sql:152-157` (gałąź `p_user_ids`), `:171` (awatar bez `hide_avatar`), granty `:209-211`                                                                          | średnia               | W gałęzi `p_user_ids` dodać `public.profile_has_public_presence(p.id, p.tenant_id)` albo ograniczyć do prelegentów opublikowanych wydarzeń tenanta; awatar jako `CASE WHEN p.hide_avatar THEN NULL ELSE COALESCE(ap.avatar_url, p.avatar_url) END`.                                                                                                                                      |
| F6  | Klasa: 46 RPC SECURITY DEFINER przeznaczonych dla zalogowanych jest wykonywalnych także przez `anon`                                 | wzorzec `REVOKE ... FROM public; GRANT ... TO authenticated` - lista w załączniku A                                                                                                                                                 | niska (obrona w głąb) | Pisać `REVOKE ... FROM PUBLIC, anon`; jedna migracja zdejmująca EXECUTE `anon` z listy z załącznika A; bramka (pgTAP albo rozszerzenie asercji 10 w `src/lib/ci/tsSqlContract.ts`): `anon` nie ma EXECUTE na funkcji SECURITY DEFINER spoza jawnej allowlisty.                                                                                                                           |
| F7  | Tabela `media` czytelna w całości dla `anon` (de facto listing publicznego bucketu `media`)                                          | `supabase/migrations/20260804122059_fb9bd3b0-6f60-4617-a08b-145dcf0cae7f.sql:4-8` (polityka), `:27` (`GRANT SELECT ON public.media TO anon`); bucket publiczny: `20260531180217_924cc12b-a305-41ff-9e8d-21e89de39c86.sql:175`       | niska                 | Granty kolumnowe dla `anon` (bez `uploader_id`, `filename`, `folder_path`, `storage_path`) albo odczyt publiczny przez widok/RPC zwracający tylko to, czego potrzebuje front.                                                                                                                                                                                                            |

### Szczegóły

**F1 - `club_reaction_actors`: anonimowość Chatham House i widoczność działów.**
Maskowanie ma postać
`CASE WHEN r.attribution = 'chatham' AND r.user_id <> auth.uid() THEN NULL ELSE r.user_id END`
(tak samo dla `display_name`, `job_title`, `avatar_url`, `slug`). Dla `anon`
`auth.uid()` jest NULL, więc `r.user_id <> NULL` daje NULL, warunek jest
fałszywy i funkcja zwraca tożsamość każdej reagującej osoby. Dostęp liczy
`club_capabilities(r.club_id, NULL, auth.uid())` - z grupą NULL gałąź gościa
(`20261007100100_club_post_mentions_and_link_validation.sql`, funkcja
`club_capabilities`) daje `can_read = true` dla każdego publicznego, aktywnego
klubu, bez sprawdzenia widoczności i progu działu. Skutek: gość widzi, kto
reagował także w działach dla członków. Dodatkowo tryb atrybucji wątku
(`t.attribution_mode`, dodany w `20260809212413`) jest pominięty, więc wątek
zaostrzony do Chatham w jawnym dziale ujawnia reagujących także zalogowanym.
Do potwierdzenia na produkcji: czy istnieją publiczne kluby z działami
Chatham lub działami o ograniczonej widoczności.
Stan na 2026-12-21: poprawka jest w repozytorium (migracje
`20261221120000_club_anonymity_null_safe`,
`20261221120100_club_anonymity_indirect_signals` i
`20261221120200_club_mode_change_keeps_authors_hidden`, test
`supabase/tests/club_anonymity_masking_test.sql`), ale nie jest wdrożona. Do
czasu wdrożenia migracji luka w produkcji pozostaje otwarta: interfejs nie
pobiera już nazwisk dla gościa, lecz funkcję nadal można wywołać bezpośrednio.

**F2 - `personality_results_public`.** Widok z `security_invoker = off`
zwraca `openness`, `conscientiousness`, `extraversion`, `agreeableness`,
`neuroticism` dla `profile_is_public(user_id)`. Polityka publicznego odczytu
tabeli bazowej została zdjęta w tej samej migracji, ale widok omija RLS.
Dane psychometryczne, żaden ekran publiczny ich nie pokazuje.

**F3 - `search_companies_public`.** Brak sprawdzenia roli, `LIMIT _limit`
z `_limit = NULL` znosi limit. Wołają ją picker organizacji w edytorze
wpisów i `src/components/profile/CompanyPickerDialog.tsx` (ścieżka członka),
więc dostęp zalogowanych jest zamierzony - problemem jest zakres pól
(`phone`, `address`, `postal_code`) i brak limitu przy tabeli, którą RLS
ogranicza do personelu. `anon` ma EXECUTE (DROP + CREATE w `20260817220502`
przywrócił domyślny grant), ale dostaje 0 wierszy, bo `current_tenant_id()`
jest dla niego NULL.

**F4 - `list_recommendations`.** Dla `anon` jedynym warunkiem jest tenant
właściciela profilu; nie ma `profile_is_public` ani przypięcia do
`public_tenant_id()`. Wymaga znajomości UUID odbiorcy (źródła: m.in.
`event_attendee_sessions`, `comments.user_id`). Zwraca treść opublikowanych
rekomendacji oraz imię, stanowisko i awatar autora (bez `hide_avatar`).

**F5 - `get_public_speakers`.** Komentarz funkcji obiecuje „ten sam zakres co
`profiles_public`", ale gałąź `p_user_ids` czyta `public.profiles` wprost.
Późniejsza bramka `anon` w `profiles_public`
(`20260806160000_profiles_public_anon_gate.sql`) i maskowanie `hide_avatar`
(`20260807061849`) tej funkcji nie objęły. Do 200 UUID na wywołanie.

**F6 - klasa `anon` EXECUTE.** Każda z 46 funkcji ma dziś bramkę
`auth.uid()` lub roli w ciele, więc to obrona w głąb - ale F1 i F3 pokazują,
że pojedynczy błąd w bramce (porównanie z NULL, brak roli) od razu otwiera
dane anonimowi. Asercja 10 kontraktu TS <-> SQL wymaga tylko ścieżki klienta
dla funkcji wykonywalnej przez klienta i nie odróżnia `anon` od
`authenticated`.

**F7 - `media`.** Polityka `"media public read"` filtruje wyłącznie po
`tenant_id = public_tenant_id()`, bez grantów kolumnowych. Ujawnia
`storage_path`, `public_url`, `filename`, `uploader_id`, `folder_path`, czyli
pełny spis plików bucketu z mapowaniem plik -> osoba (awatary i okładki leżą
pod `<tenant>/users/<uid>/...`). Bucket i tak jest publiczny, więc ryzyko
dotyczy plików, które nie powinny być odkrywalne (szkice PDF, audio).

### Sprawdzone, bez ustaleń

- Klasa 1 (`USING (true)` dla `anon`/`authenticated`): w stanie końcowym
  zostają dwie takie polityki SELECT, obie na tabelach bez danych osobowych -
  `event_consent_texts_public_read` (`20261012130600_event_consent_ledger.sql:168`,
  teksty zgód) i odczyt `personality_questions`. Historyczne polityki
  `USING (true)` na `profiles`, `media`, `program_members`, `post_authors`,
  `event_speakers`, `personality_results`, `profile_cv_files` są zdjęte.
- Tabele z danymi osobowymi ograniczone do właściciela lub personelu:
  `club_applications`, `event_registrations`, `event_people`,
  `newsletter_subscribers`, `career_applications`, `contact_messages`,
  `crm_leads`, `profile_cv_files`; `club_members`, `club_invitations`,
  `club_reactions` mają RLS bez polityk (dostęp tylko przez RPC).
- Buckety prywatne ze scoped politykami: `chat-attachments`, `tts-cache`,
  `cv`, `career-cv`, `member-resources`. Polityki odczytu całego bucketu
  `media` w `storage.objects` są zdjęte.
- RPC `admin_*` mają bramki `assert_admin_tenant` / `assert_event_admin_tenant`
  / `assert_editor_tenant`; `event_speaker_detail` respektuje `email_visible`
  i `phone_visible`; `search_people*` i `search_mention_targets` maskują
  `hide_avatar`.

Ta lista pochodzi z przeglądu automatycznego i nie była powtórzona ręcznie
pozycja po pozycji (ręcznie zweryfikowane są F1-F7).

### Nie dało się ustalić

- Bucket `club-media`: żadna migracja go nie tworzy, więc nie wiadomo, czy ma
  `public = true` (polityki obiektów są scoped -
  `20260830132031`). Sprawdzić w `storage.buckets`.
- Zmiany zrobione w panelu Supabase poza migracjami.
- Stan końcowy funkcji przepisywanych w runtime przez
  `pg_get_functiondef` + replace (`20260807061849`, `20260809212413`,
  `20260808140000`) wyprowadzony z kodu pętli, nie z bazy.

### Informacyjne

- `event_attendee_sessions(jsonb)` zwraca `anon` identyfikatory prelegentów
  sesji (`user_id`, `person_id`, `registration_ids`) - źródło UUID dla F4/F5.
- `profile_verification_matches(uuid, timestamptz, uuid)`: wyrocznia boolean
  o `verified_at` / `verified_by`, wykonywalna przez `anon`.

### Załącznik A - funkcje z F6

Funkcja, plik i linia definicji, która ustala stan końcowy (granty
`REVOKE ... FROM public; GRANT ... TO authenticated` bez `anon`). Każda linia
sprawdzona: wskazuje nagłówek definicji tej funkcji.

| Funkcja                                                                          | Definicja (stan końcowy)                                                              |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `admin_club_application_crm_retry(uuid)`                                         | `supabase/migrations/20260811114031_2ce402fd-1ab0-463d-9313-d39f34eac7f1.sql:87`      |
| `admin_club_application_mark_notified(uuid,text,boolean,text)`                   | `supabase/migrations/20260811114031_2ce402fd-1ab0-463d-9313-d39f34eac7f1.sql:137`     |
| `admin_club_application_notify_payload(uuid)`                                    | `supabase/migrations/20260811114031_2ce402fd-1ab0-463d-9313-d39f34eac7f1.sql:123`     |
| `admin_club_applications_counts()`                                               | `supabase/migrations/20260811111733_14e9070e-d719-450a-a6d3-9768194aa825.sql:243`     |
| `admin_club_applications_list(text,uuid,text,text,integer)`                      | `supabase/migrations/20260811151703_7be4d389-208e-4b7f-8599-19c1694e5a26.sql:226`     |
| `admin_club_specialization_delete(uuid)`                                         | `supabase/migrations/20260811110015_d9eb66d7-c5b8-4ca1-92d1-93206778a774.sql:317`     |
| `admin_club_specialization_set_active(uuid,boolean)`                             | `supabase/migrations/20260811110015_d9eb66d7-c5b8-4ca1-92d1-93206778a774.sql:296`     |
| `admin_club_specialization_upsert(jsonb)`                                        | `supabase/migrations/20260811110015_d9eb66d7-c5b8-4ca1-92d1-93206778a774.sql:221`     |
| `admin_club_specializations_list()`                                              | `supabase/migrations/20260811110015_d9eb66d7-c5b8-4ca1-92d1-93206778a774.sql:198`     |
| `admin_club_thread_create(uuid,text,text,uuid,text,boolean,text)`                | `supabase/migrations/20260811150000_discussion_clubs_a35_applications_fixes.sql:1167` |
| `admin_club_topic_delete(uuid)`                                                  | `supabase/migrations/20260808100202_8e45e5e9-b573-4f94-8c17-f9d8c8279022.sql:232`     |
| `admin_club_topic_set_active(uuid,boolean)`                                      | `supabase/migrations/20260808100202_8e45e5e9-b573-4f94-8c17-f9d8c8279022.sql:271`     |
| `admin_club_topic_upsert(text,text,text,integer,boolean,uuid)`                   | `supabase/migrations/20260808100448_e32a359e-7d3f-4a76-895c-45f0a0efed50.sql:1`       |
| `admin_club_topics_list()`                                                       | `supabase/migrations/20260808100202_8e45e5e9-b573-4f94-8c17-f9d8c8279022.sql:129`     |
| `admin_consent_decisions(integer,integer,text)`                                  | `supabase/migrations/20260805064123_fb7b3a0b-264a-4aac-b823-a4cf34678efa.sql:83`      |
| `admin_consent_stats(integer)`                                                   | `supabase/migrations/20260805064123_fb7b3a0b-264a-4aac-b823-a4cf34678efa.sql:152`     |
| `admin_event_lead_scans_export(uuid,uuid)`                                       | `supabase/migrations/20261013110200_event_partner_consent_readers.sql:69`             |
| `admin_event_onsite_live_stats(uuid,integer)`                                    | `supabase/migrations/20260828080509_557b177c-e978-40c8-94ab-9935d3b7e2ae.sql:122`     |
| `admin_event_tickets_list(uuid)`                                                 | `supabase/migrations/20260828051054_a4d602e0-23d0-4f88-9d08-29fb80d9a324.sql:296`     |
| `can_access_entity_presence(text,uuid)`                                          | `supabase/migrations/20260915194500_tenant_scope_presence_and_rsvp_owner_read.sql:14` |
| `can_publish_content(uuid)`                                                      | `supabase/migrations/20260702113027_d3940358-76a0-4e77-bf9c-52f475d524b6.sql:7`       |
| `club_apply_submit(jsonb)`                                                       | `supabase/migrations/20260811151703_7be4d389-208e-4b7f-8599-19c1694e5a26.sql:22`      |
| `club_my_applications()`                                                         | `supabase/migrations/20260811151210_e49a2850-bc53-4eec-8d43-081056392c03.sql:290`     |
| `club_my_proposals()`                                                            | `supabase/migrations/20260905193621_09d8fcfd-7830-4dd0-ba0a-316998d61ff9.sql:138`     |
| `club_propose(jsonb)`                                                            | `supabase/migrations/20260905193621_09d8fcfd-7830-4dd0-ba0a-316998d61ff9.sql:52`      |
| `club_reaction_actors(text,uuid[],integer)`                                      | `supabase/migrations/20260809200822_57d211d9-b6e9-4fc6-8120-b3a113c726af.sql:1`       |
| `comments_moderation_enabled(uuid)`                                              | `supabase/migrations/20260806212711_7c3c0e24-8c71-4e92-a7e8-687536bff0f1.sql:8`       |
| `create_company_self_service(text,text,text,text,text,text,text,text,text,text)` | `supabase/migrations/20260817220502_1afa84f8-c116-495b-a5f0-eb7f56f5fff9.sql:80`      |
| `crm_company_create_self(text,text,text,text,text,text,text,text,text,text)`     | `supabase/migrations/20260828133656_85a39c03-ac3e-4185-bd77-e93d1e7edf94.sql:22`      |
| `crm_company_search(text,integer)`                                               | `supabase/migrations/20260828133656_85a39c03-ac3e-4185-bd77-e93d1e7edf94.sql:3`       |
| `event_my_agenda(jsonb)`                                                         | `supabase/migrations/20260926153200_event_participant_defect_fixes.sql:43`            |
| `has_verified_mfa()`                                                             | `supabase/migrations/20260714112000_mfa_staff_stepup.sql:15`                          |
| `is_admin_or_editor()`                                                           | `supabase/migrations/20260824074231_4a952090-86ab-46ed-a923-5cd9855c5d8c.sql:60`      |
| `is_org_owner(uuid)`                                                             | `supabase/migrations/20260714130000_expert_hub.sql:1598`                              |
| `is_staff()`                                                                     | `supabase/migrations/20260628230000_tenant_isolation_and_authz.sql:42`                |
| `newsletter_popup_event_stats(integer)`                                          | `supabase/migrations/20260804061939_3269cc30-f7f8-440d-8a05-737ef39886a9.sql:39`      |
| `org_set_seats_grace_days(uuid,integer)`                                         | `supabase/migrations/20260729210625_54a0776f-811e-4411-8f12-99b90c55de22.sql:127`     |
| `org_set_seats_grace_reminder_days(uuid,integer[])`                              | `supabase/migrations/20260729214724_7c096087-1d04-4d9b-b7a6-fb561d0a1998.sql:4`       |
| `org_set_seats_limit(uuid,integer,text)`                                         | `supabase/migrations/20260729204314_73c57056-a7c4-4055-9612-6a43a0d588d2.sql:79`      |
| `payment_order_mark_session(uuid,text,order_status)`                             | `supabase/migrations/20260811222216_176d4792-f49b-49e3-a163-d5f3def52068.sql:1`       |
| `profile_verification_matches(uuid,timestamp with time zone,uuid)`               | `supabase/migrations/20260917163900_selfservice_privilege_pins.sql:20`                |
| `publish_legal_version(uuid)`                                                    | `supabase/migrations/20261124103000_legal_terms_acceptance.sql:468`                   |
| `record_profile_view(uuid)`                                                      | `supabase/migrations/20260913170000_profile_view_privacy_fix.sql:58`                  |
| `search_companies_public(text,integer)`                                          | `supabase/migrations/20260817220502_1afa84f8-c116-495b-a5f0-eb7f56f5fff9.sql:63`      |
| `set_user_consent(text,boolean,text,boolean,text,text,text,text,text,uuid,text)` | `supabase/migrations/20260805064123_fb7b3a0b-264a-4aac-b823-a4cf34678efa.sql:13`      |
| `skill_endorsement_counts(uuid)`                                                 | `supabase/migrations/20260718215718_df61e0ac-a9af-4ff0-bbd0-2b693090f9ec.sql:198`     |
