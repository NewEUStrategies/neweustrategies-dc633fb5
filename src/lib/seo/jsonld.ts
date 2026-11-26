// Site-level JSON-LD builders for the GEO/AEO layer: Organization (knowledge
// panel / brand entity), WebSite + SearchAction (sitelinks search box) and a
// localized BreadcrumbList. Pure and framework-free - route head() functions
// serialize the returned graphs into <script type="application/ld+json">.
//
// Emission strategy follows Google's guidance: Organization + WebSite on the
// homepage (one strong entity signal instead of noise on every URL),
// BreadcrumbList on every content page from SSR loader data (the previous
// body-level emission only appeared after hydration, so crawlers never saw it).
import {
  SITE_DEFAULT_DESCRIPTION,
  absoluteUrl,
  siteAlternateName,
  siteName,
  type Lang,
} from "@/lib/seo/meta";
import { localizedPath } from "@/lib/i18n/localePath";
import type { BreadcrumbItem } from "@/lib/breadcrumbs";
import { homeLabel } from "@/lib/i18n/commonLabels";
import { eventAddressLine, type EventAddressParts } from "@/lib/events/eventAddress";
import type { OrganizationIdentity } from "@/lib/seo/organizationIdentity";
import {
  ALL_SECTIONS_PRIVATE,
  type TransparencySection,
  type TransparencyVisibility,
} from "@/lib/transparency/visibilityModel";

/**
 * Serialize a JSON-LD graph for embedding inside a <script> element. Plain
 * JSON.stringify is NOT safe there: user-authored content containing
 * "</script>" (or an HTML comment / CDATA opener) terminates the script
 * element early and everything after it parses as live HTML - stored XSS.
 * Escaping <, >, & as \uXXXX keeps the payload identical after JSON.parse
 * (crawlers see the same graph) while making element breakout impossible.
 * U+2028/U+2029 are escaped for legacy JS-parser compatibility.
 */
export function safeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003C")
    .replace(/>/g, "\\u003E")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export interface ContactPointInput {
  email?: string | null;
  telephone?: string | null;
  contactType?: string;
  areaServed?: string;
  availableLanguage?: readonly string[];
}

export interface OrganizationJsonLdInput {
  origin: string;
  lang: Lang;
  /** Social/profile URLs for entity disambiguation (sameAs). */
  sameAs?: readonly string[];
  /** Publisher logo (absolute URL preferred). */
  logoUrl?: string | null;
  description?: string | null;
  /** Optional customer/editorial contact point rendered in the footer. */
  contactPoint?: ContactPointInput | null;
  /**
   * Fakty rejestrowe wydawcy (adres, NIP, KRS/REGON, obszary eksperckie,
   * zdanie ujednoznaczniające) - `lib/seo/organizationIdentity.ts`. Podawane
   * wyłącznie na hoście kanonicznym marki; `null` = węzeł bez tych pól.
   */
  identity?: OrganizationIdentity | null;
  /**
   * Przełącznik sekcji przejrzystości (`lib/transparency/visibilityModel.ts`).
   * Brak = wszystkie prywatne, czyli żadnego pola polityk w węźle.
   */
  transparencyVisibility?: TransparencyVisibility;
}

/**
 * Strony modułu przejrzystości instytucjonalnej (K11) wskazywane z węzła
 * organizacji: schema.org `publishingPrinciples`, `correctionsPolicy`,
 * `ownershipFundingInfo` i `actionableFeedbackPolicy` (polityka korekt mówi,
 * jak zgłosić błąd). Trasy kodowe - istnieją niezależnie od bazy, więc węzeł
 * nigdy nie wskazuje adresu 404. Adres w języku węzła (`/en` dla EN).
 */
const TRANSPARENCY_POLICY_PATHS = {
  publishingPrinciples: "/zasady-wydawnicze",
  correctionsPolicy: "/polityka-korekt",
  ownershipFundingInfo: "/finansowanie",
  actionableFeedbackPolicy: "/polityka-korekt",
} as const;

/** Sekcja przejrzystości, od której widoczności zależy każde pole. */
const TRANSPARENCY_POLICY_SECTIONS: Record<
  keyof typeof TRANSPARENCY_POLICY_PATHS,
  TransparencySection
