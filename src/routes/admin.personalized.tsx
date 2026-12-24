import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { SettingsLoadState } from "@/components/admin/settings/SettingsLoadState";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { editsOrWholeForm, useAdminSettingRow } from "@/lib/admin/useAdminSettingRow";
import { useDraft } from "@/lib/admin/useSettings";
import { deepMerge } from "@/lib/deepMerge";
import { ensureI18n } from "@/lib/i18n-admin-personalized";
import { toast } from "sonner";
import {
  DEFAULT_PERSONALIZED_SETTINGS,
  PERSONALIZED_SETTINGS_KEY,
  type PersonalizedSettings,
  type PersonalizedSectionConfig,
} from "@/hooks/usePersonalizedSettings";

export const Route = createFileRoute("/admin/personalized")({ component: PersonalizedAdmin });

/** To samo scalanie co na stronie publicznej: niepełny wiersz nie wywraca ekranu. */
const parseSettings = (raw: unknown): PersonalizedSettings =>
  deepMerge(DEFAULT_PERSONALIZED_SETTINGS, raw);

function PersonalizedAdmin() {
  ensureI18n();
  const { t, i18n } = useTranslation();
  const isPl = !(i18n.language ?? "pl").startsWith("en");
  const canSave = useCanSaveSettings("admin");
  const { query, save } = useAdminSettingRow(PERSONALIZED_SETTINGS_KEY, parseSettings, {
    onSaved: () => toast.success(t("admin.saved")),
    onError: (error) => toast.error(error.message),
  });
  const [s, setS] = useDraft(query.data);

  // Bez udanego odczytu nie ma formularza: zapis wartości domyślnych
  // wyłączyłby personalizację, której ekran nie zdołał wczytać.
  if (!s) {
    return (
      <>
        <AdminPageHeader
          title={t("admin.personalized.title")}
          description={t("admin.personalized.subtitle")}
        />
        <SettingsLoadState reads={[query]} />
      </>
    );
  }

  const updateSection = (
    k: "saved" | "followed" | "recommended",
    patch: Partial<PersonalizedSectionConfig>,
  ) => setS({ ...s, sections: { ...s.sections, [k]: { ...s.sections[k], ...patch } } });

  return (
    <>
      <AdminPageHeader
        title={t("admin.personalized.title")}
        description={t("admin.personalized.subtitle")}
        actions={
          <Button
            onClick={() => save.mutate((current, loaded) => editsOrWholeForm(current, loaded, s))}
            disabled={save.isPending || !canSave}
          >
            {save.isPending ? t("admin.saving") : t("admin.save")}
          </Button>
        }
      />

      <Tabs defaultValue="global">
        <TabsList>
          <TabsTrigger value="global">{t("admin.personalized.tabs.global")}</TabsTrigger>
          <TabsTrigger value="saved">{t("admin.personalized.tabs.saved")}</TabsTrigger>
          <TabsTrigger value="followed">{t("admin.personalized.tabs.followed")}</TabsTrigger>
          <TabsTrigger value="recommended">{t("admin.personalized.tabs.recommended")}</TabsTrigger>
        </TabsList>

        <TabsContent value="global" className="space-y-6 mt-6">
          <Row label={t("admin.personalized.enabled")} hint={t("admin.personalized.enabledHint")}>
            <Switch
              aria-label={t("admin.personalized.enabled")}
              checked={s.enabled}
              onCheckedChange={(v) => setS({ ...s, enabled: v })}
            />
          </Row>
          <Row
            label={t("admin.personalized.allowGuests")}
            hint={t("admin.personalized.allowGuestsHint")}
          >
            <Switch
              aria-label={t("admin.personalized.allowGuests")}
              checked={s.allowGuests}
              onCheckedChange={(v) => setS({ ...s, allowGuests: v })}
            />
          </Row>
          <Row label={t("admin.personalized.popup")} hint={t("admin.personalized.popupHint")}>
            <Switch
              aria-label={t("admin.personalized.popup")}
              checked={s.popupNotification}
              onCheckedChange={(v) => setS({ ...s, popupNotification: v })}
            />
          </Row>
          {/* Pole "userExpirationDays" usunięto: zapisy zalogowanych żyją w
              bazie (user_bookmarks / user_follows) i klient nie ma mechanizmu
              retencji, który mógłby to ustawienie egzekwować - była to martwa
              opcja sugerująca nieistniejące zachowanie. */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>{t("admin.personalized.guestExpiration")}</Label>
              <Input
                aria-label={t("admin.personalized.guestExpiration")}
                type="number"
                value={s.guestExpirationDays}
                onChange={(e) => setS({ ...s, guestExpirationDays: Number(e.target.value) })}
              />
              <p className="text-xs text-muted-foreground mt-1">
                {isPl
                  ? "Po tylu dniach artykuły zapisane przez gościa (localStorage) wygasają na urządzeniu i nie są scalane z kontem po zalogowaniu. 0 = bez wygasania."
                  : "Guest-saved articles (localStorage) expire on the device after this many days and are not merged into the account at sign-in. 0 = never expire."}
              </p>
            </div>
          </div>
          <div className="border-t border-border pt-6 space-y-4">
            <h3 className="font-medium">{t("admin.personalized.restricted")}</h3>
            <div>
              <Label>{t("admin.personalized.restrictedTitle")}</Label>
              <Input
                aria-label={t("admin.personalized.restrictedTitle")}
                value={s.restrictedTitle}
                onChange={(e) => setS({ ...s, restrictedTitle: e.target.value })}
              />
            </div>
            <div>
              <Label>{t("admin.personalized.restrictedDesc")}</Label>
              <Textarea
                aria-label={t("admin.personalized.restrictedDesc")}
                value={s.restrictedDescription}
                onChange={(e) => setS({ ...s, restrictedDescription: e.target.value })}
              />
            </div>
          </div>
          <div className="border-t border-border pt-6 space-y-4">
            <h3 className="font-medium">{t("admin.personalized.followHeaders")}</h3>
            <Row label={t("admin.personalized.followAuthor")}>
              <Switch
                aria-label={t("admin.personalized.followAuthor")}
                checked={s.followInAuthorHeader}
                onCheckedChange={(v) => setS({ ...s, followInAuthorHeader: v })}
              />
            </Row>
            {/* Nagłówek kategorii i tagu czyta przełącznik z układu archiwum;
                drugi, stojący tutaj, nie działał. */}
            <p className="text-xs text-muted-foreground">
              {t("adminPersonalized.archiveFollow")}{" "}
              <Link to="/admin/appearance/category-archive" className="underline">
                {t("adminPersonalized.archiveCategory")}
              </Link>
              {", "}
              <Link to="/admin/appearance/tag-archive" className="underline">
                {t("adminPersonalized.archiveTag")}
              </Link>
            </p>
          </div>
          <div className="border-t border-border pt-6">
            <Label>{t("admin.personalized.readingListUrl")}</Label>
            <Input
              aria-label={t("admin.personalized.readingListUrl")}
              value={s.readingListPath}
              onChange={(e) => setS({ ...s, readingListPath: e.target.value })}
              placeholder="/reading-list"
            />
            <p className="text-xs text-muted-foreground mt-1">
              {isPl
                ? 'Dokąd prowadzą linki "listy do przeczytania" (np. akcja w powiadomieniu po zapisaniu artykułu). Sama strona pozostaje pod /reading-list; nieprawidłowa ścieżka wraca do wartości domyślnej.'
                : 'Where "reading list" links point (e.g. the toast action after saving an article). The page itself stays at /reading-list; an invalid path falls back to the default.'}
            </p>
          </div>
        </TabsContent>

        {(["saved", "followed", "recommended"] as const).map((key) => (
          <TabsContent key={key} value={key} className="space-y-4 mt-6">
            <Row label={t("admin.personalized.sectionEnabled")}>
              <Switch
                aria-label={t("admin.personalized.sectionEnabled")}
                checked={s.sections[key].enabled}
                onCheckedChange={(v) => updateSection(key, { enabled: v })}
              />
            </Row>
            <div>
              <Label>{t("admin.personalized.sectionHeading")}</Label>
              <Input
                aria-label={t("admin.personalized.sectionHeading")}
                value={s.sections[key].heading}
                onChange={(e) => updateSection(key, { heading: e.target.value })}
              />
            </div>
            <div>
              <Label>{t("admin.personalized.sectionDescription")}</Label>
              <Textarea
                aria-label={t("admin.personalized.sectionDescription")}
                value={s.sections[key].description}
                onChange={(e) => updateSection(key, { description: e.target.value })}
              />
            </div>
            <div>
              <Label>{t("admin.personalized.sectionColumns")}</Label>
              <Input
                aria-label={t("admin.personalized.sectionColumns")}
                type="number"
                min={2}
                max={4}
                value={s.sections[key].columns}
                onChange={(e) => updateSection(key, { columns: Number(e.target.value) })}
              />
            </div>
            {key === "recommended" && (
              <div>
                <Label>{t("admin.personalized.recommendedCount")}</Label>
                <Input
                  aria-label={t("admin.personalized.recommendedCount")}
                  type="number"
                  min={3}
                  max={30}
                  value={s.sections.recommended.postsPerPage ?? 9}
                  onChange={(e) =>
                    updateSection("recommended", { postsPerPage: Number(e.target.value) })
                  }
                />
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
