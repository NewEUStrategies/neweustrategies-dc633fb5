// Serializowalna treść dokumentu (ikony jako nazwy, nie komponenty). Jedno
// źródło prawdy dla publicznej strony /zasady-wydawnicze oraz dla
// wersjonowania w /admin/versions.
//
// ZAKRES: MODUŁ PRZEJRZYSTOŚCI INSTYTUCJONALNEJ (K11). SEKCJA PRYWATNA
// (decyzja właściciela 2026-11-26: „nie prowadzimy aktualnie") - strona
// /zasady-wydawnicze odpowiada 404-ką, dopóki administrator jej nie
// upubliczni w /admin/transparency; tekst jest projektem do zatwierdzenia
// w /admin/versions. Po upublicznieniu strona jest celem `publishingPrinciples`
// w danych strukturalnych organizacji. Opisuje reguły, które serwis już
// egzekwuje w kodzie - dwupoziomowe oznaczenie treści sponsorowanej
// (etykieta + dane strukturalne, `lib/content/sponsored.ts`), atrybucję
// organizacji przy materiale, historię aktualizacji - i odsyła do hubu
// /przejrzystosc, który linkuje wyłącznie sekcje upublicznione.
import type { LegalDocContent } from "../types";
import { PUBLISHING_PRINCIPLES_META } from "../meta";
import { LEGAL_CONTACT_EMAIL, LEGAL_ENTITY } from "@/lib/legal/entity";
import { TRANSPARENCY_DOCS_UPDATED } from "@/lib/legal/registration";

