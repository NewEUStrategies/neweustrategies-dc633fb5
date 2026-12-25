// Zakładki mapy linków: co jest problemem, a co tylko brakiem linku.
import { describe, expect, it } from "vitest";
import type { LinkIssue } from "@/lib/seo/linkMap";
import type { LinkedItem } from "@/lib/server/linkReport.server";
import { byTarget, countIn, itemsIn, pillarProblems } from "../linkViews";

const item = (id: string, over: Partial<LinkedItem> = {}): LinkedItem => ({
  kind: "post",
  id,
  slug: id,
  path: `analizy/${id}`,
  title: { pl: id, en: id },
  updatedAt: "2026-06-01T00:00:00Z",
  publishedAt: "2026-01-01T00:00:00Z",
  noindex: false,
  inbound: 0,
  inMenu: false,
  pillar: false,
  ...over,
});
const issue = (source: string, path: string, over: Partial<LinkIssue> = {}): LinkIssue => ({
  source: `post/${source}`,
  lang: "pl",
  path,
  anchor: "raport",
  status: "broken",
  moved: null,
  ...over,
});

describe("byTarget", () => {
  it("łączy ten sam adres z wielu treści i zaczyna od najczęstszego", () => {
    const issues = [
      issue("a", "/raz"),
      issue("a", "/dwa"),
      issue("b", "/dwa"),
      issue("c", "/stary", { status: "redirect", moved: "/nowy" }),
    ];
    expect(byTarget(issues, "broken").map(({ path, links }) => [path, links.length])).toEqual([
      ["/dwa", 2],
      ["/raz", 1],
    ]);
    expect(byTarget(issues, "redirect")).toMatchObject([{ path: "/stary", moved: "/nowy" }]);
  });
});

describe("itemsIn", () => {
  it("osierocona jest tylko treść, do której nic nie prowadzi i którą Google ma znaleźć", () => {
    const items = [
      item("sam"),
      item("w-menu", { inMenu: true }),
      item("ukryty", { noindex: true }),
      item("glowna", { path: "" }),
      item("z-linkiem", { inbound: 1 }),
    ];
    expect(itemsIn(items, "orphans").map(({ id }) => id)).toEqual(["sam"]);
    expect(countIn({ items, issues: [], waiting: 0 }, "orphans")).toBe(1);
  });

  it("zaczyna od najsłabiej podlinkowanych, a wśród nich od najnowszych", () => {
    const items = [
      item("mocny", { inbound: 9 }),
      item("stary"),
      item("nowy", { publishedAt: "2026-05-01T00:00:00Z" }),
    ];
    expect(itemsIn(items, "all").map(({ id }) => id)).toEqual(["nowy", "stary", "mocny"]);
    expect(items[0].id).toBe("mocny");
  });
});

describe("pillarProblems", () => {
  const now = new Date("2026-06-02T00:00:00Z");
  it("wytyka za mało linków i zbyt dawną aktualizację, każde osobno", () => {
    expect(pillarProblems({ inbound: 0, updatedAt: "2026-06-01T00:00:00Z" }, now)).toEqual(["few"]);
    expect(pillarProblems({ inbound: 99, updatedAt: "2020-01-01T00:00:00Z" }, now)).toEqual([
      "old",
    ]);
    expect(pillarProblems({ inbound: 99, updatedAt: "2026-06-01T00:00:00Z" }, now)).toEqual([]);
  });
});
