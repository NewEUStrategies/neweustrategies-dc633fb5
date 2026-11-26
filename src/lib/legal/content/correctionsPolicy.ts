// Serializowalna treść dokumentu (ikony jako nazwy, nie komponenty). Jedno
// źródło prawdy dla publicznej strony /polityka-korekt oraz dla wersjonowania
// w /admin/versions.
//
// ZAKRES: MODUŁ PRZEJRZYSTOŚCI INSTYTUCJONALNEJ (K11). SEKCJA PRYWATNA
// (decyzja właściciela 2026-11-26: „nie prowadzimy aktualnie") - strona
// /polityka-korekt odpowiada 404-ką, dopóki administrator jej nie upubliczni
// w /admin/transparency; tekst jest projektem do zatwierdzenia w
// /admin/versions. Dokument opisuje wyłącznie to, co serwis potrafi:
//   - sekcję „Historia aktualizacji" pod materiałem (`post_changelog`:
//     data i opis zmiany, bez osobnego pola rodzaju - rodzaj zmiany mówi
//     opis wpisu),
//   - tryb sprostowania z art. 31a-33 ustawy - Prawo prasowe. Dokument NIE
//     przesądza, że serwis jest prasą w rozumieniu ustawy; deklaruje, że ten
//     tryb stosujemy do każdego wniosku osoby, której materiał dotyczy.
//
// Terminy i obowiązki, których kod nie egzekwuje (czas odpowiedzi redakcji,
// tryb odwołania), są sformułowane ostrożnie: redakcja doprecyzowuje je
// wersją w panelu, a nie zmianą kodu.
import type { LegalDocContent } from "../types";
import { CORRECTIONS_POLICY_META } from "../meta";
import { LEGAL_CONTACT_EMAIL, LEGAL_ENTITY, LEGAL_ENTITY_FULL } from "@/lib/legal/entity";
import { LEGAL_ENTITY_ADDRESS, TRANSPARENCY_DOCS_UPDATED } from "@/lib/legal/registration";

