// Lokalny szkic zmian, których serwer nie przyjął z powodu konfliktu edycji.
//
// DLACZEGO ISTNIEJE. Po konflikcie redaktor musi wczytać najnowszą wersję wpisu,
// a odświeżenie strony kasowało wszystko, co napisał. Szkic trzyma WYŁĄCZNIE
// pola różne od wersji, na której redaktor pracował - dzięki temu nałożenie go
// na nową wersję nie cofa cudzych zmian w pozostałych polach.
import { blocksToPlainText } from "@/lib/blocks/clipboard";
import { htmlToPlainText } from "@/lib/sanitizePure";
import type { PostForm } from "../types";
import { buildPostPatch } from "./postPatch";

type PostPatch = ReturnType<typeof buildPostPatch>;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * Status i termin nie wchodzą do szkicu: przywrócenie tekstu nie może po cichu
 * opublikować ani zaplanować wpisu.
 */
const NOT_DRAFTED: ReadonlySet<string> = new Set(["status", "publish_at"]);

export type DraftFields = Partial<Omit<PostPatch, "status" | "publish_at">>;

export interface DraftTaxonomy {
  cats?: string[];
  tags?: string[];
  programs?: string[];
  regions?: string[];
}

export interface ConflictDraft {
  fields: DraftFields;
  taxonomy: DraftTaxonomy;
  savedAt: number;
}

/** Kolejność kluczy bez znaczenia: `jsonb` oddaje dokument z własną kolejnością. */
const canonical = (value: unknown): string =>
  JSON.stringify(value ?? null, (_key, v: unknown) =>
    isRecord(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  );
export const same = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);

/** Ta sama treść dwóch wersji wpisu (wszystkie pola, które edytor zapisuje). */
export function samePostContent(a: PostForm, b: PostForm): boolean {
  return same(buildPostPatch(a), buildPostPatch(b));
}

/** Pola formularza różne od wersji wyjściowej (bez statusu i terminu). */
export function changedPostFields(form: PostForm, clean: PostForm | null): DraftFields {
  const next = buildPostPatch(form);
  const base = clean ? buildPostPatch(clean) : null;
  const entries = (Object.keys(next) as (keyof PostPatch)[]).filter(
    (key) => !NOT_DRAFTED.has(key) && (base === null || !same(next[key], base[key])),
  );
  return Object.fromEntries(entries.map((key) => [key, next[key]])) as DraftFields;
}

/** Czego dotyczy szkic - do pokazania redaktorowi przed nałożeniem. */
export type DraftGroup = "titles" | "content" | "taxonomy" | "seo" | "settings";

export function conflictDraftGroups(draft: ConflictDraft): DraftGroup[] {
  const groups = new Set<DraftGroup>();
  for (const key of Object.keys(draft.fields)) {
    if (/^(title|excerpt|takeaways)_(pl|en)$/.test(key)) groups.add("titles");
    else if (/^(content_(pl|en)|blocks_data|builder_data)$/.test(key)) groups.add("content");
    else if (/^(seo_|og_|slug$)/.test(key)) groups.add("seo");
    else groups.add("settings");
  }
  if (Object.keys(draft.taxonomy).length > 0) groups.add("taxonomy");
  const order: DraftGroup[] = ["titles", "content", "taxonomy", "seo", "settings"];
  return order.filter((group) => groups.has(group));
}

/** Nowszy szkic wygrywa pole po polu; starsze, nierozstrzygnięte pola zostają. */
export function mergeConflictDrafts(
  older: ConflictDraft | null,
  newer: ConflictDraft,
): ConflictDraft {
  if (!older) return newer;
  return {
    fields: { ...older.fields, ...newer.fields },
    taxonomy: { ...older.taxonomy, ...newer.taxonomy },
    savedAt: newer.savedAt,
  };
}

export function isEmptyConflictDraft(draft: ConflictDraft): boolean {
  return Object.keys(draft.fields).length === 0 && Object.keys(draft.taxonomy).length === 0;
}

