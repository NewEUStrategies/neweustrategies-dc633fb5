// UKŁAD kokpitu SEO (/admin/seo) - pasek zakładek i `<Outlet />`, nic więcej.
//
// DLACZEGO TO JEST UKŁAD, A NIE EKRAN. Do 2026-09 ta trasa renderowała tabelę
// treści i NIE wołała `<Outlet />`, mając przy tym dziecko
// (`/admin/seo/search-console`). W TanStack Router `Match` renderuje ALBO
// `component`, ALBO `<Outlet />` - nigdy oba - więc Search Console było
// NIEOSIĄGALNE z przeglądarki: każde wejście pokazywało tabelę treści. Defekt
// był zamrożony w `parentRoutesRenderOutlet.gate.test.ts` na liście
// `KNOWN_BROKEN` z adnotacją, że naprawa to podział na układ + `x.index.tsx`.
// Ta zmiana wykonuje dokładnie ten podział, a wpis z listy długu znika.
//
// PODZIAŁ ZAKŁADEK wynika z tego, KTO co poprawia, a nie z układu bazy:
//   kokpit          - co jest zepsute i gdzie to kliknąć,
//   strona główna   - nazwa serwisu, tytuł i opis (wynik na nazwę marki),
//   karty społ.     - og:image i podglądy per sieć,
//   treści          - tabela wszystkich wpisów i stron,
//   ocena i ruch    - ocena treści obok wyniku w Google i kolejka pracy,
//   linki           - zepsute linki wewnętrzne i treści, do których nic nie prowadzi,
//   Search Console  - dane z zewnątrz (zapytania, strony).
//
// Trasa jest CZYSTO NAWIGACYJNA i taka ma zostać: bramka autorytetu
// (`adminRouteAuthority.gate.test.ts`) wymaga, żeby `admin.seo.tsx` nie
// wykonywało żadnej mutacji.
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminSectionNav, type AdminSectionTab } from "@/components/admin/shell/AdminSectionNav";
import { ensureI18n } from "@/lib/i18n-admin-seo-hub";

export const Route = createFileRoute("/admin/seo")({
  component: SeoHubLayout,
  // Tytuł zakładki przeglądarki jest literałem, a nie `t()`: `head()` czytające
  // słownik wciąga cały jego graf do chunku wejściowego KAŻDEJ strony
  // (scripts/check-entry-purity.ts). Dzieci dopisują własne, bardziej
  // szczegółowe tytuły - w TanStacku wygrywa ostatnie dopasowanie.
  head: () => ({ meta: [{ title: "SEO" }] }),
});

function SeoHubLayout() {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - patrz
  // komentarz przy ensureI18n w lib/i18n-admin-seo-hub.ts.
  ensureI18n();
  const { t } = useTranslation();

  const tabs: AdminSectionTab[] = [
    { to: "/admin/seo", label: t("adminSeoHub.tabDashboard"), exact: true },
    { to: "/admin/seo/homepage", label: t("adminSeoHub.tabHomepage") },
    { to: "/admin/seo/social", label: t("adminSeoHub.tabSocial") },
    { to: "/admin/seo/content", label: t("adminSeoHub.tabContent") },
    { to: "/admin/seo/results", label: t("adminSeoHub.tabResults") },
    { to: "/admin/seo/links", label: t("adminSeoHub.tabLinks") },
    { to: "/admin/seo/search-console", label: t("adminSeoHub.tabSearchConsole") },
  ];

  return (
    <>
      <AdminSectionNav label={t("adminSeoHub.title")} tabs={tabs} />
      <AdminPageHeader title={t("adminSeoHub.title")} description={t("adminSeoHub.subtitle")} />
      <Outlet />
    </>
  );
}
