// Wejście leniwe: silnik ze słownikami i diagnozami dociąga się dopiero, gdy
// redaktor otworzy analizę, a nie z całym edytorem.
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import type { ContentAnalysisPanelProps } from "./ContentAnalysisPanel";

const Panel = lazy(() =>
  import("./ContentAnalysisPanel").then((m) => ({ default: m.ContentAnalysisPanel })),
);

export function ContentAnalysis(props: ContentAnalysisPanelProps) {
  const { t } = useTranslation();
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("admin.loading")}</p>}>
      <Panel {...props} />
    </Suspense>
  );
}
