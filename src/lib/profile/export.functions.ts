// Eksport danych osobowych (RODO art. 15 - dostęp, art. 20 - przenoszalność).
//
// Server fn zwraca dane, które platforma przechowuje o WYWOŁUJĄCYM, jako
// ustrukturyzowany JSON do pobrania na /profile/security. Wszystkie odczyty idą
// klientem user-scoped (RLS wymusza own-row) - funkcja z definicji nie może
// wyeksportować cudzych danych, bo baza ich nie zwróci.
//
// ZAKRES jest DANYMI, nie deklaracją: lista sekcji, ich grupy dziedzinowe i
// świadome wyłączenia żyją w `./exportManifest` (czysty moduł, testowalny bez
// bazy), a payload niesie ten manifest ze sobą. Do 2026-08-06 eksport
// podpisywał się jako komplet, a pomijał CAŁY czat, CAŁY moduł zapytań do
// ekspertów i KOMPLET rozszerzeń profilu - brak nie miał jak być zauważony
// przez osobę, której dane dotyczą.
//
// Sekcje są niezależne (Promise.allSettled): pojedyncza odmowa RLS/grant nie
// psuje całego eksportu, a jej powód ląduje jawnie w sekcji `errors` ORAZ w
// `manifest.failed` - eksport nigdy nie udaje kompletności, której nie ma.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cfpExportSection, type CfpExportSectionId } from "@/lib/events/cfpExportSection";
import { INTRODUCTION_ROLES, type IntroductionRole } from "@/lib/network/introductionRoles";
import type { Database } from "@/integrations/supabase/types";
import {
  EXPORT_MESSAGE_LIMIT,
  EXPORT_PROFILE_VIEWERS_LIMIT,
  EXPORT_ROW_LIMIT,
  PERSONAL_DATA_EXPORT_FORMAT,
  buildExportManifest,
  detectTruncatedSections,
  diffExportManifest,
  type JsonValue,
} from "./exportManifest";

// Sufity wierszy mieszkają w REJESTRZE (`exportManifest.ts`), nie tutaj. Do
// v2 były lokalnymi stałymi tego pliku i nikt nie zestawiał ich z zawartością
// paczki - dlatego ucięcie eksportu było w pliku niewidoczne. Teraz emiter
// i manifest czytają jedno źródło, a `detectTruncatedSections` liczy ucięcie
// z tego, co realnie znalazło się w pliku.
const ROW_LIMIT = EXPORT_ROW_LIMIT;
const MESSAGE_LIMIT = EXPORT_MESSAGE_LIMIT;

type SectionResult = { data: unknown; error: { message: string } | null };
type IntroductionRpcRow =
  Database["public"]["Functions"]["my_introduction_requests"]["Returns"][number];
type ExpertRequestRpcRow =
  Database["public"]["Functions"]["list_my_expert_requests"]["Returns"][number];

/** Tyle rozmów naraz przyjmuje `my_conversation_members` z zapasem do jej granicy. */
const MEMBERS_BATCH = 500;

/**
 * Zapytanie do eksperta. Awatar, slug, stanowisko i firma to bieżący profil
 * drugiej osoby, pomoc dla widoku skrzynki - nie dana o wołającym.
 */
const expertRequestExport = (row: ExpertRequestRpcRow): JsonValue => ({
  id: row.id,
  sender_id: row.sender_id,
  recipient_id: row.recipient_id,
  counterpart_name: row.counterpart_name,
  subject: row.subject,
  reason: row.reason,
  questions: row.questions,
  expected_answers: row.expected_answers,
  external_links: row.external_links,
  status: row.status,
  decline_reason: row.decline_reason,
  responded_at: row.responded_at,
  converted_conversation_id: row.converted_conversation_id,
  created_at: row.created_at,
  updated_at: row.updated_at,
});

