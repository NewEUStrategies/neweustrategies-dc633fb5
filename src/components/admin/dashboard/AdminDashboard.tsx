// KOKPIT ADMINA - złożenie wszystkich sekcji na jednym oknie czasu.
//
// CO SIĘ ZMIENIŁO I DLACZEGO. Strona startowa panelu pokazywała cztery liczniki
// treści (wpisy, kategorie, tagi, media) i pasek Web Vitals. To jest pulpit
// REDAKTORA, nie osoby prowadzącej organizację: nie ma z niego jak odczytać,
// czy ruch rośnie, skąd przychodzi, czy sprzedaż idzie i ilu jest ludzi na
// platformie. Liczniki treści nie znikły - zeszły do sekcji "Treść", gdzie stoją
// obok pytania, na które naprawdę odpowiadają (co wyszło i czy to czytano).
//
// JEDNO OKNO CZASU NA CAŁY EKRAN - patrz `DashboardPeriodTabs`. Puls na żywo
// jest jedynym wyjątkiem i stoi ponad zakładkami, bo "ilu ludzi jest teraz na
// stronie" nie przestaje być aktualne, gdy patrzy się na rok.
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ensureI18n } from "@/lib/i18n-admin-dashboard";
import { REALTIME_ACTIVE_MINUTES, type DashboardPeriodId } from "@/lib/admin/dashboard/period";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { useAuth } from "@/hooks/useAuth";
import { isAdminScreenListed } from "@/lib/admin/adminNavAccess";
import { useClubPendingCounts } from "@/lib/clubs/useClubAdminModeration";
import { DashboardAttention } from "./DashboardAttention";
import { DashboardPeriodTabs } from "./DashboardPeriodTabs";
import { DashboardViewControls, useDashboardView } from "./DashboardViewControls";
import { DashboardSection } from "./DashboardSection";
import { SECTION_RESERVE_PX } from "./sectionReserve";
import { RealtimeStrip } from "./RealtimeStrip";
import { TrafficPanel } from "./TrafficPanel";
import { GeoPanel } from "./GeoPanel";
import { CrmPanel } from "./CrmPanel";
import { MarketingPanel } from "./MarketingPanel";
import { AudiencePanel } from "./AudiencePanel";
import { ContentPanel } from "./ContentPanel";
import {
  useAudienceQuery,
  useContentQuery,
  useCrmQuery,
  useDashboardRange,
  useMarketingQuery,
  useRealtimeQuery,
  useTrafficQuery,
} from "./useDashboardData";

