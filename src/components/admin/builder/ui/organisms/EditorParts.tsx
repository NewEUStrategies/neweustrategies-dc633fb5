// Własny edytor widgetu podzielony na zakładki „Treść” i „Styl”.
//
// Treść mówi, CO widget pokazuje i dokąd prowadzi, styl - JAK wygląda. Ten sam
// podział mają pola schematu (`SchemaField.tab`) i bloki CMS Gutenberg.
import { createContext, useContext, type ReactNode } from "react";

/** `all` = cały formularz naraz, poza zakładkami panelu. */
export type EditorPart = "all" | "content" | "style";

const PartContext = createContext<EditorPart>("all");

export const EditorPartProvider = PartContext.Provider;

/** `look` to sekcje (`PanelSection`) zakładki „Styl”. */
export function EditorParts({ look, children }: { look?: ReactNode; children: ReactNode }) {
  const part = useContext(PartContext);
  if (part === "style") return look;
  return (
    <div className="space-y-3">
      {children}
      {part === "all" ? look : null}
    </div>
  );
}
