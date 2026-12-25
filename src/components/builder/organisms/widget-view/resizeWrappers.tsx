// Rozmiar obrazu i przycisku: na stronie sam zapisany wymiar, na kanwie także uchwyt.
// Uchwyty podaje kanwa (`CanvasTools`), więc nie jadą w paczce czytelnika.
import type { ComponentProps, CSSProperties } from "react";
import { useCanvasTools, type CanvasTools } from "../../inlineEditContext";

/** `fill`: bez wybranej szerokości cały wiersz zamiast szerokości napisu. */
export function boxStyle(
  width: number | undefined,
  height: number | undefined,
  fill = false,
): CSSProperties {
  return {
    position: "relative",
    display: "inline-flex",
    alignItems: "stretch",
    justifyContent: "stretch",
    width: width ? `${width}px` : fill ? "100%" : "auto",
    height: height ? `${height}px` : "auto",
    maxWidth: "100%",
    // Długi tekst obok nie ściska przycisku ani wybranej szerokości.
    flexShrink: 0,
    verticalAlign: "top",
  };
}

type Gated<Tool extends keyof CanvasTools> = { enabled: boolean } & ComponentProps<
  CanvasTools[Tool]
>;

export function ResizableImageWrap({ enabled, ...props }: Gated<"ResizableImage">) {
  const Tool = useCanvasTools()?.ResizableImage;
  return enabled && Tool ? <Tool {...props} /> : <>{props.children}</>;
}

export function ResizableBox({ enabled, ...props }: Gated<"ResizableBox">) {
  const Tool = useCanvasTools()?.ResizableBox;
  if (enabled && Tool) return <Tool {...props} />;
  const { widthPx, heightPx, children } = props;
  if (!widthPx && !heightPx) return <>{children}</>;
  return <div style={boxStyle(widthPx, heightPx)}>{children}</div>;
}
