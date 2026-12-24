// Layout strony Kupony B2B - zakładki + Outlet dla podstron.
// Zakładki: lista, kampanie, realizacje, analityka.
//
// `?code=` (SPEC §2.6) - deep link z huba „Przychód i lejek" do listy kuponów
// zawężonej do jednego kodu. Walidator stoi TUTAJ i nie importuje niczego:
// `validateSearch` zostaje w niedzielonej części pliku trasy, czyli w chunku
// wejściowym każdej strony (budżet `public`/entry zamrożony).
//
// SYGNAŁ HUBA (I9, SPEC §2.7): pasek Diagnostyki obszaru kuponów w nagłówku
// układu - widać go na liście, kampaniach, realizacjach i analityce, bo
// diagnozy kuponów dotyczą całego modułu. Lekkie opakowanie (`RevenueSignalChip`)
// zostaje w chunku komponentu, treść jest leniwa i tylko dla roli huba.
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LayoutList, Send, ListChecks, BarChart3 } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminSectionNav, type AdminSectionTab } from "@/components/admin/shell/AdminSectionNav";
import { RevenueSignalChip } from "@/components/admin/revenue/molecules/RevenueSignalChip";
import { adminPageHead } from "@/lib/adminPageHead";
import { ensureI18n as ensureAdminCouponsI18n } from "@/lib/i18n-admin-coupons";

/** Kod kuponu z adresu: litery, cyfry, `-`, `_`; reszta = brak filtra (nie przycinamy). */
const COUPON_CODE_RE = /^[A-Za-z0-9_-]{1,64}$/;

export const Route = createFileRoute("/admin/coupons")({
  // Router SCALA surowe zapytanie z wynikiem walidatora (`{...surowe, ...wynik}`),
  // więc odrzucenie musi być jawnym `undefined` - pominięty klucz zostałby
  // w wyszukiwaniu jako niezweryfikowany napis.
  validateSearch: (raw: Record<string, unknown>): { code?: string } => {
    const code = typeof raw.code === "string" ? raw.code.trim() : "";
    return { code: COUPON_CODE_RE.test(code) ? code : undefined };
  },
  head: () =>
    adminPageHead(
      "Kupony B2B",
      "Kody rabatowe B2B, kampanie masowe z kodem dla każdego odbiorcy, realizacje i analityka kuponów.",
    ),
  component: AdminCouponsLayout,
});

function AdminCouponsLayout() {
  ensureAdminCouponsI18n();
  const { t } = useTranslation();

  const tabs: AdminSectionTab[] = [
    {
      to: "/admin/coupons",
      exact: true,
      label: t("adminCoupons.layout.tabs.list"),
      icon: LayoutList,
    },
    { to: "/admin/coupons/campaigns", label: t("adminCoupons.layout.tabs.campaigns"), icon: Send },
    {
      to: "/admin/coupons/redemptions",
      label: t("adminCoupons.layout.tabs.redemptions"),
      icon: ListChecks,
    },
    {
      to: "/admin/coupons/analytics",
      label: t("adminCoupons.layout.tabs.analytics"),
      icon: BarChart3,
    },
  ];

  return (
    <>
      <AdminSectionNav label={t("adminCoupons.layout.tabsLabel")} tabs={tabs} />
      <AdminPageHeader
        title={t("adminCoupons.layout.title")}
        description={t("adminCoupons.layout.subtitle")}
      />
      <RevenueSignalChip surface="coupons" variant="bar" />
      <div className="pt-4">
        <Outlet />
      </div>
    </>
  );
}
