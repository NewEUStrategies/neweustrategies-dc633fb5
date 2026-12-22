// Discussion Club - RPC, które woła wyłącznie panel (/admin/community/clubs).
//
// Osobno od `api.ts`, bo moduł trafia do chunka w całości: jeden plik dla obu
// powierzchni kazał każdemu czytelnikowi klubu pobierać też kolejkę moderacji,
// kampanie i zaproszenia panelu. Bramka: `clubAdminCodeSplit.gate.test.ts`.
import { supabase } from "@/integrations/supabase/client";
import { toJsonPayload } from "./rpcPayload";
import {
  toClubCapabilities,
  type AdminClubListFilters,
  type AdminClubDetailRow,
  type AdminClubGroupRow,
  type AdminClubInvitationRow,
  type AdminClubInviteLinkRow,
  type AdminClubModerationItem,
  type AdminClubModerationLogRow,
  type ClubSegmentPreview,
  type ClubSegmentRule,
  type AdminClubReplyRow,
  type AdminClubThreadRow,
  type AdminClubRow,
  type AdminClubStatsRow,
  type ClubCapabilities,
  type ClubGroupUpsertInput,
  type ClubInviteLinkInput,
  type ClubMemberRole,
  type ClubModerationAction,
  type ClubMemberUpsertInput,
  type ClubThreadKind,
  type ClubUpsertInput,
} from "./types";

export interface AdminClubsPage {
  rows: AdminClubRow[];
  total: number;
}

export async function fetchAdminClubs(filters: AdminClubListFilters): Promise<AdminClubsPage> {
  const search = filters.search?.trim();
  const { data, error } = await supabase.rpc("admin_club_list", {
    p_search: search && search.length > 0 ? search : undefined,
    p_status: filters.status ?? undefined,
    p_visibility: filters.visibility ?? undefined,
    p_limit: filters.limit ?? 50,
    p_offset: filters.offset ?? 0,
  });
  if (error) throw error;
  const rows = data ?? [];
  return { rows, total: rows.length > 0 ? Number(rows[0].total_count) : 0 };
}

/** Zwraca id klubu (nowego albo zaktualizowanego). */
export async function upsertClub(input: ClubUpsertInput): Promise<string> {
  const { data, error } = await supabase.rpc("admin_club_upsert", {
    p_payload: toJsonPayload(input),
  });
  if (error) throw error;
  return data;
}

/**
 * Czy adres jest wolny. Osobne RPC zamiast czekania na blad zapisu: formularz
 * ma powiedziec "zajety" przy wpisywaniu, a nie po kliknieciu "Utworz".
 * Przy edycji przekazujemy `clubId`, zeby WLASNY slug klubu nie liczyl sie
 * jako zajety.
 */
