// Pierwsza sekcja zakładki „Styl”, ta sama w obu edytorach: wariant, układ
// i pozostałe ustawienia wyglądu właściwe dla tego elementu.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { PanelSection } from "./PanelSection";

export function LookSection({ hint, children }: { hint?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <PanelSection id="style.look" title={t("editorPanel.options.look")} hint={hint}>
      {children}
    </PanelSection>
  );
}
