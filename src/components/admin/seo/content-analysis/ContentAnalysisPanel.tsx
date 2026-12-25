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
import {
  analyzeContent,
  defaultStage,
  suggestName,
  type AnalysisInput,
  type AnalysisLang,
} from "@/lib/seo/contentAnalysis";
import { analysisInput } from "@/lib/seo/contentAnalysis/source";
import { resolveSerpText } from "@/lib/seo/serpText";
import {
  DEFAULT_SEO_SETTINGS,
  effectiveSiteName,
  effectiveTitleSuffix,
  SEO_SETTINGS_KEY,
  SeoSettingsSchema,
} from "@/lib/seo/settings";
import { useTenantPublicOrigin } from "@/lib/seo/useTenantPublicOrigin";
import { useSiteSetting } from "@/lib/useSiteSetting";
import { AllChecks, FixFirstList } from "./CheckLists";
import { NameSuggestions } from "./NameSuggestions";
import { ScoreOverview } from "./ScoreOverview";
import { SearchPerformanceView } from "./SearchPerformanceView";
import { StrategyGuide } from "./StrategyGuide";
import { TargetsForm } from "./TargetsForm";
import { useContentTargets, useKeyphraseUsage } from "./useContentTargets";
import { useScoreHistory } from "./useScoreHistory";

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
  /** Formularz bez niezapisanych zmian - tylko wtedy ocena opisuje publiczną wersję. */
  saved: boolean;
}

/** Wejście widoku: krótkie wygaszenie zamiast skoku, bez przesunięcia układu. */
const FADE = "mt-4 motion-safe:animate-in motion-safe:fade-in-0 duration-300";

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
  const { published, publishedAt } = props;
  const title = props.title[lang];
  const { html, blocks, builder } = props.content[lang];
  const takeaways = props.takeaways[lang];
  const brand = effectiveSiteName(settings);
  const suffix = effectiveTitleSuffix(settings);
  const stage = targets.stage ?? defaultStage(kind);
  const serp = resolveSerpText({ ...props, homepage, settings }, lang);
  const { title: serpTitle, description: serpDescription } = serp;
  const input = useMemo<AnalysisInput>(
    () =>
      analysisInput({
        lang,
        kind,
        title,
        serpTitle,
        serpDescription,
        slug,
        homepage,
        noindex,
        content: { html, blocks, builder },
        takeaways,
        authorCount,
        published,
        publishedAt,
        updatedAt,
        origin,
        brand,
        targets,
        keyphraseUsedBy,
      }),
    [
      lang,
      kind,
      title,
      serpTitle,
      serpDescription,
      slug,
      homepage,
      noindex,
      html,
      blocks,
      builder,
      takeaways,
      authorCount,
      published,
      publishedAt,
      updatedAt,
      origin,
      brand,
      targets,
      keyphraseUsedBy,
    ],
  );
  // Odroczenie trzyma pisanie płynnym także w długim dokumencie.
  const deferred = useDeferredValue(input);
  const analysis = useMemo(() => analyzeContent(deferred), [deferred]);
  const name = useMemo(
    () => suggestName({ lang, kind, stage, intent: targets.intent, keyphrase, slug, suffix }),
    [lang, kind, stage, targets.intent, keyphrase, slug, suffix],
  );
  const previous = useScoreHistory({
    entity,
    analysis,
    updatedAt,
    // Bez wiedzy, czy fraza się powtarza, jedna reguła milczy i ocena wyszłaby
    // inna niż w przeglądzie wszystkich treści.
    ready:
      published &&
      props.saved &&
      known &&
      (api.state === "idle" || api.state === "saved") &&
      (keyphrase.trim() === "" || keyphraseUsedBy !== undefined),
  });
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
        {!homepage && (
          <div className="border-t border-border pt-4">
            <NameSuggestions
              name={name}
              kind={kind}
              hasKeyphrase={keyphrase.trim() !== ""}
              published={published}
            />
          </div>
        )}
        <div className="border-t border-border pt-4">
          <ScoreOverview key={lang} analysis={analysis} previous={previous} />
        </div>

        <Tabs defaultValue="fix">
          <TabsList aria-label={t("adminContentAnalysis.ui.title")}>
            {VIEWS.map((view) => (
              <TabsTrigger key={view} value={view}>
                {t(`adminContentAnalysis.ui.views.${view}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="fix" className={FADE}>
            <FixFirstList analysis={analysis} />
          </TabsContent>
          <TabsContent value="rules" className={FADE}>
            <AllChecks analysis={analysis} />
          </TabsContent>
          <TabsContent value="google" className={FADE}>
            <SearchPerformanceView
              entity={entity}
              pageUrl={origin && known ? `${origin}/${urlPath}` : null}
              words={analysis.facts.words}
              published={props.published}
              publishedAt={props.publishedAt}
              lang={lang}
              keyphrase={keyphrase}
              onKeyphrase={(query) =>
                api.change({ keyphrase: { ...targets.keyphrase, [lang]: query } })
              }
            />
          </TabsContent>
          <TabsContent value="guide" className={FADE}>
            <StrategyGuide stage={analysis.stage} />
          </TabsContent>
        </Tabs>
      </TabsContent>
    </Tabs>
  );
}
