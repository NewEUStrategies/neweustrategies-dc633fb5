// Wejście leniwe: silnik ze słownikami i diagnozami dociąga się dopiero, gdy
// redaktor otworzy analizę, a nie z całym edytorem. Teksty reguł - tylko
// w języku panelu; po jego zmianie wczytuje się drugi zestaw.
import { lazy, Suspense, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { Skeleton } from "@/components/ui/skeleton";
import { loadAnalysisCopy, uiLanguage, type UiLanguage } from "@/lib/seo/contentAnalysis/loadCopy";
import type { ContentAnalysisPanelProps } from "./ContentAnalysisPanel";
import type { ContentReviewProps } from "./ContentReview";

/** Osobna wersja komponentu na język panelu, razem z tekstami reguł. */
function byLanguage<P extends object>(load: () => Promise<ComponentType<P>>) {
  const panelIn = (language: UiLanguage) =>
    lazy(async () => {
      const [panel] = await Promise.all([load(), loadAnalysisCopy(language)]);
      return { default: panel };
    });
  return { pl: panelIn("pl"), en: panelIn("en") };
}

const PANELS = byLanguage<ContentAnalysisPanelProps>(() =>
  import("./ContentAnalysisPanel").then((m) => m.ContentAnalysisPanel),
);
const REVIEWS = byLanguage<ContentReviewProps>(() =>
  import("./ContentReview").then((m) => m.ContentReview),
);

function Loading({ className }: { className: string }) {
  const { t } = useTranslation();
  return (
    <div className={`flex flex-col gap-3 ${className}`} role="status">
      <span className="sr-only">{t("admin.loading")}</span>
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export function ContentAnalysis(props: ContentAnalysisPanelProps) {
  const { i18n } = useTranslation();
  const Panel = PANELS[uiLanguage(i18n.language)];
  return (
    <Suspense fallback={<Loading className="rounded-lg border border-border p-4" />}>
      <Panel {...props} />
    </Suspense>
  );
}

/** Zakładka „Ocena" w lewym panelu edytora. */
export function ContentReview(props: ContentReviewProps) {
  const { i18n } = useTranslation();
  const Review = REVIEWS[uiLanguage(i18n.language)];
  return (
    <Suspense fallback={<Loading className="p-3" />}>
      <Review {...props} />
    </Suspense>
  );
}
