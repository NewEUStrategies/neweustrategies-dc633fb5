// Toggle modułów community (site_settings.community_modules) - typ + domyślne.
// Wydzielone z lib/admin/community.ts, bo konsumuje je useCommunityModules w
// SiteChrome (chrome KAŻDEJ strony): import stamtąd wciągał całą admińską
// warstwę danych (queries/mutations/statystyki, ~14 KB) do bundla wejściowego.
// lib/admin/community re-eksportuje te symbole, więc panel admina bez zmian.
import {
  DEFAULT_ATTACHMENT_RETENTION_DAYS,
  type AttachmentRetentionDays,
} from "@/lib/chat/attachmentRetention";

export interface CommunityModulesSettings {
  chat_enabled: boolean;
  connections_enabled: boolean;
  events_enabled: boolean;
  qa_enabled: boolean;
  polls_enabled: boolean;
  contributor_program_enabled: boolean;
  badges_enabled: boolean;
  push_enabled: boolean;
  /** Globalny przełącznik przycisku "Zapytanie do eksperta" (per tenant). */
  expert_requests_enabled: boolean;
  /**
   * Kluby dyskusyjne. Domyślnie WYŁĄCZONE - moduł włącza się świadomie,
   * a nie pojawia się wszystkim po deployu (V2 §6.3). Wyłączenie chowa go
   * z nawigacji użytkownika bez rebuildu, jak każdy inny moduł.
   */
  clubs_enabled: boolean;
  /** Czas znikania wiadomości w NOWYCH rozmowach (istniejące zachowują swój). */
  default_message_ttl_seconds: number | null;
  /** Ile dni trzymamy pliki z czatu; `0` = bez limitu. Dotyczy nowych plików. */
  attachment_retention_days: AttachmentRetentionDays;
}

export const COMMUNITY_MODULES_DEFAULTS: CommunityModulesSettings = {
  chat_enabled: true,
  connections_enabled: true,
  events_enabled: true,
  qa_enabled: true,
  polls_enabled: true,
  contributor_program_enabled: true,
  badges_enabled: true,
  push_enabled: true,
  expert_requests_enabled: true,
  clubs_enabled: false,
  default_message_ttl_seconds: null,
  attachment_retention_days: DEFAULT_ATTACHMENT_RETENTION_DAYS,
};

export const COMMUNITY_MODULES_KEY = "community_modules";
