// Zakładki obszaru „Wygląd": cztery ekrany z różnych tras (wygląd, opcje motywu,
// design, układy wpisów) czytają się jak jedna sekcja, bez łączenia plików tras.
import { useTranslation } from "react-i18next";
import { AdminSectionNav } from "@/components/admin/shell/AdminSectionNav";
import { PanelsTopLeft, Palette, LayoutGrid, Brush } from "@/lib/lucide-shim";

const tabs = [
  {
    to: "/admin/appearance/header",
    match: "/admin/appearance",
    icon: PanelsTopLeft,
    i18nKey: "admin.nav.appearance",
  },
  {
    to: "/admin/theme-options",
    match: "/admin/theme-options",
    icon: Palette,
    i18nKey: "admin.nav.themeOptions",
  },
  {
    to: "/admin/settings/design",
    match: "/admin/settings/design",
    icon: Brush,
    i18nKey: "admin.settingsNav.design",
  },
  {
    to: "/admin/post-layouts",
    match: "/admin/post-layouts",
    icon: LayoutGrid,
    i18nKey: "admin.nav.postLayouts",
  },
] as const;

export function DesignSubNav() {
  const { t } = useTranslation();
  return (
    <AdminSectionNav
      label={t("admin.navGroups.design")}
      tabs={tabs.map((tab) => ({
        to: tab.to,
        match: tab.match,
        icon: tab.icon,
        label: t(tab.i18nKey),
      }))}
    />
  );
}
