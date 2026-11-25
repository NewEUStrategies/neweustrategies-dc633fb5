// Panel przejrzystości instytucjonalnej (K11): /admin/transparency - dane
// stron /finansowanie, /rada-programowa i /raport-roczny w trzech zakładkach.
// Polityka korekt i zasady wydawnicze to dokumenty wersjonowane, więc żyją
// w /admin/versions (link w nagłówku).
//
// BEZ WŁASNEGO `<AdminShell>`: trasa jest dzieckiem layoutu `/admin`, który
// sam owija `<Outlet/>` w powłokę panelu (uzasadnienie: admin.glossary.tsx).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Building2 } from "lucide-react";
import { adminPageHead } from "@/lib/adminPageHead";
import { ensureI18n as ensureAdminTransparencyI18n } from "@/lib/i18n-admin-transparency";
import { siteYear } from "@/lib/i18n/format";
import { TRANSPARENCY_PAGE_PATHS } from "@/lib/transparency/meta";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FundingSourcesPanel } from "@/components/admin/transparency/FundingSourcesPanel";
import { PeoplePanel } from "@/components/admin/transparency/PeoplePanel";
import { AnnualReportsPanel } from "@/components/admin/transparency/AnnualReportsPanel";

export const Route = createFileRoute("/admin/transparency")({
  head: () =>
    adminPageHead(
      "Przejrzystość instytucjonalna - Treść",
      "Źródła finansowania, skład organów i rady programowej oraz raporty roczne publikowane na stronach przejrzystości. Panel administracyjny New European Strategies.",
    ),
  component: TransparencyAdmin,
});

function TransparencyAdmin() {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - ten sam
  // kontrakt co pozostałe nakładki `i18n-admin-*`.
  ensureAdminTransparencyI18n();
  const { t } = useTranslation();
  const year = siteYear();

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 lg:p-6">
      <header className="space-y-1">
        <h1 className="inline-flex items-center gap-2 font-display text-xl">
          <Building2 className="h-5 w-5 text-brand" aria-hidden="true" />
          {t("adminTransparency.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("adminTransparency.hint")}</p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <Link
            to={TRANSPARENCY_PAGE_PATHS.hub}
            className="text-brand-ink underline underline-offset-2"
          >
            {t("adminTransparency.publicPage")}: {TRANSPARENCY_PAGE_PATHS.hub}
          </Link>
          <Link to="/admin/versions" className="text-brand-ink underline underline-offset-2">
            {t("admin.nav.versions")}
          </Link>
        </p>
      </header>

      <Tabs defaultValue="funding" className="space-y-4">
        <TabsList>
          <TabsTrigger value="funding">{t("adminTransparency.tabs.funding")}</TabsTrigger>
          <TabsTrigger value="people">{t("adminTransparency.tabs.people")}</TabsTrigger>
          <TabsTrigger value="reports">{t("adminTransparency.tabs.reports")}</TabsTrigger>
        </TabsList>
        <TabsContent value="funding">
          <FundingSourcesPanel defaultYear={year} />
        </TabsContent>
        <TabsContent value="people">
          <PeoplePanel />
        </TabsContent>
        <TabsContent value="reports">
          <AnnualReportsPanel defaultYear={year - 1} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
