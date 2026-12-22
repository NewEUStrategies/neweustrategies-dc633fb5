// Wzmianki w treści czatu: z `@slug` członka kręgu powstaje jego nazwa.
// Slug spoza kręgu nie jest tu wzmianką i zostaje w tekście bez zmian.
import { splitMentions } from "@/lib/mentions/parse";

/** Slug (małymi literami) -> nazwa członka kręgu. */
export type MentionNames = ReadonlyMap<string, string>;

export type ChatMentionSegment = { kind: "text"; text: string } | { kind: "mention"; name: string };

/** Tekst -> tekst i wzmianki znanych osób; nieznane sklejają się z tekstem. */
export function splitKnownMentions(text: string, names: MentionNames): ChatMentionSegment[] {
  const out: ChatMentionSegment[] = [];
  let plain = "";
  for (const segment of splitMentions(text)) {
    const name = segment.kind === "mention" ? names.get(segment.slug) : undefined;
    if (name === undefined) {
      plain += segment.kind === "mention" ? segment.raw : segment.text;
      continue;
    }
    if (plain) out.push({ kind: "text", text: plain });
    plain = "";
    out.push({ kind: "mention", name });
  }
  if (plain) out.push({ kind: "text", text: plain });
  return out;
}

/** Treść z nazwami zamiast slugów, dla cytatów w jednej linii. */
export function plainMentionText(text: string, names: MentionNames | undefined): string {
  if (!names?.size || !text.includes("@")) return text;
  return splitKnownMentions(text, names)
    .map((segment) => (segment.kind === "text" ? segment.text : `@${segment.name}`))
    .join("");
}
