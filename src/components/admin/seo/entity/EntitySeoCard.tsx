// Organizm: pola SEO wydarzenia, kategorii, programu albo profilu autora z
// podglądem wyniku w Google, a pod nimi ta sama analiza treści, co w edytorze
// wpisu i strony. Zapis ma własny przycisk: te pola mieszkają w osobnej tabeli.
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { ContentAnalysis } from "@/components/admin/seo/content-analysis/LazyContentAnalysis";
import { LivePreviewLinks } from "@/components/admin/seo/LivePreviewLinks";
import { SeoTextField, type SeoTextSource } from "@/components/admin/seo/SeoTextField";
import { SerpPreview } from "@/components/admin/seo/SerpPreview";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { ensureI18n } from "@/lib/i18n-admin-entity-seo";
import { extractOutline, outlineText } from "@/lib/seo/contentAnalysis";
import type { SeoEntityType } from "@/lib/seo/entitySeo";
import { SEO_DESCRIPTION_MAX_CHARS, SEO_TITLE_MAX_CHARS } from "@/lib/seo/limits";
import { displayHost } from "@/lib/seo/socialNetworks";
import { useTenantPublicOrigin } from "@/lib/seo/useTenantPublicOrigin";
import { EntitySeoSkeleton } from "./EntitySeoSkeleton";
import { useEntitySeo } from "./useEntitySeo";

export interface EntitySeoCardProps {
  type: SeoEntityType;
  /** Id encji z ekranu; dla autora id konta. */
  id: string;
  /** Znacznik zapisu encji - jego zmiana wczytuje świeżą treść do analizy. */
  version?: string;
  onDirtyChange?: (dirty: boolean) => void;
}

const NO_TEXT = { pl: null, en: null };