/** Zmiany ze szkicu, których nie ma jeszcze w podanej wersji wpisu. */
export function pendingConflictDraft(draft: ConflictDraft, current: PostForm): ConflictDraft {
  const now = buildPostPatch(current);
  const fields = Object.fromEntries(
    Object.entries(draft.fields).filter(
      ([key, value]) => key in now && !same(value, now[key as keyof PostPatch]),
    ),
  ) as DraftFields;
  return { ...draft, fields };
}

export function applyConflictDraft(form: PostForm, draft: ConflictDraft): PostForm {
  return { ...form, ...draft.fields } as PostForm;
}

// ── Magazyn ────────────────────────────────────────────────────────────────

/** Klucz per osoba: na wspólnym komputerze nikt nie dostaje cudzego tekstu. */
const storageKey = (userId: string, postId: string): string =>
  `nes.admin.postConflictDraft.${userId}.${postId}`;

/** Starszy szkic częściej dezorientuje, niż pomaga. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function readConflictDraft(userId: string, postId: string): ConflictDraft | null {
  if (typeof window === "undefined") return null;
  const key = storageKey(userId, postId);
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      isRecord(parsed) &&
      isRecord(parsed.fields) &&
      isRecord(parsed.taxonomy) &&
      typeof parsed.savedAt === "number" &&
      Date.now() - parsed.savedAt <= MAX_AGE_MS
    ) {
      return parsed as unknown as ConflictDraft;
    }
    window.localStorage.removeItem(key);
  } catch {
    // Brak magazynu albo uszkodzony wpis - edytor działa dalej bez szkicu.
  }
  return null;
}

/** `false` = przeglądarka nie przyjęła szkicu; interfejs musi to powiedzieć. */
export function writeConflictDraft(userId: string, postId: string, draft: ConflictDraft): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(storageKey(userId, postId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function removeConflictDraft(userId: string, postId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey(userId, postId));
  } catch {
    // jw.
  }
}

// ── Tekst do schowka ───────────────────────────────────────────────────────

const TEXT_FIELDS = [
  "title",
  "excerpt",
  "takeaways",
  "blocks",
  "content",
  "seo_title",
  "seo_description",
] as const;
export type DraftTextField = (typeof TEXT_FIELDS)[number];

const STRUCTURAL_KEYS: ReadonlySet<string> = new Set([
  "id",
  "kind",
  "type",
  "globalId",
  "style",
  "advanced",
]);
/** Wartości ustawień (kolory, liczby, tokeny) - nie są tekstem artykułu. */
const looksLikeProse = (value: string): boolean =>
  /\s/.test(value.trim()) || /^https?:/.test(value.trim());

/** Teksty dokumentu buildera w kolejności drzewa. */
function builderText(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string") {
    const text = htmlToPlainText(node);
    if (looksLikeProse(text)) out.push(text);
  } else if (Array.isArray(node)) {
    for (const child of node) builderText(child, out);
  } else if (isRecord(node)) {
    for (const [key, value] of Object.entries(node)) {
      if (!STRUCTURAL_KEYS.has(key)) builderText(value, out);
    }
  }
  return out;
}

/**
 * Czytelna treść szkicu: tytuły, zajawki, punkty i tekst artykułu, każda sekcja
 * z nagłówkiem od wołającego (tylko on zna język panelu).
 */
export function conflictDraftText(
  draft: ConflictDraft,
  label: (field: DraftTextField | "builder", lang: "pl" | "en" | null) => string,
): string {
  const { fields } = draft;
  const sections: string[] = [];
  const push = (heading: string, text: string) => {
    if (text.trim()) sections.push(`${heading}\n${text.trim()}`);
  };
  for (const lang of ["pl", "en"] as const) {
    for (const field of TEXT_FIELDS) {
      if (field === "blocks") {
        push(label(field, lang), blocksToPlainText(fields.blocks_data?.[lang]?.blocks ?? []));
      } else if (field === "takeaways") {
        push(
          label(field, lang),
          (fields[`takeaways_${lang}`] ?? []).map((item) => `- ${item}`).join("\n"),
        );
      } else {
        push(label(field, lang), htmlToPlainText(fields[`${field}_${lang}`]));
      }
    }
  }
  push(label("builder", null), builderText(fields.builder_data).join("\n\n"));
  return sections.join("\n\n");
}
