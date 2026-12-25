// Organism: widget „Karta autora".
import { ExpertCardEditor } from "./ExpertCardEditor";
import type { EditorProps } from "./shared";

export function AuthorProfileCardEditor(props: Omit<EditorProps, "updateContent">) {
  return <ExpertCardEditor {...props} type="author-profile-card" bioKey="description" />;
}
