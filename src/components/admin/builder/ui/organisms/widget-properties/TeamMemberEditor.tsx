// Organism: widget „Członek zespołu".
import { ExpertCardEditor } from "./ExpertCardEditor";
import type { EditorProps } from "./shared";

export function TeamMemberEditor(props: Omit<EditorProps, "updateContent">) {
  return <ExpertCardEditor {...props} type="team-member" bioKey="bio" />;
}
