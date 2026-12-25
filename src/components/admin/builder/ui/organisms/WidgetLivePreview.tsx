// Live preview of the currently edited widget inside the options panel. Collapsed
// by default: the canvas next to the panel already shows the widget, and the
// preview used to push the fields below the fold. It stays useful where the
// panel covers the canvas (narrow screens) and for widgets far down the page.
//
// Reuses the canonical WidgetView so the miniatura is byte-identical to
// what the canvas paints; wraps it in BuilderModeProvider so the editor's
// light/dark toggle drives the preview too.
import { useContext, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { MousePointerClick } from "lucide-react";
import { PanelSection } from "@/components/admin/editor-panel";
import { cn } from "@/lib/utils";
import { BuilderModeProvider } from "@/lib/content-model/editorCanvas";
import type { Device, Mode, WidgetNode } from "@/lib/builder/types";
import { WIDGET_MAP } from "@/lib/builder/registry";
import type { ElementCategory } from "@/lib/content-model/elementCategories";
import {
  SOCIAL_HOVER_PREVIEW_ATTR,
  socialHoverPlan,
  socialHoverPreviewCss,
  socialHoverStyle,
} from "@/components/builder/organisms/widget-view/socialHover";
import { WidgetView } from "@/components/builder/organisms/WidgetView";
import { PageFrame } from "../pageFrame";

/**
 * Widgety, których wygląd po najechaniu da się w podglądzie WYMUSIĆ.
 *
 * Kolory hovera są ustawieniem panelu, ale w miniaturze nie ma kursora - bez
 * tego przełącznika redakcja ustawiała gradienty i ton ikon "na ślepo" i musiała
 * szukać widgetu na kanwie, żeby zobaczyć efekt. Wymuszony stan idzie tą SAMĄ
 * regułą CSS co `:hover` na stronie publicznej (patrz socialHover.ts), więc
 * podgląd nie może pokazać czegoś innego niż front.
 */
const HOVER_PREVIEWABLE = new Set(["social-icons"]);

/**
 * Karty, listy i wykresy układają się w kolumny, które w szerokości panelu
 * ucinałyby tytuły. Podgląd pokazuje je pomniejszone, w proporcjach strony.
 */
const MINIATURE: ReadonlySet<ElementCategory> = new Set<ElementCategory>([
  "marketing",
  "data",
  "content",
  "post",
  "community",
]);
const MINIATURE_WIDGETS = new Set(["slider", "gallery", "contact", "progress-carousel"]);
const MINIATURE_SCALE = 0.5;

interface Props {
  widget: WidgetNode;
  lang: "pl" | "en";
  device: Device;
  mode: Mode;
}

export function WidgetLivePreview({ widget, lang, device, mode }: Props) {
  const { t } = useTranslation();
  const pageFrame = useContext(PageFrame);
  const [hover, setHover] = useState(false);
  const canPreviewHover = HOVER_PREVIEWABLE.has(widget.type);
  const hoverSheet =
    canPreviewHover && hover ? socialHoverStyle(socialHoverPlan(widget.content)) : null;
  const miniature =
    MINIATURE_WIDGETS.has(widget.type) ||
    MINIATURE.has(WIDGET_MAP[widget.type]?.category ?? "basic");

  const stageStyle: CSSProperties = {
    background:
      mode === "dark"
        ? "linear-gradient(135deg, #141313 0%, #01112F 100%)"
        : "linear-gradient(135deg, #F8F6F4 0%, #ffffff 100%)",
    colorScheme: mode,
  };

  return (
    <PanelSection
      id="widget.preview"
      title={t("builder.widgetProps.livePreview")}
      defaultOpen={false}
    >
      {canPreviewHover ? (
        <button
          type="button"
          onClick={() => setHover((v) => !v)}
          aria-pressed={hover}
          title={t("builder.widgetProps.hoverPreviewHint")}
          className={cn(
            "inline-flex min-h-7 items-center gap-1 rounded-[6px] border px-2 transition",
            hover
              ? "border-brand bg-brand/10 text-foreground"
              : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          <MousePointerClick className="h-3.5 w-3.5" />
          {t("builder.widgetProps.hoverPreview")}
        </button>
      ) : null}
      <div
        className={cn(
          "cms-widget max-h-[280px] overflow-auto rounded-md border border-border p-3",
          mode === "dark" ? "dark" : "light",
          pageFrame,
        )}
        style={stageStyle}
        data-builder-renderer="widget-props-preview"
        data-device={device}
        data-preview-device={device === "desktop" ? undefined : device}
        // Ten sam znacznik typografii motywu co renderer kanwy i strony:
        // bez niego nagłówki bez własnej typografii widgetu dostawały tu
        // `revert` z panelu (18,72 px) zamiast rozmiaru z kanwy (26 px).
        data-theme-typography
        {...(canPreviewHover && hover ? { [SOCIAL_HOVER_PREVIEW_ATTR]: "1" } : null)}
      >
        {hoverSheet ? <style>{socialHoverPreviewCss(hoverSheet)}</style> : null}
        <BuilderModeProvider mode={mode}>
          <div style={miniature ? { zoom: MINIATURE_SCALE } : undefined}>
            <WidgetView node={widget} lang={lang} device={device} editable={false} />
          </div>
        </BuilderModeProvider>
      </div>
    </PanelSection>
  );
}