export function AdminDashboard() {
  ensureI18n();
  const { t } = useTranslation();
  const [period, setPeriod] = useState<DashboardPeriodId>("month");
  const range = useDashboardRange(period);

  const session = useAuth();
  // Odnośnik sekcji tylko do ekranu, który ta rola może otworzyć (`adminNavAccess`).
  const linkFor = (path: string) => (isAdminScreenListed(path, session) ? path : undefined);

  const view = useDashboardView();
  const liveOnly = period === "realtime";
  const showTraffic = view.sections.includes("traffic");
  const showGeo = view.sections.includes("geo");
  const showCrm = !liveOnly && view.sections.includes("crm");
  const showMarketing = !liveOnly && view.sections.includes("marketing");
  const showAudience = !liveOnly && view.sections.includes("audience");
  const showContent = !liveOnly && view.sections.includes("content");

  const realtime = useRealtimeQuery();
  const traffic = useTrafficQuery(range, showTraffic || showGeo);
  const crm = useCrmQuery(range, showCrm || showGeo);
  const marketing = useMarketingQuery(range, showMarketing);
  const audience = useAudienceQuery(range, showAudience);
  const content = useContentQuery(range, showContent);
  const clubQueue = useClubPendingCounts(session.isAdmin);

  return (
    <div data-admin-dashboard className="space-y-6">
      <div className="space-y-3">
        <AdminPageHeader
          title={t("adminDashboard.title")}
          description={t("adminDashboard.subtitle")}
          actions={<DashboardViewControls {...view} />}
          className="mb-0"
        />
        <DashboardPeriodTabs value={period} onChange={setPeriod} />
      </div>

      {!liveOnly && (showCrm || showAudience) ? (
        <DashboardAttention
          isPending={crm.isLoading || audience.isLoading}
          overdueTasks={crm.data?.available ? crm.data.report.totals.tasksOverdue : undefined}
          pendingComments={
            audience.data?.available ? audience.data.report.totals.pendingComments : undefined
          }
          clubQueue={(clubQueue.data?.moderationPending ?? 0) + (clubQueue.data?.joinRequests ?? 0)}
        />
      ) : null}

      {!liveOnly && view.sections.length === 0 && (
        <p
          role="status"
          className="rounded-md border border-dashed border-border px-3 py-4 text-sm text-muted-foreground"
        >
          {t("adminDashboard.view.empty")}
        </p>
      )}

      <DashboardSection
        title={t("adminDashboard.realtime.title")}
        subtitle={t("adminDashboard.realtime.subtitle", { minutes: REALTIME_ACTIVE_MINUTES })}
        isPending={realtime.isPending}
        isError={realtime.isError}
        onRetry={() => void realtime.refetch()}
        unavailable={realtime.data?.available === false}
        pendingMinHeight={SECTION_RESERVE_PX.realtime}
      >
        {realtime.data ? <RealtimeStrip report={realtime.data.report} expanded={liveOnly} /> : null}
      </DashboardSection>

      {showTraffic && (
        <DashboardSection
          title={t("adminDashboard.traffic.title")}
          subtitle={t("adminDashboard.traffic.subtitle")}
          to={linkFor("/admin/analytics/bi")}
          linkLabel={t("adminDashboard.nav.openAnalytics")}
          isPending={traffic.isPending}
          isError={traffic.isError}
          onRetry={() => void traffic.refetch()}
          unavailable={traffic.data?.available === false}
          pendingMinHeight={SECTION_RESERVE_PX.traffic}
        >
          {traffic.data ? <TrafficPanel report={traffic.data.report} range={range} /> : null}
        </DashboardSection>
      )}

      {showGeo && <GeoPanel traffic={traffic} leads={crm} />}

      {showCrm && (
        <DashboardSection
          title={t("adminDashboard.crm.title")}
          subtitle={t("adminDashboard.crm.subtitle")}
          to={linkFor("/admin/crm")}
          linkLabel={t("adminDashboard.nav.openCrm")}
          isPending={crm.isPending}
          isError={crm.isError}
          onRetry={() => void crm.refetch()}
          unavailable={crm.data?.available === false}
          pendingMinHeight={SECTION_RESERVE_PX.crm}
        >
          {crm.data ? <CrmPanel report={crm.data.report} range={range} /> : null}
        </DashboardSection>
      )}

      {showMarketing && (
        <DashboardSection
          title={t("adminDashboard.marketing.title")}
          subtitle={t("adminDashboard.marketing.subtitle")}
          to={linkFor("/admin/newsletter")}
          linkLabel={t("adminDashboard.nav.openNewsletter")}
          isPending={marketing.isPending}
          isError={marketing.isError}
          onRetry={() => void marketing.refetch()}
          unavailable={marketing.data?.available === false}
          pendingMinHeight={SECTION_RESERVE_PX.marketing}
        >
          {marketing.data ? <MarketingPanel report={marketing.data.report} range={range} /> : null}
        </DashboardSection>
      )}

      {showAudience && (
        <DashboardSection
          title={t("adminDashboard.audience.title")}
          subtitle={t("adminDashboard.audience.subtitle")}
          to={linkFor("/admin/users")}
          linkLabel={t("adminDashboard.nav.openUsers")}
          isPending={audience.isPending}
          isError={audience.isError}
          onRetry={() => void audience.refetch()}
          unavailable={audience.data?.available === false}
          pendingMinHeight={SECTION_RESERVE_PX.audience}
        >
          {audience.data ? <AudiencePanel report={audience.data.report} range={range} /> : null}
        </DashboardSection>
      )}

      {showContent && (
        <DashboardSection
          title={t("adminDashboard.content.title")}
          subtitle={t("adminDashboard.content.subtitle")}
          to={linkFor("/admin/posts")}
          linkLabel={t("adminDashboard.nav.openPosts")}
          isPending={content.isPending}
          isError={content.isError}
          onRetry={() => void content.refetch()}
          unavailable={content.data?.available === false}
          pendingMinHeight={SECTION_RESERVE_PX.content}
        >
          {content.data ? <ContentPanel report={content.data.report} /> : null}
        </DashboardSection>
      )}
    </div>
  );
}
