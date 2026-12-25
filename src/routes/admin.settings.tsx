// Układ /admin/settings: jeden nagłówek, lista sekcji i treść wybranej sekcji.
//
// Czternaście sekcji nie mieści się w jednym rzędzie zakładek, więc od `md` stoją
// w kolumnie obok treści. Na telefonie kolumna spychała formularz o cały ekran
// w dół - tam ta sama lista jest przewijanym paskiem zakładek.
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import {
  AdminSectionNav,
  isSectionTabActive,
  type AdminSectionTab,
} from "@/components/admin/shell/AdminSectionNav";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/settings")({
  component: SettingsLayout,
});

function SettingsLayout() {
  const { t } = useTranslation();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const tabs: AdminSectionTab[] = [
    { to: "/admin/settings/general", label: t("admin.settingsNav.general") },
    { to: "/admin/settings/design", label: t("admin.settingsNav.design") },
    { to: "/admin/settings/reading", label: t("admin.settingsNav.reading") },
    { to: "/admin/settings/discussion", label: t("admin.settingsNav.discussion") },
    // Dawne "Media" (WP-owe rozmiary thumbnail/medium/large) i "Bezpośrednie
    // odnośniki" zapisywały wartości, których nic nie czytało - usunięte po
    // audycie. Realne rozmiary wariantów obrazów żyją w /admin/crop-sizes
    // (custom_crop_sizes + srcSet), stąd link w tym miejscu nawigacji.
    { to: "/admin/crop-sizes", label: t("admin.settingsNav.cropSizes") },
    { to: "/admin/settings/seo", label: t("admin.settingsNav.seo") },
    {
      to: "/admin/settings/site-identity",
      label: t("admin.settingsNav.siteIdentity"),
    },
    {
      to: "/admin/settings/social-preview",
      label: t("admin.settingsNav.socialPreview"),
    },
    { to: "/admin/settings/privacy", label: t("admin.settingsNav.privacy") },
    {
      to: "/admin/settings/google-source",
      label: t("admin.settingsNav.googleSource"),
    },
    {
      to: "/admin/settings/cookie-banner",
      label: t("admin.settingsNav.cookieBanner"),
    },
    {
      to: "/admin/settings/mobile-bottom-bar",
      label: t("admin.settingsNav.mobileBottomBar"),
    },
    {
      to: "/admin/settings/analytics",
      label: t("admin.settingsNav.analytics"),
    },
    {
      to: "/admin/settings/marketing",
      label: t("admin.settingsNav.marketing"),
    },
  ];
  return (
    <>
      <AdminSectionNav label={t("admin.settingsNav.title")} tabs={tabs} className="md:hidden" />
      <AdminPageHeader
        title={t("admin.settingsNav.title")}
        description={t("admin.settingsNav.subtitle")}
      />
      <div className="grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label={t("admin.settingsNav.title")} className="max-md:hidden">
          <ul className="m-0 list-none border-l border-border p-0">
            {tabs.map((tab) => {
              const active = isSectionTabActive(tab, path);
              return (
                <li key={tab.to}>
                  <Link
                    to={tab.to}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "-ml-px flex min-h-8 items-center border-l-2 px-3 py-1.5 text-[13px] leading-snug transition-colors pointer-coarse:min-h-11",
                      active
                        ? "border-brand font-medium text-foreground"
                        : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                    )}
                  >
                    {tab.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <section className="min-w-0 rounded-lg border border-border bg-card p-4 lg:p-5">
          <Outlet />
        </section>
      </div>
    </>
  );
}
