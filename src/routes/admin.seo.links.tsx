// /admin/seo/links - linki wewnętrzne: zepsute, przez przekierowanie, treści
// bez linków i treści filarowe.
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LinkMapReport } from "@/components/admin/seo/link-map/LinkMapReport";
import { useRequiredTenant } from "@/hooks/useAuth";
import { adminPageHead } from "@/lib/adminPageHead";
import { ensureI18n } from "@/lib/i18n-admin-link-map";

export const Route = createFileRoute("/admin/seo/links")({
  component: LinkMapPanel,
  head: () =>
    adminPageHead("Linki wewnętrzne", "Zepsute linki, treści bez linków i treści filarowe."),
});

function LinkMapPanel() {
  ensureI18n();
  const { t } = useTranslation();
  const tenantId = useRequiredTenant();
  return (
    <div className="space-y-5">
      <div>
        <h2 className="m-0 text-base font-semibold">{t("adminLinkMap.title")}</h2>
        <p className="m-0 mt-1 text-sm text-muted-foreground">{t("adminLinkMap.subtitle")}</p>
      </div>
      <LinkMapReport tenantId={tenantId} />
    </div>
  );
}
