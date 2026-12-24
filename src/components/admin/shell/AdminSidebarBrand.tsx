import { useTheme } from "@/components/ThemeProvider";
import { useSiteSetting } from "@/lib/useSiteSetting";
import type { SidebarStyle } from "@/lib/builder/sidebarStyles";

/** Wycinek `theme_options`, z którego pasek bierze logo i wariant stylu. */
export type SidebarLogoCfg = {
  logo: {
    sidebar_icon: string;
    sidebar_icon_dark: string;
    sidebar_expanded: string;
    sidebar_expanded_dark: string;
    main: string;
    main_dark: string;
  };
  sidebars?: { style?: SidebarStyle };
};

export const SIDEBAR_LOGO_DEFAULTS: SidebarLogoCfg = {
  logo: {
    sidebar_icon: "",
    sidebar_icon_dark: "",
    sidebar_expanded: "",
    sidebar_expanded_dark: "",
    main: "",
    main_dark: "",
  },
  sidebars: { style: "style-1" },
};

/**
 * Logo najemcy albo nazwa serwisu. Wysokość wiersza marki przypina RODZIC
 * (`h-8`/`h-9` na `Link`), więc tutaj jest wyłącznie wybór zawartości.
 */
export function AdminSidebarBrand({ compact }: { compact: boolean }) {
  const cfg = useSiteSetting<SidebarLogoCfg>("theme_options", SIDEBAR_LOGO_DEFAULTS);
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const logo = cfg.logo ?? SIDEBAR_LOGO_DEFAULTS.logo;
  const iconSrc =
    (isDark ? logo.sidebar_icon_dark : logo.sidebar_icon) ||
    logo.sidebar_icon ||
    logo.sidebar_icon_dark;
  const expandedSrc =
    (isDark ? logo.sidebar_expanded_dark : logo.sidebar_expanded) ||
    logo.sidebar_expanded ||
    logo.sidebar_expanded_dark ||
    (isDark ? logo.main_dark : logo.main) ||
    logo.main;

  if (compact) {
    return iconSrc ? (
      <img src={iconSrc} alt="Logo" className="size-8 object-contain" />
    ) : (
      <span className="font-semibold">
        <span aria-hidden="true">NES</span>
        <span className="sr-only">New European Strategies</span>
      </span>
    );
  }
  return expandedSrc ? (
    <img src={expandedSrc} alt="Logo" className="max-h-9 max-w-full object-contain" />
  ) : (
    <span className="min-w-0 truncate text-left text-[13px] leading-tight">
      New European Strategies <span className="text-brand">Admin</span>
    </span>
  );
}
