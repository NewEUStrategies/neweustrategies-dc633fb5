import { describe, expect, it } from "vitest";
import type { LinkedItem, LinkReport } from "@/lib/server/linkReport.server";
import { DIGEST_ROWS, weeklyDigest, type ScoreChange } from "../weeklyDigest";

const NOW = new Date("2026-12-28T07:00:00Z");
const SINCE = "2026-12-21";

const item = (id: string, over: Partial<LinkedItem> = {}): LinkedItem => ({
  kind: "post",
  id,
  slug: id,
  path: `analizy/${id}`,
  title: { pl: id, en: "" },
  publishedAt: "2026-06-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  noindex: false,
  inbound: 4,
  inMenu: false,
  pillar: false,
  ...over,
});
const digest = (report: Partial<LinkReport>, changes: ScoreChange[] = []) =>
  weeklyDigest({
    report: { items: [], issues: [], waiting: 0, ...report },
    changes,
    since: SINCE,
    now: NOW,
  });
const change = (id: string, score: number, previous: number | null): ScoreChange => ({
  key: `post/${id}`,
  lang: "pl",
  score,
  previous,
});

describe("cotygodniowe podsumowanie", () => {
  it("zdrowy serwis nie ma o czym pisać", () => {
    expect(digest({ items: [item("a")] }, [change("a", 90, 88)])).toEqual([]);
  });

  it("zepsuty adres liczy się raz, z liczbą miejsc, a przekierowanie nie jest pilne", () => {
    const issue = (source: string, path: string, status: "broken" | "redirect") => ({
      source,
      lang: "pl" as const,
      path,
      anchor: "x",
      status,
      moved: status === "redirect" ? "/nowy" : null,
    });
    const [section, ...rest] = digest({
      items: [item("a"), item("b")],
      issues: [
        issue("post/a", "/nie-ma", "broken"),
        issue("post/b", "/nie-ma", "broken"),
        issue("post/b", "/stary", "redirect"),
      ],
    });
    expect(rest).toEqual([]);
    expect(section).toEqual({
      id: "broken",
      total: 1,
      rows: [{ target: { path: "/nie-ma" }, notes: [{ id: "places", n: 2 }] }],
    });
  });

  it("spadek oceny: od granicy, największy pierwszy, bez treści zdjętych i ukrytych", () => {
    const [section] = digest(
      { items: [item("a"), item("b"), item("c"), item("n", { noindex: true })] },
      [
        change("a", 75, 80),
        change("b", 50, 90),
        change("c", 86, 90),
        change("n", 10, 90),
        change("zdjęta", 10, 90),
      ],
    );
    expect(section.id).toBe("dropped");
    expect(section.rows.map(({ notes }) => notes[0])).toEqual([
      { id: "score", from: 90, to: 50, lang: "pl" },
      { id: "score", from: 80, to: 75, lang: "pl" },
    ]);
  });

  it("nowy tekst z niską oceną to nie spadek; stary tekst oceniony pierwszy raz - też nie nowość", () => {
    const sections = digest(
      {
        items: [
          item("nowy", { publishedAt: "2026-12-22T10:00:00Z" }),
          item("dobry", { publishedAt: "2026-12-22T10:00:00Z" }),
          item("stary"),
        ],
      },
      [change("nowy", 55, null), change("dobry", 92, null), change("stary", 40, null)],
    );
    expect(sections).toEqual([
      {
        id: "fresh",
        total: 1,
        rows: [
          {
            target: { item: expect.objectContaining({ id: "nowy" }) },
            notes: [{ id: "fresh", score: 55, lang: "pl" }],
          },
        ],
      },
    ]);
  });

  it("treści filarowe z brakami i osierocone; lista jest wycinkiem, liczba - całością", () => {
    const orphans = Array.from({ length: 8 }, (_, i) => item(`o${i}`, { inbound: 0 }));
    const sections = digest({
      items: [
        ...orphans,
        item("filar", { pillar: true, inbound: 1, updatedAt: "2026-01-01T00:00:00Z" }),
        item("filar-ok", { pillar: true }),
      ],
    });
    expect(sections.map(({ id, total, rows }) => [id, total, rows.length])).toEqual([
      ["pillars", 1, 1],
      ["orphans", 8, DIGEST_ROWS],
    ]);
    expect(sections[0].rows[0].notes).toEqual([{ id: "few", n: 1 }, { id: "old" }]);
  });
});
