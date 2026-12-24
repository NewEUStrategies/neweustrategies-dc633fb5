// Publiczna strona źródeł finansowania (moduł przejrzystości, K11):
// /finansowanie. Sekcja prywatna do czasu upublicznienia przez administratora;
// dane strukturalne organizacji (schema.org) jej nie wskazują.
//
// Dane z `transparency_funding_sources` (migracja 20261125120000) - wyłącznie
// wiersze opublikowane w panelu /admin/transparency. LOADER rozgrzewa klucz,
// więc tabela jedzie w SSR: strona istnieje po to, żeby czytelnik, wyszukiwarka
// i rating przejrzystości zobaczyli liczby bez uruchamiania skryptów.
//
// Pusta lista jest LEGALNYM stanem (redakcja jeszcze nie opublikowała
// zestawienia) i ma własny komunikat odsyłający do statutu - strona nie
// udaje kompletności i nie pokazuje zer.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import { getRequestUrl } from "@/lib/seo/request";
import { activeLang } from "@/lib/seo/head";
import { buildContentHead } from "@/lib/seo/meta";
import { uiLang } from "@/lib/i18n/format";
import { holdCrawlerWithoutContent } from "@/lib/ssr/crawlerContentGate";
import { loadResilient, resilientCacheControl } from "@/lib/ssr/resilientLoad";
import { setCacheControlHeader } from "@/lib/http/responseHeaders";
import { LEGAL_ENTITY } from "@/lib/legal/entity";
import { assertTransparencySectionPublic } from "@/lib/transparency/visibility";
import { FUNDING_META, TRANSPARENCY_PAGE_PATHS } from "@/lib/transparency/meta";
import { fundingSourcesQueryOptions, NO_FUNDING_SOURCES } from "@/lib/transparency/queries";
import {
  FUNDING_SOURCE_TYPE_LABELS,
  formatPln,
  fundingDisplayName,
  groupFundingByYear,
  pickText,
  safeHttpsUrl,
  sharePercent,
  type TransparencyLang,
} from "@/lib/transparency/model";
import {
  TransparencyEmpty,
  TransparencyPageShell,
} from "@/components/transparency/TransparencyPageShell";

const COPY = {
  pl: {
    eyebrow: "Przejrzystość",
    intro:
      "Na tej stronie publikujemy źródła finansowania fundacji z nazwą darczyńcy, kwotą i celem wsparcia. Wpłaty osób prywatnych, które nie zgodziły się na ujawnienie nazwiska, pokazujemy jako anonimowe - z rodzajem źródła i kwotą.",
    year: (year: number) => `Rok obrotowy ${year}`,
    disclosedTotal: "Suma ujawnionych kwot",
    undisclosed: (n: number) =>
      n === 1 ? "1 pozycja bez ujawnionej kwoty" : `Pozycje bez ujawnionej kwoty: ${n}`,
    byType: "Struktura według rodzaju źródła",
    colSource: "Źródło",
    colType: "Rodzaj",
    colPurpose: "Cel wsparcia",
    colAmount: "Kwota",
    amountUndisclosed: "nieujawniona",
    generalSupport: "Działalność statutowa",
    sourceLink: "źródło",
    empty:
      "Zestawienie źródeł finansowania jest w przygotowaniu. Do czasu jego publikacji dozwolone źródła dochodów fundacji i jej majątek opisuje statut.",
    statuteLink: "Statut: majątek i dochody",
    reportsLink: "Raporty roczne z przychodami i kosztami",
    donateLink: "Wesprzyj fundację",
    footnote:
      "Kwoty w złotych. Zestawienie obejmuje pozycje opublikowane przez redakcję; dane księgowe za zamknięty rok obrotowy zawiera sprawozdanie finansowe w raporcie rocznym.",
  },
  en: {
    eyebrow: "Transparency",
    intro:
      "This page lists the foundation's sources of funding with the donor's name, the amount and the purpose of the support. Gifts from individuals who did not agree to have their name disclosed are shown as anonymous - with the source type and the amount.",
    year: (year: number) => `Financial year ${year}`,
    disclosedTotal: "Total of disclosed amounts",
    undisclosed: (n: number) =>
      n === 1 ? "1 item with an undisclosed amount" : `Items with an undisclosed amount: ${n}`,
    byType: "Breakdown by source type",
    colSource: "Source",
    colType: "Type",
    colPurpose: "Purpose",
    colAmount: "Amount",
    amountUndisclosed: "undisclosed",
    generalSupport: "Statutory activity",
    sourceLink: "source",
    empty:
      "The list of funding sources is being prepared. Until it is published, the statute describes the foundation's permitted sources of income and its assets.",
    statuteLink: "Statute: assets and income",
    reportsLink: "Annual reports with revenue and expenses",
    donateLink: "Support the foundation",
    footnote:
      "Amounts in Polish zloty (PLN). The list covers items published by the editorial team; the accounting figures for a closed financial year are in the financial statement in the annual report.",
  },
} as const;