> = {
  publishingPrinciples: "publishing_principles",
  correctionsPolicy: "corrections_policy",
  ownershipFundingInfo: "funding",
  actionableFeedbackPolicy: "corrections_policy",
};

/** Pola tożsamości rejestrowej węzła Organization (puste, gdy brak faktów). */
function organizationIdentityFields(
  identity: OrganizationIdentity | null | undefined,
  lang: Lang,
  origin: string,
  visibility: TransparencyVisibility,
): Record<string, unknown> {
  if (!identity) return {};
  // Polityki wydawcy towarzyszą FAKTOM REJESTROWYM: tylko host kanoniczny
  // marki ma tożsamość wydawcy, a treść tych stron (dokumenty bazowe w kodzie)
  // opisuje właśnie tego wydawcę - inny najemca nie może się nimi podpisać.
  // Pole wskazuje stronę WYŁĄCZNIE upublicznionej sekcji: prywatna odpowiada
  // 404-ką (decyzja właściciela 2026-11-26), a węzeł nie może wskazywać 404.
  const policies = Object.fromEntries(
    (Object.keys(TRANSPARENCY_POLICY_PATHS) as Array<keyof typeof TRANSPARENCY_POLICY_PATHS>)
      .filter((property) => visibility[TRANSPARENCY_POLICY_SECTIONS[property]])
      .map((property) => [
        property,
        absoluteUrl(origin, localizedPath(TRANSPARENCY_POLICY_PATHS[property], lang)),
      ]),
  );
  return {
    ...policies,
    disambiguatingDescription: identity.disambiguation[lang],
    email: identity.email,
    telephone: identity.telephone,
    address: { "@type": "PostalAddress", ...identity.address },
    taxID: identity.taxId,
    identifier: identity.registryIds.map((id) => ({
      "@type": "PropertyValue",
      propertyID: id.propertyID,
      value: id.value,
    })),
    knowsAbout: [...identity.knowsAbout[lang]],
  };
}

/** Nazwy alternatywne: skrót serwisu i nazwy podmiotu - bez pustych i duplikatów. */
function organizationAlternateNames(
  origin: string,
  identity: OrganizationIdentity | null | undefined,
): string | string[] | null {
  const names = [siteAlternateName(origin), ...(identity?.alternateNames ?? [])]
    .map((name) => name.trim())
    .filter((name, index, all) => name && all.indexOf(name) === index);
  if (names.length === 0) return null;
  return names.length === 1 ? names[0] : names;
}

/**
 * NewsMediaOrganization node - the brand entity AI assistants and Google's
 * knowledge graph resolve the site to. `@id` gives other nodes a stable
 * reference target.
 */
