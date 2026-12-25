import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ContentAccessNotice } from "@/components/admin/content/ContentAccessNotice";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { RelatedPostsAnalytics } from "@/components/admin/analytics/RelatedPostsAnalytics";
import { RelatedPostsConfigSection } from "@/components/admin/postExperience/molecules/RelatedPostsConfigSection";
import { RelatedPostsEngineSection } from "@/components/admin/postExperience/molecules/RelatedPostsEngineSection";
import { RELATED_POSTS_DEFAULTS, type RelatedPostsConfig } from "@/lib/relatedPosts";
import {
  relatedPostsAdminConfigQueryOptions,
  useSaveRelatedPostsConfig,
} from "@/lib/relatedPosts/adminConfig";
import { saveFailureKey } from "@/lib/relatedPosts/panelRules";
import { RelatedPostsSaveError } from "@/lib/relatedPosts/settings";
import { ensureI18n } from "@/lib/i18n-admin-related-posts";

/**
 * Organizm: panel konfiguracji i analityki silnika rekomendacji.
 *
 * ZAPIS idzie wyłącznie przez `useSaveRelatedPostsConfig`, czyli upsert z jawnym
 * `tenant_id` i POTWIERDZENIEM zapisanego wiersza. Wcześniejsza implementacja
 * robiła `update(next).neq("tenant_id", zero-uuid)` - UPDATE bez dopasowania
 * jest dla PostgREST sukcesem, więc obszar roboczy bez zasianego wiersza
 * widział „Zapisano" przy zerowej zmianie. Szczegóły w nagłówku
 * `lib/relatedPosts/settings`.
 */
export function RelatedPostsSettingsPanel() {
  ensureI18n();
  const { t } = useTranslation();
  const query = useQuery(relatedPostsAdminConfigQueryOptions());
  const { data } = query;
  const canEdit = useCanSaveSettings("editor");
  const [form, setForm] = useState<RelatedPostsConfig>(RELATED_POSTS_DEFAULTS);

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  const save = useSaveRelatedPostsConfig();
  // Zapis przed wczytaniem albo po nieudanym odczycie nadpisałby konfigurację
  // wartościami domyślnymi, na których stoi pusty formularz.
  const saveBlocked = !data || !canEdit || save.isPending;

  const onSave = (): void => {
    save.mutate(form, {
      onSuccess: (saved) => {
        // Formularz przyjmuje wartości PO normalizacji, żeby UI nigdy nie
        // pokazywał czegoś innego niż to, co faktycznie stoi w bazie.
        const { tenant_id: _tenantId, ...config } = saved;
        setForm(config);
        toast.success(t("adminRelatedPosts.toast.saved"));
      },
      onError: (error: Error) => {
        if (error instanceof RelatedPostsSaveError) {
          toast.error(t(saveFailureKey(error.reason), { msg: error.cause ?? error.message }));
          return;
        }
        toast.error(t("adminRelatedPosts.toast.writeFailed", { msg: error.message }));
      },
    });
  };

  const set = <K extends keyof RelatedPostsConfig>(k: K, v: RelatedPostsConfig[K]): void => {
    setForm((s) => ({ ...s, [k]: v }));
  };

  const loadError =
    query.isError && !data ? (
      <AdminLoadError
        message={t("adminRelatedPosts.loadFailed")}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    ) : null;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        className="mb-0"
        title={t("adminRelatedPosts.pageTitle")}
        description={t("adminRelatedPosts.intro")}
      />
      {canEdit ? null : <ContentAccessNotice reason="editor" />}

      <Tabs defaultValue="config">
        <TabsList className="w-auto" aria-label={t("adminRelatedPosts.pageTitle")}>
          <TabsTrigger value="config">{t("adminRelatedPosts.tabs.config")}</TabsTrigger>
          <TabsTrigger value="engine">{t("adminRelatedPosts.tabs.engine")}</TabsTrigger>
          <TabsTrigger value="analytics">{t("adminRelatedPosts.tabs.analytics")}</TabsTrigger>
        </TabsList>

        <TabsContent value="config" className="mt-4 max-w-4xl">
          {loadError ?? (
            <RelatedPostsConfigSection
              form={form}
              onChange={set}
              onSave={onSave}
              pending={save.isPending}
              saveDisabled={saveBlocked}
            />
          )}
        </TabsContent>

        <TabsContent value="engine" className="mt-4 max-w-4xl">
          {loadError ?? (
            <RelatedPostsEngineSection
              form={form}
              onChange={set}
              onSave={onSave}
              pending={save.isPending}
              saveDisabled={saveBlocked}
            />
          )}
        </TabsContent>

        <TabsContent value="analytics" className="mt-4">
          <RelatedPostsAnalytics />
        </TabsContent>
      </Tabs>
    </div>
  );
}
