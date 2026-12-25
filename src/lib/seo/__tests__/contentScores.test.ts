import { describe, expect, it } from "vitest";
import { EMPTY_TOTALS, type SearchTotals } from "@/lib/analytics/gscPerformance";
import type { PageMetrics } from "@/lib/analytics/gscPerformance.functions";
import { analyzeContent, ENGINE_VERSION } from "@/lib/seo/contentAnalysis";
import {
  comparableForValidity,
  contentPath,
  contentResults,
  parseScoreOverview,
  scoreBacklog,
  scoreKey,
  scoreRow,
  sortResults,
  trafficByPath,
  type ContentItem,
  type StoredScore,
} from "../contentScores";

const PERIOD = { startDate: "2026-11-25", endDate: "2026-12-22" };
const totals = (clicks: number, impressions: number, position: number | null = 5): SearchTotals =>
  impressions === 0 ? EMPTY_TOTALS : { clicks, impressions, ctr: clicks / impressions, position };
const metrics = (page: string, now: SearchTotals, before = now): PageMetrics => ({
  page,
  search: { current: now, previous: before },
  ai: { current: EMPTY_TOTALS, previous: EMPTY_TOTALS },
  discover: { current: EMPTY_TOTALS, previous: EMPTY_TOTALS },
});
const item = (id: string, over: Partial<ContentItem> = {}): ContentItem => ({
  kind: "post",
  id,
  title: { pl: id, en: "" },
  slug: id,
  path: `analizy/${id}`,
  publishedAt: "2026-01-10T08:00:00Z",
  updatedAt: "2026-02-01T08:00:00Z",
  noindex: false,
  ...over,
});
const stored = (score: number | null, over: Partial<StoredScore> = {}): StoredScore => ({
  score,
  previous: null,
  groups: { seo: score, aeo: score, geo: score, readability: score, trust: score },
  openChecks: 3,
  scoredAt: "2026-12-20T08:00:00Z",
  stale: false,
  ...over,
});
const scoresOf = (entries: Record<string, StoredScore>) =>
  new Map(
    Object.entries(entries).map(([id, score]) => [scoreKey({ kind: "post", id }, "pl"), score]),
  );

describe("zapis oceny", () => {
  it("bierze język, grupy i liczbę uwag z analizy, a wersję z silnika", () => {
    const analysis = analyzeContent({ lang: "pl", kind: "post", html: "<p>Krótki tekst.</p>" });
    const row = scoreRow({ kind: "post", id: "p1" }, analysis, "2026-12-01T10:00:00Z");
    expect(row).toMatchObject({
      entity_type: "post",
      entity_id: "p1",
      lang: "pl",
      engine_version: ENGINE_VERSION,
      content_updated_at: "2026-12-01T10:00:00Z",
    });
    expect(row.score).toBe(analysis.score);
    expect(row.open_checks).toBeGreaterThan(0);
    expect(row).not.toHaveProperty("tenant_id");
  });

  it("czyta przegląd z bazy, a obcy kształt odrzuca", () => {
    const map = parseScoreOverview([
      {
        entity_type: "post",
        entity_id: "p1",
        lang: "en",
        score: 71,
        previous_score: 60,
        seo: 80,
        aeo: null,
        geo: 50,
        readability: 70,
        trust: 90,
        open_checks: 4,
        scored_at: "2026-12-20T08:00:00Z",
        stale: true,
      },
    ]);
    expect(map.get("post/p1/en")).toMatchObject({ score: 71, previous: 60, stale: true });
    expect(() => parseScoreOverview([{ score: "71" }])).toThrow();
  });
});

