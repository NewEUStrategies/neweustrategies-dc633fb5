// Organizm: kafelki statystyk panelu prezentow.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-gifting-admin";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Ban,
  BookOpen,
  BookOpenCheck,
  CalendarPlus,
  CircleSlash,
  Gift,
  Link2,
  TimerOff,
  Users,
  UserRoundCheck,
} from "lucide-react";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminMetricTile } from "@/components/admin/molecules/AdminMetricTile";
import { uiLocale } from "@/lib/i18n/format";
import { getGiftAdminStats } from "@/lib/gifting-admin.functions";

const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5";

export function StatsPanel() {
  const { t, i18n } = useTranslation();
  const getStats = useServerFn(getGiftAdminStats);
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["gift-admin", "stats"],
    queryFn: () => getStats(),
    staleTime: 30_000,
  });

  if (isError) {
    return (
      <AdminLoadError
        className="rounded-lg border border-border bg-card p-4 text-sm"
        message={t("giftingAdmin.stats.loadError")}
        retrying={isFetching}
        onRetry={() => void refetch()}
      />
    );
  }

  if (isLoading || !data) {
    return (
      <div className={GRID} aria-busy="true">
        {Array.from({ length: 10 }, (_, i) => (
          <div
            key={i}
            className="h-18 animate-pulse rounded-lg border border-border bg-muted/30 motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  }

  const cells = [
    { icon: Link2, label: t("giftingAdmin.stats.active"), value: data.active_links },
    {
      icon: CalendarPlus,
      label: t("giftingAdmin.stats.createdThisMonth"),
      value: data.created_this_month,
    },
    {
      icon: BookOpen,
      label: t("giftingAdmin.stats.redeemedThisMonth"),
      value: data.redeemed_this_month,
    },
    { icon: Gift, label: t("giftingAdmin.stats.totalCreated"), value: data.total_created },
    {
      icon: BookOpenCheck,
      label: t("giftingAdmin.stats.totalRedeemed"),
      value: data.total_redeemed,
    },
    { icon: Users, label: t("giftingAdmin.stats.gifters"), value: data.unique_gifters },
    {
      icon: UserRoundCheck,
      label: t("giftingAdmin.stats.recipients"),
      value: data.unique_recipients,
    },
    { icon: CircleSlash, label: t("giftingAdmin.stats.exhausted"), value: data.exhausted_links },
    { icon: Ban, label: t("giftingAdmin.stats.revoked"), value: data.revoked_links },
    { icon: TimerOff, label: t("giftingAdmin.stats.expired"), value: data.expired_links },
  ];
  const locale = uiLocale(i18n.language === "en" ? "en" : "pl");

  return (
    <div className={GRID}>
      {cells.map((cell) => (
        <AdminMetricTile
          key={cell.label}
          icon={cell.icon}
          label={cell.label}
          value={cell.value.toLocaleString(locale)}
        />
      ))}
    </div>
  );
}
