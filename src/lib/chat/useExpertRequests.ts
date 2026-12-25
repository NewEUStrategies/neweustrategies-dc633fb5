// Hooki „Zapytania do eksperta". Uprawnienia, pula i granica organizacji
// mieszkają w funkcjach bazy (SECURITY DEFINER) - klient tylko przekazuje
// intencję i pokazuje odpowiedź.
//
// PULA: `used` liczy WSZYSTKIE zapytania wysłane w bieżącym miesiącu, także
// wycofane - inaczej pętla „wyślij → wycofaj → wyślij" czyniła pulę fikcją.
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Database } from "@/integrations/supabase/types";
import { chatKeys } from "./keys";

type Functions = Database["public"]["Functions"];

/** Generator typów nie wie, które kolumny funkcji bywają puste - baza oddaje w nich NULL. */
type WithNullable<Row, Keys extends keyof Row> = Omit<Row, Keys> & {
  [Key in Keys]: Row[Key] | null;
};

type NullableAnswer =
  "expected_answers" | "decline_reason" | "responded_at" | "converted_conversation_id";

/** Zapytanie w skrzynce razem z drugą osobą: nadawcą („otrzymane") albo adresatem („wysłane"). */
export type ExpertRequestRow = WithNullable<
  Functions["list_my_expert_requests"]["Returns"][number],
  | NullableAnswer
  | "counterpart_name"
  | "counterpart_avatar"
  | "counterpart_slug"
  | "counterpart_title"
  | "counterpart_company"
>;

export type AdminExpertRequestRow = WithNullable<
  Functions["admin_list_expert_requests"]["Returns"][number],
  NullableAnswer | "admin_note" | "sender_name" | "recipient_name"
>;

export type ExpertRequestBox = "sent" | "received";
export type ExpertRequestDecision = "approve" | "decline" | "cancel";

export interface SendExpertRequestInput {
  recipientId: string;
  subject: string;
  reason: string;
  questions: string[];
  expectedAnswers?: string;
  externalLinks: string[];
}

/** Stan miesięcznej puli zapytań zalogowanego użytkownika (serwer = źródło prawdy). */
export interface ExpertRequestQuota {
  quota: number;
  used: number;
  remaining: number;
  unlimited: boolean;
  direct: boolean;
}

/** Odbiorca z publicznej części profilu; `accepting: false` = wyłączył zapytania. */
export interface ExpertRequestRecipient {
  name: string | null;
  avatar: string | null;
  title: string | null;
  company: string | null;
  accepting: boolean;
}

/** Baza oddaje najwyżej tyle najnowszych zapytań jednej skrzynki. */
export const EXPERT_REQUEST_BOX_LIMIT = 200;
export const ADMIN_EXPERT_REQUEST_PAGE = 100;

export const expertRequestKeys = {
  all: ["expertRequests"] as const,
  my: (uid: string | undefined, box: ExpertRequestBox) =>
    ["expertRequests", "my", uid ?? "anon", box] as const,
  admin: (status: string | null) => ["expertRequests", "admin", status ?? "all"] as const,
  quota: (uid: string | undefined) => ["expertRequests", "quota", uid ?? "anon"] as const,
  recipient: (uid: string | undefined, recipientId: string) =>
    ["expertRequests", "recipient", uid ?? "anon", recipientId] as const,
} as const;

function toNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Miesięczna pula zapytań do ekspertów - zasila CTA i podtytuł dialogu. */
export function useMyExpertRequestQuota(): UseQueryResult<ExpertRequestQuota> {
  const { user } = useAuth();
  return useQuery({
    queryKey: expertRequestKeys.quota(user?.id),
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<ExpertRequestQuota> => {
      const { data, error } = await supabase.rpc("my_expert_request_quota");
      if (error) throw error;
      const rec: Record<string, unknown> =
        data && typeof data === "object" && !Array.isArray(data) ? data : {};
      return {
        quota: toNumber(rec.quota),
        used: toNumber(rec.used),
        remaining: toNumber(rec.remaining),
        unlimited: rec.unlimited === true,
        direct: rec.direct === true,
      };
    },
  });
}

/** Kto dostanie zapytanie i czy je przyjmuje. `null` = profil niewidoczny; decyduje serwer. */
export function useExpertRequestRecipient(
  recipientId: string | undefined,
): UseQueryResult<ExpertRequestRecipient | null> {
  const { user } = useAuth();
  return useQuery({
    queryKey: expertRequestKeys.recipient(user?.id, recipientId ?? ""),
    enabled: !!user && !!recipientId,
    staleTime: 60_000,
    queryFn: async (): Promise<ExpertRequestRecipient | null> => {
      const { data, error } = await supabase
        .from("profiles_public")
        .select("display_name, avatar_url, job_title, current_company, expert_requests_enabled")
        .eq("id", recipientId ?? "")
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        name: data.display_name,
        avatar: data.avatar_url,
        title: data.job_title,
        company: data.current_company,
        accepting: data.expert_requests_enabled !== false,
      };
    },
  });
}

export function useMyExpertRequests(box: ExpertRequestBox): UseQueryResult<ExpertRequestRow[]> {
  const { user } = useAuth();
  return useQuery({
    queryKey: expertRequestKeys.my(user?.id, box),
    enabled: !!user,
    staleTime: 15_000,
    queryFn: async (): Promise<ExpertRequestRow[]> => {
      const { data, error } = await supabase.rpc("list_my_expert_requests", { p_box: box });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Zapytania całej organizacji, stronami; każdy wiersz niesie łączną liczbę. */
export function useAdminExpertRequests(status: string | null = null) {
  return useInfiniteQuery({
    queryKey: expertRequestKeys.admin(status),
    staleTime: 15_000,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<AdminExpertRequestRow[]> => {
      const { data, error } = await supabase.rpc("admin_list_expert_requests", {
        p_limit: ADMIN_EXPERT_REQUEST_PAGE,
        p_offset: pageParam,
        ...(status ? { p_status: status } : {}),
      });
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.length, 0);
      return last.length > 0 && loaded < last[0].total_count ? loaded : undefined;
    },
  });
}

export function useSendExpertRequest() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (input: SendExpertRequestInput): Promise<string> => {
      const expected = input.expectedAnswers?.trim();
      const { data, error } = await supabase.rpc("send_expert_request", {
        p_recipient_id: input.recipientId,
        p_subject: input.subject,
        p_reason: input.reason,
        p_questions: input.questions,
        p_external_links: input.externalLinks,
        ...(expected ? { p_expected_answers: expected } : {}),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: expertRequestKeys.my(user?.id, "sent") });
      void qc.invalidateQueries({ queryKey: expertRequestKeys.quota(user?.id) });
    },
  });
}

export function useResolveExpertRequest() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (input: {
      requestId: string;
      action: ExpertRequestDecision;
      note?: string;
    }) => {
      const note = input.note?.trim();
      const { data, error } = await supabase.rpc("resolve_expert_request", {
        p_request_id: input.requestId,
        p_action: input.action,
        ...(note ? { p_note: note } : {}),
      });
      if (error) throw error;
      return data as { status: string; conversation_id?: string } | null;
    },
    // Także po odmowie: „to zapytanie zostało już rozstrzygnięte" znaczy, że
    // lista na ekranie jest nieaktualna.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: expertRequestKeys.all });
      void qc.invalidateQueries({ queryKey: chatKeys.conversations(user?.id) });
    },
  });
}