export function organizationJsonLd(input: OrganizationJsonLdInput): Record<string, unknown> {
  // `sameAs` z panelu SEO wygrywa; bez niego - oficjalne profile z tożsamości
  // wydawcy (na produkcji pole panelu było puste, więc encja nie miała żadnego
  // `sameAs`, a to podstawowy sygnał łączenia marki z jej profilami).
  const fromSettings = (input.sameAs ?? []).filter(Boolean);
  const sameAs = fromSettings.length ? fromSettings : [...(input.identity?.profiles ?? [])];
  const alternateName = organizationAlternateNames(input.origin, input.identity);
  const cp = input.contactPoint;
  const contactPoint =
    cp && (cp.email || cp.telephone)
      ? {
          "@type": "ContactPoint",
          contactType: cp.contactType ?? "customer support",
          ...(cp.email ? { email: cp.email } : {}),
          ...(cp.telephone ? { telephone: cp.telephone } : {}),
          ...(cp.areaServed ? { areaServed: cp.areaServed } : {}),
          ...(cp.availableLanguage?.length ? { availableLanguage: [...cp.availableLanguage] } : {}),
        }
      : null;
  return {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    "@id": `${input.origin}/#organization`,
    // Encja marki i sygnał nazwy serwisu MUSZĄ podawać tę samą nazwę: dwie
    // różne nazwy w jednym grafie to dla knowledge graphu dwie encje.
    name: siteName(input.origin),
    ...(alternateName ? { alternateName } : {}),
    url: input.origin,
    description: input.description?.trim() || SITE_DEFAULT_DESCRIPTION[input.lang],
    ...organizationIdentityFields(
      input.identity,
      input.lang,
      input.origin,
      input.transparencyVisibility ?? ALL_SECTIONS_PRIVATE,
    ),
    ...(input.logoUrl ? { logo: { "@type": "ImageObject", url: input.logoUrl } } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...(contactPoint ? { contactPoint: [contactPoint] } : {}),
  };
}

export interface SiteNavigationItem {
  name: string;
  href: string;
}

/**
 * Adres pozycji nawigacji w języku renderu. Absolutny `http(s)://` zostaje bez
 * zmian (ta sama reguła co w `breadcrumbListJsonLd`); ścieżka względna jest
 * lokalizowana przez `localizedPath` - idempotentnie w OBU kierunkach, tak jak
 * w `breadcrumbListJsonLd`: w EN dostaje dokładnie jeden prefiks "/en" (nigdy
 * "/en/en"), w PL obcy prefiks jest zdejmowany ("/en/x" -> "/x"), a
 * powierzchnie nielokalizowane ("/admin", "/sitemap.xml") zostają, jakie są.
 * Query i fragment nie biorą udziału w decyzji o prefiksie.
 */
function navigationItemUrl(origin: string, href: string, lang: Lang): string {
  if (/^https?:\/\//i.test(href)) return href;
  const cut = href.search(/[?#]/);
  const path = cut === -1 ? href : href.slice(0, cut);
  const suffix = cut === -1 ? "" : href.slice(cut);
  return absoluteUrl(origin, `${localizedPath(path, lang)}${suffix}`);
}

/**
 * Która nawigacja jest opisywana: pełna mapa stopki albo wybrane, uporządkowane
 * sekcje główne (`lib/seo/primaryNavigation.ts`). Różnią się `@id` i nazwą
 * listy, żeby dwa grafy nigdy nie zlały się w jeden węzeł.
 */
type SiteNavigationKind = "footer" | "primary";

const NAVIGATION_LIST: Record<SiteNavigationKind, { id: string; name: Record<Lang, string> }> = {
  footer: { id: "footer-navigation", name: { pl: "Nawigacja stopki", en: "Footer navigation" } },
  primary: {
    id: "primary-navigation",
    name: { pl: "Główne sekcje serwisu", en: "Main site sections" },
  },
};

/**
 * SiteNavigationElement graph - ujawnia crawlerom kluczowe linki serwisu.
 * ItemList z ListItem o typie SiteNavigationElement jest wzorcem
 * rekomendowanym w schema.org do opisania nawigacji globalnej strony;
 * `position` niesie zaplanowaną kolejność.
 *
 * Hrefy to kanoniczne ścieżki BEZ prefiksu (`FOOTER_LINKS`) - są lokalizowane
 * per język renderu, tak jak w `breadcrumbListJsonLd`: graf z `inLanguage: "en"`
 * wskazuje adresy "/en/...", a nie wersje PL.
 */
export function siteNavigationJsonLd(
  origin: string,
  items: readonly SiteNavigationItem[],
  lang: Lang,
  kind: SiteNavigationKind = "footer",
): Record<string, unknown> {
  const list = NAVIGATION_LIST[kind];
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": `${origin}/#${list.id}`,
    name: list.name[lang],
    inLanguage: lang,
    itemListElement: items.map((item, i) => ({
      "@type": "SiteNavigationElement",
      position: i + 1,
      name: item.name,
      url: navigationItemUrl(origin, item.href, lang),
    })),
  };
}

/**
 * WebSite node with a SearchAction wired to the site search route - the markup
 * behind Google's sitelinks search box and a machine-readable entry point for
 * answer engines.
 */
export function webSiteJsonLd(origin: string, lang: Lang): Record<string, unknown> {
  // `name` to SYGNAŁ NAZWY SERWISU, który Google rysuje w osobnej linii nad
  // niebieskim linkiem - stąd bierze się go z redakcyjnego ustawienia, a nie
  // ze stałej. `alternateName` (skrót marki) emitujemy tylko gdy ustawiony:
  // pusty łańcuch w danych strukturalnych jest gorszy niż brak pola, bo
  // wygląda jak deklaracja "marka nie ma skrótu".
  const alternateName = siteAlternateName(origin);
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${origin}/#website`,
    name: siteName(origin),
    ...(alternateName ? { alternateName } : {}),
    url: origin,
    inLanguage: lang,
    publisher: { "@id": `${origin}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${origin}${localizedPath("/search", lang)}?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

/** Okruszki z co najmniej jedną pozycją poza stroną główną. */
export type BreadcrumbTrail = readonly [BreadcrumbItem, ...BreadcrumbItem[]];

/** Jeden `ListItem` okruszków - `item` jest w typie WYMAGANY, nie opcjonalny. */
export interface BreadcrumbListItemJsonLd {
  "@type": "ListItem";
  position: number;
  name: string;
  item: string;
}

export interface BreadcrumbListJsonLd {
  "@context": "https://schema.org";
  "@type": "BreadcrumbList";
  "@id": string;
  itemListElement: BreadcrumbListItemJsonLd[];
}

const ABSOLUTE_HTTP_URL = /^https?:\/\//i;

/**
 * Sama ścieżka adresu: bez originu, query i fragmentu. Okruszek wskazuje
 * STRONĘ, a nie jej wariant - `?page=2` czy `#sekcja` nie są poziomem
 * hierarchii, a ten sam adres musi wyjść z SSR (adres absolutny) i z renderu
 * klienta (sama ścieżka).
 */
function breadcrumbPath(href: string): string {
  if (ABSOLUTE_HTTP_URL.test(href)) {
    try {
      return new URL(href).pathname || "/";
    } catch {
      return "/";
    }
  }
  const cut = href.search(/[?#]/);
  const path = cut === -1 ? href : href.slice(0, cut);
  return path || "/";
}

/**
 * Adres okruszka w języku renderu. Zewnętrzny `http(s)://` zostaje bez zmian;
 * ścieżka wewnętrzna jest lokalizowana idempotentnie (EN dostaje dokładnie
 * jeden prefiks "/en", PL traci obcy) i doklejana do originu trasy.
 */
function breadcrumbItemUrl(origin: string, href: string, lang: Lang): string {
  if (ABSOLUTE_HTTP_URL.test(href)) return href;
  return absoluteUrl(origin, localizedPath(breadcrumbPath(href), lang));
}

/**
 * BreadcrumbList from the already-localized breadcrumb items. Hrefs are
 * canonical unprefixed paths - they are localized per the render language so
 * the EN page's breadcrumbs point at "/en/..." URLs.
 *
 * KAŻDY `ListItem` NOSI `item` - GWARANTUJE TO TEN BUILDER, NIE TRASA.
 * Search Console zgłasza „Brakujące pole item (w itemListElement)" i odrzuca
 * cały wynik z okruszkami. Naprawa z 2026-09-21 dała trasom OPCJONALNY
 * `selfPath`; profil organizacji (dodany później) i ręcznie składany graf
 * profilu autora go nie podały i znów wysłały ostatni okruszek bez adresu
 * (październik 2026: 10 adresów /organization/*). Dlatego teraz:
 *
 *  - `selfPath` jest WYMAGANY - kompilator nie przepuści trasy bez adresu
 *    bieżącej strony. Może być ścieżką albo pełnym adresem żądania; query
 *    i fragment są odcinane, prefiks języka normalizowany.
 *  - ostatni okruszek dostaje własny `href` albo adres bieżącej strony;
 *  - okruszek pośredni bez `href` (etykieta bez strony) jest pomijany,
 *    a pozycje są numerowane od nowa - lista bez dziury jest poprawna,
 *    lista z pozycją bez adresu jest odrzucana w całości;
 *  - graf dostaje `@id` (`<adres strony>#breadcrumbs`), do którego
 *    `CollectionPage.breadcrumb` odwołuje się zamiast sklejać adres sam.
 *
 * Google wymaga co najmniej dwóch `ListItem`. Trasa z niepustą listą
 * okruszków (`BreadcrumbTrail`) zawsze ją dostaje (strona główna + bieżąca),
 * a dla listy dowolnej długości builder zwraca `null`, gdy nie ma czego opisać.
 */
export function breadcrumbListJsonLd(
  items: BreadcrumbTrail,
  origin: string,
  lang: Lang,
  selfPath: string,
): BreadcrumbListJsonLd;
export function breadcrumbListJsonLd(
  items: readonly BreadcrumbItem[],
  origin: string,
  lang: Lang,
  selfPath: string,
): BreadcrumbListJsonLd | null;
export function breadcrumbListJsonLd(
  items: readonly BreadcrumbItem[],
  origin: string,
  lang: Lang,
  selfPath: string,
): BreadcrumbListJsonLd | null {
  // Pełny adres żądania i sama ścieżka dają ten sam wynik: origin zawsze
  // pochodzi z trasy, tak jak dla pozostałych okruszków.
  const selfUrl = absoluteUrl(origin, localizedPath(breadcrumbPath(selfPath), lang));
  const trail: BreadcrumbItem[] = [{ label: homeLabel(lang), href: "/" }, ...items];
  const last = trail.length - 1;
  const crumbs = trail.flatMap((crumb, i) => {
    const href = crumb.href?.trim();
    if (i === last) {
      return [
        { name: crumb.label.trim(), url: href ? breadcrumbItemUrl(origin, href, lang) : selfUrl },
      ];
    }
    if (!href || !crumb.label.trim()) return [];
    return [{ name: crumb.label.trim(), url: breadcrumbItemUrl(origin, href, lang) }];
  });
  if (crumbs.length < 2) return null;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "@id": `${selfUrl}#breadcrumbs`,
    itemListElement: crumbs.map((crumb, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: crumb.name,
      item: crumb.url,
    })),
  };
}

/** Jedno pytanie sesji Q&A w postaci nadającej się do markupu schema.org. */
export interface QaJsonLdQuestion {
  id: string;
  body: string;
  answer: string | null;
  authorName?: string | null;
  createdAt?: string | null;
  answeredAt?: string | null;
  upvotes?: number | null;
}

export interface QaSessionJsonLdInput {
  origin: string;
  lang: Lang;
  /** Kanoniczna ścieżka sesji, np. "/qa/moja-sesja" (bez prefiksu języka). */
  path: string;
  name: string;
  description?: string | null;
  questions: readonly QaJsonLdQuestion[];
  datePublished?: string | null;
  dateModified?: string | null;
}

/** Odpowiedź (Answer) jako węzeł schema.org - używana przez QAPage i FAQPage. */
function answerNode(q: QaJsonLdQuestion): Record<string, unknown> {
  return {
    "@type": "Answer",
    text: (q.answer ?? "").trim(),
    ...(q.answeredAt ? { dateCreated: q.answeredAt } : {}),
  };
}

/**
 * QAPage - właściwy typ dla sesji Q&A z wieloma pytaniami społeczności
 * (Google wymaga QAPage tam, gdzie pytania zadają użytkownicy; FAQPage jest
 * zarezerwowany dla treści redakcyjnych). Emitujemy wyłącznie pytania
 * z opublikowaną odpowiedzią - pytanie bez `acceptedAnswer`/`suggestedAnswer`
 * jest nieważne w rich results i psuje walidację całej strony.
 */
export function qaPageJsonLd(input: QaSessionJsonLdInput): Record<string, unknown> | null {
  const answered = input.questions.filter((q) => (q.answer ?? "").trim().length > 0);
  if (answered.length === 0) return null;
  const url = absoluteUrl(input.origin, localizedPath(input.path, input.lang));
  const [main, ...rest] = answered;
  const question = (q: QaJsonLdQuestion, accepted: boolean): Record<string, unknown> => ({
    "@type": "Question",
    "@id": `${url}#q-${q.id}`,
    name: q.body.trim().slice(0, 300),
    text: q.body.trim(),
    answerCount: 1,
    ...(typeof q.upvotes === "number" ? { upvoteCount: q.upvotes } : {}),
    ...(q.createdAt ? { dateCreated: q.createdAt } : {}),
    ...(q.authorName?.trim() ? { author: { "@type": "Person", name: q.authorName.trim() } } : {}),
    ...(accepted ? { acceptedAnswer: answerNode(q) } : { suggestedAnswer: answerNode(q) }),
  });
  return {
    "@context": "https://schema.org",
    "@type": "QAPage",
    "@id": `${url}#qapage`,
    url,
    inLanguage: input.lang,
    name: input.name,
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    ...(input.datePublished ? { datePublished: input.datePublished } : {}),
    ...(input.dateModified ? { dateModified: input.dateModified } : {}),
    isPartOf: { "@id": `${input.origin}/#website` },
    publisher: { "@id": `${input.origin}/#organization` },
    mainEntity: question(main, true),
    ...(rest.length ? { hasPart: rest.map((q) => question(q, true)) } : {}),
  };
}

export interface FaqJsonLdInput {
  origin: string;
  lang: Lang;
  path: string;
  items: ReadonlyArray<{ question: string; answer: string }>;
}

/**
 * FAQPage - dla redakcyjnych par pytanie/odpowiedź (np. podsumowanie sesji
 * przygotowane przez zespół). Zwraca null, gdy nie ma kompletnej pary.
 */
export function faqPageJsonLd(input: FaqJsonLdInput): Record<string, unknown> | null {
  const items = input.items
    .map((i) => ({ question: i.question.trim(), answer: i.answer.trim() }))
    .filter((i) => i.question.length > 0 && i.answer.length > 0);
  if (items.length === 0) return null;
  const url = absoluteUrl(input.origin, localizedPath(input.path, input.lang));
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    url,
    inLanguage: input.lang,
    mainEntity: items.map((i) => ({
      "@type": "Question",
      name: i.question.slice(0, 300),
      acceptedAnswer: { "@type": "Answer", text: i.answer },
    })),
  };
}

export interface QaListJsonLdInput {
  origin: string;
  lang: Lang;
  path: string;
  name: string;
  description?: string | null;
  sessions: ReadonlyArray<{ slug: string; title: string }>;
}

/**
 * CollectionPage + ItemList dla listy sesji Q&A - crawler dostaje z SSR
 * komplet adresów sesji zamiast listy renderowanej dopiero po hydracji.
 */
export function qaCollectionJsonLd(input: QaListJsonLdInput): Record<string, unknown> {
  const url = absoluteUrl(input.origin, localizedPath(input.path, input.lang));
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${url}#collection`,
    url,
    name: input.name,
    inLanguage: input.lang,
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    isPartOf: { "@id": `${input.origin}/#website` },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: input.sessions.map((s, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: s.title,
        url: absoluteUrl(input.origin, localizedPath(`/qa/${s.slug}`, input.lang)),
      })),
    },
  };
}

export interface PlatformLandingJsonLdInput {
  origin: string;
  lang: Lang;
  /** Kanoniczna ścieżka landingu (bez prefiksu języka), np. "/quiz". */
  path: string;
  name: string;
  description?: string | null;
  /** Absolutny adres promowanej platformy, np. "https://nes-quiz.com". */
  platformUrl: string;
  /** Nazwa aplikacji w markupie (WebApplication.name). */
  platformName: string;
  /** applicationCategory - domyślnie edukacyjna (quiz wiedzowy). */
  applicationCategory?: string;
}

/**
 * WebPage dla brandowanego landingu cross-promo drugiej platformy NES
 * (`/quiz` -> nes-quiz.com).
 *
 * Kanoniczny adres zostaje przy tej stronie: ma własną, unikalną treść (header,
 * panel udostępniania, stopka) i jest celem swoich własnych przycisków „udostępnij",
 * a canonical między domenami wyciąłby ją z indeksu. Zasługę za samą aplikację
 * dostaje `mainEntity` -> `WebApplication` pod adresem platformy: crawler i
 * silniki odpowiedzi widzą, czyja to aplikacja i gdzie żyje, bez oddawania
 * indeksowalności landingu.
 *
 * `WebApplication` (nie `Quiz`) świadomie: markup Quiz Google'a wymaga węzłów
 * `Question` w `hasPart`, a landing nie zna pytań - siedzą w iframe drugiej
 * platformy. Pusty węzeł Quiz to niekompletny rich result, `WebApplication` jest
 * poprawnym opisem tego, do czego strona prowadzi.
 */
export function platformLandingJsonLd(input: PlatformLandingJsonLdInput): Record<string, unknown> {
  const url = absoluteUrl(input.origin, localizedPath(input.path, input.lang));
  const description = input.description?.trim();
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: input.name,
    inLanguage: input.lang,
    ...(description ? { description } : {}),
    ...(input.origin
      ? {
          isPartOf: { "@id": `${input.origin}/#website` },
          publisher: { "@id": `${input.origin}/#organization` },
        }
      : {}),
    // Najważniejszy link wychodzący strony - to on, a nie canonical, przypisuje
    // aplikację jej własnej domenie.
    significantLink: input.platformUrl,
    mainEntity: {
      "@type": "WebApplication",
      name: input.platformName,
      url: input.platformUrl,
      applicationCategory: input.applicationCategory ?? "EducationalApplication",
      inLanguage: input.lang,
      ...(input.origin ? { publisher: { "@id": `${input.origin}/#organization` } } : {}),
    },
  };
}

