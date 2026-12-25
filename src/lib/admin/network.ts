// Panel admina - sieć kontaktów: metryki tenanta (admin_network_stats) i
// kolejka zgłoszeń użytkowników (admin_list/resolve_user_reports,
// admin_soft_delete_message). Rolę, tenant i to, czy zgłoszenie nie dotyczy
// wołającego, sprawdza baza - te fetchery to tylko cienki transport.
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";

type Fns = Database["public"]["Functions"];
export type NetworkStats = Fns["admin_network_stats"]["Returns"][number];
type GeneratedUserReportRow = Fns["admin_list_user_reports"]["Returns"][number];
/** NULL znaczy: zgłoszenie dotyczy osoby, a nie wiadomości, albo listę czyta
 *  ktoś, kto tej kolumny nie może zobaczyć. Generator typów gubi NULL-e. */
type NullableReportColumn =
  | "reporter_id"
  | "reporter_name"
  | "details"
  | "message_id"
  | "conversation_id"
  | "message_snapshot"
  | "resolved_at"
  | "resolution_note";
export type UserReportRow = Omit<GeneratedUserReportRow, NullableReportColumn> & {
  [K in NullableReportColumn]: GeneratedUserReportRow[K] | null;
};

/** Plik zgłoszonej wiadomości: sam opis, bo do pliku mają dostęp tylko uczestnicy. */
export interface ReportedFile {
  name: string;
  size: number | null;
}

export type ReportedMessage =
  /** Rola bez prawa do treści (autor): wiadomo tylko, że chodzi o wiadomość. */
  | { restricted: true }
  | {
      restricted: false;
      kind: "text" | "image" | "file" | "audio";
      body: string | null;
      files: ReportedFile[];
      sentAt: string | null;
      conversationKind: "direct" | "group" | null;
    };

const MESSAGE_KINDS = ["text", "image", "file", "audio"] as const;

/**
 * Pliki z kopii: `attachments` (cała paczka) albo pojedynczy `attachment_name`
 * ze zgłoszeń sprzed wysyłania wielu plików naraz.
 */
function reportedFilesOf(raw: Record<string, Json | undefined>): ReportedFile[] {
  const entries = Array.isArray(raw.attachments)
    ? raw.attachments
    : [{ name: raw.attachment_name, size: raw.attachment_size }];
  return entries.flatMap((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const { name, size } = entry;
    if (typeof name !== "string" || !name.trim()) return [];
    return [{ name, size: typeof size === "number" ? size : null }];
  });
}

/**
 * Kopia zgłoszonej wiadomości albo null, gdy zgłoszenie dotyczy osoby. Jsonb
 * nie ma kształtu w typach, więc każde pole jest sprawdzane osobno.
 */
export function reportedMessageOf(row: UserReportRow): ReportedMessage | null {
  if (!row.message_id) return null;
  const raw = row.message_snapshot;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { restricted: true };
  const text = (key: string): string | null => {
    const value = raw[key];
    return typeof value === "string" && value.trim() ? value : null;
  };
  const sentAt = text("sent_at");
  const conversation = text("conversation_kind");
  return {
    restricted: false,
    kind: MESSAGE_KINDS.find((kind) => kind === raw.kind) ?? "text",
    body: text("body"),
    files: reportedFilesOf(raw),
    sentAt: sentAt && !Number.isNaN(Date.parse(sentAt)) ? sentAt : null,
    conversationKind: conversation === "group" || conversation === "direct" ? conversation : null,
  };
}

/** Kotwica kolejki na /admin/community - prowadzi do niej link z ekranu rozmów. */
export const USER_REPORTS_ANCHOR = "user-reports";

/** Baza nie pozwala rozstrzygać własnego zgłoszenia ani zgłoszenia na siebie. */
export function reportConflict(
  row: Pick<UserReportRow, "reporter_id" | "reported_id">,
  viewerId: string | null,
): "reported" | "reporter" | null {
  if (!viewerId) return null;
  if (row.reported_id === viewerId) return "reported";
  return row.reporter_id === viewerId ? "reporter" : null;
}

export type ReportAction = "resolve" | "remove";

/** Klucz zrozumiałego tekstu dla odmowy bazy; nieznany błąd daje tekst ogólny. */
export function reportErrorKey(error: unknown, action: ReportAction): string {
  const message =
    error && typeof error === "object" && "message" in error ? String(error.message) : "";
  if (message.includes("message not reported")) {
    return "adminCommunity.overview.removeNotReported";
  }
  if (message.includes("report not found")) return "adminCommunity.overview.reportNotFound";
  if (message.includes("forbidden") || message.includes("staff role required")) {
    return "adminCommunity.overview.reportForbidden";
  }
  return action === "remove"
    ? "adminCommunity.overview.failedRemoveMessage"
    : "adminCommunity.overview.failedResolve";
}

export async function fetchNetworkStats(): Promise<NetworkStats | null> {
  const { data, error } = await supabase.rpc("admin_network_stats");
  if (error) throw error;
  return data?.[0] ?? null;
}

export async function fetchUserReports(status: string): Promise<UserReportRow[]> {
  const { data, error } = await supabase.rpc("admin_list_user_reports", {
    p_status: status,
    p_limit: 50,
  });
  if (error) throw error;
  return data ?? [];
}

export async function resolveUserReport(
  reportId: string,
  action: "resolved" | "dismissed",
  note?: string,
): Promise<void> {
  const { error } = await supabase.rpc("admin_resolve_user_report", {
    p_report_id: reportId,
    p_action: action,
    p_note: note,
  });
  if (error) throw error;
}

/** Usuwa zgłoszoną wiadomość u wszystkich uczestników i kieruje jej pliki do skasowania. */
export async function removeReportedMessage(messageId: string): Promise<void> {
  const { error } = await supabase.rpc("admin_soft_delete_message", { p_message_id: messageId });
  if (error) throw error;
}
