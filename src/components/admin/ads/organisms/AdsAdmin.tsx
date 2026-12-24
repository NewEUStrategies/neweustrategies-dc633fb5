// Organizm: cala strona panelu reklam (naglowek + zakladki). Trasa
// `src/routes/admin.ads.tsx` jest juz tylko cienkim opakowaniem.
import { useTranslation } from "react-i18next";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ensureI18n as ensureAdsAdminI18n } from "@/lib/i18n-ads-admin";
import { PlacementsPanel } from "./PlacementsPanel";
import { SlotsPanel } from "./SlotsPanel";
import { StatsPanel } from "./StatsPanel";

export function AdsAdmin() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  ensureAdsAdminI18n();
  const { t } = useTranslation();
  return (
    <>
      <AdminPageHeader title={t("adsAdmin.title")} description={t("adsAdmin.subtitle")} />
      <Tabs defaultValue="slots">
        <TabsList>
          <TabsTrigger value="slots">{t("adsAdmin.tabs.slots")}</TabsTrigger>
          <TabsTrigger value="placements">{t("adsAdmin.tabs.placements")}</TabsTrigger>
          <TabsTrigger value="stats">{t("adsAdmin.tabs.stats")}</TabsTrigger>
        </TabsList>
        <TabsContent value="slots" className="mt-4">
          <SlotsPanel />
        </TabsContent>
        <TabsContent value="placements" className="mt-4">
          <PlacementsPanel />
        </TabsContent>
        <TabsContent value="stats" className="mt-4">
          <StatsPanel />
        </TabsContent>
      </Tabs>
    </>
  );
}
