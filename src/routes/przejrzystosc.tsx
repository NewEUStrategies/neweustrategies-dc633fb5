// Publiczny hub modułu przejrzystości instytucjonalnej (K11): /przejrzystosc.
//
// Strona statyczna - spis stron z danymi instytucjonalnymi i dokumentów
// wydawcy, każda pozycja z jednozdaniowym opisem tego, czego czytelnik tam
// szuka. Bez loadera: treść stoi w kodzie, a przełącznik widoczności sekcji
// prywatnych przychodzi z mapy ustawień, którą rozgrzewa korzeń.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { getRequestUrl } from "@/lib/seo/request";
import { activeLang } from "@/lib/seo/head";
import { buildContentHead } from "@/lib/seo/meta";
import { uiLang } from "@/lib/i18n/format";
import { LEGAL_ENTITY } from "@/lib/legal/entity";
import { TRANSPARENCY_HUB_META, TRANSPARENCY_PAGE_PATHS } from "@/lib/transparency/meta";
import { TransparencyPageShell } from "@/components/transparency/TransparencyPageShell";
import { isPathPubliclyVisible } from "@/lib/transparency/visibilityModel";
import { useTransparencyVisibility } from "@/lib/transparency/useTransparencyVisibility";

interface HubCard {
  href: string;
  title: { pl: string; en: string };
  body: { pl: string; en: string };
}

const SECTIONS: ReadonlyArray<{ heading: { pl: string; en: string }; cards: readonly HubCard[] }> =
  [
    {
      heading: { pl: "Dane instytucjonalne", en: "Institutional information" },
      cards: [
        {
          href: TRANSPARENCY_PAGE_PATHS.council,
          title: { pl: "Rada programowa i organy fundacji", en: "Council and governing bodies" },
          body: {
            pl: "Kto zasiada w Zarządzie, Radzie Fundacji i radzie programowej - z funkcjami, afiliacjami i kadencjami.",
            en: "Who sits on the Management Board, the Foundation Council and the programme council - with roles, affiliations and terms.",
          },
        },
        {
          href: TRANSPARENCY_PAGE_PATHS.funding,
          title: { pl: "Finansowanie i darczyńcy", en: "Funding and donors" },
          body: {
            pl: "Skąd pochodzą pieniądze: źródła finansowania w podziale na lata i rodzaje, z kwotami i celem wsparcia.",
            en: "Where the money comes from: sources of funding by year and type, with amounts and purpose.",
          },
        },
        {
          href: TRANSPARENCY_PAGE_PATHS.reports,
          title: { pl: "Raporty roczne", en: "Annual reports" },
          body: {
            pl: "Przychody, koszty i sprawozdania za każdy zamknięty rok obrotowy.",
            en: "Revenue, expenses and reports for every closed financial year.",
          },
        },
        {
          href: "/statut",
          title: { pl: "Statut i dane rejestrowe", en: "Statute and registration details" },
          body: {
            pl: "Cele statutowe, organy, majątek i dane z Krajowego Rejestru Sądowego.",
            en: "Statutory objectives, governing bodies, assets and National Court Register details.",
          },
        },
      ],
    },
    {
      heading: { pl: "Zasady publikacji", en: "How we publish" },
      cards: [
        {
          href: "/zasady-wydawnicze",
          title: { pl: "Zasady wydawnicze", en: "Publishing principles" },
          body: {
            pl: "Niezależność redakcyjna, weryfikacja źródeł, konflikty interesów i treści sponsorowane.",
            en: "Editorial independence, source verification, conflicts of interest and sponsored content.",
          },
        },
        {
          href: "/polityka-korekt",
          title: { pl: "Polityka korekt i sprostowań", en: "Corrections policy" },
          body: {
            pl: "Czym różni się aktualizacja od korekty i sprostowania, jak zgłosić błąd i jak oznaczamy zmiany.",
            en: "How an update differs from a correction and a rectification, how to report an error and how we label changes.",
          },
        },
        {
          href: "/przejrzystosc-ai",
          title: { pl: "Sztuczna inteligencja", en: "Artificial intelligence" },
          body: {
            pl: "Gdzie używamy narzędzi sztucznej inteligencji i jak oznaczamy treści.",
            en: "Where we use artificial intelligence tools and how we label content.",
          },
        },
      ],
    },
  ];

const EYEBROW = { pl: "Przejrzystość", en: "Transparency" } as const;
const FOOTNOTE = {
  pl: `Brakuje informacji, której szukasz? Napisz do nas - adres kontaktowy ${LEGAL_ENTITY} znajdziesz na stronie statutu.`,
  en: `Missing something you are looking for? Write to us - ${LEGAL_ENTITY}'s contact address is on the statute page.`,
} as const;

export const Route = createFileRoute("/przejrzystosc")({
  component: TransparencyHubPage,
  head: () => {
    const url = getRequestUrl() || TRANSPARENCY_PAGE_PATHS.hub;
    const lang = activeLang(url);
    const meta = TRANSPARENCY_HUB_META[lang];
    return buildContentHead({
      url,
      lang,
      type: "website",
      title: `${meta.title} - ${LEGAL_ENTITY}`,
      description: meta.lead,
    });
  },
});

function TransparencyHubPage() {
  const { i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const meta = TRANSPARENCY_HUB_META[lang];
  // Sekcje prywatne (decyzja właściciela 2026-11-26) nie mają karty: ich
  // strony odpowiadają 404-ką, dopóki administrator ich nie upubliczni.
  const visibility = useTransparencyVisibility();
  const sections = SECTIONS.map((section) => ({
    ...section,
    cards: section.cards.filter((card) => isPathPubliclyVisible(card.href, visibility)),
  })).filter((section) => section.cards.length > 0);

  return (
    <TransparencyPageShell
      eyebrow={EYEBROW[lang]}
      title={meta.title}
      lead={meta.lead}
      footnote={FOOTNOTE[lang]}
    >
      {sections.map((section) => (
        <section key={section.heading.pl} className="space-y-3">
          <h2 className="font-display text-xl">{section.heading[lang]}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {section.cards.map((card) => (
              <li key={card.href}>
                <Link
                  to={card.href}
                  className="block h-full rounded-lg border border-border bg-card p-4 transition-colors hover:border-brand-ink/40"
                >
                  <span className="font-display text-base">{card.title[lang]}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">
                    {card.body[lang]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </TransparencyPageShell>
  );
}
