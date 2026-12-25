// Organizm: analiza treści w kroku „Szczegóły" edytora wpisu i strony.
// Liczy ją czysty silnik (`@/lib/seo/contentAnalysis`); panel zbiera pola
// formularza, cel treści i wyniki z Google. Ładowany leniwie - patrz
// `LazyContentAnalysis.tsx`.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ensureI18n } from "@/lib/i18n-admin-content-analysis";
import type { AnalysisLang } from "@/lib/seo/contentAnalysis";
import { AllChecks, FixFirstList } from "./CheckLists";
import { NameSuggestions } from "./NameSuggestions";
import { ScoreOverview } from "./ScoreOverview";
import { SearchPerformanceView } from "./SearchPerformanceView";
import { ShowTextContext } from "./showText";
import { StrategyGuide } from "./StrategyGuide";
import { TargetsForm } from "./TargetsForm";
import { useContentAnalysis, type AnalyzedContent } from "./useContentAnalysis";

export interface ContentAnalysisPanelProps extends AnalyzedContent {
  /** Przejście do kroku „Treść" i pokazanie tam fragmentu. */
  onShowText?: (text: string, lang: AnalysisLang) => Promise<boolean>;
}

/** Wejście widoku: krótkie wygaszenie zamiast skoku, bez przesunięcia układu. */
const FADE = "mt-4 motion-safe:animate-in motion-safe:fade-in-0 duration-300";

const VIEWS = ["fix", "rules", "google", "guide"] as const;
/** Dane z Google interpretujemy tylko dla wpisów i stron. */
const ENTITY_VIEWS = ["fix", "rules", "guide"] as const;

export function ContentAnalysisPanel(props: ContentAnalysisPanelProps) {
  ensureI18n();
  const { t, i18n } = useTranslation();
  const [lang, setLang] = useState<AnalysisLang>(i18n.language.startsWith("en") ? "en" : "pl");
  const { entity, target, homepage = false, published, onShowText } = props;
  const { kind } = entity;
  const { analysis, previous, name, api, keyphrase, measured, pageUrl } = useContentAnalysis(
    props,
    lang,
  );
  const showText = onShowText ? (text: string) => onShowText(text, lang) : null;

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
        <TargetsForm api={api} kind={kind} lang={lang} pillar={!target} />
        {!homepage && !target && (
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
            {(target ? ENTITY_VIEWS : VIEWS).map((view) => (
              <TabsTrigger key={view} value={view}>
                {t(`adminContentAnalysis.ui.views.${view}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          <ShowTextContext.Provider value={showText}>
            <TabsContent value="fix" className={FADE}>
              <FixFirstList analysis={analysis} />
            </TabsContent>
            <TabsContent value="rules" className={FADE}>
              <AllChecks analysis={analysis} />
            </TabsContent>
          </ShowTextContext.Provider>
          <TabsContent value="google" className={FADE}>
            <SearchPerformanceView
              entity={measured}
              pageUrl={pageUrl}
              words={analysis.facts.words}
              published={published}
              publishedAt={props.publishedAt}
              lang={lang}
              keyphrase={keyphrase}
              onKeyphrase={(query) =>
                api.change({ keyphrase: { ...api.targets.keyphrase, [lang]: query } })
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
