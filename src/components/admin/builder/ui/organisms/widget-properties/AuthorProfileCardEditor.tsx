// Organizm: edytor widgetu `author-profile-card`. Wybór osoby i hydratacja są
// współdzielone z edytorem `team-member` (ExpertLinkPanel + @/lib/experts/
// hydration), żeby oba buildery zachowywały się identycznie. Pozostałe pola
// idą ze schematu (schema-driven), a podgląd na dole pokazuje dokładnie ten
// sam komponent, który renderuje kanwa i strona publiczna.
import type { WidgetNode, Json } from "@/lib/builder/types";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { ExpertLinkPanel } from "./ExpertLinkPanel";
import type { ExpertHydration } from "@/lib/experts/hydration";
import { linkedExpertPatch, ownFieldPatch } from "@/lib/experts/linkedExpert";
import { AuthorProfileCardWidget } from "@/components/builder/organisms/widget-view/AuthorProfileCardWidget";

interface Props {
  c: WidgetNode["content"];
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
}

export function AuthorProfileCardEditor({ c, lang, setContent }: Props) {
  const schema = WIDGET_SCHEMAS["author-profile-card"] ?? [];
  const authorId = typeof c.authorId === "string" ? c.authorId : "";
  const authorSlug = typeof c.authorSlug === "string" ? c.authorSlug : "";

  const applyHydration = (h: ExpertHydration) => {
    for (const [key, value] of Object.entries(linkedExpertPatch(c, h, "description"))) {
      setContent(key, value);
    }
  };

  const setField = (key: string, value: Json) => {
    setContent(key, value);
    for (const [own, list] of Object.entries(ownFieldPatch(c, key) ?? {})) setContent(own, list);
  };

  const clear = () => {
    setContent("authorId", "");
    setContent("authorSlug", "");
  };

  return (
    <div className="space-y-3">
      <ExpertLinkPanel
        lang={lang}
        authorId={authorId}
        authorSlug={authorSlug}
        onApply={applyHydration}
        onClear={clear}
      />

      {schema.map((f) => (
        <SchemaFieldControl key={f.key} field={f} lang={lang} content={c} setContent={setField} />
      ))}

      <div className="space-y-2 rounded-[6px] border border-border/60 bg-muted/20 p-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {lang === "pl" ? "Podgląd karty" : "Card preview"}
        </div>
        <div className="pointer-events-none">
          <AuthorProfileCardWidget
            node={{ id: "preview", kind: "widget", type: "author-profile-card", content: c }}
            lang={lang}
          />
        </div>
      </div>
    </div>
  );
}
