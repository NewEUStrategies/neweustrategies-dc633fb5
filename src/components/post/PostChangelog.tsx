// Publiczna „Historia zmian" wpisu: świadome wpisy redakcyjne (post_changelog)
// z RODZAJEM - aktualizacja, korekta albo sprostowanie (polityka korekt,
// /polityka-korekt). Renderuje się wyłącznie, gdy redakcja dodała wpisy -
// brak sekcji to brak szumu.
//
// DANE Z LOADERA, NIE Z `useQuery`. Wpisy przychodzą z rezolucji wpisu
// (`post_changelog(*)` osadzone w `POST_RESOLVE_SELECT`), więc sekcja jest
// w HTML-u z serwera - widzą ją wyszukiwarki i archiwa, a korekty w tym samym
// renderze trafiają do JSON-LD artykułu (`correction`). Dawny odczyt
// w komponencie na serwerze nie startował, więc SSR nie miał historii wcale.
import { History } from "lucide-react";
import { useId } from "react";
import { formatDateOnly } from "@/lib/i18n/format";
import { AppLink } from "@/components/atoms/AppLink";
import {
  POST_CHANGELOG_KIND_LABELS,
  changelogNote,
  type PostChangelogEntry,
} from "@/lib/content/postChangelog";

const HEADINGS = {
  pl: "Historia zmian",
  en: "Change history",
} as const;

const POLICY_LINK = {
  pl: { href: "/polityka-korekt", label: "Polityka korekt" },
  en: { href: "/en/polityka-korekt", label: "Corrections policy" },
} as const;

/** Korekta i sprostowanie są wyróżnione - czytelnik ma je zauważyć. */
function kindClass(kind: PostChangelogEntry["kind"]): string {
  return kind === "update"
    ? "bg-muted text-muted-foreground"
    : "bg-brand-ink/10 text-brand-ink ring-1 ring-brand-ink/30";
}

export function PostChangelog({
  entries,
  lang,
}: {
  entries: readonly PostChangelogEntry[];
  lang: "pl" | "en";
}) {
  const headingId = useId();
  if (entries.length === 0) return null;
  const policy = POLICY_LINK[lang];

  return (
    <section aria-labelledby={headingId} className="border-t border-border pt-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <h2 id={headingId} className="text-xs uppercase tracking-wide text-muted-foreground">
            {HEADINGS[lang]}
          </h2>
        </div>
        <AppLink
          href={policy.href}
          className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          {policy.label}
        </AppLink>
      </div>
      <ol className="space-y-2">
        {entries.map((entry) => (
          <li key={entry.id} className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
            <time
              dateTime={entry.entry_date}
              className="shrink-0 tabular-nums text-muted-foreground"
            >
              {formatDateOnly(entry.entry_date, lang)}
            </time>
            <span
              className={`inline-flex h-5 shrink-0 items-center rounded px-1.5 text-[11px] font-medium ${kindClass(entry.kind)}`}
            >
              {POST_CHANGELOG_KIND_LABELS[entry.kind][lang]}
            </span>
            <span className="min-w-0 flex-1 text-foreground/90">{changelogNote(entry, lang)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
