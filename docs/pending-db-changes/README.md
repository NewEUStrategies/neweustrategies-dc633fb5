# Oczekujące zmiany bazy (do PR na GitHubie)

Pliki tutaj NIE są migracjami i nie są wdrażane. Każdy przenosi się w reviewed PR
(np. sesja Claude) według `docs/RUNBOOK_MIGRACJE_LOVABLE.md`:

1. `git mv docs/pending-db-changes/<plik>.sql supabase/migrations/<plik>.sql`
2. `bun run migrations:mirror`
3. `bun run generate:authz-snapshot`
4. `bun run check:migration-lanes`
5. Po scaleniu: wdrożenie jednym wyzwalaczem z czatu Lovable (`--pending` -> COMMENT ON SCHEMA -> `--verify`).

## Lista

- `20261204080500_signup_no_first_admin.sql` - usuwa nadawanie admina pierwszemu
  publicznemu kontu w pustym domyślnym najemcy; zachowuje istniejące role,
  profil oraz prowizjonowanie staff przez zaufane app metadata.
  Test: `20261204080500_signup_no_first_admin.pgtap.sql` ->
  `supabase/tests/signup_no_first_admin_test.sql`.
  Izolowany minimalny PostgreSQL 17: 10 nowych i 12 istniejących asercji przechodzi,
  stara funkcja nie przechodzi dwóch testów eskalacji, dwukrotne wykonanie poprawki
  bez błędu. Pełnoschematowy pgTAP pozostaje zadaniem CI.
  Sandbox cofnął wygenerowane lustro 0438; poprawka NIE jest wdrożona.

- `20261120120000_notification_signal_channels.sql` - kanały sygnałów (@wzmianka, prośba
  o zdanie): natychmiastowy e-mail (domyślnie wyłączony), push „tylko wzmianki",
  osobisty webhook (standard/Slack/Discord, podpis HMAC), kolejka e-mail/webhook.
  Test: `20261120120000_notification_signal_channels.pgtap.sql` ->
  `git mv` do `supabase/tests/notification_signal_channels_test.sql`.
  Sprawdzone lokalnie (PGlite, uproszczony schemat): dwukrotne wykonanie bez błędu,
  wszystkie scenariusze testu zgodne. Po wdrożeniu Lovable podpina wysyłkę i ustawienia.

- `20261120220000_search_autosuggest_private_orgs.sql` - podpowiedzi wyszukiwarki nie
  ujawniają gościom firm członkowskich (B2B) ani usuniętych stron; eksport skanów leadów
  bez EXECUTE dla gościa. Test: `20261120220000_search_autosuggest_private_orgs.pgtap.sql` ->
  `git mv` do `supabase/tests/search_autosuggest_private_orgs_test.sql`.

Przeniesione:

- `20261119190000_event_seats_helper_private_crm_lead_account_guard.sql` -> `supabase/migrations/`
  (lustro `drizzle/migrations/0416_event_seats_helper_private_crm_lead_account_guard.sql`).
- `20261130230000_security_scan_hardening.sql` -> rozdzielony na pięć migracji w `supabase/migrations/`
  (lustra `drizzle/migrations/0429`-`0433`): `20261130230000_content_password_only_access.sql`
  (treść na hasło wyłącznie hasłem), `20261130230100_content_body_column_acl.sql` (kolumny treści
  `posts`/`pages` bez bezpośredniego odczytu przez PostgREST + `get_entity_bodies_for_edit` dla
  redakcji), `20261130230200_search_headlines_public_only.sql` (fragmenty wyników wyszukiwarki
  bez treści chronionej), `20261130230300_author_profile_insert_role_gate.sql` (własny profil autora
  tylko z rolą redakcyjną) i `20261130230400_club_invite_link_group_scope.sql` (grupa linku
  zaproszenia z tego samego klubu, złożony klucz obcy); w tym samym PR (#553)
  `20261130230500_internal_link_candidates.sql` (FTS podpowiedzi linków w RPC redakcji, lustro `0434`). Testy: `supabase/tests/<nazwa migracji>_test.sql`.
- `20261202070000_record_post_view_published_only.sql` -> `supabase/migrations/` (lustro
  `drizzle/migrations/0436_record_post_view_published_only.sql`): licznik odsłon przyjmuje wyłącznie
  opublikowane, nieusunięte wpisy bieżącego najemcy. Test: `supabase/tests/record_post_view_published_only_test.sql`.
