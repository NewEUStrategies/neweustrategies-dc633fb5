import { describe, expect, it } from "vitest";
import {
  POST_CHANGELOG_LIMIT,
  changelogNote,
  correctionJsonLd,
  normalizePostChangelog,
} from "../postChangelog";

const row = (overrides: Record<string, unknown>) => ({
  id: "x",
  entry_date: "2026-11-01",
  kind: "update",
  note_pl: "Notatka",
  note_en: null,
  created_at: "2026-11-01T10:00:00Z",
  created_by: "staff-uuid",
  tenant_id: "tenant-uuid",
  post_id: "post-uuid",
  ...overrides,
});

describe("normalizePostChangelog", () => {
  it("sortuje od najnowszego (data, potem chwila utworzenia) i odsiewa pola techniczne", () => {
    const out = normalizePostChangelog([
      row({ id: "old", entry_date: "2026-10-01" }),
      row({ id: "new-late", entry_date: "2026-11-02", created_at: "2026-11-02T12:00:00Z" }),
      row({ id: "new-early", entry_date: "2026-11-02", created_at: "2026-11-02T08:00:00Z" }),
    ]);
    expect(out.map((e) => e.id)).toEqual(["new-late", "new-early", "old"]);
    expect(Object.keys(out[0]).sort()).toEqual(["entry_date", "id", "kind", "note_en", "note_pl"]);
  });

  it("wiersz bez rodzaju (baza sprzed migracji) albo z obcym rodzajem jest aktualizacją", () => {
    const out = normalizePostChangelog([
      row({ id: "a", kind: undefined }),
      row({ id: "b", kind: "retraction" }),
      row({ id: "c", kind: "correction" }),
    ]);
    expect(Object.fromEntries(out.map((e) => [e.id, e.kind]))).toEqual({
      a: "update",
      b: "update",
      c: "correction",
    });
  });

  it("odcina do limitu i pomija wiersze bez treści albo bez daty", () => {
    const many = Array.from({ length: POST_CHANGELOG_LIMIT + 5 }, (_, i) =>
      row({ id: `r${i}`, entry_date: `2026-01-${String((i % 28) + 1).padStart(2, "0")}` }),
    );
    expect(normalizePostChangelog(many)).toHaveLength(POST_CHANGELOG_LIMIT);
    expect(
      normalizePostChangelog([row({ note_pl: "  ", note_en: "" }), row({ entry_date: null })]),
    ).toEqual([]);
    expect(normalizePostChangelog(null)).toEqual([]);
  });
});

describe("correctionJsonLd", () => {
  const entries = normalizePostChangelog([
    row({ id: "u", kind: "update", note_pl: "Nowe dane za Q3" }),
    row({ id: "c", kind: "correction", note_pl: "Było 12%, jest 21%", note_en: "Was 12%, is 21%" }),
    row({ id: "r", kind: "rectification", note_pl: "Sprostowanie spółki X" }),
  ]);

  it("wystawia wyłącznie korekty i sprostowania - aktualizacja nie jest poprawieniem błędu", () => {
    const nodes = correctionJsonLd(entries, "pl");
    expect(nodes).toHaveLength(2);
    expect(nodes.every((n) => n["@type"] === "CorrectionComment")).toBe(true);
    expect(nodes.map((n) => n.text)).toEqual([
      "Korekta: Było 12%, jest 21%",
      "Sprostowanie: Sprostowanie spółki X",
    ]);
    expect(nodes[0].datePublished).toBe("2026-11-01");
  });

  it("w EN bierze treść angielską z cofnięciem do polskiej", () => {
    const nodes = correctionJsonLd(entries, "en");
    expect(nodes.map((n) => n.text)).toEqual([
      "Correction: Was 12%, is 21%",
      "Rectification: Sprostowanie spółki X",
    ]);
    expect(changelogNote(entries[0], "en")).toBe("Nowe dane za Q3");
  });
});
