// Wejście leniwe: silnik ze słownikami i diagnozami dociąga się dopiero, gdy
// redaktor otworzy analizę, a nie z całym edytorem. Teksty reguł - tylko
// w języku panelu; po jego zmianie wczytuje się drugi zestaw.
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { Skeleton } from "@/components/ui/skeleton";
import { loadAnalysisCopy, uiLanguage, type UiLanguage } from "@/lib/seo/contentAnalysis/loadCopy";
import type { ContentAnalysisPanelProps } from "./ContentAnalysisPanel";

const panelIn = (language: UiLanguage) =>
  lazy(async () => {
    const [panel] = await Promise.all([
      import("./ContentAnalysisPanel"),
      loadAnalysisCopy(language),
    ]);
    return { default: panel.ContentAnalysisPanel };
  });

const PANELS = { pl: panelIn("pl"), en: panelIn("en") };

export function ContentAnalysis(props: ContentAnalysisPanelProps) {
  const { t, i18n } = useTranslation();
  const Panel = PANELS[uiLanguage(i18n.language)];
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-3 rounded-lg border border-border p-4" role="status">
          <span className="sr-only">{t("admin.loading")}</span>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      }
    >
      <Panel {...props} />
    </Suspense>
  );
}
