// Serializowalna treść dokumentu prawnego (ikony jako nazwy, nie komponenty).
// Jedno źródło prawdy dla publicznej strony oraz dla wersjonowania w /admin.
//
// BILETY: opis terminu zwrotu odpowiada regule bazy `_event_registration_refund_assess`
// (supabase/migrations/20261012170000_event_refund_ledger.sql): samodzielny zwrot do
// LEAST(start wydarzenia - refund_deadline_hours, zapłata + 30 dni), domyślnie 168 h,
// a termin zapamiętany przy zakupie wygrywa z późniejszą zmianą ustawień (GREATEST).
// DAROWIZNY: domyślnym trybem jest własna kasa `/donate` (Stripe), zrzutka.pl to tryb
// awaryjny (`src/lib/billing/donationsConfig.ts`) - treść opisuje oba.
import type { LegalDocContent } from "../types";
import { REFUNDS_META } from "../meta";
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_ENTITY_FULL,
  REFUNDS_UPDATED,
  PAYMENT_PROVIDER_DISCLOSURE,
  PAYMENT_PROVIDER_NAME,
  REFUND_WINDOW_DAYS,
} from "@/lib/legal/entity";
import { LEGAL_ENTITY_ADDRESS, LEGAL_ENTITY_KRS, LEGAL_ENTITY_NIP } from "@/lib/legal/registration";