describe("ruch treści", () => {
  it("łączy warianty tego samego adresu i waży pozycję wyświetleniami", () => {
    const map = trafficByPath([
      metrics("https://www.example.com/analizy/a/", totals(10, 300, 4)),
      metrics("https://example.com/analizy/a", totals(2, 100, 8)),
      metrics("https://example.com/", totals(5, 50)),
      metrics("nie-adres", totals(1, 1)),
    ]);
    expect(map.get("/analizy/a")?.search.current).toMatchObject({
      clicks: 12,
      impressions: 400,
      position: 5,
    });
    expect([...map.keys()]).toEqual(["/analizy/a", "/"]);
  });

  it("wersja angielska ma własny adres, a strona główna nie ma ścieżki", () => {
    expect(contentPath(item("a"), "en")).toBe("/en/analizy/a");
    expect(contentPath(item("h", { path: "" }), "en")).toBe("/en");
    expect(contentPath(item("h", { path: "" }), "pl")).toBe("/");
  });
});

describe("kolejki pracy", () => {
  const items = ["wide", "ready", "small", "down", "none"].map((id) => item(id));
  const young = item("young", { publishedAt: "2026-12-10T08:00:00Z" });
  const byPath = trafficByPath([
    metrics("https://example.com/analizy/wide", totals(40, 4000)),
    metrics("https://example.com/analizy/ready", totals(4, 100)),
    metrics("https://example.com/analizy/small", totals(4, 100)),
    metrics("https://example.com/analizy/down", totals(20, 3000), totals(200, 9000)),
  ]);
  const results = contentResults(
    [...items, young],
    "pl",
    scoresOf({ wide: stored(55), ready: stored(90), small: stored(55), down: stored(95) }),
    { byPath, period: PERIOD },
  );
  const queue = (id: string) => results.find((r) => r.item.id === id)?.queue;

  it("dzieli treści według oceny i ruchu naraz", () => {
    expect(queue("wide")).toBe("improve");
    expect(queue("ready")).toBe("promote");
    expect(queue("small")).toBe("steady");
    expect(queue("down")).toBe("losing");
    expect(queue("none")).toBe("unseen");
    expect(queue("young")).toBe("fresh");
  });

  it("bez danych z Google nie wymyśla kolejek", () => {
    const blind = contentResults(items, "pl", new Map(), null);
    expect(new Set(blind.map((r) => r.queue))).toEqual(new Set(["steady"]));
  });

  it("pomija język, w którym treść nie ma tytułu", () => {
    expect(contentResults(items, "en", new Map(), null)).toEqual([]);
  });

  it("sortuje w obie strony, a brak oceny zostawia na końcu", () => {
    const ids = (ascending: boolean) =>
      sortResults(results, "score", ascending).map((r) => r.score?.score ?? null);
    expect(ids(false)).toEqual([95, 90, 55, 55, null, null]);
    expect(ids(true)).toEqual([55, 55, 90, 95, null, null]);
  });
});

describe("porównywalne treści", () => {
  it("odrzuca zmienione w okresie, młode, noindex i nieaktualne oceny", () => {
    const items = [
      item("ok"),
      item("edited", { updatedAt: "2026-12-05T08:00:00Z" }),
      item("new", { publishedAt: "2026-12-05T08:00:00Z", updatedAt: "2026-12-05T08:00:00Z" }),
      item("hidden", { noindex: true }),
      item("old-score"),
      item("empty"),
    ];
    const scores = scoresOf({
      ok: stored(70),
      edited: stored(70),
      new: stored(70),
      hidden: stored(70),
      "old-score": stored(70, { stale: true }),
      empty: stored(null),
    });
    const results = contentResults(items, "pl", scores, { byPath: new Map(), period: PERIOD });
    expect(comparableForValidity(results, PERIOD)).toEqual([
      { score: 70, groups: stored(70).groups, clicks: 0 },
    ]);
  });
});

describe("zaległe oceny", () => {
  it("obejmuje brakujące i nieaktualne, osobno dla języka", () => {
    const both = item("both", { title: { pl: "A", en: "A" } });
    const backlog = scoreBacklog(
      [item("done"), both, item("stale"), item("empty")],
      scoresOf({
        done: stored(80),
        both: stored(80),
        stale: stored(80, { stale: true }),
        empty: stored(null),
      }),
    );
    expect(backlog.map((b) => [b.item.id, b.langs])).toEqual([
      ["both", ["en"]],
      ["stale", ["pl"]],
    ]);
  });
});
