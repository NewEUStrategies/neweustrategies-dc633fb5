// Publiczna strona raportów rocznych (moduł przejrzystości, K11):
// /raport-roczny - przychody, koszty, wynik i odnośniki do sprawozdań za
// każdy zamknięty rok obrotowy.
//
// Dane z `transparency_annual_reports` (migracja 20261125120000), wyłącznie
// raporty opublikowane w panelu. Strona NIE liczy niczego, czego nie podała
// redakcja: wynik roku pokazujemy tylko wtedy, gdy znane są obie wielkości,
// a brak kwoty jest pokazywany jako brak, nie jako zero.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getRequestUrl } from "@/lib/seo/request";
import { activeLang } from "@/lib/seo/head";
import { buildContentHead } from "@/lib/seo/meta";
import { formatDateOnly, uiLang } from "@/lib/i18n/format";
import { holdCrawlerWithoutContent } from "@/lib/ssr/crawlerContentGate";
import { loadResilient, resilientCacheControl } from "@/lib/ssr/resilientLoad";
import { setCacheControlHeader } from "@/lib/http/responseHeaders";
import { LEGAL_ENTITY } from "@/lib/legal/entity";
import { assertTransparencySectionPublic } from "@/lib/transparency/visibility";
import { ANNUAL_REPORT_META, TRANSPARENCY_PAGE_PATHS } from "@/lib/transparency/meta";
import { annualReportsQueryOptions, NO_ANNUAL_REPORTS } from "@/lib/transparency/queries";
import {
  annualResult,
  formatPln,
  pickText,
  safeHttpsUrl,
  type AnnualReport,
  type TransparencyLang,
} from "@/lib/transparency/model";
import {
  TransparencyEmpty,
  TransparencyPageShell,
} from "@/components/transparency/TransparencyPageShell";

const COPY = {
  pl: {
    eyebrow: "Przejrzystość",
    year: (year: number) => `Rok obrotowy ${year}`,
    approved: "Sprawozdanie zatwierdzone",
    revenue: "Przychody ogółem",
    expenses: "Koszty ogółem",
    result: "Wynik",
    notProvided: "brak danych",
    financialStatement: "Sprawozdanie finansowe",
    activityReport: "Sprawozdanie z działalności",
    empty:
      "Raporty roczne publikujemy po zatwierdzeniu sprawozdania za dany rok obrotowy. Pierwszy rok obrotowy fundacji zakończył się 31 grudnia 2025 r.",
    fundingLink: "Źródła finansowania w podziale na lata",
    footnote:
      "Kwoty w złotych, według zatwierdzonego sprawozdania finansowego. Wiążący jest tekst sprawozdania, do którego prowadzi odnośnik przy danym roku.",
  },
  en: {
    eyebrow: "Transparency",
    year: (year: number) => `Financial year ${year}`,
    approved: "Statement approved",
    revenue: "Total revenue",
    expenses: "Total expenses",
    result: "Result",
    notProvided: "not provided",
    financialStatement: "Financial statement",
    activityReport: "Activity report",
    empty:
      "We publish annual reports once the statement for a financial year has been approved. The foundation's first financial year ended on 31 December 2025.",
    fundingLink: "Sources of funding by year",
    footnote:
      "Amounts in Polish zloty (PLN), according to the approved financial statement. The text of the statement linked for each year is binding.",
  },
} as const;