export default function EntitySeoCard({ type, id, version, onDirtyChange }: EntitySeoCardProps) {
  ensureI18n();
  const { t, i18n } = useTranslation();
  const [lang, setLang] = useState<"pl" | "en">(i18n.language.startsWith("en") ? "en" : "pl");
  const noindexId = useId();
  const origin = useTenantPublicOrigin();
  const { query, loaded, value, dirty, save, change } = useEntitySeo(type, id, version);
  useUnsavedChangesGuard(dirty);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  if (query.isError && !loaded) {
    return (
      <AdminLoadError
        className="p-4 text-sm"
        message={t("adminEntitySeo.loadError")}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (query.data === undefined) return <EntitySeoSkeleton />;
  if (!loaded) {
    return (
      <p className="m-0 text-sm text-muted-foreground">{t(`adminEntitySeo.missing.${type}`)}</p>
    );
  }

  const { source, available } = loaded;
  const { defaults, html } = source;
  const own = (field: "seo_title" | "seo_description", of: "pl" | "en") =>
    value[`${field}_${of}`]?.trim() || null;
  const serpTitle = {
    pl: own("seo_title", "pl") ?? defaults.pl.title,
    en: own("seo_title", "en") ?? defaults.en.title,
  };
  const serpDescription = {
    pl: own("seo_description", "pl") ?? defaults.pl.description,
    en: own("seo_description", "en") ?? defaults.en.description,
  };
  const noindex = value.seo_noindex || source.hiddenByRoute;
  const path = lang === "en" ? `en/${source.path}` : source.path;
  const suggest: SeoTextSource = {
    lang,
    title: source.name[lang] ?? "",
    entity: { kind: type, id: source.id },
    text: () => outlineText(extractOutline({ html: html[lang] }, lang)),
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <section className="rounded-lg border border-border p-4">
        <Tabs value={lang} onValueChange={(next) => setLang(next === "en" ? "en" : "pl")}>
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-72">
              <h3 className="m-0 flex items-center gap-1 text-sm font-semibold">
                {t("adminEntitySeo.title")}
                <TermHelp
                  term={t("admin.seo.sectionGoogle")}
                  text={t("adminEntitySeo.previewHelp")}
                />
              </h3>
              <p className="m-0 mt-1 text-xs text-muted-foreground">{t("adminEntitySeo.intro")}</p>
            </div>
            <TabsList className="w-auto" aria-label={t("adminEntitySeo.language")}>
              <TabsTrigger value="pl">PL</TabsTrigger>
              <TabsTrigger value="en">EN</TabsTrigger>
            </TabsList>
          </header>

          <TabsContent value={lang} className="mt-4 flex flex-col gap-4">
            <SerpPreview
              title={serpTitle[lang]}
              description={serpDescription[lang]}
              host={origin ? displayHost(origin) : ""}
              path={path}
              noindex={noindex}
            />
            {source.published && <LivePreviewLinks path={path} />}
            <SeoTextField
              label={t("admin.seo.titleLabel")}
              hint={t("adminEntitySeo.titleHint")}
              kind="title"
              value={value[`seo_title_${lang}`]}
              fallback={defaults[lang].title}
              maxLength={SEO_TITLE_MAX_CHARS}
              suggest={suggest}
              onChange={(text) => change({ [`seo_title_${lang}`]: text })}
            />
            <SeoTextField
              label={t("admin.seo.descriptionLabel")}
              hint={t("adminEntitySeo.descriptionHint")}
              kind="description"
              value={value[`seo_description_${lang}`]}
              fallback={defaults[lang].description}
              maxLength={SEO_DESCRIPTION_MAX_CHARS}
              suggest={suggest}
              onChange={(text) => change({ [`seo_description_${lang}`]: text })}
            />
          </TabsContent>
        </Tabs>

        <div className="mt-4 flex items-start justify-between gap-3 border-t border-border pt-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <Label htmlFor={noindexId}>{t("admin.seo.noindexLabel")}</Label>
              <TermHelp term="noindex" text={t("adminEntitySeo.noindexHelp")} />
            </div>
            <p className="m-0 mt-1 text-xs text-muted-foreground">
              {t(`adminEntitySeo.noindexHint.${type}`)}
            </p>
            {source.hiddenByRoute && (
              <p className="m-0 mt-1 text-xs text-muted-foreground">
                {t("adminEntitySeo.hiddenByRoute")}
              </p>
            )}
          </div>
          <Switch
            id={noindexId}
            checked={value.seo_noindex}
            onCheckedChange={(checked) => change({ seo_noindex: checked })}
          />
        </div>

        <footer className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <Button
            type="button"
            disabled={!available || !dirty || save.isPending}
            onClick={() => save.mutate(value)}
          >
            {t(save.isPending ? "adminEntitySeo.saving" : "adminEntitySeo.save")}
          </Button>
          <p className="m-0 min-w-0 flex-1 basis-60 text-xs text-muted-foreground" role="status">
            {!available
              ? t("adminEntitySeo.notDeployed")
              : dirty
                ? !save.isError && t("adminEntitySeo.unsaved")
                : save.isSuccess && t("adminEntitySeo.saved")}
          </p>
          {save.isError && dirty && (
            <p className="m-0 basis-full text-xs text-destructive" role="alert">
              {t("adminEntitySeo.saveError")}
            </p>
          )}
        </footer>
      </section>

      <div className="flex min-w-0 flex-col gap-2">
        <p className="m-0 text-xs text-muted-foreground">{t(`adminEntitySeo.analysed.${type}`)}</p>
        <ContentAnalysis
          entity={{ kind: "page", id: source.id }}
          target={{ type, path: source.path }}
          slug={source.slug}
          pathSourcePageId={null}
          noindex={noindex}
          title={source.name}
          excerpt={NO_TEXT}
          // Gotowe teksty strony: rozwinięcie wpisu dokleiłoby drugi sufiks marki.
          seoTitle={serpTitle}
          seoDescription={serpDescription}
          content={{
            pl: { html: html.pl, blocks: null, builder: null },
            en: { html: html.en, blocks: null, builder: null },
          }}
          takeaways={NO_TEXT}
          published={source.published}
          publishedAt={source.publishedAt}
          updatedAt={source.updatedAt}
          saved={!dirty}
        />
      </div>
    </div>
  );
}
