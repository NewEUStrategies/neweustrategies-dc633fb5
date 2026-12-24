// Publiczna strona składu organów (moduł przejrzystości, K11):
// /rada-programowa - rada programowa, Zarząd Fundacji i Rada Fundacji.
//
// Audyt rynkowy (docs/audyt-ed13) wskazał „nagłówki zarządu i rady bez
// nazwisk": statut (/statut) opisuje KOMPETENCJE organów, a nie ich skład.
// Ta strona publikuje skład z tabeli `transparency_people` (migracja
// 20261125120000) - wyłącznie osoby opublikowane w panelu.
//
// Zdjęcia: stały rozmiar renderu 64x64 w atrybutach `width`/`height` (to
// rozmiar wyświetlenia kwadratowej miniatury z `object-cover`, a nie wymiar
// wewnętrzny pliku), `loading="lazy"` - miniatury nie są elementem LCP.
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import { getRequestUrl } from "@/lib/seo/request";
import { activeLang } from "@/lib/seo/head";
import { buildContentHead } from "@/lib/seo/meta";
import { formatDateOnly, uiLang } from "@/lib/i18n/format";
import { holdCrawlerWithoutContent } from "@/lib/ssr/crawlerContentGate";
import { loadResilient, resilientCacheControl } from "@/lib/ssr/resilientLoad";
import { setCacheControlHeader } from "@/lib/http/responseHeaders";
import { LEGAL_ENTITY } from "@/lib/legal/entity";
import { COUNCIL_META, TRANSPARENCY_PAGE_PATHS } from "@/lib/transparency/meta";
import { NO_TRANSPARENCY_PEOPLE, transparencyPeopleQueryOptions } from "@/lib/transparency/queries";
import {
  TRANSPARENCY_BODY_LABELS,
  groupPeopleByBody,
  pickText,
  safeHttpsUrl,
  type TransparencyLang,
  type TransparencyPerson,
} from "@/lib/transparency/model";
import {
  TransparencyEmpty,
  TransparencyPageShell,
} from "@/components/transparency/TransparencyPageShell";

const COPY = {
  pl: {
    eyebrow: "Przejrzystość",
    intro:
      "Publikujemy skład organów fundacji - Zarządu, który kieruje fundacją i reprezentuje ją na zewnątrz, oraz Rady Fundacji, która sprawuje nad nim nadzór - a także rady programowej. Kompetencje organów opisuje statut.",
    term: "Kadencja",
    since: "od",
    until: "do",
    profile: "Profil",
    empty:
      "Skład rady programowej i organów fundacji jest w przygotowaniu. Do czasu jego publikacji kompetencje organów opisuje statut.",
    footnote:
      "Decyzje redakcyjne podejmuje redakcja. Zasady wydawnicze opisują, jak chronimy niezależność publikacji.",
  },
  en: {
    eyebrow: "Transparency",
    intro:
      "We publish the membership of the foundation's governing bodies - the Management Board, which runs the foundation and represents it, and the Foundation Council, which supervises the Board - and of the programme council. The statute describes the powers of each body.",
    term: "Term",
    since: "from",
    until: "to",
    profile: "Profile",
    empty:
      "The membership of the programme council and the foundation's governing bodies is being prepared. Until it is published, the statute describes the powers of each body.",
    footnote:
      "Editorial decisions are taken by the editorial team. Our publishing principles describe how we protect the independence of our publications.",
  },
} as const;

export const Route = createFileRoute("/rada-programowa")({
  loader: async ({ context }) => {
    const { degraded } = await loadResilient(
      context.queryClient,
      transparencyPeopleQueryOptions(),
      NO_TRANSPARENCY_PEOPLE,
    );
    if (import.meta.env.SSR || import.meta.env.DEV)
      setCacheControlHeader(resilientCacheControl(degraded));
    if (import.meta.env.SSR || import.meta.env.DEV) holdCrawlerWithoutContent(degraded);
    return { degraded };
  },
  head: () => {
    const url = getRequestUrl() || TRANSPARENCY_PAGE_PATHS.council;
    const lang = activeLang(url);
    const meta = COUNCIL_META[lang];
    return buildContentHead({
      url,
      lang,
      type: "website",
      title: `${meta.title} - ${LEGAL_ENTITY}`,
      description: meta.lead,
    });
  },
  component: CouncilPage,
});

function termLabel(person: TransparencyPerson, lang: TransparencyLang): string | null {
  const c = COPY[lang];
  const start = person.term_start ? formatDateOnly(person.term_start, lang) : null;
  const end = person.term_end ? formatDateOnly(person.term_end, lang) : null;
  if (start && end) return `${c.term}: ${start} - ${end}`;
  if (start) return `${c.term}: ${c.since} ${start}`;
  if (end) return `${c.term}: ${c.until} ${end}`;
  return null;
}

function PersonCard({ person, lang }: { person: TransparencyPerson; lang: TransparencyLang }) {
  const c = COPY[lang];
  const photo = safeHttpsUrl(person.photo_url);
  const profile = safeHttpsUrl(person.profile_url);
  const role = pickText(person.role_pl, person.role_en, lang);
  const affiliation = pickText(person.affiliation_pl, person.affiliation_en, lang);
  const bio = pickText(person.bio_pl, person.bio_en, lang);
  const term = termLabel(person, lang);

  return (
    <li className="flex gap-4 rounded-lg border border-border bg-card p-4">
      {photo ? (
        <img
          src={photo}
          alt=""
          width={64}
          height={64}
          loading="lazy"
          decoding="async"
          className="h-16 w-16 shrink-0 rounded-full object-cover"
        />
      ) : null}
      <div className="min-w-0 space-y-1">
        <h3 className="font-display text-base leading-snug">{person.full_name}</h3>
        {role && <p className="text-sm">{role}</p>}
        {affiliation && <p className="text-sm text-muted-foreground">{affiliation}</p>}
        {term && <p className="text-xs text-muted-foreground">{term}</p>}
        {bio && <p className="pt-1 text-sm text-muted-foreground">{bio}</p>}
        {profile && (
          <a
            href={profile}
            rel="noopener noreferrer"
            target="_blank"
            className="inline-block pt-1 text-xs text-brand-ink underline underline-offset-2"
          >
            {c.profile}
          </a>
        )}
      </div>
    </li>
  );
}

function CouncilPage() {
  const { i18n } = useTranslation();
  const lang: TransparencyLang = uiLang(i18n.language);
  const c = COPY[lang];
  const meta = COUNCIL_META[lang];
  const { data: people } = useSuspenseQuery(transparencyPeopleQueryOptions());
  const groups = useMemo(() => groupPeopleByBody(people ?? []), [people]);

  return (
    <TransparencyPageShell
      eyebrow={c.eyebrow}
      title={meta.title}
      lead={meta.lead}
      footnote={c.footnote}
    >
      <p className="text-sm text-muted-foreground">{c.intro}</p>
      {groups.length === 0 ? (
        <TransparencyEmpty>{c.empty}</TransparencyEmpty>
      ) : (
        groups.map((group) => (
          <section key={group.body} aria-labelledby={`organ-${group.body}`} className="space-y-3">
            <h2 id={`organ-${group.body}`} className="font-display text-xl">
              {TRANSPARENCY_BODY_LABELS[group.body][lang]}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {group.people.map((person) => (
                <PersonCard key={person.id} person={person} lang={lang} />
              ))}
            </ul>
          </section>
        ))
      )}
    </TransparencyPageShell>
  );
}
