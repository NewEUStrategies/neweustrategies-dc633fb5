// Discussion Club - hooki danych. MODUL ZGODNOSCI.
//
// Implementacja mieszka teraz w plikach domenowych, a ten zostaje
// jako jedno wejscie dla 29 konsumentow w `src/`. Podzial nastapil, bo plik
// urosl do 1 258 linii i 70 hookow - jeden import z tego modulu wciagal do
// grafu takze kolejke moderacji, katalog zaproszen i wyszukiwarke, niezaleznie
// od tego, czego widok naprawde potrzebowal.
//
// DLACZEGO RE-EKSPORT, A NIE PRZEPISANIE IMPORTOW. Ten sam wzorzec, ktory
// repo zastosowalo przy rozdzieleniu workspace klubu i watku: implementacja
// w osobnych plikach, historyczne importy kompatybilne przez re-eksporty,
// a bramka (`clubHooksModuleBoundary.test.ts`) pilnuje, ze re-eksport wskazuje
// TE SAMA funkcje, a nie druga kopie.
//
// CZEGO PODZIAL NIE ZMIENIL. Zachowania. Zestawy kluczy uniewaznianych po
// mutacjach przeniosly sie WCZESNIEJSZYM krokiem do `clubInvalidations.ts`
// jako czyste funkcje - to tam, a nie tutaj, zyje regula produktowa.

// odczyt produktowy: katalog, karta, dzialy, czlonkowie
export {
  useClubActivityFeed,
  useClubBySlug,
  useClubGroups,
  useClubList,
  useClubMembers,
  useMyClubMemberships,
} from "./useClubCatalog";

// panel administracyjny: odczyt i mutacje ustawien
export {
  useAdminClub,
  useAdminClubGroups,
  useAdminClubStats,
  useAdminClubs,
  useClubCapabilitiesPreview,
  useClubSegmentPreview,
  useClubSlugAvailable,
  useDeleteClubGroup,
  useInviteClubSegment,
  useModeratorEditReply,
  useModeratorEditThread,
  useRemoveClubMember,
  useReorderClubGroups,
  useUpsertClub,
  useUpsertClubGroup,
  useUpsertClubMember,
} from "./useClubAdmin";
export type { InviteSegmentVars } from "./useClubAdmin";

// zaproszenia w panelu
export {
  useClubInvitations,
  useClubInviteLinks,
  useCreateClubInviteLink,
  useInviteClubMember,
  useInviteClubMemberByEmail,
  useRevokeClubInviteLink,
} from "./useClubAdminInvites";
export type { InviteByEmailVars, InviteMemberVars } from "./useClubAdminInvites";

// samoobsluga czlonkostwa i odpowiedz na zaproszenie
export {
  useAcceptClubRules,
  useJoinClub,
  useLeaveClub,
  useMyClubInvitations,
  useRedeemClubInviteLink,
  useRespondClubInvitation,
  useSetClubNotifyLevel,
} from "./useClubInvites";

// zgloszenie klubu, edycja danych klubu i role czlonkow przez prowadzacego
export {
  useMyClubProposals,
  useProposeClub,
  useSetClubMemberRole,
  useUpdateClubSettings,
} from "./useClubOwner";
export type { SetClubRoleVars, UpdateClubSettingsVars } from "./useClubOwner";

// watki i odpowiedzi
export {
  useClubReplies,
  useClubReplyPreview,
  useClubThread,
  useClubThreads,
  useCreateClubThread,
  useEditClubReply,
  useEditClubThread,
  useReplyFromFeed,
  useReplyToThread,
  useResolveClubThread,
} from "./useClubThreadsData";
export type { CreateThreadVars, FeedReplyVars, ReplyVars } from "./useClubThreadsData";

// reakcje, stanowiska, subskrypcje
export {
  useClubReactionActors,
  useClubReactions,
  useClubStanceSummary,
  useMyThreadSubscription,
  useSetClubStance,
  useSetThreadSubscription,
  useToggleClubReaction,
} from "./useClubReactions";
export type { ToggleReactionVars } from "./useClubReactions";

// moderacja i koordynacja w panelu
export {
  useAdminClubReplies,
  useAdminClubThreads,
  useAdminCreateReply,
  useAdminCreateThread,
  useBanClubMember,
  useBulkModerateClub,
  useBulkSetClubMemberRole,
  useClubModerationLog,
  useClubModerationQueue,
  useClubPendingCounts,
  useModerateClubTarget,
  useMoveClubThread,
  useRevealClubAuthor,
} from "./useClubAdminModeration";
export type { AdminThreadFilters, ModerateVars } from "./useClubAdminModeration";

// wyszukiwanie, zgloszenia tresci, kotwice
export {
  useClubAnchorSuggestions,
  useClubSearch,
  useClubThreadsForAnchor,
  useMarkClubRead,
  useReportClubContent,
} from "./useClubModeration";