/**
 * Jedno wydarzenie w postaci węzła schema.org Event - dla listy /events
 * i dla strony szczegółu.
 *
 * ADRES STRUKTURALNY JEST OPCJONALNY I DOKŁADANY, NIE ZAMIENIANY. `location`
 * jest nazwą miejsca („Centrum Kongresowe"), a pola adresowe pochodzą
 * z osobnych kolumn `events` (street_address … country). Wydarzenie, które ma
 * tylko nazwę miejsca, ZOSTAJE przy dzisiejszym markupie - dopisanie
 * `PostalAddress` nie może odebrać `Place` wydarzeniom, których nikt nie
 * uzupełnił.
 */
export interface EventsListJsonLdEvent extends EventAddressParts {
  slug: string;
  name: string;
  /** ISO 8601 (timestamptz z bazy). */
  startDate: string;
  endDate?: string | null;
  /** events.kind (webinar/briefing/ama/online/in_person/hybrid/...). */
  kind?: string | null;
  /** Miejsce fizyczne (events.location); brak = wydarzenie bez sali. */
  location?: string | null;
  image?: string | null;
  description?: string | null;
}

export interface EventsListJsonLdInput {
  origin: string;
  lang: Lang;
  path: string;
  name: string;
  description?: string | null;
  events: ReadonlyArray<EventsListJsonLdEvent>;
}

