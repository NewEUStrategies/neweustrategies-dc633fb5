// Cotygodniowe podsumowanie SEO: co w serwisie wymaga ręki. Czysty model bez
// sieci i bez napisów - tekst dokłada szablon wiadomości.
//
// BEZ LICZB Z GOOGLE. Panel pokazuje je dopiero po dodatkowym potwierdzeniu
// tożsamości, więc skrzynka e-mail nie może być drogą dookoła.
import type { LinkReport } from "@/lib/server/linkReport.server";
import type { AnalysisLang } from "./contentAnalysis/types";
import { DIGEST_MIN_DROP } from "./contentAnalysis/norms";
import { contentKey, GOOD_SCORE, type ContentItem } from "./contentScores";
import { byTarget, itemsIn, pillarProblems } from "./linkViews";

/** Ocena z ostatniego tygodnia i ostatnia wcześniejsza tej samej wersji silnika. */
export interface ScoreChange {
  /** `post/<id>` albo `page/<id>`. */
  key: string;
  lang: AnalysisLang;
  score: number;
  previous: number | null;
}

export type DigestNote =
  | { id: "places"; n: number }
  | { id: "score"; from: number; to: number; lang: AnalysisLang }
  | { id: "fresh"; score: number; lang: AnalysisLang }
  | { id: "few"; n: number }
  | { id: "old" };

export interface DigestRow {
  /** Adres z zepsutym linkiem nie ma edytora - prowadzi do ekranu przekierowań. */
  target: { path: string } | { item: ContentItem };
  notes: DigestNote[];
}

export const DIGEST_SECTIONS = ["broken", "dropped", "fresh", "pillars", "orphans"] as const;
export type DigestSectionId = (typeof DIGEST_SECTIONS)[number];

export interface DigestSection {
  id: DigestSectionId;
  total: number;
  /** Początek listy; całość jest w panelu. */
  rows: DigestRow[];
}

/** Wiadomość ma się zmieścić na jednym ekranie telefonu na sekcję. */
export const DIGEST_ROWS = 5;

const byDrop = (a: ScoreChange, b: ScoreChange) =>
  a.score - (a.previous ?? 0) - (b.score - (b.previous ?? 0));

export function weeklyDigest({
  report,
  changes,
  since,
  now,
}: {
  report: LinkReport;
  changes: readonly ScoreChange[];
  /** Pierwszy dzień tygodnia objętego podsumowaniem, RRRR-MM-DD. */
  since: string;
  now: Date;
}): DigestSection[] {
  const items = new Map(report.items.map((item) => [contentKey(item), item]));
  const scored = (
    keep: (change: ScoreChange, item: ContentItem) => boolean,
    note: (change: ScoreChange) => DigestNote,
  ): DigestRow[] =>
    [...changes].sort(byDrop).flatMap((change) => {
      const item = items.get(change.key);
      return item && !item.noindex && keep(change, item)
        ? [{ target: { item }, notes: [note(change)] }]
        : [];
    });
  const isFresh = (item: ContentItem) => (item.publishedAt ?? "").slice(0, 10) >= since;

  const all: Record<DigestSectionId, DigestRow[]> = {
    broken: byTarget(report.issues, "broken").map(({ path, links }) => ({
      target: { path },
      notes: [{ id: "places", n: links.length }],
    })),
    dropped: scored(
      ({ score, previous }) => previous !== null && previous - score >= DIGEST_MIN_DROP,
      ({ score, previous, lang }) => ({ id: "score", from: previous ?? score, to: score, lang }),
    ),
    fresh: scored(
      ({ score, previous }, item) => previous === null && isFresh(item) && score < GOOD_SCORE,
      ({ score, lang }) => ({ id: "fresh", score, lang }),
    ),
    pillars: itemsIn(report.items, "pillars").flatMap((item) => {
      const notes = pillarProblems(item, now).map((id): DigestNote =>
        id === "few" ? { id, n: item.inbound } : { id },
      );
      return notes.length > 0 ? [{ target: { item }, notes }] : [];
    }),
    orphans: itemsIn(report.items, "orphans").map((item) => ({ target: { item }, notes: [] })),
  };
  return DIGEST_SECTIONS.flatMap((id) =>
    all[id].length > 0 ? [{ id, total: all[id].length, rows: all[id].slice(0, DIGEST_ROWS) }] : [],
  );
}
