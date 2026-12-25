// Edytor widgetu z rodzicem, który jak kanwa oddaje mu ostatni zapis.
import { useState, type ReactNode } from "react";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { WidgetGateRouter } from "@/test/widgetGateEnvironment";

interface EditorArgs {
  c: WidgetContent;
  lang: "pl" | "en";
  setContent: (key: string, value: Json) => void;
}

export function renderWidgetEditor(
  editor: (props: EditorArgs) => ReactNode,
  start: WidgetContent,
  lang: "pl" | "en" = "pl",
) {
  const written: Array<[string, Json]> = [];
  let current = start;
  function Host() {
    const [content, setContent] = useState(start);
    current = content;
    return editor({
      c: content,
      lang,
      setContent: (key, value) => {
        written.push([key, value]);
        setContent((prev) => ({ ...prev, [key]: value }));
      },
    });
  }
  const view = renderWithQueryClient(
    <WidgetGateRouter>
      <Host />
    </WidgetGateRouter>,
  );
  const writes = (key: string) => written.filter(([k]) => k === key).map(([, value]) => value);
  return {
    ...view,
    written,
    writes,
    last: (key: string) => writes(key).at(-1),
    get content() {
      return current;
    },
  };
}