export const PUBLISHING_PRINCIPLES_CONTENT: LegalDocContent = {
  pl: {
    eyebrow: "Przejrzystość",
    ...PUBLISHING_PRINCIPLES_META.pl,
    updated: `Ostatnia aktualizacja: ${TRANSPARENCY_DOCS_UPDATED}`,
    footnote:
      "Zasady obowiązują wszystkich autorów publikujących w serwisie, także autorów zewnętrznych i ekspertów. Każda zmiana tego dokumentu jest publikowana jako nowa wersja z datą.",
    sections: [
      {
        id: "misja",
        icon: "Landmark",
        heading: "Kim jesteśmy i po co publikujemy",
        paragraphs: [
          `${LEGAL_ENTITY} jest fundacją i think tankiem. Publikujemy analizy, raporty i komentarze w dziedzinach kluczowych dla przyszłości Europy - to jeden z celów statutowych fundacji (/statut).`,
          "Publikacje służą informowaniu czytelników i debacie publicznej. Nie są doradztwem inwestycyjnym, prawnym ani podatkowym.",
        ],
      },
      {
        id: "niezaleznosc",
        icon: "ShieldCheck",
        heading: "Niezależność redakcyjna",
        bullets: [
          "O temacie, tezach i ostatecznym kształcie materiału decyduje redakcja i autor. Darczyńcy, partnerzy, sponsorzy i reklamodawcy nie zatwierdzają treści przed publikacją.",
          "Informacje o fundacji, jej organach i źródłach finansowania udostępniamy na stronie /przejrzystosc, żeby czytelnik mógł sam ocenić, czy finansowanie mogło wpływać na treść.",
          "Jeżeli materiał powstał w ramach projektu finansowanego przez podmiot zewnętrzny albo we współpracy z organizacją, informujemy o tym przy materiale.",
        ],
      },
      {
        id: "zrodla",
        icon: "BadgeCheck",
        heading: "Źródła i weryfikacja",
        bullets: [
          "Twierdzenia o faktach weryfikujemy wobec źródeł. Dane liczbowe opatrujemy źródłem, a tam, gdzie to możliwe - odnośnikiem lub przypisem.",
          "Preferujemy źródła pierwotne: akty prawne, dokumenty instytucji, oficjalne statystyki i recenzowane publikacje naukowe.",
          "Źródła anonimowe stosujemy wyłącznie wtedy, gdy informacji nie da się uzyskać inaczej, a jej znaczenie dla czytelnika to uzasadnia. Tożsamość takiego źródła zna redakcja.",
          "Cytaty przytaczamy wiernie i w kontekście. Nie przypisujemy nikomu słów, których nie wypowiedział.",
        ],
      },
      {
        id: "fakty-opinie",
        icon: "Scale",
        heading: "Fakty, analiza i opinia",
        paragraphs: [
          "Oddzielamy relację o faktach od analizy i od opinii. Komentarz i stanowisko autora są przedstawiane jako jego ocena, a nie jako ustalenie faktyczne.",
          "Teza analizy wynika z przedstawionych danych i rozumowania. Tam, gdzie dane są niepewne albo istnieją istotne kontrargumenty, mówimy o tym w tekście.",
        ],
      },
      {
        id: "konflikty",
        icon: "Users",
        heading: "Konflikty interesów",
        bullets: [
          "Autorzy i eksperci ujawniają redakcji powiązania, które mogą wpływać na ocenę tematu: zatrudnienie, członkostwo w organach, finansowanie badań i interes majątkowy.",
          "Powiązania istotne dla czytelnika ujawniamy przy materiale albo w nocie biograficznej autora.",
          "Autor nie ocenia w materiale podmiotu, z którym łączy go bieżący interes majątkowy, chyba że ujawnia to wprost w tekście.",
        ],
      },
      {
        id: "sponsorowane",
        icon: "Megaphone",
        heading: "Treści sponsorowane i reklama",
        bullets: [
          "Treść sponsorowaną i materiał dostarczony przez reklamodawcę oznaczamy widoczną etykietą przy materiale oraz w danych strukturalnych strony - zgodnie z zasadą dwupoziomowego oznaczania komunikacji marketingowej.",
          "Sponsoring, w którym redakcja zachowuje niezależność, opisujemy przy materiale z nazwą sponsora.",
          "Reklama jest oddzielona od treści redakcyjnej i nie wpływa na jej kształt.",
        ],
      },
      {
        id: "ai",
        icon: "Bot",
        heading: "Sztuczna inteligencja",
        paragraphs: [
          "Zasady korzystania z narzędzi sztucznej inteligencji i oznaczania treści wygenerowanych maszynowo opisuje dokument /przejrzystosc-ai. Odpowiedzialność za opublikowaną treść ponosi zawsze redakcja.",
        ],
      },
      {
        id: "bledy",
        icon: "History",
        heading: "Błędy i zmiany",
        paragraphs: [
          "Każdą zmianę wpływającą na fakty lub sens materiału odnotowujemy w historii aktualizacji pod materiałem, z datą i opisem zmiany. Błąd zgłosisz, pisząc na adres podany niżej.",
        ],
      },
      {
        id: "kontakt",
        icon: "Mail",
        heading: "Kontakt z redakcją",
        paragraphs: [
          `Uwagi dotyczące przestrzegania tych zasad kieruj na adres ${LEGAL_CONTACT_EMAIL}. Rozpatruje je redakcja pod nadzorem Zarządu Fundacji.`,
        ],
      },
    ],
  },
  en: {
    eyebrow: "Transparency",
    ...PUBLISHING_PRINCIPLES_META.en,
    updated: `Last updated: ${TRANSPARENCY_DOCS_UPDATED}`,
    footnote:
      "These principles apply to everyone who publishes on this website, including external authors and experts. Every change to this document is published as a new, dated version.",
    sections: [
      {
        id: "misja",
        icon: "Landmark",
        heading: "Who we are and why we publish",
        paragraphs: [
          `${LEGAL_ENTITY} is a foundation and think tank. We publish analyses, reports and commentary in fields that matter for the future of Europe - one of the foundation's statutory objectives (/en/statut).`,
          "Our publications serve to inform readers and public debate. They are not investment, legal or tax advice.",
        ],
      },
      {
        id: "niezaleznosc",
        icon: "ShieldCheck",
        heading: "Editorial independence",
        bullets: [
          "The editorial team and the author decide on the subject, the argument and the final shape of the material. Donors, partners, sponsors and advertisers do not approve content before publication.",
          "Information about the foundation, its governing bodies and its sources of funding is available at /en/przejrzystosc, so readers can judge for themselves whether funding could have influenced the content.",
          "If material was produced as part of a project funded by an external party or in cooperation with an organisation, we say so alongside the material.",
        ],
      },
      {
        id: "zrodla",
        icon: "BadgeCheck",
        heading: "Sources and verification",
        bullets: [
          "We verify factual claims against sources. Figures carry a source and, wherever possible, a link or a footnote.",
          "We prefer primary sources: legislation, documents of institutions, official statistics and peer-reviewed research.",
          "We use anonymous sources only when the information cannot be obtained otherwise and its importance to the reader justifies it. The editorial team knows the identity of such a source.",
          "We quote accurately and in context. We never attribute words to anyone who did not say them.",
        ],
      },
      {
        id: "fakty-opinie",
        icon: "Scale",
        heading: "Facts, analysis and opinion",
        paragraphs: [
          "We keep reporting of facts separate from analysis and from opinion. Commentary and the author's position are presented as the author's assessment, not as findings of fact.",
          "An analysis's argument follows from the data and reasoning presented. Where data are uncertain or significant counter-arguments exist, we say so in the text.",
        ],
      },
      {
        id: "konflikty",
        icon: "Users",
        heading: "Conflicts of interest",
        bullets: [
          "Authors and experts disclose to the editorial team any ties that may affect their judgement of a subject: employment, seats on governing bodies, research funding and financial interests.",
          "Ties that matter to the reader are disclosed alongside the material or in the author's biographical note.",
          "Authors do not assess in their material an entity in which they have a current financial interest unless they disclose it explicitly in the text.",
        ],
      },
      {
        id: "sponsorowane",
        icon: "Megaphone",
        heading: "Sponsored content and advertising",
        bullets: [
          "Sponsored content and material supplied by an advertiser carry a visible label alongside the material and in the page's structured data, following the two-level labelling principle for marketing communication.",
          "Where the editorial team retains independence under a sponsorship, we name the sponsor alongside the material.",
          "Advertising is kept separate from editorial content and does not shape it.",
        ],
      },
      {
        id: "ai",
        icon: "Bot",
        heading: "Artificial intelligence",
        paragraphs: [
          "How we use artificial intelligence tools and label machine-generated content is described at /en/przejrzystosc-ai. The editorial team always remains responsible for published content.",
        ],
      },
      {
        id: "bledy",
        icon: "History",
        heading: "Errors and changes",
        paragraphs: [
          "Every change affecting the facts or meaning of material is recorded in the update history below it, with a date and a description of the change. To report an error, write to the address given below.",
        ],
      },
      {
        id: "kontakt",
        icon: "Mail",
        heading: "Contacting the editorial team",
        paragraphs: [
          `Send comments on compliance with these principles to ${LEGAL_CONTACT_EMAIL}. They are handled by the editorial team under the supervision of the Management Board of the Foundation.`,
        ],
      },
    ],
  },
};
