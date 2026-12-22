// Panel admina - sieć kontaktów: metryki tenanta (admin_network_stats) i
// kolejka zgłoszeń użytkowników (admin_list/resolve_user_reports). Wszystkie
// RPC są SECURITY DEFINER i po stronie DB wymagają is_staff() we własnym
// tenancie - te fetchery to tylko cienki transport.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Fns = Database["public"]["Functions"];
export type NetworkStats = Fns["admin_network_stats"]["Returns"][number];
type GeneratedUserReportRow = Fns["admin_list_user_reports"]["Returns"][number];
/** Zgłaszający i treść przychodzą jako NULL, gdy listę czyta osoba, której
 *  zgłoszenie dotyczy. Kolumn wiadomości baza sprzed migracji nie zwraca. */
type HiddenReportColumn = "reporter_id" | "reporter_name" | "details";
type MessageReportColumn = "message_id" | "conversation_id" | "message_snapshot";
export type UserReportRow = Omit<
  GeneratedUserReportRow,
  HiddenReportColumn | MessageReportColumn
> & {
  [K in HiddenReportColumn]: GeneratedUserReportRow[K] | null;
} & {
  [K in MessageReportColumn]?: GeneratedUserReportRow[K] | null;
};

export type ReportedMessage =
  /** Rola bez prawa do treści (autor): wiadomo tylko, że chodzi o wiadomość. */
  | { restricted: true }
  | {
      restricted: false;
      kind: "text" | "image" | "file" | "audio";
      body: string | null;
      attachmentName: string | null;
      sentAt: string | null;
      conversationKind: "direct" | "group" | null;
    };

const MESSAGE_KINDS = ["text", "image", "file", "audio"] as const;

/**
 * Kopia zgłoszonej wiadomości albo null, gdy zgłoszenie dotyczy osoby. Baza
 * sprzed migracji nie zwraca tych kolumn, a jsonb nie ma kształtu w typach,
 * więc każde pole jest sprawdzane osobno.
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
    attachmentName: text("attachment_name"),
    sentAt: sentAt && !Number.isNaN(Date.parse(sentAt)) ? sentAt : null,
    conversationKind: conversation === "group" || conversation === "direct" ? conversation : null,
  };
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