const ONLINE_MODE = "https://schema.org/OnlineEventAttendanceMode";
const OFFLINE_MODE = "https://schema.org/OfflineEventAttendanceMode";
const MIXED_MODE = "https://schema.org/MixedEventAttendanceMode";

// events.kind -> eventAttendanceMode. Rodzaje czysto zdalne (webinar/ama/
// online) i briefing (transmisja na żywo) są Online, in_person - Offline,
// hybrid - Mixed. Nieznane rodzaje (np. roundtable) niczego nie zgadują -
// markup bez trybu jest poprawny, kłamliwy tryb grozi karą za rich results.
const ATTENDANCE_MODE_BY_KIND: Record<string, string> = {
  webinar: ONLINE_MODE,
  ama: ONLINE_MODE,
  online: ONLINE_MODE,
  briefing: ONLINE_MODE,
  in_person: OFFLINE_MODE,
  hybrid: MIXED_MODE,
};

/**
 * `PostalAddress` albo `null`, gdy adresu strukturalnego nie ma.
 *
 * TO JEST JEDYNE MIEJSCE, W KTÓRYM ADRES STRUKTURALNY NAPRAWDĘ ZARABIA:
 * `location.address` jako `PostalAddress` kwalifikuje wydarzenie do wyniku
 * z mapą i adresem, czego tekstowy adres nie robi. Pole puste NIE WCHODZI do
 * węzła - `addressRegion: ""` jest dla walidatora błędem, nie brakiem danych.
 */
