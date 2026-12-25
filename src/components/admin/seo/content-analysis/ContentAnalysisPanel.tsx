// Organizm: analiza treści w kroku „Szczegóły" edytora wpisu i strony.
// Liczy ją czysty silnik (`@/lib/seo/contentAnalysis`); panel zbiera pola
// formularza, cel treści i wyniki z Google. Ładowany leniwie - patrz
// `LazyContentAnalysis.tsx`.
import { useDeferredValue, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useContentPath } from "@/components/admin/seo/useContentPath";
import type { ActiveContent } from "@/lib/content/contentEngine";
import { ensureI18n } from "@/lib/i18n-admin-content-analysis";
import { analyzeContent, type AnalysisInput, type AnalysisLang } from "@/lib/seo/contentAnalysis";
import { resolveSerpText } from "@/lib/seo/serpText";
import {
  DEFAULT_SEO_SETTINGS,
  effectiveSiteName,
  SEO_SETTINGS_KEY,
  SeoSettingsSchema,
} from "@/lib/seo/settings";
import { useTenantPublicOrigin } from "@/lib/seo/useTenantPublicOrigin";
import { useSiteSetting } from "@/lib/useSiteSetting";
import { AllChecks, FixFirstList } from "./CheckLists";
import { ScoreOverview } from "./ScoreOverview";
import { SearchPerformanceView } from "./SearchPerformanceView";
import { StrategyGuide } from "./StrategyGuide";
import { TargetsForm } from "./TargetsForm";
import { useContentTargets, useKeyphraseUsage } from "./useContentTargets";

interface Localized<T> {
  pl: T;
  en: T;
}

export interface ContentAnalysisPanelProps {
  entity: { kind: "post" | "page"; id: string };
  slug: string;
  pathSourcePageId: string | null;
  homepage?: boolean;
  noindex: boolean;
  title: Localized<string>;
  excerpt: Localized<string | null>;
  seoTitle: Localized<string | null>;
  seoDescription: Localized<string | null>;
  content: Localized<ActiveContent>;
  takeaways: Localized<readonly string[] | null | undefined>;
  /** Tylko wpisy: strona nie ma autora w układzie. */
  authorCount?: number;
  published: boolean;
  publishedAt: string | null;
  updatedAt: string | null;
}

const VIEWS = ["fix", "rules", "google", "guide"] as const;

export function ContentAnalysisPanel(props: ContentAnalysisPanelProps) {
  ensureI18n();
  const { t, i18n } = useTranslation();
  const [lang, setLang] = useState<AnalysisLang>(i18n.language.startsWith("en") ? "en" : "pl");
  const { entity, slug, homepage = false, noindex, authorCount, updatedAt } = props;
  const settings = useSiteSetting(SEO_SETTINGS_KEY, DEFAULT_SEO_SETTINGS, SeoSettingsSchema);
  const origin = useTenantPublicOrigin();
  const { path, known } = useContentPath({
    kind: entity.kind,
    slug,
    pathSourcePageId: props.pathSourcePageId,
    homepage,
  });
  const api = useContentTargets(entity);
  const { targets } = api;
  const keyphrase = targets.keyphrase[lang];
  const keyphraseUsedBy = useKeyphraseUsage(entity, lang, keyphrase);

  // Rodzic tworzy nowe obiekty przy każdym renderze, a analiza chodzi po całym
  // dokumencie - wejście zależy więc od pojedynczych pól, nie od `props`.
  const { kind } = entity;
  const title = props.title[lang];
  const { html, blocks, builder } = props.content[lang];
  const takeaways = props.takeaways[lang];
  const publishedAt = props.published ? props.publishedAt : null;
  const brand = effectiveSiteName(settings);
  const serp = resolveSerpText({ ...props, homepage, settings }, lang);
  const { title: serpTitle, description: serpDescription } = serp;
  const input = useMemo<AnalysisInput>(
    () => ({
      lang,
      kind,
      title,
      serpTitle,
      serpDescription,
      slug,
      noindex,
      isHomepage: homepage,
      html,
      blocks,
      builder,
      takeaways,
      authorCount,
      updatedAt,
      publishedAt,
      siteHosts: origin ? [new URL(origin).hostname] : [],
      brand,
      targets: {
        keyphrase,
        synonyms: targets.synonyms[lang],
        stage: targets.stage,
        intent: targets.intent,
        keyphraseUsedBy,
      },
    }),
    [
      lang,
      kind,
      title,
      serpTitle,
      serpDescription,
      slug,
      noindex,
      homepage,
      html,
      blocks,
      builder,
      takeaways,
      authorCount,
      updatedAt,
      publishedAt,
      origin,
      brand,
      keyphrase,
      targets,
      keyphraseUsedBy,
    ],
  );
  // Odroczenie trzyma pisanie płynnym także w długim dokumencie.
  const deferred = useDeferredValue(input);
  const analysis = useMemo(() => analyzeContent(deferred), [deferred]);
  const urlPath = lang === "en" ? `en/${path}` : path;

  return (
    <Tabs
      value={lang}
      onValueChange={(v) => setLang(v === "en" ? "en" : "pl")}
      className="rounded-lg border border-border p-4"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h3 className="m-0 text-sm font-semibold">{t("adminContentAnalysis.ui.title")}</h3>
          <p className="m-0 mt-1 text-xs text-muted-foreground">
            {t("adminContentAnalysis.ui.intro")}
          </p>
        </div>
        <TabsList className="w-auto" aria-label={t("adminContentAnalysis.ui.language")}>
          <TabsTrigger value="pl">PL</TabsTrigger>
          <TabsTrigger value="en">EN</TabsTrigger>
        </TabsList>
      </header>

      <TabsContent value={lang} className="mt-5 flex flex-col gap-5">
        <TargetsForm api={api} kind={kind} lang={lang} />
        <div className="border-t border-border pt-4">
          <ScoreOverview analysis={analysis} />
        </div>

        <Tabs defaultValue="fix">
          <TabsList aria-label={t("adminContentAnalysis.ui.title")}>
            {VIEWS.map((view) => (
              <TabsTrigger key={view} value={view}>
                {t(`adminContentAnalysis.ui.views.${view}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="fix" className="mt-4">
            <FixFirstList analysis={analysis} />
          </TabsContent>
          <TabsContent value="rules" className="mt-4">
            <AllChecks analysis={analysis} />
          </TabsContent>
          <TabsContent value="google" className="mt-4">
            <SearchPerformanceView
              pageUrl={origin && known ? `${origin}/${urlPath}` : null}
              published={props.published}
              publishedAt={props.publishedAt}
              lang={lang}
              keyphrase={keyphrase}
              onKeyphrase={(query) =>
                api.change({ keyphrase: { ...targets.keyphrase, [lang]: query } })
              }
            />
          </TabsContent>
          <TabsContent value="guide" className="mt-4">
            <StrategyGuide stage={analysis.stage} />
          </TabsContent>
        </Tabs>
      </TabsContent>
    </Tabs>
  );
}