export const CORRECTIONS_POLICY_CONTENT: LegalDocContent = {
  pl: {
    eyebrow: "Przejrzystość",
    ...CORRECTIONS_POLICY_META.pl,
    updated: `Ostatnia aktualizacja: ${TRANSPARENCY_DOCS_UPDATED}`,
    footnote:
      "Polityka uzupełnia zasady wydawnicze fundacji. Każda zmiana tego dokumentu jest publikowana jako nowa wersja z datą.",
    sections: [
      {
        id: "zakres",
        icon: "FileCheck2",
        heading: "Zakres",
        paragraphs: [
          `Polityka obejmuje materiały publikowane przez ${LEGAL_ENTITY} w serwisie: analizy, raporty, komentarze, wywiady i opracowania, w wersji polskiej i angielskiej.`,
          "Zasada nadrzędna: nie zmieniamy po cichu ustaleń faktycznych w opublikowanym materiale. Każda zmiana, która wpływa na sens lub na fakty, zostaje odnotowana przy materiale z datą i opisem.",
        ],
      },
      {
        id: "rodzaje",
        icon: "ListChecks",
        heading: "Aktualizacja, korekta i sprostowanie",
        paragraphs: [
          "Opis każdego wpisu w historii aktualizacji pod materiałem mówi, z jaką zmianą mamy do czynienia. Rozróżniamy trzy, bo znaczą co innego dla czytelnika:",
        ],
        bullets: [
          "Aktualizacja - uzupełnienie materiału o nowe dane lub zdarzenia, które nastąpiły po publikacji. Nie oznacza, że wcześniejsza wersja zawierała błąd.",
          "Korekta - poprawienie błędu merytorycznego (faktu, liczby, daty, nazwy, cytatu albo przypisania wypowiedzi), który wykryła redakcja lub zgłosił czytelnik. Wpis mówi, co było błędne i jak brzmi poprawna informacja.",
          "Sprostowanie - publikacja na wniosek osoby lub podmiotu, którego materiał dotyczy, w trybie opisanym niżej. Wpis wskazuje, że jest sprostowaniem.",
          "Poprawki literówek, interpunkcji i stylu, które nie zmieniają sensu, wprowadzamy bez wpisu w historii zmian.",
        ],
      },
      {
        id: "oznaczanie",
        icon: "History",
        heading: "Jak oznaczamy zmiany",
        bullets: [
          "Pod materiałem znajduje się sekcja „Historia aktualizacji” z datą i opisem każdej zmiany.",
          "Data ostatniej modyfikacji materiału jest widoczna w jego metadanych.",
          "Wpisów o korektach i sprostowaniach nie usuwamy z historii aktualizacji. Historia dokumentuje, jak zmieniała się treść - jej skracanie przekreślałoby jej sens.",
        ],
      },
      {
        id: "zglaszanie",
        icon: "MessageSquareWarning",
        heading: "Jak zgłosić błąd",
        paragraphs: [
          `Błąd w materiale zgłosisz, pisząc na adres ${LEGAL_CONTACT_EMAIL}. Zgłoszenie rozpatrzymy szybciej, jeżeli zawiera adres materiału, przytoczenie błędnego fragmentu, poprawną informację oraz źródło, które ją potwierdza.`,
          "Każde zgłoszenie weryfikujemy wobec źródeł. Jeżeli potwierdzimy błąd, publikujemy korektę i informujemy o tym zgłaszającego. Jeżeli błędu nie potwierdzimy, przekazujemy zgłaszającemu uzasadnienie.",
          "Zgłoszenie błędu nie wymaga konta w serwisie ani subskrypcji.",
        ],
      },
      {
        id: "sprostowania",
        icon: "Scale",
        heading: "Sprostowania na wniosek",
        paragraphs: [
          "Osoba fizyczna, osoba prawna lub inna jednostka organizacyjna, której dotyczy wiadomość nieprawdziwa lub nieścisła, może żądać opublikowania rzetelnego, rzeczowego sprostowania. Tryb ten wynika z art. 31a-33 ustawy z 26 stycznia 1984 r. - Prawo prasowe i stosujemy go do każdego takiego wniosku.",
        ],
        bullets: [
          `Wniosek kierujesz w formie pisemnej na adres ${LEGAL_ENTITY_FULL}, ${LEGAL_ENTITY_ADDRESS}, albo na adres ${LEGAL_CONTACT_EMAIL}, w terminie 21 dni od dnia publikacji materiału.`,
          "Wniosek powinien wskazywać materiał, którego dotyczy, i zawierać proponowany tekst sprostowania oraz dane wnioskodawcy pozwalające na kontakt.",
          "Sprostowanie publikujemy bezpłatnie, przy materiale, którego dotyczy, i odnotowujemy je w historii aktualizacji jako sprostowanie.",
          "Jeżeli odmawiamy publikacji z przyczyn przewidzianych w ustawie, przekazujemy wnioskodawcy na piśmie informację o odmowie i jej przyczynach.",
        ],
      },
      {
        id: "wycofanie",
        icon: "Ban",
        heading: "Wycofanie materiału",
        paragraphs: [
          "Opublikowanych materiałów nie usuwamy po cichu. Jeżeli materiał musi zostać wycofany - na przykład z mocy orzeczenia sądu albo dla ochrony bezpieczeństwa lub dóbr osobistych osoby - w jego miejscu pozostawiamy informację o wycofaniu z datą i powodem, w zakresie, w jakim pozwala na to prawo.",
        ],
      },
      {
        id: "odpowiedzialnosc",
        icon: "UserCheck",
        heading: "Odpowiedzialność",
        paragraphs: [
          "Za stosowanie polityki odpowiada redakcja. Decyzje w sprawie sprostowań podejmuje osoba kierująca redakcją, a nadzór nad przestrzeganiem polityki sprawuje Zarząd Fundacji.",
          "Skład organów fundacji i rady programowej publikujemy na stronie /rada-programowa.",
        ],
      },
    ],
  },
  en: {
    eyebrow: "Transparency",
    ...CORRECTIONS_POLICY_META.en,
    updated: `Last updated: ${TRANSPARENCY_DOCS_UPDATED}`,
    footnote:
      "This policy complements the foundation's publishing principles. Every change to this document is published as a new, dated version.",
    sections: [
      {
        id: "zakres",
        icon: "FileCheck2",
        heading: "Scope",
        paragraphs: [
          `This policy covers material published by ${LEGAL_ENTITY} on this website: analyses, reports, commentary, interviews and papers, in both Polish and English.`,
          "The overriding rule: we never quietly change factual findings in published material. Every change that affects meaning or facts is recorded alongside the material, with a date and a description.",
        ],
      },
      {
        id: "rodzaje",
        icon: "ListChecks",
        heading: "Update, correction and rectification",
        paragraphs: [
          "The description of each entry in the update history below a piece of material says which kind of change it is. We distinguish three, because they mean different things to the reader:",
        ],
        bullets: [
          "Update - new data or events that occurred after publication are added. It does not mean the earlier version contained an error.",
          "Correction - a factual error (a fact, figure, date, name, quotation or attribution) found by the editorial team or reported by a reader is fixed. The entry states what was wrong and what the correct information is.",
          "Rectification - publication at the request of the person or organisation the material concerns, under the procedure described below. The entry states that it is a rectification.",
          "Typos, punctuation and style fixes that do not change the meaning are made without a change-history entry.",
        ],
      },
      {
        id: "oznaczanie",
        icon: "History",
        heading: "How we label changes",
        bullets: [
          "Below each piece of material there is an “Update history” section listing the date and description of every change.",
          "The date the material was last modified is shown in its metadata.",
          "We never delete correction or rectification entries from the update history. The history documents how the text changed; trimming it would defeat its purpose.",
        ],
      },
      {
        id: "zglaszanie",
        icon: "MessageSquareWarning",
        heading: "How to report an error",
        paragraphs: [
          `To report an error, write to ${LEGAL_CONTACT_EMAIL}. We can handle your report faster if it includes the address of the material, the passage in question, the correct information and a source that confirms it.`,
          "We check every report against sources. If we confirm the error, we publish a correction and let you know. If we do not, we explain why.",
          "You do not need an account or a subscription to report an error.",
        ],
      },
      {
        id: "sprostowania",
        icon: "Scale",
        heading: "Rectification on request",
        paragraphs: [
          "An individual, a legal person or another organisational unit concerned by untrue or inaccurate information may request publication of a fair and factual rectification. This procedure follows Articles 31a-33 of the Polish Press Law Act of 26 January 1984, and we apply it to every such request.",
        ],
        bullets: [
          `Send your request in writing to ${LEGAL_ENTITY_FULL}, ${LEGAL_ENTITY_ADDRESS}, or to ${LEGAL_CONTACT_EMAIL}, within 21 days of the date the material was published.`,
          "The request should identify the material concerned and include the proposed text of the rectification and contact details of the person making it.",
          "We publish rectifications free of charge, alongside the material concerned, and record them in the update history as rectifications.",
          "If we refuse publication on grounds provided for in the Act, we inform the requester in writing of the refusal and the reasons for it.",
        ],
      },
      {
        id: "wycofanie",
        icon: "Ban",
        heading: "Withdrawing material",
        paragraphs: [
          "We do not quietly delete published material. If material has to be withdrawn - for instance under a court ruling or to protect a person's safety or personal rights - we leave a notice in its place stating the date and the reason, to the extent the law allows.",
        ],
      },
      {
        id: "odpowiedzialnosc",
        icon: "UserCheck",
        heading: "Responsibility",
        paragraphs: [
          "The editorial team is responsible for applying this policy. Decisions on rectifications are taken by the person heading the editorial team, and the Management Board of the Foundation oversees compliance with the policy.",
          "The members of the foundation's governing bodies and programme council are listed at /en/rada-programowa.",
        ],
      },
    ],
  },
};
