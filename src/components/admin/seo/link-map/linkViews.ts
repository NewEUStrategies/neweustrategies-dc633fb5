// Czyste widoki mapy linków: które treści i adresy pokazać w której zakładce.
import type { LinkedItem, LinkReport } from "@/lib/server/linkReport.server";
import type { LinkIssue } from "@/lib/seo/linkMap";
import { PILLAR_NORMS } from "@/lib/seo/contentAnalysis/norms";

export const VIEWS = ["broken", "redirect", "orphans", "pillars", "all"] as const;
export type LinkView = (typeof VIEWS)[number];

/** Adres do poprawy razem ze wszystkimi miejscami, w których stoi. */
export interface LinkTarget {
  path: string;
  moved: string | null;
  links: LinkIssue[];
}

/**
 * Według adresu, nie według tekstu: jeden zepsuty adres w dziesięciu treściach
 * to jedno przekierowanie, a nie dziesięć poprawek.
 */
export function byTarget(issues: readonly LinkIssue[], status: LinkIssue["status"]): LinkTarget[] {
  const targets = new Map<string, LinkTarget>();
  for (const issue of issues) {
    if (issue.status !== status) continue;
    const target = targets.get(issue.path) ?? { path: issue.path, moved: issue.moved, links: [] };
    target.links.push(issue);
    targets.set(issue.path, target);
  }
  return [...targets.values()].sort((a, b) => b.links.length - a.links.length);
}

/** Strona ukryta przed Google i strona główna nie potrzebują linków z treści. */
const isOrphan = (item: LinkedItem): boolean =>
  item.inbound === 0 && !item.inMenu && !item.noindex && item.path !== "";

export function itemsIn(items: readonly LinkedItem[], view: LinkView): LinkedItem[] {
  const shown =
    view === "orphans"
      ? items.filter(isOrphan)
      : view === "pillars"
        ? items.filter((item) => item.pillar)
        : [...items];
  // Bez linków zaczynamy od najnowszych: ich Google może jeszcze nie znać.
  return shown.sort(
    (a, b) =>
      a.inbound - b.inbound || (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") || 0,
  );
}

export const countIn = (report: LinkReport, view: LinkView): number =>
  view === "broken" || view === "redirect"
    ? byTarget(report.issues, view).length
    : itemsIn(report.items, view).length;

export function pillarProblems(
  item: Pick<LinkedItem, "inbound" | "updatedAt">,
  now = new Date(),
): Array<"few" | "old"> {
  const days = (now.getTime() - Date.parse(item.updatedAt)) / 86_400_000;
  return [
    ...(item.inbound < PILLAR_NORMS.minInbound ? (["few"] as const) : []),
    ...(days > PILLAR_NORMS.staleDays ? (["old"] as const) : []),
  ];
}