function postalAddressNode(parts: EventAddressParts): Record<string, unknown> | null {
  const entries: Array<[string, string]> = [
    ["streetAddress", parts.streetAddress?.trim() ?? ""],
    ["postalCode", parts.postalCode?.trim() ?? ""],
    ["addressLocality", parts.city?.trim() ?? ""],
    ["addressRegion", parts.region?.trim() ?? ""],
    ["addressCountry", parts.country?.trim() ?? ""],
  ];
  const filled = entries.filter(([, value]) => value !== "");
  if (filled.length === 0) return null;
  return { "@type": "PostalAddress", ...Object.fromEntries(filled) };
}

function publicEventNode(
  origin: string,
  lang: Lang,
  ev: EventsListJsonLdEvent,
): Record<string, unknown> {
  const url = absoluteUrl(origin, localizedPath(`/events/${ev.slug}`, lang));
  const mode = ev.kind ? ATTENDANCE_MODE_BY_KIND[ev.kind] : undefined;
  const physical = ev.location?.trim();
  const postal = postalAddressNode(ev);
  const location: Array<Record<string, unknown>> = [];
  // Nazwa miejsca jest wymagana przez `Place`, więc gdy organizator podał sam
  // adres bez nazwy sali, nazwą staje się adres w jednej linii - ta sama
  // reguła składania, którą widzi uczestnik na stronie wydarzenia.
  if (physical || postal !== null) {
    location.push({
      "@type": "Place",
      name: physical || eventAddressLine(ev),
      address: postal ?? physical,
    });
  }
  // Wydarzenia zdalne/hybrydowe: VirtualLocation wskazuje stronę wydarzenia -
  // właściwy link do transmisji stoi za bramką RSVP (get_event_access) i nigdy
  // nie trafia do publicznego markupu.
  if (mode === ONLINE_MODE || mode === MIXED_MODE) {
    location.push({ "@type": "VirtualLocation", url });
  }
  return {
    "@type": "Event",
    "@id": `${url}#event`,
    name: ev.name,
    url,
    startDate: ev.startDate,
    ...(ev.endDate ? { endDate: ev.endDate } : {}),
    // Oba wejścia (lista i strona szczegółu) czytają WYŁĄCZNIE wydarzenia
    // `status = 'published'`, więc „zaplanowane" jest jedyną wartością, która
    // nie kłamie. Odwołanie (`events.cancelled_at`) nie jest dziś w żadnym
    // z tych odczytów - w dniu, w którym wejdzie, wchodzi tu `EventCancelled`.
    eventStatus: "https://schema.org/EventScheduled",
    ...(mode ? { eventAttendanceMode: mode } : {}),
    ...(location.length > 0 ? { location: location.length === 1 ? location[0] : location } : {}),
    ...(ev.image ? { image: [ev.image] } : {}),
    inLanguage: lang,
    organizer: { "@id": `${origin}/#organization` },
  };
}

