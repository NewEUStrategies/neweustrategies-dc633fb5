// /admin/seo/results - każda opublikowana treść z oceną i ruchem z Google:
// czym zająć się najpierw i czy ocena w ogóle przewiduje wyniki.
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ContentResultsReport } from "@/components/admin/seo/content-results/ContentResultsReport";
import { DigestToggle } from "@/components/admin/seo/content-results/DigestToggle";
import { useRequiredTenant } from "@/hooks/useAuth";
import { adminPageHead } from "@/lib/adminPageHead";
import { ensureI18n } from "@/lib/i18n-admin-content-results";

export const Route = createFileRoute("/admin/seo/results")({
  component: ContentResultsPanel,
  head: () =>
    adminPageHead("Ocena i ruch", "Ocena treści zestawiona z ruchem z Google i kolejką pracy."),
});

function ContentResultsPanel() {
  ensureI18n();
  const { t } = useTranslation();
  const tenantId = useRequiredTenant();
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="m-0 text-base font-semibold">{t("adminContentResults.title")}</h2>
          <p className="m-0 mt-1 text-sm text-muted-foreground">
            {t("adminContentResults.subtitle")}
          </p>
        </div>
        <DigestToggle />
      </div>
      <ContentResultsReport tenantId={tenantId} />
    </div>
  );
}
