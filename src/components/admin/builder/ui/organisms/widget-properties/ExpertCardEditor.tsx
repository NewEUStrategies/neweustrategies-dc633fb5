// Organism: karta osoby (członek zespołu, karta autora). Wybrany profil eksperta
// wypełnia pola karty, a każde z nich redaktor może potem zmienić po swojemu.
import { asStr } from "@/lib/content-model/contentValue";
import type { ExpertHydration } from "@/lib/experts/hydration";
import { linkedExpertPatch, ownFieldPatch } from "@/lib/experts/linkedExpert";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import type { Json } from "@/lib/builder/types";
import { EditorParts, type EditorPart } from "../EditorParts";
import { SchemaGroups } from "../SchemaFields";
import { ExpertLinkPanel } from "./ExpertLinkPanel";
import type { EditorProps } from "./shared";

interface Props extends Omit<EditorProps, "updateContent"> {
  type: "team-member" | "author-profile-card";
  /** Pole karty, do którego trafia biogram z profilu. */
  bioKey: Parameters<typeof linkedExpertPatch>[2];
}

export function ExpertCardEditor({ c, lang, setContent, type, bioKey }: Props) {
  const applyHydration = (h: ExpertHydration) => {
    for (const [key, value] of Object.entries(linkedExpertPatch(c, h, bioKey))) {
      setContent(key, value);
    }
  };

  const setField = (key: string, value: Json) => {
    setContent(key, value);
    for (const [own, list] of Object.entries(ownFieldPatch(c, key) ?? {})) setContent(own, list);
  };

  const options = (part: EditorPart) => (
    <SchemaGroups
      nested
      part={part}
      fields={WIDGET_SCHEMAS[type] ?? []}
      content={c}
      lang={lang}
      setContent={setField}
    />
  );

  return (
    <EditorParts look={options("style")}>
      <ExpertLinkPanel
        lang={lang}
        authorId={asStr(c.authorId)}
        authorSlug={asStr(c.authorSlug)}
        onApply={applyHydration}
        onClear={() => {
          setContent("authorId", "");
          setContent("authorSlug", "");
        }}
      />
      {options("content")}
    </EditorParts>
  );
}