/**
 * Pojedynczy węzeł `Event` dla strony /events/$slug.
 *
 * DLACZEGO OSOBNA FUNKCJA, A NIE ELEMENT KOLEKCJI. Strona szczegółu jest
 * kanonicznym adresem wydarzenia, więc jej markup musi być samodzielnym
 * dokumentem `@context` - węzeł wyjęty z `ItemList` listy nie ma kontekstu
 * i crawler czyta go jako fragment. Kształt węzła jest DOKŁADNIE ten sam
 * (jedna funkcja `publicEventNode`), żeby lista i szczegół nie opisywały tego
 * samego wydarzenia dwoma różnymi zestawami pól.
 */
export function publicEventJsonLd(input: {
  origin: string;
  lang: Lang;
  event: EventsListJsonLdEvent;
}): Record<string, unknown> {
  const node = publicEventNode(input.origin, input.lang, input.event);
  const description = input.event.description?.trim();
  return {
    "@context": "https://schema.org",
    ...node,
    ...(description ? { description } : {}),
  };
}

/**
 * CollectionPage + ItemList pełnych węzłów Event dla listy /events - crawler
 * dostaje z SSR nazwy, daty, tryby uczestnictwa i adresy nadchodzących
 * wydarzeń (typ kwalifikujący się do rich results), zamiast listy widocznej
 * dopiero po hydratacji.
 */
export function eventsCollectionJsonLd(input: EventsListJsonLdInput): Record<string, unknown> {
  const url = absoluteUrl(input.origin, localizedPath(input.path, input.lang));
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${url}#collection`,
    url,
    name: input.name,
    inLanguage: input.lang,
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    isPartOf: { "@id": `${input.origin}/#website` },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: input.events.map((ev, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: publicEventNode(input.origin, input.lang, ev),
      })),
    },
  };
}