export async function checkClubSlugAvailable(params: {
  slug: string;
  clubId?: string | null;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("admin_club_slug_available", {
    p_slug: params.slug,
    p_club_id: params.clubId ?? undefined,
  });
  if (error) throw error;
  return data === true;
}

export async function upsertClubGroup(input: ClubGroupUpsertInput): Promise<string> {
  const { data, error } = await supabase.rpc("admin_club_group_upsert", {
    p_payload: toJsonPayload(input),
  });
  if (error) throw error;
  return data;
}

/** Kolejnosc grup jednym wywolaniem - nie N zapytan po jednym wierszu. */
export async function reorderClubGroups(clubId: string, groupIds: string[]): Promise<number> {
  const { data, error } = await supabase.rpc("admin_club_group_reorder", {
    p_club_id: clubId,
    p_group_ids: groupIds,
  });
  if (error) throw error;
  return typeof data === "number" ? data : 0;
}

/**
 * Podglad kampanii segmentowej. Cztery liczby, ktore MUSZA sie sumowac:
 * `matched = already_member + blocked + will_send`. Baza liczy je z tego samego
 * odsiewu, ktorego uzywa wysylka (A27) - wczesniej podglad pomijal blokady
 * miedzy uzytkownikami i okno 90 dni po odmowie, wiec `will_send` bylo
 * zawyzone wobec tego, co realnie poszloby.
 */
export async function previewClubSegment(params: {
  clubId: string;
  rule: ClubSegmentRule;
}): Promise<ClubSegmentPreview> {
  const { data, error } = await supabase.rpc("admin_club_segment_preview", {
    p_club_id: params.clubId,
    p_rule: toJsonPayload(params.rule),
  });
  if (error) throw error;
  const row = data?.[0];
  return {
    matched: row?.matched ?? 0,
    already_member: row?.already_member ?? 0,
    blocked: row?.blocked ?? 0,
    will_send: row?.will_send ?? 0,
  };
}

/** Wysylka kampanii. Zwraca liczbe REALNIE zalozonych zaproszen. */
export async function inviteClubSegment(params: {
  clubId: string;
  rule: ClubSegmentRule;
  role: ClubMemberRole;
  message?: string | null;
  saveRule?: boolean;
}): Promise<number> {
  const { data, error } = await supabase.rpc("admin_club_invite_segment", {
    p_club_id: params.clubId,
    p_rule: toJsonPayload(params.rule),
    p_role: params.role,
    p_message: params.message ?? undefined,
    p_save_rule: params.saveRule ?? true,
  });
  if (error) throw error;
  return data?.[0]?.invited ?? 0;
}

export async function upsertClubMember(input: ClubMemberUpsertInput): Promise<string> {
  const { data, error } = await supabase.rpc("admin_club_member_upsert", {
    p_club_id: input.clubId,
    p_user_id: input.userId,
    p_role: input.role ?? "member",
    p_status: input.status ?? "active",
    p_role_expires_at: input.roleExpiresAt ?? undefined,
    p_clear_role_expiry: input.clearRoleExpiry ?? false,
  });
  if (error) throw error;
  return data;
}

/**
 * Kasuje grupe. Zwraca liczbe PRZENIESIONYCH watkow, zeby UI mogl powiedziec
 * "grupa usunieta, 12 tematow przeniesiono", a nie samo "gotowe".
 */
export async function deleteClubGroup(params: {
  groupId: string;
  moveToGroupId?: string | null;
}): Promise<number> {
  const { data, error } = await supabase.rpc("admin_club_group_delete", {
    p_group_id: params.groupId,
    p_move_to_group_id: params.moveToGroupId ?? undefined,
  });
  if (error) throw error;
  return typeof data === "number" ? data : 0;
}

export async function removeClubMember(clubId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("admin_club_member_remove", {
    p_club_id: clubId,
    p_user_id: userId,
  });
  if (error) throw error;
  return data === true;
}

/** Pelny klub po id - edytor pracuje na id, bo slug moze sie w nim zmieniac. */
export async function fetchAdminClub(clubId: string): Promise<AdminClubDetailRow | null> {
  const { data, error } = await supabase.rpc("admin_club_get", { p_club_id: clubId });
  if (error) throw error;
  return data?.[0] ?? null;
}

/** Wszystkie grupy klubu (takze draft i archived) z rozwiazanym dziedziczeniem. */
export async function fetchAdminClubGroups(clubId: string): Promise<AdminClubGroupRow[]> {
  const { data, error } = await supabase.rpc("admin_club_groups", { p_club_id: clubId });
  if (error) throw error;
  return data ?? [];
}

export async function fetchAdminClubStats(clubId: string): Promise<AdminClubStatsRow | null> {
  const { data, error } = await supabase.rpc("admin_club_stats", { p_club_id: clubId });
  if (error) throw error;
  return data?.[0] ?? null;
}

/** "Podglad jako..." - zdolnosci wskazanej osoby (zakladka Uprawnienia). */
export async function previewClubCapabilities(params: {
  clubId: string;
  groupId?: string | null;
  userId: string;
}): Promise<ClubCapabilities> {
  const { data, error } = await supabase.rpc("admin_club_capabilities_preview", {
    _club_id: params.clubId,
    _user_id: params.userId,
    _group_id: params.groupId ?? undefined,
  });
  if (error) throw error;
  return toClubCapabilities(data?.[0]);
}

/** Sciezka A: zaproszenie osoby, ktora jest juz na platformie. */
export async function inviteClubMember(params: {
  clubId: string;
  userId: string;
  role?: ClubMemberRole;
  message?: string | null;
  groupId?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc("club_invite", {
    p_club_id: params.clubId,
    p_user_id: params.userId,
    p_role: params.role ?? "member",
    p_message: params.message ?? undefined,
    p_group_id: params.groupId ?? undefined,
  });
  if (error) throw error;
  return data;
}

/** Sciezka B: zaproszenie e-mailowe przez user_invitations. */
export async function inviteClubMemberByEmail(params: {
  clubId: string;
  email: string;
  role?: Exclude<ClubMemberRole, "lead">;
  groupId?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc("club_invite_by_email", {
    p_club_id: params.clubId,
    p_email: params.email,
    p_role: params.role ?? "member",
    p_group_id: params.groupId ?? undefined,
  });
  if (error) throw error;
  return data;
}

/** Sciezka C: token linku jest zwracany RAZ, przy tworzeniu. */
export async function createClubInviteLink(
  input: ClubInviteLinkInput,
): Promise<{ id: string; token: string }> {
  const { data, error } = await supabase.rpc("admin_club_invite_link_create", {
    p_club_id: input.clubId,
    p_label: input.label ?? undefined,
    p_role: input.role ?? "member",
    p_max_uses: input.maxUses ?? undefined,
    p_expires_at: input.expiresAt ?? undefined,
    p_requires_approval: input.requiresApproval ?? false,
    p_group_id: input.groupId ?? undefined,
  });
  if (error) throw error;
  const row = data?.[0];
  if (!row) throw new Error("clubs: link not created");
  return { id: row.id, token: row.token };
}

export async function revokeClubInviteLink(linkId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("admin_club_invite_link_revoke", {
    p_link_id: linkId,
  });
  if (error) throw error;
  return data === true;
}

export async function fetchClubInviteLinks(clubId: string): Promise<AdminClubInviteLinkRow[]> {
  const { data, error } = await supabase.rpc("admin_club_invite_links", { p_club_id: clubId });
  if (error) throw error;
  return data ?? [];
}

export async function fetchClubInvitations(clubId: string): Promise<AdminClubInvitationRow[]> {
  const { data, error } = await supabase.rpc("admin_club_invitations", { p_club_id: clubId });
  if (error) throw error;
  return data ?? [];
}

export interface AdminThreadsPage {
  rows: AdminClubThreadRow[];
  total: number;
}

export async function fetchAdminClubThreads(params: {
  clubId: string;
  groupId?: string | null;
  status?: string | null;
  kind?: string | null;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<AdminThreadsPage> {
  const search = params.search?.trim();
  const { data, error } = await supabase.rpc("admin_club_threads", {
    p_club_id: params.clubId,
    p_group_id: params.groupId ?? undefined,
    p_status: params.status ?? undefined,
    p_kind: params.kind ?? undefined,
    p_search: search && search.length > 0 ? search : undefined,
    p_limit: params.limit ?? 50,
    p_offset: params.offset ?? 0,
  });
  if (error) throw error;
  const rows = data ?? [];
  return { rows, total: rows.length > 0 ? Number(rows[0].total_count) : 0 };
}

export interface AdminRepliesPage {
  rows: AdminClubReplyRow[];
  total: number;
}

export async function fetchAdminClubReplies(params: {
  threadId: string;
  limit?: number;
  offset?: number;
}): Promise<AdminRepliesPage> {
  const { data, error } = await supabase.rpc("admin_club_replies", {
    p_thread_id: params.threadId,
    p_limit: params.limit ?? 100,
    p_offset: params.offset ?? 0,
  });
  if (error) throw error;
  const rows = data ?? [];
  // Suma jedzie razem ze strona: moderator, ktory widzi sto pozycji ze stu
  // osiemdziesieciu i nie wie o tym, podejmuje decyzje na niepelnym materiale.
  return { rows, total: rows.length > 0 ? Number(rows[0].total_count) : 0 };
}

/** `authorId: null` = publikacja pod wlasnym nazwiskiem admina. */
export async function adminCreateClubThread(params: {
  groupId: string;
  title: string;
  body: string;
  authorId?: string | null;
  kind?: ClubThreadKind;
  pinned?: boolean;
  topic?: string | null;
}): Promise<{ threadId: string; threadSlug: string }> {
  const { data, error } = await supabase.rpc("admin_club_thread_create", {
    p_group_id: params.groupId,
    p_title: params.title,
    p_body: params.body,
    p_author_id: params.authorId ?? undefined,
    p_kind: params.kind ?? "discussion",
    p_pinned: params.pinned ?? false,
    p_topic: params.topic ?? undefined,
  });

  if (error) throw error;
  const row = data?.[0];
  if (!row) throw new Error("clubs: thread not created");
  return { threadId: row.thread_id, threadSlug: row.thread_slug };
}

export async function adminCreateClubReply(params: {
  threadId: string;
  body: string;
  authorId?: string | null;
  parentId?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc("admin_club_reply_create", {
    p_thread_id: params.threadId,
    p_body: params.body,
    p_author_id: params.authorId ?? undefined,
    p_parent_id: params.parentId ?? undefined,
  });
  if (error) throw error;
  return data;
}

export async function moderateClubTarget(params: {
  targetType: "thread" | "reply";
  targetId: string;
  action: ClubModerationAction;
  reason?: string | null;
}): Promise<boolean> {
  // `restore` ma osobne RPC: musi wiedziec, do jakiego statusu wrocic.
  if (params.action === "restore") {
    const { data, error } = await supabase.rpc("admin_club_restore", {
      p_target_type: params.targetType,
      p_target_id: params.targetId,
      p_reason: params.reason ?? undefined,
    });
    if (error) throw error;
    return data === true;
  }
  const { data, error } = await supabase.rpc("club_moderate", {
    p_target_type: params.targetType,
    p_target_id: params.targetId,
    p_action: params.action,
    p_reason: params.reason ?? undefined,
  });
  if (error) throw error;
  return data === true;
}

/** Zwraca liczbe wpisow, ktore FAKTYCZNIE przeszly - UI mowi "zmieniono 47 z 50". */
export async function bulkModerateClubTargets(params: {
  targetType: "thread" | "reply";
  targetIds: string[];
  action: ClubModerationAction;
  reason?: string | null;
}): Promise<number> {
  const { data, error } = await supabase.rpc("admin_club_bulk_moderate", {
    p_target_type: params.targetType,
    p_target_ids: params.targetIds,
    p_action: params.action,
    p_reason: params.reason ?? undefined,
  });
  if (error) throw error;
  return typeof data === "number" ? data : 0;
}

export async function bulkSetClubMemberRole(params: {
  clubId: string;
  userIds: string[];
  role: ClubMemberRole;
}): Promise<number> {
  const { data, error } = await supabase.rpc("admin_club_bulk_member_role", {
    p_club_id: params.clubId,
    p_user_ids: params.userIds,
    p_role: params.role,
  });
  if (error) throw error;
  return typeof data === "number" ? data : 0;
}

export async function moveClubThread(params: {
  threadId: string;
  groupId: string;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("admin_club_thread_move", {
    p_thread_id: params.threadId,
    p_group_id: params.groupId,
  });
  if (error) throw error;
  return data === true;
}

/**
 * Liczniki do plakietki przy zakladce "Kluby dyskusyjne". Jeden RPC zamiast
 * sumowania po liscie klubow: moderacja tresci i prosby o dostep to dwie
 * osobne kolejki, a plakietka ma pokazac, ze COS czeka, zanim ktokolwiek
 * wejdzie w liste.
 */
export async function fetchClubPendingCounts(): Promise<{
  moderationPending: number;
  joinRequests: number;
}> {
  const { data, error } = await supabase.rpc("admin_club_pending_counts");
  if (error) throw error;
  const row = data?.[0];
  return {
    moderationPending: row?.moderation_pending ?? 0,
    joinRequests: row?.join_requests ?? 0,
  };
}

export interface AdminClubModerationPage {
  rows: AdminClubModerationItem[];
  total: number;
}

/** Kolejka zwraca PODGLAD tresci (500 znakow) i jest stronicowana - pelna
 *  tresc czyta sie w podgladzie watku, nie z listy decyzyjnej. */
export async function fetchClubModerationQueue(params: {
  clubId: string;
  limit?: number;
  offset?: number;
}): Promise<AdminClubModerationPage> {
  const { data, error } = await supabase.rpc("admin_club_moderation_queue", {
    p_club_id: params.clubId,
    p_limit: params.limit ?? 50,
    p_offset: params.offset ?? 0,
  });
  if (error) throw error;
  const rows = data ?? [];
  return { rows, total: rows.length > 0 ? Number(rows[0].total_count) : 0 };
}

export async function fetchClubModerationLog(params: {
  clubId: string;
  limit?: number;
}): Promise<AdminClubModerationLogRow[]> {
  const { data, error } = await supabase.rpc("admin_club_moderation_log", {
    p_club_id: params.clubId,
    p_limit: params.limit ?? 100,
  });
  if (error) throw error;
  return data ?? [];
}

export async function banClubMember(params: {
  clubId: string;
  userId: string;
  banned: boolean;
  reason?: string | null;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_ban_member", {
    p_club_id: params.clubId,
    p_user_id: params.userId,
    p_banned: params.banned,
    p_reason: params.reason ?? undefined,
  });
  if (error) throw error;
  return data === true;
}

/** Ujawnienie autora anonimowej wypowiedzi. Powod jest OBOWIAZKOWY. */
export async function revealClubAuthor(params: {
  targetType: "thread" | "reply";
  targetId: string;
  reason: string;
}): Promise<{ authorId: string; displayName: string; profileSlug: string | null } | null> {
  const { data, error } = await supabase.rpc("club_moderator_reveal_author", {
    p_target_type: params.targetType,
    p_target_id: params.targetId,
    p_reason: params.reason,
  });
  if (error) throw error;
  const row = data?.[0];
  return row
    ? { authorId: row.author_id, displayName: row.display_name, profileSlug: row.profile_slug }
    : null;
}
