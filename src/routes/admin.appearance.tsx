// Appearance layout: spójny pasek nawigacji + Outlet dla pod-zakładek.
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { DesignSubNav } from "@/components/admin/DesignSubNav";
import { AdminSectionNav } from "@/components/admin/shell/AdminSectionNav";
import { ensureI18n as ensureArchiveLayoutI18n } from "@/lib/i18n-admin-archive-layout";
import { ensureI18n as ensureFontSizesI18n } from "@/lib/i18n-admin-font-sizes";
export const Route = createFileRoute("/admin/appearance")({
  component: AppearanceLayout,
  beforeLoad: ({ location }) => {
    if (location.pathname === "/admin/appearance") {
      throw redirect({ to: "/admin/appearance/header" });
    }
  },
});

function AppearanceLayout() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  ensureArchiveLayoutI18n();
  ensureFontSizesI18n();
  const { t } = useTranslation();
  const tabs = [
    { to: "/admin/appearance/header", label: t("admin.appearance.header") },
    { to: "/admin/appearance/footer", label: t("admin.appearance.footer") },
    { to: "/admin/appearance/menu", label: t("admin.appearance.menu") },
    { to: "/admin/appearance/post-sidebar", label: t("admin.appearance.postSidebar") },
    { to: "/admin/appearance/category-archive", label: t("archiveLayout.categoryTab") },
    { to: "/admin/appearance/tag-archive", label: t("archiveLayout.tagTab") },
    { to: "/admin/appearance/global-colors", label: t("admin.appearance.globalColors") },
    { to: "/admin/appearance/font-sizes", label: t("fontScale.title") },
  ];
  return (
    <>
      <DesignSubNav />
      <AdminSectionNav level={2} label={t("admin.nav.appearance")} tabs={tabs} />
      <Outlet />
    </>
  );
}