export const REFUNDS_CONTENT: LegalDocContent = {
  pl: {
    eyebrow: "Zwroty",
    // Tytuł + lead żyją w ../meta.ts (head() tras czyta je bez pełnej treści).
    ...REFUNDS_META.pl,
    updated: `Ostatnia aktualizacja: ${REFUNDS_UPDATED}`,
    footnote: `Politykę prowadzi ${LEGAL_ENTITY_FULL}. Dokument uzupełnia regulamin serwisu (/regulamin) i regulamin subskrypcji i zakupów (/regulamin-subskrypcji-i-zakupow); w sprawach zwrotów ma pierwszeństwo. Nie stosujemy zapisów typu "sprzedaż ostateczna" - Twoje prawa konsumenckie pozostają nienaruszone, a opisana niżej gwarancja ich nie ogranicza ani nie zastępuje.`,
    sections: [
      {
        id: "gwarancja",
        icon: "CalendarClock",
        heading: `Gwarancja ${REFUND_WINDOW_DAYS} dni`,
        paragraphs: [
          `Jeśli zakup nie spełnia Twoich oczekiwań, możesz poprosić o pełny zwrot w ciągu ${REFUND_WINDOW_DAYS} dni od daty zamówienia. Nie musisz podawać przyczyny.`,
          "Dotyczy to subskrypcji indywidualnych i zespołowych, dostępów jednorazowych do treści oraz biletów na wydarzenia płatne (z zastrzeżeniem terminu wydarzenia opisanego niżej).",
        ],
      },
      {
        id: "jak",
        icon: "Send",
        heading: "Jak złożyć wniosek",
        bullets: [
          `Napisz do nas na ${LEGAL_CONTACT_EMAIL}, podając numer transakcji z maila potwierdzającego - to najszybsza droga. Wniosek możesz też wysłać pisemnie na adres ${LEGAL_ENTITY_ADDRESS}.`,
          `Zgłoszenie przekazujemy do rozliczenia naszemu operatorowi płatności, ${PAYMENT_PROVIDER_NAME}, który technicznie realizuje zwrot środków.`,
          "Wnioski rozpatrujemy zwykle w 1-2 dni robocze, a najpóźniej w ciągu 14 dni od ich otrzymania.",
        ],
      },
      {
        id: "zwrot-srodkow",
        icon: "Wallet",
        heading: "Kiedy otrzymasz pieniądze",
        paragraphs: [
          "Po zatwierdzeniu zwrotu środki wracają tą samą metodą płatności, którą wykonano zakup. Zaksięgowanie po stronie banku lub operatora karty trwa zwykle 3-10 dni roboczych.",
          "Jeżeli odstępujesz od umowy na podstawie ustawy o prawach konsumenta, zwracamy płatność niezwłocznie, nie później niż w terminie 14 dni od otrzymania oświadczenia o odstąpieniu, przy użyciu takiego samego sposobu zapłaty, jakiego użyłeś, chyba że wyraźnie zgodzisz się na inny sposób, który nie wiąże się dla Ciebie z kosztami (art. 32 ustawy o prawach konsumenta).",
          "Po zwrocie dostęp do treści premium wygasa, a subskrypcja nie odnawia się dalej.",
        ],
      },
      {
        id: "subskrypcje",
        icon: "RotateCcw",
        heading: "Anulowanie subskrypcji",
        paragraphs: [
          "Subskrypcję możesz anulować w każdej chwili w portalu klienta. Anulowanie zatrzymuje kolejne odnowienia, a dostęp zachowujesz do końca opłaconego okresu.",
          `Jeśli odnowienie nastąpiło przez pomyłkę, zgłoś to w ciągu ${REFUND_WINDOW_DAYS} dni - zwracamy opłatę za nowy okres.`,
        ],
      },
      {
        id: "bilety",
        icon: "Ticket",
        heading: "Bilety na wydarzenia",
        bullets: [
          "Bilet możesz zwrócić samodzielnie, rezygnując z udziału w wydarzeniu, do 7 dni przed jego rozpoczęciem, ale nie później niż 30 dni od zapłaty - liczy się termin, który upływa wcześniej. Przed potwierdzeniem rezygnacji pokazujemy, czy i w jakiej kwocie przysługuje Ci zwrot.",
          "Termin zwrotu obowiązujący w chwili zakupu wiąże nas także wtedy, gdy później zmienimy ustawienia wydarzenia - zmiana nie skraca terminu, z którego możesz skorzystać.",
          "Po upływie terminu wniosek o zwrot rozpatruje indywidualnie organizator wydarzenia.",
          "Jeśli odwołamy wydarzenie, zwracamy pełną opłatę albo - za Twoją zgodą - przenosimy ją na inny termin. Wybór należy do Ciebie.",
          "Jeśli wydarzenie zostanie przeniesione na inny dzień lub do innego miasta albo zasadniczo zmieni się jego formuła, możesz zrezygnować z udziału z pełnym zwrotem opłaty albo zachować bilet na nowy termin. Szczegóły opisuje regulamin wydarzeń (/regulamin-wydarzen-i-biletow).",
          "Ustawowe prawo odstąpienia od umowy nie przysługuje przy biletach na wydarzenia z oznaczonym dniem (art. 38 ust. 1 pkt 12 ustawy o prawach konsumenta). Opisane tu zasady są naszą umowną gwarancją, szerszą niż wymaga ustawa; szczegóły rezygnacji z udziału opisuje regulamin wydarzeń (/regulamin-wydarzen-i-biletow).",
        ],
      },
      {
        id: "darowizny",
        icon: "HeartHandshake",
        heading: "Darowizny",
        paragraphs: [
          "Darowizny przyjmujemy przez stronę wpłat Serwisu (/donate), a płatność obsługuje nasz operator płatności. Okresowo możemy prowadzić zbiórkę w zewnętrznym serwisie zbiórkowym (zrzutka.pl) - takie wpłaty nie przechodzą przez nasz system i obowiązują przy nich także zasady tego serwisu.",
          "Darowizna jest dobrowolna i nie jest zakupem, dlatego nie obejmuje jej gwarancja zwrotu ani ustawowe prawo odstąpienia. Jeśli wpłata była pomyłkowa lub w błędnej kwocie, skontaktuj się z nami w ciągu 30 dni - zwrócimy ją, a przy zbiórce zewnętrznej pomożemy ją odzyskać zgodnie z zasadami serwisu zbiórkowego. Darowiznę cykliczną możesz zatrzymać w każdej chwili.",
        ],
      },
      {
        id: "reklamacje",
        icon: "MessageSquareWarning",
        heading: "Reklamacje",
        paragraphs: [
          `Jeśli usługa działa nieprawidłowo albo nie jest zgodna z umową, złóż reklamację e-mailem na ${LEGAL_CONTACT_EMAIL} albo pisemnie na adres ${LEGAL_ENTITY_ADDRESS}. Podaj, czego dotyczy (adres e-mail konta lub numer zamówienia), opis problemu i oczekiwany sposób rozwiązania. Brak któregoś z tych elementów nie powoduje odrzucenia reklamacji - najwyżej poprosimy o uzupełnienie.`,
        ],
        bullets: [
          "Odpowiadamy w terminie 14 dni od otrzymania reklamacji. Jeżeli nie odpowiemy konsumentowi w tym terminie, uważa się, że uznaliśmy reklamację (art. 7a ustawy o prawach konsumenta).",
          "W przypadku dłuższej awarii uniemożliwiającej korzystanie z subskrypcji przedłużamy okres dostępu lub zwracamy proporcjonalną część opłaty.",
          "Uprawnienia z tytułu niezgodności treści i usług cyfrowych z umową - doprowadzenie do zgodności, obniżenie ceny albo odstąpienie od umowy - opisuje regulamin subskrypcji i zakupów (/regulamin-subskrypcji-i-zakupow).",
          "Spór, którego nie uda się rozwiązać bezpośrednio, konsument może skierować do polubownego rozwiązania - w Polsce do powiatowego (miejskiego) rzecznika konsumentów, wojewódzkiego inspektora Inspekcji Handlowej albo innego podmiotu uprawnionego z wykazu prowadzonego przez Prezesa UOKiK. Europejska platforma ODR została wyłączona 20 lipca 2025 r. na mocy rozporządzenia (UE) 2024/3228 i nie przyjmuje już zgłoszeń.",
        ],
      },
      {
        id: "sprzedawca",
        icon: "Building2",
        heading: "Sprzedawca",
        paragraphs: [
          `Sprzedawcą i stroną umowy jest ${LEGAL_ENTITY_FULL} z siedzibą w Warszawie, ${LEGAL_ENTITY_ADDRESS}, KRS ${LEGAL_ENTITY_KRS}, NIP ${LEGAL_ENTITY_NIP}. Kontakt: ${LEGAL_CONTACT_EMAIL}. Pełne dane rejestrowe znajdziesz na stronie statutu (/statut).`,
        ],
      },
      {
        id: "payment-provider",
        icon: "Store",
        heading: "Kto obsługuje zwroty",
        paragraphs: [
          PAYMENT_PROVIDER_DISCLOSURE.pl,
          `Zgłoszenia przyjmujemy pod adresem ${LEGAL_CONTACT_EMAIL}; techniczne rozliczenie zwrotu (w tym termin ${REFUND_WINDOW_DAYS} dni) realizuje nasz operator płatności.`,
        ],
      },
    ],
  },
  en: {
    eyebrow: "Refunds",
    ...REFUNDS_META.en,
    updated: `Last updated: ${REFUNDS_UPDATED}`,
    footnote: `This policy is maintained by ${LEGAL_ENTITY_FULL}. It supplements the terms and conditions (/regulamin) and the subscriptions and purchases terms (/regulamin-subskrypcji-i-zakupow); on refunds it prevails. We do not use "all sales final" clauses - your statutory consumer rights are unaffected, and the guarantee below neither limits nor replaces them.`,
    sections: [
      {
        id: "gwarancja",
        icon: "CalendarClock",
        heading: `${REFUND_WINDOW_DAYS}-day guarantee`,
        paragraphs: [
          `If your purchase does not meet your expectations, you can request a full refund within ${REFUND_WINDOW_DAYS} days of the order date. No reason required.`,
          "This covers individual and team subscriptions, one-off content access and paid event tickets (subject to the event deadline described below).",
        ],
      },
      {
        id: "jak",
        icon: "Send",
        heading: "How to request a refund",
        bullets: [
          `Write to ${LEGAL_CONTACT_EMAIL} with the transaction number from your confirmation email - this is the fastest route. You can also send the request in writing to ${LEGAL_ENTITY_ADDRESS}.`,
          `We forward the request to our payment provider, ${PAYMENT_PROVIDER_NAME}, which technically processes the refund.`,
          "Requests are usually processed within 1-2 business days, and at the latest within 14 days of receipt.",
        ],
      },
      {
        id: "zwrot-srodkow",
        icon: "Wallet",
        heading: "When you get your money",
        paragraphs: [
          "Once approved, the refund goes back to the original payment method. Banks and card issuers typically post it within 3-10 business days.",
          "If you withdraw from the contract under the Polish Consumer Rights Act, we refund the payment without undue delay and no later than 14 days after receiving your notice of withdrawal, using the same means of payment you used, unless you expressly agree to another means that costs you nothing (Article 32 of the Consumer Rights Act).",
          "After a refund, premium access ends and the subscription does not renew.",
        ],
      },
      {
        id: "subskrypcje",
        icon: "RotateCcw",
        heading: "Cancelling a subscription",
        paragraphs: [
          "You can cancel at any time in the customer portal. Cancelling stops future renewals and access continues until the end of the paid period.",
          `If a renewal was charged by mistake, tell us within ${REFUND_WINDOW_DAYS} days and we refund the new period.`,
        ],
      },
      {
        id: "bilety",
        icon: "Ticket",
        heading: "Event tickets",
        bullets: [
          "You can refund a ticket yourself by cancelling your attendance up to 7 days before the event starts, but no later than 30 days after payment - whichever comes first. Before you confirm the cancellation we show whether a refund applies and how much.",
          "The refund deadline in force when you bought the ticket binds us even if we later change the event settings - a change never shortens the deadline available to you.",
          "After the deadline, a refund request is reviewed individually by the event organiser.",
          "If we cancel an event, we refund the fee in full or - with your agreement - move it to another date. The choice is yours.",
          "If an event moves to a different date or city, or its format changes fundamentally, you may withdraw with a full refund or keep your ticket for the new date. Details are in the events terms (/regulamin-wydarzen-i-biletow).",
          "The statutory right of withdrawal does not apply to tickets for events with a specified date (Article 38(1)(12) of the Consumer Rights Act). The rules above are our contractual guarantee, broader than the law requires; cancellation of attendance is described in the events terms (/regulamin-wydarzen-i-biletow).",
        ],
      },
      {
        id: "darowizny",
        icon: "HeartHandshake",
        heading: "Donations",
        paragraphs: [
          "We accept donations through the service's donation page (/donate), with payment handled by our payment provider. From time to time we may run a fundraiser on an external platform (zrzutka.pl) - such payments do not pass through our system and that platform's rules also apply.",
          "A donation is voluntary and not a purchase, so neither the refund guarantee nor the statutory right of withdrawal covers it. If a payment was made by mistake or for a wrong amount, contact us within 30 days - we will return it, and for an external fundraiser we will help you recover it under that platform's rules. You can stop a recurring donation at any time.",
        ],
      },
      {
        id: "reklamacje",
        icon: "MessageSquareWarning",
        heading: "Complaints",
        paragraphs: [
          `If the service does not work properly or does not conform to the contract, file a complaint by email at ${LEGAL_CONTACT_EMAIL} or in writing at ${LEGAL_ENTITY_ADDRESS}. Tell us what it concerns (your account email or order number), describe the problem and say how you would like it resolved. A missing element never leads to rejection - at most we ask you to complete it.`,
        ],
        bullets: [
          "We respond within 14 days of receiving the complaint. If we do not respond to a consumer within that period, the complaint is deemed accepted (Article 7a of the Consumer Rights Act).",
          "For prolonged outages that prevent use of a subscription we extend the access period or refund a pro-rated amount.",
          "Remedies for digital content and digital services that do not conform to the contract - bringing them into conformity, a price reduction or withdrawal from the contract - are set out in the subscriptions and purchases terms (/regulamin-subskrypcji-i-zakupow).",
          "A dispute that cannot be settled directly may be referred by a consumer to alternative dispute resolution - in Poland to the district (municipal) consumer ombudsman, the regional Trade Inspection inspector or another entity from the list kept by the President of UOKiK. The European ODR platform was shut down on 20 July 2025 under Regulation (EU) 2024/3228 and no longer accepts submissions.",
        ],
      },
      {
        id: "sprzedawca",
        icon: "Building2",
        heading: "The seller",
        paragraphs: [
          `The seller and party to the contract is ${LEGAL_ENTITY_FULL}, registered office in Warsaw, ${LEGAL_ENTITY_ADDRESS}, National Court Register (KRS) ${LEGAL_ENTITY_KRS}, tax ID (NIP) ${LEGAL_ENTITY_NIP}. Contact: ${LEGAL_CONTACT_EMAIL}. Full registration details are on the statute page (/statut).`,
        ],
      },
      {
        id: "payment-provider",
        icon: "Store",
        heading: "Who handles refunds",
        paragraphs: [
          PAYMENT_PROVIDER_DISCLOSURE.en,
          `Send requests to ${LEGAL_CONTACT_EMAIL}; the technical settlement of the refund (including the ${REFUND_WINDOW_DAYS}-day window) is carried out by our payment provider.`,
        ],
      },
    ],
  },
};
