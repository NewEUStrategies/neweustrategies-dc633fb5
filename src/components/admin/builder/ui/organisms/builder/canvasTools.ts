import type { CanvasTools } from "@/components/builder/inlineEditContext";
import { Editable } from "@/components/builder/molecules/Editable";
import { ResizableBox, ResizableImage } from "@/components/builder/molecules/ResizeHandles";

/** Narzędzia edycji w miejscu, które kanwa podaje widokom widgetów. */
export const CANVAS_TOOLS: CanvasTools = { Editable, ResizableBox, ResizableImage };
