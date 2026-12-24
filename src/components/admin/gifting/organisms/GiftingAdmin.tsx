// Organizm: cala strona panelu prezentow (naglowek, statystyki, zakladki).
// Trasa `src/routes/admin.gifting.tsx` jest juz cienkim opakowaniem.
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ensureI18n as ensureGiftingAdminI18n } from "@/lib/i18n-gifting-admin";
import { uiLocale } from "@/lib/i18n/format";
import { AuditPanel } from "./AuditPanel";
import { LinksPanel } from "./LinksPanel";
import { SettingsPanel } from "./SettingsPanel";
import { StatsPanel } from "./StatsPanel";

export type Tab = "settings" | "links" | "audit";

export function GiftingAdmin() {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - patrz
  // komentarz przy ensureI18n w lib/i18n-gifting-admin.ts.
  ensureGiftingAdminI18n();
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useState<Tab>("settings");
  const lang = i18n.language === "en" ? "en" : "pl";
  const dateLocale = uiLocale(lang);

  return (
    <>
      <AdminPageHeader title={t("giftingAdmin.title")} description={t("giftingAdmin.subtitle")} />
      <div className="space-y-5">
        <StatsPanel />
        <Tabs value={tab} onValueChange={(next) => setTab(next as Tab)}>
          <TabsList aria-label={t("giftingAdmin.title")}>
            <TabsTrigger value="settings">{t("giftingAdmin.tabs.settings")}</TabsTrigger>
            <TabsTrigger value="links">{t("giftingAdmin.tabs.links")}</TabsTrigger>
            <TabsTrigger value="audit">{t("giftingAdmin.tabs.audit")}</TabsTrigger>
          </TabsList>
          <TabsContent value="settings" className="mt-4">
            <SettingsPanel />
          </TabsContent>
          <TabsContent value="links" className="mt-4">
            <LinksPanel dateLocale={dateLocale} />
          </TabsContent>
          <TabsContent value="audit" className="mt-4">
            <AuditPanel dateLocale={dateLocale} />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