export const Route = createFileRoute("/finansowanie")({
  loader: async ({ context }) => {
    // SEKCJA PRYWATNA = 404 (decyzja właściciela 2026-11-26): widzi ją
    // wyłącznie administrator w panelu, dopóki nie przełączy jej na publiczną
    // (`lib/transparency/visibility.ts`). Dane chroni też RLS.
    await assertTransparencySectionPublic(context.queryClient, "funding");
    const { degraded } = await loadResilient(
      context.queryClient,
      fundingSourcesQueryOptions(),
      NO_FUNDING_SOURCES,
    );
    if (import.meta.env.SSR || import.meta.env.DEV)
      setCacheControlHeader(resilientCacheControl(degraded));
    if (import.meta.env.SSR || import.meta.env.DEV) holdCrawlerWithoutContent(degraded);
    return { degraded };
  },
  head: () => {
    const url = getRequestUrl() || TRANSPARENCY_PAGE_PATHS.funding;
    const lang = activeLang(url);
    const meta = FUNDING_META[lang];
    return buildContentHead({
      url,
      lang,
      type: "website",
      title: `${meta.title} - ${LEGAL_ENTITY}`,
      description: meta.lead,
    });
  },
  component: FundingPage,
});

function FundingPage() {
  const { i18n } = useTranslation();
  const lang: TransparencyLang = uiLang(i18n.language);
  const c = COPY[lang];
  const meta = FUNDING_META[lang];
  const { data: sources } = useSuspenseQuery(fundingSourcesQueryOptions());
  const years = useMemo(() => groupFundingByYear(sources ?? []), [sources]);

  return (
    <TransparencyPageShell
      eyebrow={c.eyebrow}
      title={meta.title}
      lead={meta.lead}
      footnote={c.footnote}
    >
      <p className="text-sm text-muted-foreground">{c.intro}</p>

      {years.length === 0 ? (
        <TransparencyEmpty>{c.empty}</TransparencyEmpty>
      ) : (
        years.map((year) => (
          <section key={year.year} aria-labelledby={`rok-${year.year}`} className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`rok-${year.year}`} className="font-display text-xl">
                {c.year(year.year)}
              </h2>
              <p className="text-sm">
                <span className="text-muted-foreground">{c.disclosedTotal}: </span>
                <span className="font-medium tabular-nums">
                  {formatPln(year.disclosedTotal, lang)}
                </span>
              </p>
            </div>
            {year.undisclosedCount > 0 && (
              <p className="text-xs text-muted-foreground">
                {c.undisclosed(year.undisclosedCount)}
              </p>
            )}

            {year.byType.length > 0 && (
              <div className="rounded-lg border border-border bg-card p-4">
                <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {c.byType}
                </h3>
                <ul className="space-y-1.5 text-sm">
                  {year.byType.map((row) => (
                    <li key={row.type} className="flex items-baseline justify-between gap-3">
                      <span>{FUNDING_SOURCE_TYPE_LABELS[row.type][lang]}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatPln(row.total, lang)} ·{" "}
                        {sharePercent(row.total, year.disclosedTotal).toLocaleString(
                          lang === "en" ? "en-GB" : "pl-PL",
                        )}
                        %
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[36rem] text-sm">
                <thead className="bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {c.colSource}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {c.colType}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {c.colPurpose}
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      {c.colAmount}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {year.sources.map((source) => {
                    const link = safeHttpsUrl(source.source_url);
                    return (
                      <tr key={source.id} className="align-top">
                        <th scope="row" className="px-3 py-2 text-left font-medium">
                          {fundingDisplayName(source, lang)}
                          {link && (
                            <a
                              href={link}
                              rel="noopener noreferrer nofollow"
                              target="_blank"
                              className="ml-1.5 text-xs font-normal text-brand-ink underline underline-offset-2"
                            >
                              {c.sourceLink}
                            </a>
                          )}
                        </th>
                        <td className="px-3 py-2 text-muted-foreground">
                          {FUNDING_SOURCE_TYPE_LABELS[source.source_type][lang]}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {pickText(source.purpose_pl, source.purpose_en, lang) || c.generalSupport}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {source.amount_pln == null
                            ? c.amountUndisclosed
                            : formatPln(source.amount_pln, lang)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}

      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <li>
          <Link to="/statut" hash="majatek" className="text-brand-ink underline underline-offset-2">
            {c.statuteLink}
          </Link>
        </li>
        <li>
          <Link
            to={TRANSPARENCY_PAGE_PATHS.reports}
            className="text-brand-ink underline underline-offset-2"
          >
            {c.reportsLink}
          </Link>
        </li>
        <li>
          <Link to="/donate" className="text-brand-ink underline underline-offset-2">
            {c.donateLink}
          </Link>
        </li>
      </ul>
    </TransparencyPageShell>
  );
}
