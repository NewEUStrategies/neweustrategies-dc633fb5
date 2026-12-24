// Panel przejrzystości instytucjonalnej (K11): /admin/transparency.
//
// DECYZJA WŁAŚCICIELA 2026-11-26: finansowanie, raporty roczne, polityka
// korekt i zasady wydawnicze są PRYWATNE - widzi je wyłącznie administrator,
// dopóki nie przełączy sekcji na publiczną (karta „Widoczność sekcji").
// Zakładki finansowania i raportów renderują się więc tylko administratorowi
// (baza i tak nie wydaje tych danych nikomu innemu - RLS), a skład organów
// (/rada-programowa, strona publiczna) prowadzi cała redakcja. Polityka
// korekt i zasady wydawnicze to dokumenty wersjonowane w /admin/versions.
//
// BEZ WŁASNEGO `<AdminShell>`: trasa jest dzieckiem layoutu `/admin`, który
// sam owija `<Outlet/>` w powłokę panelu (uzasadnienie: admin.glossary.tsx).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { adminPageHead } from "@/lib/adminPageHead";
import { ensureI18n as ensureAdminTransparencyI18n } from "@/lib/i18n-admin-transparency";
import { siteYear } from "@/lib/i18n/format";
import { TRANSPARENCY_PAGE_PATHS } from "@/lib/transparency/meta";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FundingSourcesPanel } from "@/components/admin/transparency/FundingSourcesPanel";
import { PeoplePanel } from "@/components/admin/transparency/PeoplePanel";
import { AnnualReportsPanel } from "@/components/admin/transparency/AnnualReportsPanel";
import { VisibilityCard } from "@/components/admin/transparency/VisibilityCard";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/admin/transparency")({
  head: () =>
    adminPageHead(
      "Przejrzystość instytucjonalna",
      "Widoczność sekcji, źródła finansowania, skład organów i raporty roczne.",
    ),
  component: TransparencyAdmin,
});

function TransparencyAdmin() {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - ten sam
  // kontrakt co pozostałe nakładki `i18n-admin-*`.
  ensureAdminTransparencyI18n();
  const { t } = useTranslation();
  const { isAdmin } = useAuth();
  const year = siteYear();

  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-2">
        <AdminPageHeader
          className="mb-0"
          title={t("adminTransparency.title")}
          description={t("adminTransparency.hint")}
        />
        <p className="m-0 flex flex-wrap gap-x-4 gap-y-1">
          <Link
            to={TRANSPARENCY_PAGE_PATHS.hub}
            className="text-brand-ink underline underline-offset-2"
          >
            {t("adminTransparency.publicPage")}
          </Link>
          <Link to="/admin/versions" className="text-brand-ink underline underline-offset-2">
            {t("admin.nav.versions")}
          </Link>
        </p>
      </div>

      <VisibilityCard />

      <Tabs defaultValue={isAdmin ? "funding" : "people"} className="space-y-4">
        <TabsList className="w-auto">
          {isAdmin && (
            <TabsTrigger value="funding">{t("adminTransparency.tabs.funding")}</TabsTrigger>
          )}
          <TabsTrigger value="people">{t("adminTransparency.tabs.people")}</TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="reports">{t("adminTransparency.tabs.reports")}</TabsTrigger>
          )}
        </TabsList>
        {isAdmin && (
          <TabsContent value="funding">
            <FundingSourcesPanel defaultYear={year} />
          </TabsContent>
        )}
        <TabsContent value="people">
          <PeoplePanel />
        </TabsContent>
        {isAdmin && (
          <TabsContent value="reports">
            <AnnualReportsPanel defaultYear={year - 1} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
