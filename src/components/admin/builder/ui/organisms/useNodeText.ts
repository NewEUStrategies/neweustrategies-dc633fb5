// Nazwa, fragment treści i ikona węzła buildera - wspólne dla nagłówka opcji,
// okruszków i drzewa „Struktura".
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { Columns2, LayoutTemplate, Puzzle, Rows3 } from "lucide-react";
import type { PanelIcon } from "@/components/admin/editor-panel";
import { columnSpan } from "@/lib/builder/deviceValue";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import type { NodeRef } from "@/lib/builder/nodePath";
import { WIDGET_MAP } from "@/lib/builder/registry";
import type { Device } from "@/lib/builder/types";
import { elementExcerpt } from "@/lib/content-model/elementExcerpt";

interface NodeText {
  label: string;
  excerpt: string;
  icon: PanelIcon;
}

export function useNodeText(device: Device, lang: "pl" | "en"): (ref: NodeRef) => NodeText {
  const { t } = useTranslation();
  const bl = useBuilderLabel();
  return (ref) => {
    switch (ref.kind) {
      case "section":
        return { label: t("builder.navigator.section", { n: ref.n }), excerpt: "", icon: Rows3 };
      case "inner-section":
        return {
          label: t("builder.navigator.innerSection", { n: ref.n }),
          excerpt: "",
          icon: LayoutTemplate,
        };
      case "column":
        return {
          label: t("builder.navigator.column", {
            n: ref.n,
            span: columnSpan(ref.node.span, device),
          }),
          excerpt: "",
          icon: Columns2,
        };
      case "widget": {
        const def = WIDGET_MAP[ref.node.type];
        return {
          label: bl(def?.label) ?? ref.node.type,
          excerpt: elementExcerpt(ref.node.content, lang),
          icon: def?.icon ?? Puzzle,
        };
      }
    }
  };
}
