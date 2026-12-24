import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { SidebarBuilderPane } from "@/components/admin/sidebarBuilder/SidebarBuilderPane";

export const Route = createFileRoute("/admin/appearance/post-sidebar")({
  component: PostSidebarPage,
});

function PostSidebarPage() {
  const { t } = useTranslation();
  return (
    <>
      <AdminPageHeader title={t("admin.appearance.postSidebar")} />
      <SidebarBuilderPane />
    </>
  );
}