export const exportMyData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId, claims } = context;

    // Sieć kontaktów jest RPC-only (user_connections nie ma grantów SELECT),
    // więc eksport idzie przez te same SECURITY DEFINER RPC co UI. RPC stronicuje
    // po 50 - eksport skleja strony do rozsądnego sufitu, jawnie mapując pola
    // (stabilny kontrakt jak niżej).
    const fetchNetworkPages = async <Row>(
      fetchPage: (
        offset: number,
      ) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>,
      mapRow: (row: Row) => JsonValue,
    ): Promise<SectionResult> => {
      const rows: JsonValue[] = [];
      for (let offset = 0; offset < ROW_LIMIT; offset += 50) {
        const { data, error } = await fetchPage(offset);
        // `error.message`, nie `String(error)`: supabase-js oddaje błąd jako
        // sparsowany JSON (zwykły obiekt), więc `String` dawało "[object Object]".
        if (error) return { data: null, error: { message: error.message } };
        rows.push(...(data ?? []).map(mapRow));
        if (!data || data.length < 50) break;
      }
      return { data: rows, error: null };
    };

    // API oddaje najwyżej tyle wierszy, ile ustawiono w projekcie (domyślnie
    // 1000), i nie mówi, że uciął resztę - `.limit(5000)` tego nie znosi. Każda
    // strona zaczyna się więc za ostatnim odebranym wierszem, aż do pustej.
    const fetchAllRows = async <Row>(
      limit: number,
      fetchPage: (
        from: number,
        to: number,
      ) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>,
    ): Promise<{ data: Row[]; error: null } | { data: null; error: { message: string } }> => {
      const rows: Row[] = [];
      while (rows.length < limit) {
        const { data, error } = await fetchPage(rows.length, limit - 1);
        if (error) return { data: null, error: { message: error.message } };
        if (!data || data.length === 0) break;
        rows.push(...data);
      }
      return { data: rows, error: null };
    };

    // Uczestnicy moich rozmów: identyfikator, rola i data dołączenia. Kiedy ktoś
    // inny czytał wiadomości, zostaje w bazie - to dane o tej osobie.
    const fetchConversationMembers = async (
      fetchMembers: (ids: string[]) => PromiseLike<{
        data: { conversation_id: string; members: unknown }[] | null;
        error: { message: string } | null;
      }>,
    ): Promise<SectionResult> => {
      const own = await fetchAllRows(ROW_LIMIT, (from, to) =>
        supabase
          .from("conversation_participants")
          .select("conversation_id")
          .eq("user_id", userId)
          .order("conversation_id")
          .range(from, to),
      );
      if (own.error) return own;
      const ids = own.data.map((row) => row.conversation_id);
      const rows: JsonValue[] = [];
      for (let start = 0; start < ids.length; start += MEMBERS_BATCH) {
        const { data, error } = await fetchMembers(ids.slice(start, start + MEMBERS_BATCH));
        if (error) return { data: null, error: { message: error.message } };
        for (const { conversation_id, members } of data ?? []) {
          rows.push({
            conversation_id,
            members: (members as { user_id: string; role: string; joined_at: string }[]).map(
              ({ user_id, role, joined_at }) => ({ user_id, role, joined_at }),
            ),
          });
        }
      }
      return { data: rows, error: null };
    };

    const fetchExpertRequests = async (
      request: PromiseLike<{
        data: ExpertRequestRpcRow[] | null;
        error: { message: string } | null;
      }>,
    ): Promise<SectionResult> => {
      const { data, error } = await request;
      return { data: data?.map(expertRequestExport) ?? null, error };
    };

    // Wprowadzenia: `my_introduction_requests` rozstrzyga JEDNĄ rolę na
    // wywołanie i nie ma wartości "wszystkie". Do 2026-10-02 eksport wołał je
    // z `p_role: "all"`, które wpadało w `CASE p_role ... ELSE FALSE` - plik
    // zawsze dostawał `[]`, pusty pod podpisem kompletu. Od 20261002100000
    // rola spoza trzech to błąd 22023 (trafiłby do `errors`, nie w ciszę).
    // Teraz trzy wywołania, te same co karta /profile (IntroductionsCard), a
    // rola jest typem z `INTRODUCTION_ROLES`, więc "all" nie da się tu wpisać.
    //
    // Rola celu widzi wyłącznie prośby PRZEKAZANE (prywatność proszącego
    // i mostu) - reszta zostaje w bazie: manifest.excluded.introductions_not_forwarded.
    // Bez deduplikacji: CHECK `introduction_requests_check` wyklucza tę samą
    // osobę w dwóch rolach jednego wiersza, więc zbiory ról są rozłączne.
    // Błąd dowolnej roli oblewa CAŁĄ sekcję - jak strona w `fetchNetworkPages`.
    // Pola jawnie: bez awatarów i bez par slug / trasa (zależą od bieżącej
    // widoczności profilu dla wołającego - to pomoc nawigacyjna karty, nie
    // dana o osobie).
    const fetchIntroductions = async (
      fetchRole: (
        role: IntroductionRole,
      ) => PromiseLike<{ data: IntroductionRpcRow[] | null; error: { message: string } | null }>,
    ): Promise<SectionResult> => {
      const byRole = await Promise.all(
        INTRODUCTION_ROLES.map(async (role) => ({ role, ...(await fetchRole(role)) })),
      );
      const failed = byRole.find((result) => result.error !== null);
      if (failed?.error) return { data: null, error: { message: failed.error.message } };
      const rows: JsonValue[] = byRole.flatMap(({ role, data }) =>
        (data ?? []).map((row) => ({
          role,
          id: row.id,
          status: row.status,
          message: row.message,
          created_at: row.created_at,
          requester_id: row.requester_id,
          requester_name: row.requester_name,
          bridge_id: row.bridge_id,
          bridge_name: row.bridge_name,
          target_id: row.target_id,
          target_name: row.target_name,
        })),
      );
      return { data: rows, error: null };
    };

    // Kluby dyskusyjne są RLS deny-all z odebranym grantem SELECT dla roli
    // `authenticated` (powierzchnia modułu jest RPC-only), więc `.from("club_*")`
    // zwróciłoby tu pustkę wyglądającą jak „nie korzystam" zamiast błędu grantu.
    // Cały moduł jedzie jednym SECURITY DEFINER RPC, rozbitym niżej na
    // zadeklarowane sekcje - jedno wywołanie, osiem pozycji w manifeście.
    //
    // `Promise.resolve` jest tu istotne: builder PostgREST to *thenable*, które
    // wykonuje żądanie przy KAŻDYM `.then()`. Bez opakowania osiem sekcji
    // znaczyłoby osiem zapytań o ten sam payload.
    const clubExport = Promise.resolve(supabase.rpc("club_export_my_data", { p_limit: ROW_LIMIT }));
    const clubSection = (key: string): PromiseLike<SectionResult> =>
      clubExport.then((result) => {
        if (result.error) return { data: null, error: result.error };
        const payload = result.data;
        // Zawężenie zamiast rzutu: payload jest kontraktem jsonb, a brak klucza
        // ma dać pustą listę, nie `undefined` w pliku użytkownika.
        const rows =
          payload !== null && typeof payload === "object" && !Array.isArray(payload)
            ? (payload[key] ?? [])
            : [];
        return { data: rows, error: null };
      });

    // Nabór prelegentów wydarzeń: tabele naboru mają wyłącznie polityki odczytu
    // dla administratora, więc `.from("event_cfp_*")` oddałoby tu pustkę
    // wyglądającą jak „nie korzystam". Ten sam wzorzec co kluby: jedno
    // SECURITY DEFINER RPC wołającego, rozbite na zadeklarowane sekcje.
    // Notatka decyzji i cudze oceny zostają po stronie bazy
    // (manifest.excluded.event_cfp_assessments).
    //
    // Rozbiór zwrotki na sekcje mieszka w czystym `cfpExportSection`
    // (`@/lib/events/cfpExportSection`, pokryty w 100%): ten plik nie ma
    // pokrycia runtime'owego, więc gałęzie błędu i brakującego klucza muszą
    // mieć test poza nim. Tu zostaje samo wywołanie RPC.
    const cfpExport = Promise.resolve(
      supabase.rpc("event_cfp_export_my_data", { p_limit: ROW_LIMIT }),
    );
    const cfpSection = (key: CfpExportSectionId): PromiseLike<SectionResult> =>
      cfpExport.then((result) => cfpExportSection(result, key));

    // Kolumny jawnie, bez "*": eksport ma być stabilnym kontraktem, nie
    // przypadkowym zrzutem schematu (i nie może się wywrócić na kolumnie
    // odciętej grantem).
    const sections: Record<string, PromiseLike<SectionResult>> = {
      // ── Tożsamość i podstawa przetwarzania ────────────────────────────────
      profile: supabase.rpc("get_own_profile").then((r) => ({
        data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data,
        error: r.error,
      })),
      // Profil eksperta zawiera PII odcięte grantem kolumnowym (telefon, kontakt
      // medialny), więc idzie przez SECURITY DEFINER RPC właściciela - inaczej
      // eksport oddawałby użytkownikowi mniej, niż o nim trzymamy.
      author_profile: supabase.rpc("get_own_author_profile").then((r) => ({
        data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data,
        error: r.error,
      })),
      roles: supabase
        .from("user_roles")
        .select("role, tenant_id, created_at")
        .eq("user_id", userId),
      badges: supabase.from("profile_badges").select("badge, created_at").eq("user_id", userId),
      // Rejestr zgód RODO - do 2026-08-03 eksport go NIE zawierał, choć art. 15
      // ust. 1 nakazuje ujawnić także podstawę przetwarzania, a art. 7 ust. 1
      // każe móc WYKAZAĆ zgodę. `gpc` mówi, czy w momencie decyzji przeglądarka
      // wysyłała sygnał opt-outu.
      consents: supabase
        .from("user_consents")
        .select("consent_key, given, version, lang, gpc, given_at, withdrawn_at, updated_at")
        .eq("user_id", userId),
      consent_events: supabase
        .from("user_consent_events")
        .select("consent_key, given, version, lang, source, gpc, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(ROW_LIMIT),
      // Akceptacje dokumentów prawnych (art. 384 KC) i dziennik powiadomień
      // o ich zmianach (art. 384¹ KC) - dane o osobie, więc należą do kopii
      // z art. 15 i 20 RODO. Bez adresu IP, bo go nie zbieramy.
      legal_acceptances: supabase
        .from("legal_acceptances")
        .select("doc_key, version_id, content_sha256, lang, source, user_agent, accepted_at")
        .eq("user_id", userId)
        .order("accepted_at", { ascending: false })
        .limit(ROW_LIMIT),
      legal_notices: supabase
        .from("legal_notices")
        .select("version_id, channel, event, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(ROW_LIMIT),

      // ── Rozszerzenia profilu (CV, dorobek, obecność medialna) ─────────────
      profile_experiences: supabase
        .from("profile_experiences")
        .select(
          "id, role_title, company, location, start_date, end_date, is_current, description, sort_order, created_at, updated_at",
        )
        .eq("user_id", userId)
        .order("sort_order", { ascending: true }),
      profile_education: supabase
        .from("profile_education")
        .select(
          "id, school, degree, field, start_date, end_date, description, sort_order, created_at, updated_at",
        )
        .eq("user_id", userId)
        .order("sort_order", { ascending: true }),
      profile_skills: supabase
        .from("profile_skills")
        .select("id, label, level, category, sort_order, created_at, updated_at")
        .eq("user_id", userId)
        .order("sort_order", { ascending: true }),
      profile_awards: supabase
        .from("profile_awards")
        .select(
          "id, title, issuer, awarded_at, description, kind, url, sort_order, created_at, updated_at",
        )
        .eq("user_id", userId)
        .order("sort_order", { ascending: true }),
      profile_hobbies: supabase
        .from("profile_hobbies")
        .select("id, label, icon, sort_order, created_at, updated_at")
        .eq("user_id", userId)
        .order("sort_order", { ascending: true }),
      // Metadane plików CV (sam plik: patrz manifest.excluded.attachment_binaries).
      profile_cv_files: supabase
        .from("profile_cv_files")
        .select(
          "id, file_name, file_url, mime_type, size_bytes, version, is_current, uploaded_at, created_at",
        )
        .eq("user_id", userId)
        .order("uploaded_at", { ascending: false }),
      media_mentions: supabase
        .from("media_mentions")
        .select(
          "id, title, outlet, url, kind, language, published_on, is_public, created_at, updated_at",
        )
        .eq("user_id", userId)
        .order("published_on", { ascending: false }),
      personality_results: supabase
        .from("personality_results")
        .select(
          "openness, conscientiousness, extraversion, agreeableness, neuroticism, taken_at, created_at",
        )
        .eq("user_id", userId),

      // ── Aktywność czytelnicza i publiczna ────────────────────────────────
      follows: supabase
        .from("user_follows")
        .select("target_type, target_id, created_at")
        .eq("user_id", userId),
      policy_tracker_follows: supabase
        .from("eu_policy_follows")
        .select("item_id, created_at")
        .eq("user_id", userId),
      bookmarks: supabase
        .from("user_bookmarks")
        .select("entity_type, entity_id, created_at")
        .eq("user_id", userId),
      reading_history: supabase
        .from("user_read_history")
        .select("post_id, read_at")
        .eq("user_id", userId)
        .order("read_at", { ascending: false })
        .limit(ROW_LIMIT),
      comments: supabase
        .from("comments")
        .select("id, post_id, parent_id, body, status, created_at, edited_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(ROW_LIMIT),
      // Zgłoszenia są RPC-only: `user_reports` nie ma grantu SELECT dla
      // `authenticated` (20260717170000), więc dawny odczyt tabeli wprost
      // kończył się 42501 przy KAŻDYM eksporcie, a polityka RLS dla
      // zgłaszającego była martwa. SECURITY DEFINER RPC (20261116211500) oddaje
      // te same siedem kolumn, najnowsze pierwsze, z tym samym sufitem - osoba
      // z `auth.uid()`, najemca z profilu, bez notatki rozstrzygnięcia
      // i tożsamości staffu. Przed wdrożeniem migracji brak funkcji to błąd
      // tej jednej sekcji w `errors`, jak dotąd - reszta paczki jedzie dalej.
      user_reports_filed: supabase.rpc("user_reports_export_my_data", { p_limit: ROW_LIMIT }),

      // ── Sieć kontaktów i reputacja zawodowa ──────────────────────────────
      network_connections: fetchNetworkPages(
        (offset) => supabase.rpc("my_connections", { p_query: "", p_limit: 50, p_offset: offset }),
        (row) => ({
          user_id: row.user_id,
          display_name: row.display_name,
          connected_at: row.connected_at,
        }),
      ),
      network_invitations_sent: fetchNetworkPages(
        (offset) =>
          supabase.rpc("my_connection_requests", {
            p_direction: "out",
            p_limit: 50,
            p_offset: offset,
          }),
        (row) => ({
          user_id: row.user_id,
          display_name: row.display_name,
          message: row.message,
          requested_at: row.requested_at,
        }),
      ),
      network_invitations_received: fetchNetworkPages(
        (offset) =>
          supabase.rpc("my_connection_requests", {
            p_direction: "in",
            p_limit: 50,
            p_offset: offset,
          }),
        (row) => ({
          user_id: row.user_id,
          display_name: row.display_name,
          message: row.message,
          requested_at: row.requested_at,
        }),
      ),
      network_introductions: fetchIntroductions((role) =>
        supabase.rpc("my_introduction_requests", { p_role: role }),
      ),
      recommendations_received: supabase.rpc("list_recommendations", { p_recipient: userId }),
      recommendations_written: supabase
        .from("profile_recommendations")
        .select("id, recipient_id, relationship, body, status, created_at, updated_at")
        .eq("author_id", userId)
        .order("created_at", { ascending: false }),
      skill_endorsements_given: supabase
        .from("profile_skill_endorsements")
        .select("id, recipient_id, skill_id, created_at")
        .eq("endorser_id", userId),
      skill_endorsements_received: supabase
        .from("profile_skill_endorsements")
        .select("id, endorser_id, skill_id, created_at")
        .eq("recipient_id", userId),
      // Kto oglądał profil - RPC honoruje tryb prywatności KAŻDEGO viewera, więc
      // eksport nie odsłania osób ukrytych (art. 15 ust. 4 RODO).
      profile_viewers: supabase.rpc("my_profile_viewers", {
        p_limit: EXPORT_PROFILE_VIEWERS_LIMIT,
      }),
      profile_view_stats: supabase.rpc("profile_view_stats").then((r) => ({
        data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data,
        error: r.error,
      })),

      // ── Czat ─────────────────────────────────────────────────────────────
      // Rozmowy, w których uczestniczę. Zawęża je RLS (`conversations_member_select`)
      // - redakcja też widzi wyłącznie własne.
      chat_conversations: fetchAllRows(ROW_LIMIT, (from, to) =>
        supabase
          .from("conversations")
          .select(
            "id, kind, title, description, created_by, created_at, last_message_at, message_ttl_seconds",
          )
          .order("last_message_at", { ascending: false })
          .order("id")
          .range(from, to),
      ),
      // Mój wiersz uczestnictwa: stan przeczytania, archiwum, wyciszenie, przypięcie.
      chat_participation: fetchAllRows(ROW_LIMIT, (from, to) =>
        supabase
          .from("conversation_participants")
          .select(
            "conversation_id, role, unread_count, last_read_at, last_delivered_at, muted_until, pinned_at, archived_at, cleared_before, created_at",
          )
          .eq("user_id", userId)
          .order("conversation_id")
          .range(from, to),
      ),
      chat_conversation_members: fetchConversationMembers((ids) =>
        supabase.rpc("my_conversation_members", { p_conversation_ids: ids }),
      ),
      // WYŁĄCZNIE moje wiadomości - cudze są wyłączeniem zadeklarowanym w manifeście.
      // `attachments` to cała paczka plików; po terminie zostają nazwa, typ i rozmiar.
      chat_messages_sent: fetchAllRows(MESSAGE_LIMIT, (from, to) =>
        supabase
          .from("messages")
          .select(
            "id, conversation_id, kind, body, reply_to_id, forwarded, attachment_name, attachment_mime, attachment_size, attachment_path, attachment_duration, attachments, attachment_expires_at, attachment_purged_at, created_at, edited_at, deleted_at, expires_at",
          )
          .eq("sender_id", userId)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      ),
      // Przezwiska, które JA nadałem (nadane mnie przez innych to ich dane).
      chat_nicknames_set: supabase
        .from("conversation_nicknames")
        .select("conversation_id, user_id, nickname, created_at, updated_at")
        .eq("set_by", userId),
      chat_blocks: supabase
        .from("user_blocks")
        .select("blocked_id, created_at")
        .eq("blocker_id", userId),

      // ── Zapytania do ekspertów ───────────────────────────────────────────
      expert_requests_sent: fetchExpertRequests(
        supabase.rpc("list_my_expert_requests", { p_box: "sent" }),
      ),
      expert_requests_received: fetchExpertRequests(
        supabase.rpc("list_my_expert_requests", { p_box: "received" }),
      ),

      // ── Kluby dyskusyjne ─────────────────────────────────────────────────
      // Własne wpisy anonimowe SĄ tutaj: `is_anonymous` to funkcja projekcji
      // przy odczycie publicznym, a nie brak autorstwa. Cudze wypowiedzi -
      // patrz manifest.excluded.club_content_authored_by_others.
      club_memberships: clubSection("club_memberships"),
      // Zgłoszenie do klubu: dane zawodowe, motywacja, cele i wkład, które osoba
      // sama o sobie napisała - art. 20 RODO w najczystszej postaci. Klucz jedzie
      // z tego samego payloadu co reszta modułu; bez tej linii RPC oddawał go, a
      // eksport go NIE wyjmował, bo klient czyta wyłącznie zadeklarowane sekcje.
      // Notatka komisji zostaje po stronie bazy (manifest.excluded.club_admin_notes).
      club_applications: clubSection("club_applications"),
      club_threads_authored: clubSection("club_threads_authored"),
      club_replies_authored: clubSection("club_replies_authored"),
      club_stances: clubSection("club_stances"),
      club_reactions: clubSection("club_reactions"),
      club_thread_subscriptions: clubSection("club_thread_subscriptions"),
      club_invitations_received: clubSection("club_invitations_received"),

      // ── Nabór prelegentów wydarzeń ───────────────────────────────────────
      // Zgłoszenia (własne i te, w których osoba jest wpisana jako prelegent),
      // materiały prelegenta, role recenzenta i WŁASNE oceny recenzenta.
      // Współprelegenci tylko imieniem, nazwiskiem i rolą - patrz
      // manifest.excluded.event_cfp_assessments.
      event_cfp_submissions: cfpSection("event_cfp_submissions"),
      event_speaker_materials: cfpSection("event_speaker_materials"),
      event_cfp_reviewer_roles: cfpSection("event_cfp_reviewer_roles"),
      event_cfp_reviews_written: cfpSection("event_cfp_reviews_written"),

      // ── Płatności i uprawnienia zakupowe ─────────────────────────────────
      orders: supabase
        .from("payment_orders")
        .select("id, kind, status, amount_cents, currency, created_at, paid_at")
        .eq("user_id", userId),
      subscriptions: supabase
        .from("user_subscriptions")
        .select("id, plan_id, status, current_period_end, canceled_at, created_at")
        .eq("user_id", userId),
      purchases: supabase
        .from("user_purchases")
        .select("entity_type, entity_id, status, amount_cents, currency, purchased_at")
        .eq("user_id", userId),

      // ── Preferencje i kanały doręczeń ────────────────────────────────────
      notification_preferences: supabase
        .from("notification_preferences")
        .select("*")
        .eq("user_id", userId),
      notifications: supabase
        .from("notifications")
        .select("id, kind, title_pl, title_en, body_pl, body_en, href, read_at, created_at")
        .order("created_at", { ascending: false })
        .limit(ROW_LIMIT),
      push_subscriptions: supabase
        .from("push_subscriptions")
        .select("endpoint, created_at")
        .eq("user_id", userId),
      invitations_sent: supabase
        .from("user_invitations")
        .select("id, email, display_name, role, mode, status, sent_at, accepted_at, created_at")
        .eq("invited_by", userId)
        .order("created_at", { ascending: false })
        .limit(ROW_LIMIT),
    };

    const keys = Object.keys(sections);
    const settled = await Promise.allSettled(keys.map((k) => sections[k]));

    const out: Record<string, JsonValue> = {};
    const errors: Record<string, string> = {};
    settled.forEach((result, i) => {
      const key = keys[i];
      if (result.status === "fulfilled") {
        if (result.value.error) {
          errors[key] = result.value.error.message;
        } else {
          // Wiersze pochodzą z PostgREST (czysty JSON) - rzut jest bezpieczny.
          out[key] = (result.value.data ?? null) as JsonValue;
        }
      } else {
        errors[key] = String(result.reason);
      }
    });

    // Rozjazd deklaracja ⇄ implementacja nie może przejść w ciszy: trafia do
    // pliku (nie tylko do logu), bo to plik jest dowodem wykonania art. 15.
    const drift = diffExportManifest(keys);
    // Ucięcie liczone z ZAWARTOŚCI paczki: sekcja, w której wierszy jest tyle,
    // ile pozwala sufit, mogła nie zmieścić wszystkiego. Bez tego pola paczka
    // ucięta była w pliku nierozróżnialna od kompletnej.
    const manifest = buildExportManifest(Object.keys(errors), detectTruncatedSections(out));

    return {
      format: PERSONAL_DATA_EXPORT_FORMAT,
      exported_at: new Date().toISOString(),
      user_id: userId,
      email: (claims.email as string | undefined) ?? null,
      manifest:
        drift.missing.length === 0 && drift.undeclared.length === 0
          ? manifest
          : { ...manifest, drift },
      sections: out,
      ...(Object.keys(errors).length > 0 ? { errors } : {}),
    };
  });
