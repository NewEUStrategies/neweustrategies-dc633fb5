// Szkic po konflikcie edycji. Trzy reguły, których złamanie kosztuje tekst albo
// cudzą pracę: szkic niesie wyłącznie zmienione pola, dokument `jsonb` z inną
// kolejnością kluczy to ten sam dokument, a kopia do schowka zawiera treść.
import { beforeEach, describe, expect, it } from "vitest";
import type { PostForm } from "../../types";
import {
  changedPostFields,
  conflictDraftGroups,
  conflictDraftText,
  mergeConflictDrafts,
  readConflictDraft,
  removeConflictDraft,
  samePostContent,
  writeConflictDraft,
  type ConflictDraft,
} from "../conflictDraft";

const paragraph = (html: string) => ({
  version: 1 as const,
  blocks: [{ id: "b1", type: "paragraph" as const, data: { html } }],
});

const base = {
  id: "p1",
  slug: "wpis",
  status: "draft",
  title_pl: "Tytuł",
  title_en: "Title",
  content_pl: "<p>Stara</p>",
  blocks_data: { pl: paragraph("<p>Stara</p>"), en: paragraph("") },
} as unknown as PostForm;

const draftOf = (fields: ConflictDraft["fields"], savedAt = Date.now()): ConflictDraft => ({
  fields,
  taxonomy: {},
  savedAt,
});

beforeEach(() => window.localStorage.clear());

describe("co trafia do szkicu", () => {
  it("tylko pola różne od wersji wyjściowej, nigdy status ani termin", () => {
    const edited: PostForm = {
      ...base,
      title_pl: "Nowy",
      status: "published",
      publish_at: "2026-09-01T10:00:00Z",
    };
    expect(changedPostFields(edited, base)).toEqual({ title_pl: "Nowy" });
  });

  it("ten sam dokument z inną kolejnością kluczy (jsonb) to nie zmiana", () => {
    const fromDb = {
      ...base,
      blocks_data: {
        en: { blocks: [{ data: { html: "" }, type: "paragraph", id: "b1" }], version: 1 },
        pl: {
          blocks: [{ data: { html: "<p>Stara</p>" }, type: "paragraph", id: "b1" }],
          version: 1,
        },
      },
    } as unknown as PostForm;
    expect(samePostContent(fromDb, base)).toBe(true);
    expect(changedPostFields(fromDb, base)).toEqual({});
  });

  it("nowszy szkic nie kasuje starszego, nierozstrzygniętego pola", () => {
    const merged = mergeConflictDrafts(draftOf({ title_pl: "A", title_en: "B" }), {
      ...draftOf({ title_pl: "C" }),
      taxonomy: { cats: ["c-1"] },
    });
    expect(merged.fields).toEqual({ title_pl: "C", title_en: "B" });
    expect(conflictDraftGroups(merged)).toEqual(["titles", "taxonomy"]);
  });
});

describe("magazyn szkicu", () => {
  it("oddaje zapisany szkic właścicielowi i kasuje go na żądanie", () => {
    const draft = draftOf({ title_pl: "A" });
    expect(writeConflictDraft("u1", "p1", draft)).toBe(true);
    expect(readConflictDraft("u1", "p1")).toEqual(draft);
    expect(readConflictDraft("u2", "p1")).toBeNull();
    removeConflictDraft("u1", "p1");
    expect(readConflictDraft("u1", "p1")).toBeNull();
  });

  it("wygasły albo uszkodzony wpis nie wraca do edytora", () => {
    writeConflictDraft("u1", "p1", draftOf({ title_pl: "A" }, Date.now() - 8 * 86_400_000));
    expect(readConflictDraft("u1", "p1")).toBeNull();
    window.localStorage.setItem("nes.admin.postConflictDraft.u1.p1", "{nie json");
    expect(readConflictDraft("u1", "p1")).toBeNull();
  });
});

describe("tekst do schowka", () => {
  it("niesie tytuł i treść bloków oraz kreatora bez identyfikatorów i ustawień", () => {
    const text = conflictDraftText(
      draftOf({
        title_pl: "Nowy tytuł",
        blocks_data: { pl: paragraph("<p>Nowy <b>akapit</b></p>"), en: paragraph("") },
        builder_data: {
          sections: [{ id: "sec-1", style: { bg: "a b c" }, text_pl: "Zdanie z kreatora" }],
        } as unknown as PostForm["builder_data"],
      }),
      (field, lang) => `[${field}${lang ? ` ${lang}` : ""}]`,
    );
    expect(text).toBe(
      "[title pl]\nNowy tytuł\n\n[blocks pl]\nNowy akapit\n\n[builder]\nZdanie z kreatora",
    );
  });

  it("jest pusty, gdy zmieniły się same ustawienia", () => {
    expect(conflictDraftText(draftOf({ read_minutes: 4 }), () => "x")).toBe("");
  });
});