export const Route = createFileRoute("/raport-roczny")({
  loader: async ({ context }) => {
    // SEKCJA PRYWATNA = 404 (decyzja właściciela 2026-11-26): widzi ją
    // wyłącznie administrator w panelu, dopóki nie przełączy jej na publiczną
    // (`lib/transparency/visibility.ts`). Dane chroni też RLS.
    await assertTransparencySectionPublic(context.queryClient, "annual_reports");
    const { degraded } = await loadResilient(
      context.queryClient,
      annualReportsQueryOptions(),
      NO_ANNUAL_REPORTS,
    );
    if (import.meta.env.SSR || import.meta.env.DEV)
      setCacheControlHeader(resilientCacheControl(degraded));
    if (import.meta.env.SSR || import.meta.env.DEV) holdCrawlerWithoutContent(degraded);
    return { degraded };
  },
  head: () => {
    const url = getRequestUrl() || TRANSPARENCY_PAGE_PATHS.reports;
    const lang = activeLang(url);
    const meta = ANNUAL_REPORT_META[lang];
    return buildContentHead({
      url,
      lang,
      type: "website",
      title: `${meta.title} - ${LEGAL_ENTITY}`,
      description: meta.lead,
    });
  },
  component: AnnualReportsPage,
});

function Amount({ value, lang }: { value: number | null; lang: TransparencyLang }) {
  return value == null ? (
    <span className="text-muted-foreground">{COPY[lang].notProvided}</span>
  ) : (
    <span className="tabular-nums">{formatPln(value, lang)}</span>
  );
}

function ReportCard({ report, lang }: { report: AnnualReport; lang: TransparencyLang }) {
  const c = COPY[lang];
  const result = annualResult(report);
  const summary = pickText(report.summary_pl, report.summary_en, lang);
  const statement = safeHttpsUrl(report.financial_statement_url);
  const activity = safeHttpsUrl(report.activity_report_url);

  return (
    <section
      aria-labelledby={`raport-${report.fiscal_year}`}
      className="space-y-4 rounded-lg border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`raport-${report.fiscal_year}`} className="font-display text-xl">
          {c.year(report.fiscal_year)}
        </h2>
        {report.approved_on && (
          <p className="text-xs text-muted-foreground">
            {c.approved}: {formatDateOnly(report.approved_on, lang)}
          </p>
        )}
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">{c.revenue}</dt>
          <dd className="mt-0.5 text-base font-medium">
            <Amount value={report.revenue_total_pln} lang={lang} />
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">{c.expenses}</dt>
          <dd className="mt-0.5 text-base font-medium">
            <Amount value={report.expenses_total_pln} lang={lang} />
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">{c.result}</dt>
          <dd className="mt-0.5 text-base font-medium">
            <Amount value={result} lang={lang} />
          </dd>
        </div>
      </dl>
      {summary && <p className="whitespace-pre-line text-sm text-muted-foreground">{summary}</p>}
      {(statement || activity) && (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {statement && (
            <li>
              <a
                href={statement}
                rel="noopener noreferrer"
                target="_blank"
                className="text-brand-ink underline underline-offset-2"
              >
                {c.financialStatement}
              </a>
            </li>
          )}
          {activity && (
            <li>
              <a
                href={activity}
                rel="noopener noreferrer"
                target="_blank"
                className="text-brand-ink underline underline-offset-2"
              >
                {c.activityReport}
              </a>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function AnnualReportsPage() {
  const { i18n } = useTranslation();
  const lang: TransparencyLang = uiLang(i18n.language);
  const c = COPY[lang];
  const meta = ANNUAL_REPORT_META[lang];
  const { data: reports } = useSuspenseQuery(annualReportsQueryOptions());
  const list = reports ?? [];

  return (
    <TransparencyPageShell
      eyebrow={c.eyebrow}
      title={meta.title}
      lead={meta.lead}
      footnote={c.footnote}
    >
      {list.length === 0 ? (
        <TransparencyEmpty>{c.empty}</TransparencyEmpty>
      ) : (
        list.map((report) => <ReportCard key={report.id} report={report} lang={lang} />)
      )}
      <p className="text-sm">
        <Link
          to={TRANSPARENCY_PAGE_PATHS.funding}
          className="text-brand-ink underline underline-offset-2"
        >
          {c.fundingLink}
        </Link>
      </p>
    </TransparencyPageShell>
  );
}
