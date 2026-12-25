// Zakładki sekcji /admin/community/*.
//
// Zakładka "Kluby dyskusyjne" niesie plakietkę z sumą dwóch kolejek:
// premoderacji treści i próśb o dostęp. RPC admin_club_pending_counts
// istniało od migracji A5 i nie miało ANI JEDNEGO wywołania - bez plakietki
// wpis czekający na zatwierdzenie był niewidoczny, dopóki ktoś sam nie wszedł
// w konkretny klub i nie otworzył zakładki moderacji.
import { useTranslation } from "react-i18next";
import { ensureI18n as ensureAdminCommunityI18n } from "@/lib/i18n-admin-community";
import { AdminSectionNav } from "@/components/admin/shell/AdminSectionNav";
import { useAuth } from "@/hooks/useAuth";
import { useClubPendingCounts } from "@/lib/clubs/useClubs";
import {
  LayoutDashboard,
  MessageCircle,
  HelpCircle,
  Vote,
  UserPlus,
  Award,
  Bell,
  BarChart3,
  MessagesSquare,
} from "lucide-react";

const tabs = [
  {
    to: "/admin/community" as const,
    key: "overview",
    icon: LayoutDashboard,
    labelKey: "adminCommunity.nav.overview",
    exact: true,
  },
  {
    to: "/admin/community/chat" as const,
    key: "chat",
    icon: MessageCircle,
    labelKey: "adminCommunity.nav.chat",
    exact: false,
  },
  {
    to: "/admin/community/clubs" as const,
    key: "clubs",
    icon: MessagesSquare,
    labelKey: "adminCommunity.nav.clubs",
    exact: false,
  },
  {
    to: "/admin/community/qa" as const,
    key: "qa",
    icon: HelpCircle,
    labelKey: "adminCommunity.nav.qa",
    exact: false,
  },
  {
    to: "/admin/community/polls" as const,
    key: "polls",
    icon: Vote,
    labelKey: "adminCommunity.nav.polls",
    exact: false,
  },
  {
    to: "/admin/community/contributors" as const,
    key: "contributors",
    icon: UserPlus,
    labelKey: "adminCommunity.nav.contributors",
    exact: false,
  },
  {
    to: "/admin/community/badges" as const,
    key: "badges",
    icon: Award,
    labelKey: "adminCommunity.nav.badges",
    exact: false,
  },
  {
    to: "/admin/community/notifications" as const,
    key: "notifications",
    icon: Bell,
    labelKey: "adminCommunity.nav.notifications",
    exact: false,
  },
  {
    to: "/admin/community/engagement" as const,
    key: "engagement",
    icon: BarChart3,
    labelKey: "adminCommunity.nav.engagement",
    exact: false,
  },
];

export function CommunitySubNav() {
  ensureAdminCommunityI18n();
  const { t } = useTranslation();
  const { isAdmin } = useAuth();
  const clubCounts = useClubPendingCounts(isAdmin);
  const clubPending =
    (clubCounts.data?.moderationPending ?? 0) + (clubCounts.data?.joinRequests ?? 0);

  return (
    <AdminSectionNav
      label={t("adminCommunity.nav.sectionsNavLabel")}
      tabs={tabs.map((tab) => ({
        to: tab.to,
        exact: tab.exact,
        icon: tab.icon,
        label: t(tab.labelKey),
        badge:
          tab.key === "clubs"
            ? { count: clubPending, label: t("adminCommunity.nav.clubsPendingLabel") }
            : undefined,
      }))}
    />
  );
}
