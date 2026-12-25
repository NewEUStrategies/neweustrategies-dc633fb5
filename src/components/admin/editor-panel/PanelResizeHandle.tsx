// Prawa krawędź panelu: przeciąganie i strzałki zmieniają szerokość, dwuklik
// przywraca domyślną. `role="separator"` z wartościami - wzorzec „window
// splitter" z WAI-ARIA APG, więc działa także z klawiatury i czytnika ekranu.
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { PANEL_WIDTH } from "./useEditorPanel";

interface Props {
  width: number;
  onChange: (width: number) => void;
}

export function PanelResizeHandle({ width, onChange }: Props) {
  const { t } = useTranslation();
  const drag = useRef<{ x: number; width: number } | null>(null);
  const label = t("editorPanel.resize");

  const onKeyDown = (e: React.KeyboardEvent) => {
    const next = {
      ArrowLeft: width - PANEL_WIDTH.step,
      ArrowRight: width + PANEL_WIDTH.step,
      Home: PANEL_WIDTH.min,
      End: PANEL_WIDTH.max,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onChange(next);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={PANEL_WIDTH.min}
      aria-valuemax={PANEL_WIDTH.max}
      tabIndex={0}
      title={label}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onChange(PANEL_WIDTH.initial)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        drag.current = { x: e.clientX, width };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (start) onChange(start.width + e.clientX - start.x);
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      className="group/resize absolute inset-y-0 -right-2 z-10 flex w-3 cursor-col-resize touch-none items-center justify-center focus-visible:outline-none"
    >
      <span
        aria-hidden
        className="h-10 w-1 rounded-full bg-border transition-colors group-hover/resize:bg-brand group-focus-visible/resize:bg-brand"
      />
    </div>
  );
}
