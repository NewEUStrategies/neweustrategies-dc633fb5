// Bridge between the builder canvas (VisualCanvas → BuilderRenderer) and
// individual widget renderers so click-to-edit text/HTML edits made inside a
// contenteditable field on the canvas can flow back into the shared document
// store (`updateWidget`). Public renderer never provides this context, so
// widgets stay read-only outside the admin canvas.
//
// The editing tools themselves come through the same bridge: the public code
// only knows their types, so readers never download them.
import { createContext, useContext, type ReactNode } from "react";
import type { Editable } from "./molecules/Editable";
import type { ResizableBox, ResizableImage } from "./molecules/ResizeHandles";

export type InlineWidgetContentChange = (
  widgetId: string,
  key: string,
  value: string | number,
) => void;

/** Must be a stable object (`CANVAS_TOOLS`) - every widget on the canvas reads it. */
export interface CanvasTools {
  Editable: typeof Editable;
  ResizableBox: typeof ResizableBox;
  ResizableImage: typeof ResizableImage;
}

const InlineEditContext = createContext<InlineWidgetContentChange | null>(null);
const CanvasToolsContext = createContext<CanvasTools | null>(null);

export function InlineEditProvider({
  onContentChange,
  tools,
  children,
}: {
  onContentChange: InlineWidgetContentChange;
  tools: CanvasTools;
  children: ReactNode;
}) {
  return (
    <CanvasToolsContext.Provider value={tools}>
      <InlineEditContext.Provider value={onContentChange}>{children}</InlineEditContext.Provider>
    </CanvasToolsContext.Provider>
  );
}

export function useInlineWidgetEdit(): InlineWidgetContentChange | null {
  return useContext(InlineEditContext);
}

export function useCanvasTools(): CanvasTools | null {
  return useContext(CanvasToolsContext);
}
