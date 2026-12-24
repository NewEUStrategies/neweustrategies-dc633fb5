// Reuses the page Builder to edit Header / Footer / Menu as builder documents
// stored under site_settings. Same widget UX as posts/pages.
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { useCallback, useMemo, useState } from "react";
import { Builder } from "@/components/admin/builder/Builder";
import { emptyDocument, type BuilderDocument } from "@/lib/builder/types";
import { defaultDocFor } from "@/lib/builder/chromeDefaults";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Save, Undo as RotateCcw, Loader2 } from "@/lib/lucide-shim";
import { toast } from "sonner";
import { toastError } from "@/lib/toastError";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-panes-misc";
import { ThemeOptionsPane } from "@/components/admin/ThemeOptionsPane";
import { FooterChromePane } from "@/components/admin/FooterChromePane";
import { TrendingTickerPane } from "@/components/admin/TrendingTickerPane";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useAdminLang } from "@/lib/builder/labelsEn";
import { SettingsLoadState } from "@/components/admin/settings/SettingsLoadState";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { sameJson } from "@/lib/admin/settingsMerge";
import { settingRowObject, useAdminSettingRow } from "@/lib/admin/useAdminSettingRow";
import { useDraft } from "@/lib/admin/useSettings";

interface Props {
  settingsKey: string;
  title: string;
  scope?: "header" | "footer" | "menu";
}

export function AppearanceBuilderPane({ settingsKey, title, scope }: Props) {
  const { t } = useTranslation();
  const canSave = useCanSaveSettings("admin");
  // Seed the canvas language from the admin UI language so an English admin
  // does not land on the Polish content tab (and Polish editor chrome).
  const adminLang = useAdminLang();
  const [lang, setLang] = useState<"pl" | "en">(adminLang);

  const { query, save } = useAdminSettingRow(settingsKey, settingRowObject, {
    onSaved: () => toast.success(t("adminPanesMisc.savedToast")),
    onError: (e) => toastError(e, "save"),
  });
  // Zależy od samej gałęzi, nie od wiersza: zapis innej zakładki (`trending`)
  // nie może zasiać dokumentu od nowa.
  const stored = query.data?.builder_data as BuilderDocument | null | undefined;
  const isLoaded = query.data !== undefined;
  const loadedDoc = useMemo<BuilderDocument | undefined>(() => {
    if (!isLoaded) return undefined;
    if (stored?.sections?.length) return stored;
    // Seed with the live default chrome so every part is editable.
    return scope ? defaultDocFor(scope) : emptyDocument();
  }, [isLoaded, stored, scope]);
  const [doc, setDoc] = useDraft(loadedDoc);

  // Wiersz niesie też gałęzie innych ekranów (`trending`, `chrome`), a dokument
  // otwarty bez zmian nie cofa układu zapisanego w tym czasie gdzie indziej.
  const persist = (next: BuilderDocument) =>
    save.mutate((current, loaded) =>
      sameJson(loaded.builder_data, next) ? current : { ...current, builder_data: next },
    );

  const onChange = useCallback((v: BuilderDocument) => setDoc(v), [setDoc]);

  if (!doc) return <SettingsLoadState reads={[query]} loadingLabel={t("adminPanesMisc.loading")} />;

  return (
    <div className="space-y-3">
      <AdminPageHeader
        title={title}
        actions={
          <>
            {scope ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm">
                    <RotateCcw className="w-4 h-4 mr-2" />{" "}
                    {t("adminPanesMisc.appearance.resetLayout")}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {t("adminPanesMisc.appearance.resetLayoutTitle")}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {t("adminPanesMisc.appearance.resetLayoutDesc")}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => {
                        setDoc(defaultDocFor(scope));
                        toast.info(t("adminPanesMisc.appearance.resetLayoutToast"));
                      }}
                    >
                      {t("adminPanesMisc.appearance.restore")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : null}
            <Button onClick={() => persist(doc)} disabled={save.isPending || !canSave}>
              {save.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" /> {t("adminPanesMisc.saving")}
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" /> {t("common.save")}
                </>
              )}
            </Button>
          </>
        }
      />
      {scope === "header" ? (
        <Tabs defaultValue="builder">
          <TabsList>
            <TabsTrigger value="builder">Builder</TabsTrigger>
            <TabsTrigger value="trending">{t("adminPanesMisc.appearance.tabTrending")}</TabsTrigger>
            <TabsTrigger value="options">
              {t("adminPanesMisc.appearance.tabThemeOptions")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="builder" className="mt-3">
            <Builder
              value={doc}
              onChange={onChange}
              lang={lang}
              onLangChange={setLang}
              hideChrome
              scope={scope}
            />
          </TabsContent>
          <TabsContent value="trending" className="mt-3">
            <TrendingTickerPane />
          </TabsContent>
          <TabsContent value="options" className="mt-3">
            <ThemeOptionsPane />
          </TabsContent>
        </Tabs>
      ) : scope === "footer" ? (
        <Tabs defaultValue="builder">
          <TabsList>
            <TabsTrigger value="builder">Builder</TabsTrigger>
            <TabsTrigger value="options">
              {t("adminPanesMisc.appearance.tabFooterOptions")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="builder" className="mt-3">
            <Builder
              value={doc}
              onChange={onChange}
              lang={lang}
              onLangChange={setLang}
              hideChrome
              scope={scope}
            />
          </TabsContent>
          <TabsContent value="options" className="mt-3">
            <FooterChromePane />
          </TabsContent>
        </Tabs>
      ) : (
        <Builder
          value={doc}
          onChange={onChange}
          lang={lang}
          onLangChange={setLang}
          hideChrome
          scope={scope}
        />
      )}
    </div>
  );
}
