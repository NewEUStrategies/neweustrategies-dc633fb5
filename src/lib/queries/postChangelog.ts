// Historia zmian wpisu (`post_changelog`) - rodzaje wpisów, normalizacja
// wierszy osadzonych w rezolucji wpisu i dane strukturalne korekt.
//
// RODZAJE (migracja 20261125120000, więz `post_changelog_kind_allowed`):
//   - update        - aktualizacja: nowe dane, nie błąd,
//   - correction    - korekta redakcyjna błędu merytorycznego,
//   - rectification - sprostowanie na wniosek (art. 31a Prawa prasowego).
// Polityka korekt (/polityka-korekt) opisuje je czytelnikowi tymi samymi
// słowami, a strona wpisu pokazuje rodzaj przy każdym wpisie.
//
// Czyste funkcje bez importów - testy w `__tests__/postChangelog.test.ts`.
//
// DLACZEGO W `lib/queries`, A NIE W `lib/content`. Normalizacja jest częścią
// rezolucji wpisu (`queries/public.ts`, rdzeń platformy - moduł 20), a bramka
// `platformCoreBoundary.gate` nie pozwala rdzeniowi importować modułów
// domenowych (`lib/content` to moduł 3). Moduł bez importów w rdzeniu
// zamyka tę zależność bez odwracania jej rejestrem.

export const POST_CHANGELOG_KINDS = ["update", "correction", "rectification"] as const;
export type PostChangelogKind = (typeof POST_CHANGELOG_KINDS)[number];

export const POST_CHANGELOG_KIND_LABELS: Record<PostChangelogKind, { pl: string; en: string }> = {
  update: { pl: "Aktualizacja", en: "Update" },
  correction: { pl: "Korekta", en: "Correction" },
  rectification: { pl: "Sprostowanie", en: "Rectification" },
};

/** Rodzaje, które są POPRAWIENIEM błędu - trafiają do `correction` w JSON-LD. */
const CORRECTIVE_KINDS: ReadonlySet<PostChangelogKind> = new Set(["correction", "rectification"]);

/** Ile wpisów historii jedzie z rezolucją wpisu (tyle pokazywała dawna sekcja). */
export const POST_CHANGELOG_LIMIT = 20;

export interface PostChangelogEntry {
  id: string;
  entry_date: string;
  kind: PostChangelogKind;
  note_pl: string;
  note_en: string | null;
}

export function isPostChangelogKind(value: unknown): value is PostChangelogKind {
  return typeof value === "string" && (POST_CHANGELOG_KINDS as readonly string[]).includes(value);
}

/**
 * Surowe wiersze osadzenia `post_changelog(*)` -> lista dla czytelnika:
 * najnowsze pierwsze (data wpisu, potem chwila utworzenia), najwyżej
 * `POST_CHANGELOG_LIMIT` pozycji, wyłącznie pola publiczne.
 *
 * Wiersz bez `kind` (baza sprzed migracji 20261125120000) albo z wartością
 * spoza listy jest AKTUALIZACJĄ - tak prezentowano dotąd każdy wpis, więc
 * front wdrożony przed migracją nie przypisze nikomu korekty, której nie było.
 * Pola techniczne (`created_by`, `tenant_id`) nie wychodzą poza tę funkcję,
 * więc nie trafiają do dehydratowanego stanu strony.
 */
export function normalizePostChangelog(rows: unknown): PostChangelogEntry[] {
  if (!Array.isArray(rows)) return [];
  const entries: Array<PostChangelogEntry & { created_at: string }> = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.entry_date !== "string") continue;
    const notePl = typeof row.note_pl === "string" ? row.note_pl : "";
    const noteEn = typeof row.note_en === "string" && row.note_en.trim() ? row.note_en : null;
    if (!notePl.trim() && !noteEn) continue;
    entries.push({
      id: row.id,
      entry_date: row.entry_date,
      kind: isPostChangelogKind(row.kind) ? row.kind : "update",
      note_pl: notePl,
      note_en: noteEn,
      created_at: typeof row.created_at === "string" ? row.created_at : "",
    });
  }
  return entries
    .sort(
      (a, b) =>
        b.entry_date.localeCompare(a.entry_date) || b.created_at.localeCompare(a.created_at),
    )
    .slice(0, POST_CHANGELOG_LIMIT)
    .map(({ created_at: _createdAt, ...entry }) => entry);
}

/** Treść wpisu w języku czytelnika z cofnięciem do drugiej wersji. */
export function changelogNote(entry: PostChangelogEntry, lang: "pl" | "en"): string {
  return lang === "en" ? entry.note_en || entry.note_pl : entry.note_pl || entry.note_en || "";
}

/**
 * Węzły schema.org `CorrectionComment` dla właściwości `correction` artykułu -
 * WYŁĄCZNIE korekty i sprostowania. Aktualizacja nie jest poprawieniem błędu
 * i oznaczenie jej jako korekty fałszowałoby sygnał wiarygodności w obie
 * strony. Rodzaj wpisu jest prefiksem tekstu, bo schema.org nie ma osobnego
 * typu dla sprostowania na wniosek.
 */
export function correctionJsonLd(
  entries: readonly PostChangelogEntry[],
  lang: "pl" | "en",
): Array<Record<string, unknown>> {
  return entries
    .filter((entry) => CORRECTIVE_KINDS.has(entry.kind))
    .map((entry) => ({
      "@type": "CorrectionComment",
      datePublished: entry.entry_date,
      text: `${POST_CHANGELOG_KIND_LABELS[entry.kind][lang]}: ${changelogNote(entry, lang)}`.trim(),
    }));
}
