import { describe, expect, it } from "vitest";
import {
  applySeoResults,
  dropSeoChange,
  editSeoField,
  mergeSavedRows,
  NO_CHANGES,
  rebaseSeoChanges,
  seoBulkBatches,
  seoBulkKey,
  settleSeoChange,
  type SeoBulkItem,
} from "@/lib/seo/seoBulkEdit";
import type { SeoContentRow } from "@/lib/seo/seoContentQuery";

const V1 = "2026-08-20T10:00:00.000000+00:00";
const V2 = "2026-08-20T11:00:00.000000+00:00";

function item(id: string, over: Partial<SeoContentRow> = {}): SeoBulkItem {
  return {
    kind: "post",
    row: {
      id,
      slug: id,
      status: "published",
      updated_at: V1,
      title_pl: id,
      title_en: id,
      excerpt_pl: null,
      excerpt_en: null,
      cover_image_url: null,
      seo_title_pl: "Zapisany tytuł",
      seo_description_pl: null,
      ...over,
    },
  };
}

const KEY = "post-a";

describe("editSeoField", () => {
  it("zapamiętuje pole i WERSJĘ wiersza z chwili pierwszej zmiany", () => {
    const first = editSeoField(NO_CHANGES, item("a"), "seo_title_pl", "Nowy", "widok");
    // Lista odświeżyła się w tle - wersja zmiany zostaje, inaczej zapis
    // nadpisałby cudzą pracę bez konfliktu.
    const next = editSeoField(first, item("a", { updated_at: V2 }), "seo_title_en", "New", "widok");
    expect(next.get(KEY)).toEqual({
      kind: "post",
      id: "a",
      base: V1,
      view: "widok",
      fields: { seo_title_pl: "Nowy", seo_title_en: "New" },
    });
  });

  it("powrót do zapisanej wartości wycofuje zmianę, także dla pustego pola", () => {
    const edited = editSeoField(NO_CHANGES, item("a"), "seo_title_pl", "Nowy");
    expect(editSeoField(edited, item("a"), "seo_title_pl", "Zapisany tytuł").size).toBe(0);
    expect(editSeoField(NO_CHANGES, item("a"), "seo_description_pl", null).size).toBe(0);
  });

  it("wyczyszczenie nadpisania to zmiana na `null`", () => {
    const cleared = editSeoField(NO_CHANGES, item("a"), "seo_title_pl", null);
    expect(cleared.get(KEY)?.fields).toEqual({ seo_title_pl: null });
  });
});

describe("settleSeoChange", () => {
  it("odstęp na końcu żyje w trakcie pisania, a po wyjściu z pola znika", () => {
    const typing = editSeoField(NO_CHANGES, item("a"), "seo_title_pl", "Zapisany tytuł ");
    expect(typing.get(KEY)?.fields.seo_title_pl).toBe("Zapisany tytuł ");
    expect(settleSeoChange(typing, item("a")).size).toBe(0);
  });

  it("sprowadza tekst do jednej linii", () => {
    const pasted = editSeoField(NO_CHANGES, item("a"), "seo_description_pl", " Pierwsza\n druga ");
    expect(settleSeoChange(pasted, item("a")).get(KEY)?.fields).toEqual({
      seo_description_pl: "Pierwsza druga",
    });
  });
});

describe("zapis porcjami", () => {
  it("dzieli dowolną liczbę zmian na porcje po 50 i niczego nie gubi", () => {
    let changes = NO_CHANGES;
    for (let index = 0; index < 120; index += 1) {
      changes = editSeoField(changes, item(`p${index}`), "seo_title_pl", `Tytuł ${index}`);
    }
    const batches = seoBulkBatches(changes);
    expect(batches.map((batch) => batch.length)).toEqual([50, 50, 20]);
    expect(new Set(batches.flat().map((entry) => entry.id)).size).toBe(120);
  });

  it("ładunek niesie wersję wiersza i oczyszczone wartości", () => {
    const changes = editSeoField(NO_CHANGES, item("a"), "seo_title_pl", " Nowy  tytuł ");
    expect(seoBulkBatches(changes)).toEqual([
      [{ kind: "post", id: "a", baseUpdatedAt: V1, fields: { seo_title_pl: "Nowy tytuł" } }],
    ]);
  });

  it("zapisane znikają, odrzucone zostają z powodem", () => {
    let changes = editSeoField(NO_CHANGES, item("a"), "seo_title_pl", "A");
    changes = editSeoField(changes, item("b"), "seo_title_pl", "B");
    const after = applySeoResults(changes, [
      { kind: "post", id: "a", status: "saved", updatedAt: V2 },
      { kind: "post", id: "b", status: "conflict" },
    ]);
    expect([...after.keys()]).toEqual(["post-b"]);
    expect(after.get("post-b")?.problem).toBe("conflict");
    // Konflikt nie leci drugi raz sam z siebie - czeka na decyzję.
    expect(seoBulkBatches(after)).toEqual([]);
  });

  it("„użyj mojej wersji” przenosi zmianę na bieżącą wersję wiersza", () => {
    const changes = applySeoResults(editSeoField(NO_CHANGES, item("a"), "seo_title_pl", "Moja"), [
      { kind: "post", id: "a", status: "conflict" },
    ]);
    const rebased = rebaseSeoChanges(changes, [item("a", { updated_at: V2 }), item("b")]);
    expect(seoBulkBatches(rebased)[0]?.[0]).toMatchObject({
      baseUpdatedAt: V2,
      fields: { seo_title_pl: "Moja" },
    });
  });

  it("odrzucenie usuwa zmianę jednej treści", () => {
    const changes = editSeoField(NO_CHANGES, item("a"), "seo_title_pl", "A");
    expect(dropSeoChange(changes, item("a")).size).toBe(0);
  });
});

describe("mergeSavedRows", () => {
  it("podmienia wartości i wersję tylko zapisanych wierszy właściwego rodzaju", () => {
    const rows = [item("a").row, item("b").row];
    const changes = editSeoField(
      editSeoField(NO_CHANGES, item("a"), "seo_title_pl", "A"),
      item("b"),
      "seo_title_pl",
      "B",
    );
    const batch = seoBulkBatches(changes)[0] ?? [];
    const results = [
      { kind: "post", id: "a", status: "saved", updatedAt: V2 },
      { kind: "post", id: "b", status: "error" },
    ] as const;
    const merged = mergeSavedRows("post", rows, batch, results);
    expect(merged[0]).toMatchObject({ seo_title_pl: "A", updated_at: V2 });
    expect(merged[1]).toBe(rows[1]);
    expect(mergeSavedRows("page", rows, batch, results)[0]).toBe(rows[0]);
  });
});

it("klucz rozróżnia wpis i stronę o tym samym id", () => {
  expect(seoBulkKey({ kind: "page", id: "a" })).not.toBe(seoBulkKey({ kind: "post", id: "a" }));
});
