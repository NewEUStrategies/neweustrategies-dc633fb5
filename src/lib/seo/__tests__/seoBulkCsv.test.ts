import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv/parseCsv";
import { readSeoBulkCsv, seoBulkToCsv } from "@/lib/seo/seoBulkCsv";
import { editSeoField, NO_CHANGES, type SeoBulkItem } from "@/lib/seo/seoBulkEdit";
import type { SeoContentRow } from "@/lib/seo/seoContentQuery";

const V1 = "2026-08-20T10:00:00.123456+00:00";
const V2 = "2026-08-21T10:00:00.000000+00:00";

function item(kind: "post" | "page", id: string, over: Partial<SeoContentRow> = {}): SeoBulkItem {
  return {
    kind,
    row: {
      id,
      slug: id,
      status: "published",
      updated_at: V1,
      title_pl: `Tytuł ${id}`,
      title_en: "",
      excerpt_pl: null,
      excerpt_en: null,
      cover_image_url: null,
      seo_title_pl: null,
      seo_title_en: null,
      seo_description_pl: null,
      seo_description_en: null,
      ...over,
    },
  };
}

const home = item("page", "home");
const blog = item("page", "analizy", { parent_id: "dzial" });
const section = item("page", "dzial");
const post = item("post", "wpis", {
  parent_page_id: "analizy",
  seo_title_pl: "=Tytuł; z „pułapką”, i przecinkiem",
  seo_description_pl: "-15% emisji",
});
const ALL = [home, section, blog, post];

const csv = (...lines: string[]) => lines.join("\n");
const HEADER = "id;seo_title_pl;seo_description_pl;updated_at";

describe("seoBulkToCsv", () => {
  it("niesie typ, id, ścieżkę, tytuł, cztery pola i wersję wiersza", () => {
    const text = seoBulkToCsv(ALL, ALL, { homepageId: "home", delimiter: ";" });
    const { header, rows } = parseCsv(text);
    expect(header).toEqual([
      "type",
      "id",
      "path",
      "title",
      "seo_title_pl",
      "seo_title_en",
      "seo_description_pl",
      "seo_description_en",
      "updated_at",
    ]);
    expect(rows.map((row) => row[2])).toEqual([
      "/",
      "/dzial",
      "/dzial/analizy",
      "/dzial/analizy/wpis",
    ]);
    // Ochrona przed formułą: arkusz nie wykona komórki zaczynającej się od „=".
    expect(rows[3]?.[4]).toBe("'=Tytuł; z „pułapką”, i przecinkiem");
  });

  it("pętla w drzewie stron nie zawiesza eksportu", () => {
    const looped = item("page", "a", { parent_id: "a" });
    expect(
      seoBulkToCsv([looped], [looped], { homepageId: null, delimiter: "," }).split("\n"),
    ).toHaveLength(2);
  });
});

describe("readSeoBulkCsv", () => {
  it.each([",", ";"] as const)(
    "eksport wczytany z powrotem (%s) niczego nie zmienia",
    (delimiter) => {
      const text = seoBulkToCsv(ALL, ALL, { homepageId: null, delimiter });
      expect(readSeoBulkCsv(`\uFEFF${text}`, ALL, NO_CHANGES)).toMatchObject({
        changed: 0,
        unchanged: 4,
        stale: [],
        unknown: [],
        tooLong: [],
      });
    },
  );

  it("różnice trafiają do zmian, pusta komórka znaczy „bez zmian”", () => {
    const result = readSeoBulkCsv(csv(HEADER, `wpis;Nowy tytuł;;${V1}`), ALL, NO_CHANGES);
    expect(result).toMatchObject({ changed: 1, unchanged: 0, stale: [] });
    expect(result?.changes.get("post-wpis")).toEqual({
      kind: "post",
      id: "wpis",
      base: V1,
      fields: { seo_title_pl: "Nowy tytuł" },
      problem: undefined,
    });
  });

  it("treść zapisana po eksporcie czeka jako konflikt, a nie nadpisuje po cichu", () => {
    const fresh = item("post", "wpis", { updated_at: V2 });
    const result = readSeoBulkCsv(csv(HEADER, `wpis;Z pliku;;${V1}`), [fresh], NO_CHANGES);
    expect(result).toMatchObject({ changed: 1, stale: ["post-wpis"] });
    expect(result?.changes.get("post-wpis")).toMatchObject({ base: V2, problem: "conflict" });
  });

  it("nieznane id i za długie wartości wracają z numerem wiersza pliku", () => {
    const result = readSeoBulkCsv(
      csv(HEADER, "obce;A;B;", "", `wpis;${"x".repeat(161)};Dobry opis;`),
      ALL,
      NO_CHANGES,
    );
    expect(result?.unknown).toEqual([2]);
    expect(result?.tooLong).toEqual([{ line: 4, field: "seo_title_pl", max: 160 }]);
    // Poprawne pole tego samego wiersza wchodzi.
    expect(result?.changes.get("post-wpis")?.fields).toEqual({ seo_description_pl: "Dobry opis" });
  });

  it("dopisuje się do zmian zrobionych ręcznie", () => {
    const manual = editSeoField(NO_CHANGES, post, "seo_title_en", "By hand", "widok");
    const result = readSeoBulkCsv(csv(HEADER, "wpis;Z pliku;;"), ALL, manual);
    expect(result?.changes.get("post-wpis")).toMatchObject({
      view: "widok",
      fields: { seo_title_en: "By hand", seo_title_pl: "Z pliku" },
    });
  });

  it("plik bez `id` albo bez żadnej kolumny SEO nie jest wczytywany", () => {
    expect(readSeoBulkCsv(csv("slug;seo_title_pl", "a;b"), ALL, NO_CHANGES)).toBeNull();
    expect(readSeoBulkCsv(csv("id;title", "a;b"), ALL, NO_CHANGES)).toBeNull();
    expect(readSeoBulkCsv("", ALL, NO_CHANGES)).toBeNull();
  });
});
