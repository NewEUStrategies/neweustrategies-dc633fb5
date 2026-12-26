// Organizm: ocena obok pisanego tekstu, w lewym panelu edytora. Te same reguły
// i ten sam wynik co w kroku „Szczegóły", ale bez strategii i danych z Google:
// tu redaktor pisze, więc dostaje listę rzeczy do poprawienia i linki.
import { useTranslation } from "react-i18next";
import { PanelSection, type ReviewFrame } from "@/components/admin/editor-panel";
import { ensureI18n } from "@/lib/i18n-admin-content-analysis";
import { prioritize } from "@/lib/seo/contentAnalysis";
import { AllChecks, FixFirstList } from "./CheckLists";
import { FixTextProvider } from "./fixText";
import { LinkReview, type Topics } from "./LinkReview";
import { ScoreOverview } from "./ScoreOverview";
import { ShowTextContext } from "./showText";
import { KeyphraseField } from "./TargetsForm";
import { useContentAnalysis, type AnalyzedContent } from "./useContentAnalysis";

export interface ContentReviewProps extends AnalyzedContent {
  frame: ReviewFrame;
  topics?: Topics;
}

export function ContentReview({ frame, topics, ...content }: ContentReviewProps) {
  ensureI18n();
  const { t } = useTranslation();
  const { lang } = frame;
  const { analysis, previous, api, path } = useContentAnalysis(content, lang);
  return (
    <ShowTextContext.Provider value={frame.showText}>
      <FixTextProvider content={content} frame={frame}>
        <div className="flex flex-col gap-3 border-b border-border p-3">
          <KeyphraseField api={api} lang={lang} />
          <ScoreOverview key={lang} analysis={analysis} previous={previous} />
        </div>
        <PanelSection
          id="review.fix"
          title={t("adminContentAnalysis.ui.views.fix")}
          modified={prioritize(analysis).length > 0}
        >
          <FixFirstList analysis={analysis} />
        </PanelSection>
        <LinkReview content={content} path={path} topics={topics} frame={frame} />
        <PanelSection
          id="review.rules"
          title={t("adminContentAnalysis.ui.views.rules")}
          defaultOpen={false}
        >
          <AllChecks analysis={analysis} />
        </PanelSection>
      </FixTextProvider>
    </ShowTextContext.Provider>
  );
}
