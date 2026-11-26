-- migrations-mirror: supabase/migrations/20261126100000_transparency_document_drafts.sql
-- WYGENEROWANE przez `bun run migrations:mirror` z pliku wyzej - NIE EDYTUJ RECZNIE.
-- Zrodlo prawdy schematu: supabase/migrations. Ten plik to kopia dostawcza dla
-- migratora Drizzle platformy Lovable (drizzle.config.ts); bramka
-- check:migration-lanes pilnuje, ze jego SQL wykonywalny == zrodlo.

-- ============================================================================
-- PROJEKTY POLITYKI KOREKT I ZASAD WYDAWNICZYCH JAKO SZKICE W BAZIE
--
-- DECYZJA WŁAŚCICIELA 2026-11-26. Polityka korekt i zasady wydawnicze są
-- sekcjami PRYWATNYMI („nie prowadzimy aktualnie") - widzi je wyłącznie
-- administrator (20261125120000: przełącznik `transparency_visibility`
-- i polityka restrykcyjna `ldv_transparency_private_docs`). Ich tekst nie
-- może więc leżeć w kodzie aplikacji: tam trafiałby do publicznych plików
-- JavaScript serwisu, choć żadna strona go nie pokazuje. Ta migracja
-- przenosi oba projekty do `legal_document_versions` jako SZKICE; w kodzie
-- (src/lib/legal/content/correctionsPolicy.ts, publishingPrinciples.ts)
-- zostaje wyłącznie neutralny zapis „dokument w przygotowaniu".
--
-- ZAKRES: wyłącznie najemca wydawcy (domena neweuropeanstrategies.com) -
-- tekst opisuje Fundację New European Strategies, jej adres i kontakt.
-- Inni najemcy nie dostają niczego.
--
-- BEZPIECZNE DO PONOWNEGO WYKONANIA: wiersz powstaje tylko wtedy, gdy dla
-- danego klucza dokumentu najemca nie ma ŻADNEJ wersji - ręcznie
-- poprawionego albo opublikowanego dokumentu migracja nie nadpisze.
--
-- Publikacja: /admin/versions (szkic -> „Opublikuj"), a strona staje się
-- dostępna dla czytelników dopiero po upublicznieniu sekcji w
-- /admin/transparency. Szkic nie jest publiczny w żadnym stanie przełącznika.
-- ============================================================================

INSERT INTO public.legal_document_versions (tenant_id, doc_key, label, status, content, note)
SELECT t.id,
       'corrections_policy',
       'Projekt 2026-11',
       'draft',
       $draft${
  "pl": {
    "eyebrow": "Przejrzystość",
    "title": "Polityka korekt i sprostowań",
    "lead": "Jak New European Strategies poprawia błędy, czym różni się aktualizacja od korekty i sprostowania, jak zgłosić błąd i jak oznaczamy zmiany w opublikowanych materiałach.",
    "updated": "Ostatnia aktualizacja: 2026-11-25",
    "footnote": "Polityka uzupełnia zasady wydawnicze fundacji. Każda zmiana tego dokumentu jest publikowana jako nowa wersja z datą.",
    "sections": [
      {
        "id": "zakres",
        "icon": "FileCheck2",
        "heading": "Zakres",
        "paragraphs": [
          "Polityka obejmuje materiały publikowane przez New European Strategies w serwisie: analizy, raporty, komentarze, wywiady i opracowania, w wersji polskiej i angielskiej.",
          "Zasada nadrzędna: nie zmieniamy po cichu ustaleń faktycznych w opublikowanym materiale. Każda zmiana, która wpływa na sens lub na fakty, zostaje odnotowana przy materiale z datą i opisem."
        ]
      },
      {
        "id": "rodzaje",
        "icon": "ListChecks",
        "heading": "Aktualizacja, korekta i sprostowanie",
        "paragraphs": [
          "Opis każdego wpisu w historii aktualizacji pod materiałem mówi, z jaką zmianą mamy do czynienia. Rozróżniamy trzy, bo znaczą co innego dla czytelnika:"
        ],
        "bullets": [
          "Aktualizacja - uzupełnienie materiału o nowe dane lub zdarzenia, które nastąpiły po publikacji. Nie oznacza, że wcześniejsza wersja zawierała błąd.",
          "Korekta - poprawienie błędu merytorycznego (faktu, liczby, daty, nazwy, cytatu albo przypisania wypowiedzi), który wykryła redakcja lub zgłosił czytelnik. Wpis mówi, co było błędne i jak brzmi poprawna informacja.",
          "Sprostowanie - publikacja na wniosek osoby lub podmiotu, którego materiał dotyczy, w trybie opisanym niżej. Wpis wskazuje, że jest sprostowaniem.",
          "Poprawki literówek, interpunkcji i stylu, które nie zmieniają sensu, wprowadzamy bez wpisu w historii zmian."
        ]
      },
      {
        "id": "oznaczanie",
        "icon": "History",
        "heading": "Jak oznaczamy zmiany",
        "bullets": [
          "Pod materiałem znajduje się sekcja „Historia aktualizacji” z datą i opisem każdej zmiany.",
          "Data ostatniej modyfikacji materiału jest widoczna w jego metadanych.",
          "Wpisów o korektach i sprostowaniach nie usuwamy z historii aktualizacji. Historia dokumentuje, jak zmieniała się treść - jej skracanie przekreślałoby jej sens."
        ]
      },
      {
        "id": "zglaszanie",
        "icon": "MessageSquareWarning",
        "heading": "Jak zgłosić błąd",
        "paragraphs": [
          "Błąd w materiale zgłosisz, pisząc na adres office@neweuropeanstrategies.com. Zgłoszenie rozpatrzymy szybciej, jeżeli zawiera adres materiału, przytoczenie błędnego fragmentu, poprawną informację oraz źródło, które ją potwierdza.",
          "Każde zgłoszenie weryfikujemy wobec źródeł. Jeżeli potwierdzimy błąd, publikujemy korektę i informujemy o tym zgłaszającego. Jeżeli błędu nie potwierdzimy, przekazujemy zgłaszającemu uzasadnienie.",
          "Zgłoszenie błędu nie wymaga konta w serwisie ani subskrypcji."
        ]
      },
      {
        "id": "sprostowania",
        "icon": "Scale",
        "heading": "Sprostowania na wniosek",
        "paragraphs": [
          "Osoba fizyczna, osoba prawna lub inna jednostka organizacyjna, której dotyczy wiadomość nieprawdziwa lub nieścisła, może żądać opublikowania rzetelnego, rzeczowego sprostowania. Tryb ten wynika z art. 31a-33 ustawy z 26 stycznia 1984 r. - Prawo prasowe i stosujemy go do każdego takiego wniosku."
        ],
        "bullets": [
          "Wniosek kierujesz w formie pisemnej na adres Fundacja New European Strategies, ul. Tytusa Chałubińskiego 8, 00-613 Warszawa, Polska, albo na adres office@neweuropeanstrategies.com, w terminie 21 dni od dnia publikacji materiału.",
          "Wniosek powinien wskazywać materiał, którego dotyczy, i zawierać proponowany tekst sprostowania oraz dane wnioskodawcy pozwalające na kontakt.",
          "Sprostowanie publikujemy bezpłatnie, przy materiale, którego dotyczy, i odnotowujemy je w historii aktualizacji jako sprostowanie.",
          "Jeżeli odmawiamy publikacji z przyczyn przewidzianych w ustawie, przekazujemy wnioskodawcy na piśmie informację o odmowie i jej przyczynach."
        ]
      },
      {
        "id": "wycofanie",
        "icon": "Ban",
        "heading": "Wycofanie materiału",
        "paragraphs": [
          "Opublikowanych materiałów nie usuwamy po cichu. Jeżeli materiał musi zostać wycofany - na przykład z mocy orzeczenia sądu albo dla ochrony bezpieczeństwa lub dóbr osobistych osoby - w jego miejscu pozostawiamy informację o wycofaniu z datą i powodem, w zakresie, w jakim pozwala na to prawo."
        ]
      },
      {
        "id": "odpowiedzialnosc",
        "icon": "UserCheck",
        "heading": "Odpowiedzialność",
        "paragraphs": [
          "Za stosowanie polityki odpowiada redakcja. Decyzje w sprawie sprostowań podejmuje osoba kierująca redakcją, a nadzór nad przestrzeganiem polityki sprawuje Zarząd Fundacji.",
          "Skład organów fundacji i rady programowej publikujemy na stronie /rada-programowa."
        ]
      }
    ]
  },
  "en": {
    "eyebrow": "Transparency",
    "title": "Corrections policy",
    "lead": "How New European Strategies fixes errors, how an update differs from a correction and a rectification, how to report an error and how we label changes to published material.",
    "updated": "Last updated: 2026-11-25",
    "footnote": "This policy complements the foundation's publishing principles. Every change to this document is published as a new, dated version.",
    "sections": [
      {
        "id": "zakres",
        "icon": "FileCheck2",
        "heading": "Scope",
        "paragraphs": [
          "This policy covers material published by New European Strategies on this website: analyses, reports, commentary, interviews and papers, in both Polish and English.",
          "The overriding rule: we never quietly change factual findings in published material. Every change that affects meaning or facts is recorded alongside the material, with a date and a description."
        ]
      },
      {
        "id": "rodzaje",
        "icon": "ListChecks",
        "heading": "Update, correction and rectification",
        "paragraphs": [
          "The description of each entry in the update history below a piece of material says which kind of change it is. We distinguish three, because they mean different things to the reader:"
        ],
        "bullets": [
          "Update - new data or events that occurred after publication are added. It does not mean the earlier version contained an error.",
          "Correction - a factual error (a fact, figure, date, name, quotation or attribution) found by the editorial team or reported by a reader is fixed. The entry states what was wrong and what the correct information is.",
          "Rectification - publication at the request of the person or organisation the material concerns, under the procedure described below. The entry states that it is a rectification.",
          "Typos, punctuation and style fixes that do not change the meaning are made without a change-history entry."
        ]
      },
      {
        "id": "oznaczanie",
        "icon": "History",
        "heading": "How we label changes",
        "bullets": [
          "Below each piece of material there is an “Update history” section listing the date and description of every change.",
          "The date the material was last modified is shown in its metadata.",
          "We never delete correction or rectification entries from the update history. The history documents how the text changed; trimming it would defeat its purpose."
        ]
      },
      {
        "id": "zglaszanie",
        "icon": "MessageSquareWarning",
        "heading": "How to report an error",
        "paragraphs": [
          "To report an error, write to office@neweuropeanstrategies.com. We can handle your report faster if it includes the address of the material, the passage in question, the correct information and a source that confirms it.",
          "We check every report against sources. If we confirm the error, we publish a correction and let you know. If we do not, we explain why.",
          "You do not need an account or a subscription to report an error."
        ]
      },
      {
        "id": "sprostowania",
        "icon": "Scale",
        "heading": "Rectification on request",
        "paragraphs": [
          "An individual, a legal person or another organisational unit concerned by untrue or inaccurate information may request publication of a fair and factual rectification. This procedure follows Articles 31a-33 of the Polish Press Law Act of 26 January 1984, and we apply it to every such request."
        ],
        "bullets": [
          "Send your request in writing to Fundacja New European Strategies, ul. Tytusa Chałubińskiego 8, 00-613 Warszawa, Polska, or to office@neweuropeanstrategies.com, within 21 days of the date the material was published.",
          "The request should identify the material concerned and include the proposed text of the rectification and contact details of the person making it.",
          "We publish rectifications free of charge, alongside the material concerned, and record them in the update history as rectifications.",
          "If we refuse publication on grounds provided for in the Act, we inform the requester in writing of the refusal and the reasons for it."
        ]
      },
      {
        "id": "wycofanie",
        "icon": "Ban",
        "heading": "Withdrawing material",
        "paragraphs": [
          "We do not quietly delete published material. If material has to be withdrawn - for instance under a court ruling or to protect a person's safety or personal rights - we leave a notice in its place stating the date and the reason, to the extent the law allows."
        ]
      },
      {
        "id": "odpowiedzialnosc",
        "icon": "UserCheck",
        "heading": "Responsibility",
        "paragraphs": [
          "The editorial team is responsible for applying this policy. Decisions on rectifications are taken by the person heading the editorial team, and the Management Board of the Foundation oversees compliance with the policy.",
          "The members of the foundation's governing bodies and programme council are listed at /en/rada-programowa."
        ]
      }
    ]
  }
}$draft$::jsonb,
       'Projekt przeniesiony z kodu aplikacji (decyzja 2026-11-26). Do zatwierdzenia przed publikacją.'
  FROM public.tenants t
 WHERE t.domain = 'neweuropeanstrategies.com'
   AND NOT EXISTS (
     SELECT 1 FROM public.legal_document_versions v
      WHERE v.tenant_id = t.id AND v.doc_key = 'corrections_policy'
   );

INSERT INTO public.legal_document_versions (tenant_id, doc_key, label, status, content, note)
SELECT t.id,
       'publishing_principles',
       'Projekt 2026-11',
       'draft',
       $draft${
  "pl": {
    "eyebrow": "Przejrzystość",
    "title": "Zasady wydawnicze",
    "lead": "Niezależność redakcyjna, weryfikacja źródeł, rozdzielenie faktów od opinii, konflikty interesów i oznaczanie treści sponsorowanych w publikacjach New European Strategies.",
    "updated": "Ostatnia aktualizacja: 2026-11-25",
    "footnote": "Zasady obowiązują wszystkich autorów publikujących w serwisie, także autorów zewnętrznych i ekspertów. Każda zmiana tego dokumentu jest publikowana jako nowa wersja z datą.",
    "sections": [
      {
        "id": "misja",
        "icon": "Landmark",
        "heading": "Kim jesteśmy i po co publikujemy",
        "paragraphs": [
          "New European Strategies jest fundacją i think tankiem. Publikujemy analizy, raporty i komentarze w dziedzinach kluczowych dla przyszłości Europy - to jeden z celów statutowych fundacji (/statut).",
          "Publikacje służą informowaniu czytelników i debacie publicznej. Nie są doradztwem inwestycyjnym, prawnym ani podatkowym."
        ]
      },
      {
        "id": "niezaleznosc",
        "icon": "ShieldCheck",
        "heading": "Niezależność redakcyjna",
        "bullets": [
          "O temacie, tezach i ostatecznym kształcie materiału decyduje redakcja i autor. Darczyńcy, partnerzy, sponsorzy i reklamodawcy nie zatwierdzają treści przed publikacją.",
          "Informacje o fundacji, jej organach i źródłach finansowania udostępniamy na stronie /przejrzystosc, żeby czytelnik mógł sam ocenić, czy finansowanie mogło wpływać na treść.",
          "Jeżeli materiał powstał w ramach projektu finansowanego przez podmiot zewnętrzny albo we współpracy z organizacją, informujemy o tym przy materiale."
        ]
      },
      {
        "id": "zrodla",
        "icon": "BadgeCheck",
        "heading": "Źródła i weryfikacja",
        "bullets": [
          "Twierdzenia o faktach weryfikujemy wobec źródeł. Dane liczbowe opatrujemy źródłem, a tam, gdzie to możliwe - odnośnikiem lub przypisem.",
          "Preferujemy źródła pierwotne: akty prawne, dokumenty instytucji, oficjalne statystyki i recenzowane publikacje naukowe.",
          "Źródła anonimowe stosujemy wyłącznie wtedy, gdy informacji nie da się uzyskać inaczej, a jej znaczenie dla czytelnika to uzasadnia. Tożsamość takiego źródła zna redakcja.",
          "Cytaty przytaczamy wiernie i w kontekście. Nie przypisujemy nikomu słów, których nie wypowiedział."
        ]
      },
      {
        "id": "fakty-opinie",
        "icon": "Scale",
        "heading": "Fakty, analiza i opinia",
        "paragraphs": [
          "Oddzielamy relację o faktach od analizy i od opinii. Komentarz i stanowisko autora są przedstawiane jako jego ocena, a nie jako ustalenie faktyczne.",
          "Teza analizy wynika z przedstawionych danych i rozumowania. Tam, gdzie dane są niepewne albo istnieją istotne kontrargumenty, mówimy o tym w tekście."
        ]
      },
      {
        "id": "konflikty",
        "icon": "Users",
        "heading": "Konflikty interesów",
        "bullets": [
          "Autorzy i eksperci ujawniają redakcji powiązania, które mogą wpływać na ocenę tematu: zatrudnienie, członkostwo w organach, finansowanie badań i interes majątkowy.",
          "Powiązania istotne dla czytelnika ujawniamy przy materiale albo w nocie biograficznej autora.",
          "Autor nie ocenia w materiale podmiotu, z którym łączy go bieżący interes majątkowy, chyba że ujawnia to wprost w tekście."
        ]
      },
      {
        "id": "sponsorowane",
        "icon": "Megaphone",
        "heading": "Treści sponsorowane i reklama",
        "bullets": [
          "Treść sponsorowaną i materiał dostarczony przez reklamodawcę oznaczamy widoczną etykietą przy materiale oraz w danych strukturalnych strony - zgodnie z zasadą dwupoziomowego oznaczania komunikacji marketingowej.",
          "Sponsoring, w którym redakcja zachowuje niezależność, opisujemy przy materiale z nazwą sponsora.",
          "Reklama jest oddzielona od treści redakcyjnej i nie wpływa na jej kształt."
        ]
      },
      {
        "id": "ai",
        "icon": "Bot",
        "heading": "Sztuczna inteligencja",
        "paragraphs": [
          "Zasady korzystania z narzędzi sztucznej inteligencji i oznaczania treści wygenerowanych maszynowo opisuje dokument /przejrzystosc-ai. Odpowiedzialność za opublikowaną treść ponosi zawsze redakcja."
        ]
      },
      {
        "id": "bledy",
        "icon": "History",
        "heading": "Błędy i zmiany",
        "paragraphs": [
          "Każdą zmianę wpływającą na fakty lub sens materiału odnotowujemy w historii aktualizacji pod materiałem, z datą i opisem zmiany. Błąd zgłosisz, pisząc na adres podany niżej."
        ]
      },
      {
        "id": "kontakt",
        "icon": "Mail",
        "heading": "Kontakt z redakcją",
        "paragraphs": [
          "Uwagi dotyczące przestrzegania tych zasad kieruj na adres office@neweuropeanstrategies.com. Rozpatruje je redakcja pod nadzorem Zarządu Fundacji."
        ]
      }
    ]
  },
  "en": {
    "eyebrow": "Transparency",
    "title": "Publishing principles",
    "lead": "Editorial independence, source verification, separating facts from opinion, conflicts of interest and labelling sponsored content in New European Strategies publications.",
    "updated": "Last updated: 2026-11-25",
    "footnote": "These principles apply to everyone who publishes on this website, including external authors and experts. Every change to this document is published as a new, dated version.",
    "sections": [
      {
        "id": "misja",
        "icon": "Landmark",
        "heading": "Who we are and why we publish",
        "paragraphs": [
          "New European Strategies is a foundation and think tank. We publish analyses, reports and commentary in fields that matter for the future of Europe - one of the foundation's statutory objectives (/en/statut).",
          "Our publications serve to inform readers and public debate. They are not investment, legal or tax advice."
        ]
      },
      {
        "id": "niezaleznosc",
        "icon": "ShieldCheck",
        "heading": "Editorial independence",
        "bullets": [
          "The editorial team and the author decide on the subject, the argument and the final shape of the material. Donors, partners, sponsors and advertisers do not approve content before publication.",
          "Information about the foundation, its governing bodies and its sources of funding is available at /en/przejrzystosc, so readers can judge for themselves whether funding could have influenced the content.",
          "If material was produced as part of a project funded by an external party or in cooperation with an organisation, we say so alongside the material."
        ]
      },
      {
        "id": "zrodla",
        "icon": "BadgeCheck",
        "heading": "Sources and verification",
        "bullets": [
          "We verify factual claims against sources. Figures carry a source and, wherever possible, a link or a footnote.",
          "We prefer primary sources: legislation, documents of institutions, official statistics and peer-reviewed research.",
          "We use anonymous sources only when the information cannot be obtained otherwise and its importance to the reader justifies it. The editorial team knows the identity of such a source.",
          "We quote accurately and in context. We never attribute words to anyone who did not say them."
        ]
      },
      {
        "id": "fakty-opinie",
        "icon": "Scale",
        "heading": "Facts, analysis and opinion",
        "paragraphs": [
          "We keep reporting of facts separate from analysis and from opinion. Commentary and the author's position are presented as the author's assessment, not as findings of fact.",
          "An analysis's argument follows from the data and reasoning presented. Where data are uncertain or significant counter-arguments exist, we say so in the text."
        ]
      },
      {
        "id": "konflikty",
        "icon": "Users",
        "heading": "Conflicts of interest",
        "bullets": [
          "Authors and experts disclose to the editorial team any ties that may affect their judgement of a subject: employment, seats on governing bodies, research funding and financial interests.",
          "Ties that matter to the reader are disclosed alongside the material or in the author's biographical note.",
          "Authors do not assess in their material an entity in which they have a current financial interest unless they disclose it explicitly in the text."
        ]
      },
      {
        "id": "sponsorowane",
        "icon": "Megaphone",
        "heading": "Sponsored content and advertising",
        "bullets": [
          "Sponsored content and material supplied by an advertiser carry a visible label alongside the material and in the page's structured data, following the two-level labelling principle for marketing communication.",
          "Where the editorial team retains independence under a sponsorship, we name the sponsor alongside the material.",
          "Advertising is kept separate from editorial content and does not shape it."
        ]
      },
      {
        "id": "ai",
        "icon": "Bot",
        "heading": "Artificial intelligence",
        "paragraphs": [
          "How we use artificial intelligence tools and label machine-generated content is described at /en/przejrzystosc-ai. The editorial team always remains responsible for published content."
        ]
      },
      {
        "id": "bledy",
        "icon": "History",
        "heading": "Errors and changes",
        "paragraphs": [
          "Every change affecting the facts or meaning of material is recorded in the update history below it, with a date and a description of the change. To report an error, write to the address given below."
        ]
      },
      {
        "id": "kontakt",
        "icon": "Mail",
        "heading": "Contacting the editorial team",
        "paragraphs": [
          "Send comments on compliance with these principles to office@neweuropeanstrategies.com. They are handled by the editorial team under the supervision of the Management Board of the Foundation."
        ]
      }
    ]
  }
}$draft$::jsonb,
       'Projekt przeniesiony z kodu aplikacji (decyzja 2026-11-26). Do zatwierdzenia przed publikacją.'
  FROM public.tenants t
 WHERE t.domain = 'neweuropeanstrategies.com'
   AND NOT EXISTS (
     SELECT 1 FROM public.legal_document_versions v
      WHERE v.tenant_id = t.id AND v.doc_key = 'publishing_principles'
   );
