// Wzmianki w treści czatu: z `@slug` członka kręgu powstaje jego nazwa.
// Slug spoza kręgu nie jest tu wzmianką i zostaje w tekście bez zmian.
import { splitMentions } from "@/lib/mentions/parse";
import { splitMessageLinks, type MessageSegment } from "./messageLinks";

/** Slug (małymi literami) -> nazwa członka kręgu. */
export type MentionNames = ReadonlyMap<string, string>;

export type ChatMentionSegment = { kind: "text"; text: string } | { kind: "mention"; name: string };
export type ChatTextSegment = MessageSegment | ChatMentionSegment;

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

/** Treść wiadomości: adresy zostają całe (`/@slug` w adresie to nie wzmianka), reszta z nazwami. */
export function splitMessageText(text: string, names: MentionNames | undefined): ChatTextSegment[] {
  const parts = splitMessageLinks(text);
  if (!names?.size || !text.includes("@")) return parts;
  return parts.flatMap<ChatTextSegment>((part) =>
    part.kind === "text" ? splitKnownMentions(part.text, names) : part,
  );
}

/** Treść z nazwami zamiast slugów: cytat, podgląd, kopia i wiadomość przekazana dalej. */
export function plainMentionText(text: string, names: MentionNames | undefined): string {
  if (!names?.size || !text.includes("@")) return text;
  return splitMessageText(text, names)
    .map((part) =>
      part.kind === "text" ? part.text : part.kind === "link" ? part.raw : `@${part.name}`,
    )
    .join("");
}

// Trafienie wyszukiwarki zakreśla słowa znakami [[[ ]]], także w środku sluga
// ("@[[[anna]]]-nowak"). Granica przed "@" jak we wzorcu wzmianki.
const SNIPPET_MENTION = /(^|[^a-zA-Z0-9@._-])(@(?:[a-zA-Z0-9_-]|\[{3}|\]{3})+)/g;

/** Fragment z wyszukiwarki z nazwami zamiast slugów; zakreślenie obejmuje całą nazwę. */
export function snippetMentionText(snippet: string, names: MentionNames | undefined): string {
  if (!names?.size || !snippet.includes("@")) return snippet;
  return snippet.replace(SNIPPET_MENTION, (match, before: string, raw: string) => {
    const opened = raw.split("[[[").length;
    if (opened !== raw.split("]]]").length) return match;
    const slug = raw.replace(/\[{3}|\]{3}/g, "");
    const name = plainMentionText(slug, names);
    if (name === slug) return match;
    return `${before}${opened > 1 ? `[[[${name}]]]` : name}`;
  });
}
