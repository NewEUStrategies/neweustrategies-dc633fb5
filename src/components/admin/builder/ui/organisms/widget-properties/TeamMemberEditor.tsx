// Organism: team-member widget editor. Łączy kartę zespołu z profilem
// eksperta (author_profiles + profiles). Po wybraniu osoby dane są kopiowane
// do zawartości widgetu (photo/name/position/socials/bio), dzięki
// czemu edytor pozostaje spójny z resztą kreatora (schema-driven), a admin
// może dowolnie nadpisywać poszczególne pola.
//
// Wybór osoby i hydratację obsługują moduły współdzielone z widgetem
// `author-profile-card` (ExpertLinkPanel + @/lib/experts/hydration), żeby oba
// edytory nie rozjechały się w zachowaniu.
import type { WidgetNode, Json } from "@/lib/builder/types";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { ExpertLinkPanel } from "./ExpertLinkPanel";
import type { ExpertHydration } from "@/lib/experts/hydration";
import { linkedExpertPatch, ownFieldPatch } from "@/lib/experts/linkedExpert";

interface Props {
  c: WidgetNode["content"];
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
}

export function TeamMemberEditor({ c, lang, setContent }: Props) {
  const schema = WIDGET_SCHEMAS["team-member"] ?? [];

  const authorId = typeof c.authorId === "string" ? c.authorId : "";
  const authorSlug = typeof c.authorSlug === "string" ? c.authorSlug : "";

  const applyHydration = (h: ExpertHydration) => {
    for (const [key, value] of Object.entries(linkedExpertPatch(c, h, "bio"))) {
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
    </div>
  );
}
