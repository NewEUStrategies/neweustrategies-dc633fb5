// Wiadomości do kandydatów i personelu - ścieżka rekrutacyjna (RODO).
//
// Źródło treści: docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, część D.6.
// Zasady wspólne (egzekwowane tu, a nie w każdym nadawcy osobno):
//  * wiadomości są WYŁĄCZNIE informacyjne - żadnych treści promocyjnych
//    (newsletter, wydarzenia, oferta), bo wtedy stałyby się informacją
//    handlową wymagającą odrębnej zgody (art. 398 Prawa komunikacji
//    elektronicznej);
//  * każda ma stopkę z pełną nazwą i adresem administratora oraz linkiem do
//    informacji dla kandydatów (art. 13 RODO);
//  * powiadomienie PERSONELU nie niesie danych osobowych kandydata - kopia
//    w skrzynce pocztowej leżałaby poza retencją zgłoszenia (luka L9).
//
// Moduł jest czysty: dostaje gotowe adresy i daty, nie czyta bazy ani
// środowiska - nadawca (funkcja serwerowa, job) składa kontekst.
import { LEGAL_CONTACT_EMAIL, LEGAL_ENTITY_FULL } from "@/lib/legal/entity";
import { LEGAL_ENTITY_ADDRESS, LEGAL_ENTITY_KRS } from "@/lib/legal/registration";
import {
  formatRecruitmentDate,
  formatRetentionPeriod,
  RECRUITMENT_FUTURE_MONTHS,
  RECRUITMENT_RETENTION_DEFAULT_DAYS,
  type RecruitmentLang,
} from "./recruitmentConsent";

// Formatowanie daty mieszka w liściu `recruitmentConsent` (czyta je także
// strona decyzji bez ładowania budowniczych wiadomości).
export { formatRecruitmentDate };

export interface RecruitmentEmail {
  subject: string;
  html: string;
  text: string;
}

function esc(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

/** Akapit wiadomości: zwykły tekst (escapowany) albo tekst z jednym linkiem. */
type Paragraph = string | { before: string; href: string; label: string; after?: string };

function paragraphHtml(p: Paragraph): string {
  if (typeof p === "string") return `<p style="margin:0 0 12px">${esc(p)}</p>`;
  return `<p style="margin:0 0 12px">${esc(p.before)}<a href="${esc(p.href)}" style="color:#111">${esc(p.label)}</a>${esc(p.after ?? "")}</p>`;
}

function paragraphText(p: Paragraph): string {
  if (typeof p === "string") return p;
  return `${p.before}${p.label}: ${p.href}${p.after ?? ""}`;
}

function footer(lang: RecruitmentLang, noticeUrl: string): Paragraph[] {
  return lang === "en"
    ? [
        `Controller: ${LEGAL_ENTITY_FULL}, ${LEGAL_ENTITY_ADDRESS}, National Court Register (KRS) ${LEGAL_ENTITY_KRS}. Data protection contact: ${LEGAL_CONTACT_EMAIL}.`,
        {
          before: "How we process candidates' data: ",
          href: noticeUrl,
          label: "information for candidates",
          after: ".",
        },
        "This is an organisational message about your application. It contains no marketing content.",
      ]
    : [
        `Administrator danych: ${LEGAL_ENTITY_FULL}, ${LEGAL_ENTITY_ADDRESS}, KRS ${LEGAL_ENTITY_KRS}. Kontakt w sprawie danych osobowych: ${LEGAL_CONTACT_EMAIL}.`,
        {
          before: "Zasady przetwarzania danych kandydatów: ",
          href: noticeUrl,
          label: "informacja dla kandydatów",
          after: ".",
        },
        "To wiadomość organizacyjna dotycząca Twojego zgłoszenia. Nie zawiera treści marketingowych.",
      ];
}

function render(
  subject: string,
  lang: RecruitmentLang,
  body: Paragraph[],
  noticeUrl: string,
): RecruitmentEmail {
  const signature =
    lang === "en"
      ? "The Fundacja New European Strategies team"
      : "Zespół Fundacji New European Strategies";
  const foot = footer(lang, noticeUrl);
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111;max-width:560px">
      ${body.map(paragraphHtml).join("\n      ")}
      <p style="margin:0 0 12px">${esc(signature)}</p>
      <hr style="border:none;border-top:1px solid #eee;margin:16px 0" />
      <div style="color:#666;font-size:12px">
        ${foot.map(paragraphHtml).join("\n        ")}
      </div>
    </div>`;
  const text = [...body.map(paragraphText), signature, "--", ...foot.map(paragraphText)].join(
    "\n\n",
  );
  return { subject, html, text };
}

function greeting(lang: RecruitmentLang, firstName: string): string {
  const name = firstName.trim();
  if (lang === "en") return name ? `Hello ${name},` : "Hello,";
  return name ? `Dzień dobry ${name},` : "Dzień dobry,";
}

// ---------------------------------------------------------------------------
// E0 - potwierdzenie przyjęcia zgłoszenia (natychmiast po wysyłce)
// ---------------------------------------------------------------------------

export interface ApplicationReceivedInput {
  lang: RecruitmentLang;
  firstName: string;
  roleLabel: string;
  /** Czy kandydat zaznaczył zgodę na przyszłe rekrutacje. */
  futureConsent: boolean;
  /** Czy kandydat zaznaczył zgodę na dane ponad art. 22¹ KP. */
  extraDataConsent: boolean;
  /** Chwila przyjęcia zgłoszenia - od niej liczy się ważność zgody. */
  receivedAt: Date;
  /**
   * Koniec zgody zapisany w bazie (`career_applications.future_consent_until`)
   * - ta sama data co w tokenie, E2-E4 i panelu. Brak = wyliczenie z
   * `receivedAt` (awaria odczytu).
   */
  futureConsentUntil?: Date | null;
  /** Okres przechowywania po zamknięciu procesu (`career_settings.cv_retention_days`). */
  retentionDays?: number;
  /** Bezwzględny adres klauzuli informacyjnej. */
  noticeUrl: string;
  /**
   * Podpisany link wycofania zgody (ścieżka przedłużania, D.6). Bez niego
   * wiadomość podaje adres e-mail - wycofanie musi być zawsze możliwe.
   */
  withdrawUrl?: string | null;
}

export function buildApplicationReceivedEmail(input: ApplicationReceivedInput): RecruitmentEmail {
  const { lang } = input;
  let until = input.futureConsentUntil ?? null;
  if (!until) {
    until = new Date(input.receivedAt.getTime());
    until.setUTCMonth(until.getUTCMonth() + RECRUITMENT_FUTURE_MONTHS);
  }
  const untilLabel = formatRecruitmentDate(until, lang);
  const period = formatRetentionPeriod(
    input.retentionDays ?? RECRUITMENT_RETENTION_DEFAULT_DAYS,
    lang,
  );

  if (lang === "en") {
    const body: Paragraph[] = [
      greeting(lang, input.firstName),
      `Thank you for applying for: ${input.roleLabel}. We confirm that your application has reached us. A person reads every application; we will get back to you once the initial review is complete.`,
      `${LEGAL_ENTITY_FULL} processes your data to run this recruitment. After it ends we keep the data for ${period} solely in case of claims related to the recruitment, and then delete it together with your CV.`,
    ];
    if (input.futureConsent) {
      body.push(
        input.withdrawUrl
          ? {
              before: `You have also consented to taking part in future recruitment. The consent is valid until ${untilLabel}; before that date we will ask whether you want to extend it. You can withdraw it at any time: `,
              href: input.withdrawUrl,
              label: "withdraw consent",
              after: ".",
            }
          : `You have also consented to taking part in future recruitment. The consent is valid until ${untilLabel}; before that date we will ask whether you want to extend it. You can withdraw it at any time by replying to this message or writing to ${LEGAL_CONTACT_EMAIL}.`,
      );
    }
    if (input.extraDataConsent) {
      body.push(
        `You have consented to the processing of data in your CV that go beyond the scope required by law. You can withdraw this consent at any time by writing to ${LEGAL_CONTACT_EMAIL}; it will not affect the assessment of your application.`,
      );
    }
    return render(
      `We have received your application - ${input.roleLabel}`,
      lang,
      body,
      input.noticeUrl,
    );
  }

  const body: Paragraph[] = [
    greeting(lang, input.firstName),
    `dziękujemy za zgłoszenie: ${input.roleLabel}. Potwierdzamy, że do nas dotarło. Każde zgłoszenie czyta człowiek; odpowiemy po zakończeniu wstępnej oceny.`,
    `Twoje dane przetwarza ${LEGAL_ENTITY_FULL} w celu przeprowadzenia tej rekrutacji. Po jej zakończeniu przechowujemy je przez ${period} wyłącznie na wypadek ewentualnych roszczeń związanych z rekrutacją, a następnie usuwamy razem z CV.`,
  ];
  if (input.futureConsent) {
    body.push(
      input.withdrawUrl
        ? {
            before: `Wyraziłeś(-aś) także zgodę na udział w przyszłych rekrutacjach. Obowiązuje ona do ${untilLabel}; przed tą datą zapytamy, czy chcesz ją przedłużyć. Możesz ją wycofać w każdej chwili: `,
            href: input.withdrawUrl,
            label: "wycofaj zgodę",
            after: ".",
          }
        : `Wyraziłeś(-aś) także zgodę na udział w przyszłych rekrutacjach. Obowiązuje ona do ${untilLabel}; przed tą datą zapytamy, czy chcesz ją przedłużyć. Możesz ją wycofać w każdej chwili, odpowiadając na tę wiadomość albo pisząc na ${LEGAL_CONTACT_EMAIL}.`,
    );
  }
  if (input.extraDataConsent) {
    body.push(
      `Wyraziłeś(-aś) zgodę na przetwarzanie danych z CV wykraczających poza zakres wymagany przepisami. Możesz ją wycofać w każdej chwili, pisząc na ${LEGAL_CONTACT_EMAIL}; nie wpłynie to na ocenę zgłoszenia.`,
    );
  }
  return render(`Otrzymaliśmy Twoje zgłoszenie - ${input.roleLabel}`, lang, body, input.noticeUrl);
}

// ---------------------------------------------------------------------------
// Powiadomienie personelu - BEZ danych osobowych kandydata
// ---------------------------------------------------------------------------

export interface ApplicationAdminNoticeInput {
  roleLabel: string;
  department: string;
  lang: RecruitmentLang;
  futureConsent: boolean;
  /** Bezwzględny adres skrzynki rekrutacji w panelu. */
  panelUrl: string;
}

export function buildApplicationAdminNotice(input: ApplicationAdminNoticeInput): {
  subject: string;
  html: string;
} {
  const subject = `[Rekrutacja] Nowe zgłoszenie: ${input.roleLabel}`;
  const rows: Array<[string, string]> = [
    ["Rola", input.roleLabel],
    ["Dział", input.department || "-"],
    ["Język zgłoszenia", input.lang],
    ["Zgoda na przyszłe rekrutacje", input.futureConsent ? "tak" : "nie"],
  ];
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111;max-width:640px">
      <h2 style="margin:0 0 12px">${esc(subject)}</h2>
      <table style="border-collapse:collapse;font-size:14px">
        ${rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`).join("")}
      </table>
      <p style="margin:16px 0 0"><a href="${esc(input.panelUrl)}" style="color:#111">Otwórz zgłoszenie w panelu rekrutacji</a></p>
      <p style="margin:16px 0 0;color:#666;font-size:12px">Dane kandydata i CV są wyłącznie w panelu - zgodnie z procedurą przetwarzania danych kandydatów nie przesyłamy ich pocztą, żeby nie powstawały kopie poza retencją zgłoszenia.</p>
    </div>`;
  return { subject, html };
}

// ---------------------------------------------------------------------------
// E1 - zakończenie procesu (odrzucony / wycofane), 24 h po zmianie etapu
// ---------------------------------------------------------------------------

export interface ProcessClosedInput {
  lang: RecruitmentLang;
  firstName: string;
  roleLabel: string;
  /** `rejected` - decyzja fundacji; `withdrawn` - kandydat wycofał zgłoszenie. */
  stage: "rejected" | "withdrawn";
  /** Koniec przechowywania danych po zamknięciu procesu. */
  retentionUntil: Date;
  /** Koniec ważnej zgody na przyszłe rekrutacje (`null` = brak zgody). */
  futureConsentUntil: Date | null;
  /**
   * Link decyzji: przy ważnej zgodzie - wycofanie; bez zgody - JEDYNE
   * zaproszenie do bazy kandydatów (udzielenie). `null` = bez akapitu
   * zaproszenia (zaproszenie już wyszło, kandydat wycofał zgodę albo sam
   * zakończył proces).
   */
  decisionUrl: string | null;
  noticeUrl: string;
}

export function buildProcessClosedEmail(input: ProcessClosedInput): RecruitmentEmail {
  const { lang } = input;
  const retention = formatRecruitmentDate(input.retentionUntil, lang);
  const consentActive = input.futureConsentUntil !== null;
  const until = consentActive ? formatRecruitmentDate(input.futureConsentUntil as Date, lang) : "";
  const url = input.decisionUrl;

  if (lang === "en") {
    const body: Paragraph[] = [
      greeting(lang, input.firstName),
      input.stage === "withdrawn"
        ? `We confirm that your application for ${input.roleLabel} has been withdrawn and the process is closed.`
        : `Thank you for taking part in the recruitment for ${input.roleLabel}. This time we will not continue the process with you.`,
    ];
    if (consentActive) {
      // Dwa cele, dwie daty: baza kandydatów (zgoda) i roszczenia (okres
      // przechowywania) - dane znikają po późniejszej z nich.
      body.push(
        `In line with your consent, we will keep your application in our pool of candidates for future recruitment until ${until}. Regardless of the consent, we keep the data of this recruitment until ${retention} in case of claims related to it. After the later of these dates we will delete the data together with your CV.`,
      );
      if (url) {
        body.push({
          before: "You can withdraw the consent at any time: ",
          href: url,
          label: "withdraw consent",
          after: ".",
        });
      }
    } else {
      body.push(
        `We will keep your data until ${retention} solely in case of claims related to this recruitment, without using it for any other purpose. After that date we will delete it together with your CV.`,
      );
      if (url) {
        body.push({
          before: `If you would like us to consider you in future recruitment, you can consent to that for ${RECRUITMENT_FUTURE_MONTHS} months: `,
          href: url,
          label: "join the pool of candidates",
          after: ". This is the only message in which we ask; not responding changes nothing.",
        });
      }
    }
    return render(`Recruitment closed - ${input.roleLabel}`, lang, body, input.noticeUrl);
  }

  const body: Paragraph[] = [
    greeting(lang, input.firstName),
    input.stage === "withdrawn"
      ? `potwierdzamy wycofanie zgłoszenia na stanowisko ${input.roleLabel} i zakończenie procesu.`
      : `dziękujemy za udział w rekrutacji na stanowisko ${input.roleLabel}. Tym razem nie będziemy kontynuować procesu z Twoim udziałem.`,
  ];
  if (consentActive) {
    body.push(
      `Zgodnie z Twoją zgodą zachowamy zgłoszenie w bazie kandydatów do przyszłych rekrutacji do ${until}. Niezależnie od zgody dane z tej rekrutacji przechowujemy do ${retention} na wypadek ewentualnych roszczeń z nią związanych. Po upływie późniejszej z tych dat usuniemy je razem z CV.`,
    );
    if (url) {
      body.push({
        before: "Zgodę możesz wycofać w każdej chwili: ",
        href: url,
        label: "wycofaj zgodę",
        after: ".",
      });
    }
  } else {
    body.push(
      `Twoje dane przechowamy do ${retention} wyłącznie na wypadek ewentualnych roszczeń związanych z tą rekrutacją, bez wykorzystywania ich w innych celach. Po tej dacie usuniemy je razem z CV.`,
    );
    if (url) {
      body.push({
        before: `Jeżeli chcesz, abyśmy wzięli Cię pod uwagę w kolejnych naborach, możesz wyrazić na to zgodę na ${RECRUITMENT_FUTURE_MONTHS} miesięcy: `,
        href: url,
        label: "dołącz do bazy kandydatów",
        after: ". To jedyna wiadomość, w której o to pytamy; brak reakcji niczego nie zmienia.",
      });
    }
  }
  return render(`Zakończenie rekrutacji - ${input.roleLabel}`, lang, body, input.noticeUrl);
}

// ---------------------------------------------------------------------------
// E2 / E3 - prośba o przedłużenie zgody i jedno przypomnienie
// ---------------------------------------------------------------------------

export interface ConsentRenewalInput {
  lang: RecruitmentLang;
  firstName: string;
  /** `renewal` - E2 (30 dni przed), `reminder` - E3 (7 dni przed, ostatnia). */
  kind: "renewal" | "reminder";
  futureConsentUntil: Date;
  /**
   * Koniec okresu przechowywania po zamkniętym procesie, jeżeli wypada PO
   * wygaśnięciu zgody (dane zostaną do tej daty); `null` - usunięcie razem
   * z wygaśnięciem zgody albo proces jeszcze otwarty.
   */
  retentionUntil: Date | null;
  /** Proces rekrutacji wciąż otwarty - dane bieżącego procesu zostają. */
  processOpen: boolean;
  decisionUrl: string;
  noticeUrl: string;
}

export function buildConsentRenewalEmail(input: ConsentRenewalInput): RecruitmentEmail {
  const { lang } = input;
  const until = formatRecruitmentDate(input.futureConsentUntil, lang);
  const retention = input.retentionUntil ? formatRecruitmentDate(input.retentionUntil, lang) : null;

  if (lang === "en") {
    const after = input.processOpen
      ? "we will stop considering you for future recruitment; the data of your current application stays until that process ends."
      : retention
        ? `we will delete your data after ${retention}, when the retention period related to your last recruitment ends.`
        : "we will delete your data.";
    const body: Paragraph[] =
      input.kind === "reminder"
        ? [
            greeting(lang, input.firstName),
            `This is a reminder that your consent to the processing of your data for future recruitment expires on ${until}.`,
            {
              before: `Renew it for another ${RECRUITMENT_FUTURE_MONTHS} months, counted from the day you decide: `,
              href: input.decisionUrl,
              label: "decide",
              after: ".",
            },
            `This is the last message on this matter. Without your decision the consent will expire and ${after}`,
          ]
        : [
            greeting(lang, input.firstName),
            `You consented to the processing of your data and CV for future recruitment. The consent expires on ${until}.`,
            {
              before: `If you want us to keep considering you, renew it for another ${RECRUITMENT_FUTURE_MONTHS} months, counted from the day you decide: `,
              href: input.decisionUrl,
              label: "decide",
              after: ". On the same page you can also withdraw the consent.",
            },
            `If you do not decide, the consent will expire on ${until} and ${after} You do not need to do anything if you are not interested.`,
          ];
    return render(
      input.kind === "reminder"
        ? "Your consent to future recruitment expires in 7 days"
        : "Would you like to stay in the Fundacja New European Strategies candidate pool?",
      lang,
      body,
      input.noticeUrl,
    );
  }

  const after = input.processOpen
    ? "nie będziemy już brać Cię pod uwagę w kolejnych naborach; dane bieżącego zgłoszenia zostają do zakończenia tego procesu."
    : retention
      ? `usuniemy Twoje dane po ${retention}, gdy upłynie okres przechowywania związany z ostatnią rekrutacją.`
      : "usuniemy Twoje dane.";
  const body: Paragraph[] =
    input.kind === "reminder"
      ? [
          greeting(lang, input.firstName),
          `przypominamy, że ${until} wygasa Twoja zgoda na przetwarzanie danych w celu przyszłych rekrutacji.`,
          {
            before: `Zgoda na kolejne ${RECRUITMENT_FUTURE_MONTHS} miesięcy, licząc od dnia decyzji: `,
            href: input.decisionUrl,
            label: "podejmij decyzję",
            after: ".",
          },
          `To ostatnia wiadomość w tej sprawie. Bez Twojej decyzji zgoda wygaśnie, a ${after}`,
        ]
      : [
          greeting(lang, input.firstName),
          `wyraziłeś(-aś) zgodę na przetwarzanie Twoich danych i CV w celu przyszłych rekrutacji. Zgoda wygasa ${until}.`,
          {
            before: `Jeżeli chcesz, abyśmy nadal brali Cię pod uwagę w kolejnych naborach, wyraź ją na kolejne ${RECRUITMENT_FUTURE_MONTHS} miesięcy, licząc od dnia decyzji: `,
            href: input.decisionUrl,
            label: "podejmij decyzję",
            after: ". Na tej samej stronie możesz też wycofać zgodę.",
          },
          `Jeżeli nie podejmiesz decyzji, zgoda wygaśnie ${until}, a ${after} Nie musisz nic robić, jeżeli nie jesteś zainteresowany(-a).`,
        ];
  return render(
    input.kind === "reminder"
      ? "Za 7 dni wygasa Twoja zgoda na udział w przyszłych rekrutacjach"
      : "Czy chcesz pozostać w bazie kandydatów Fundacji New European Strategies?",
    lang,
    body,
    input.noticeUrl,
  );
}

// ---------------------------------------------------------------------------
// E4 - potwierdzenie udzielenia / przedłużenia zgody
// ---------------------------------------------------------------------------

export interface ConsentGrantedInput {
  lang: RecruitmentLang;
  firstName: string;
  futureConsentUntil: Date;
  /** Link wycofania z NOWYM nonce (stare linki po decyzji nie działają). */
  withdrawUrl: string;
  noticeUrl: string;
}

export function buildConsentGrantedEmail(input: ConsentGrantedInput): RecruitmentEmail {
  const { lang } = input;
  const until = formatRecruitmentDate(input.futureConsentUntil, lang);
  if (lang === "en") {
    return render(
      `Your consent is valid until ${until}`,
      lang,
      [
        greeting(lang, input.firstName),
        `We confirm your consent to the processing of your data and CV for future recruitment until ${until}. Before that date we will ask you again.`,
        {
          before: "You can withdraw the consent at any time: ",
          href: input.withdrawUrl,
          label: "withdraw consent",
          after: ".",
        },
      ],
      input.noticeUrl,
    );
  }
  return render(
    `Twoja zgoda obowiązuje do ${until}`,
    lang,
    [
      greeting(lang, input.firstName),
      `potwierdzamy zgodę na przetwarzanie Twoich danych i CV w celu przyszłych rekrutacji do ${until}. Przed tą datą ponownie zapytamy o decyzję.`,
      {
        before: "Zgodę możesz wycofać w każdej chwili: ",
        href: input.withdrawUrl,
        label: "wycofaj zgodę",
        after: ".",
      },
    ],
    input.noticeUrl,
  );
}

// ---------------------------------------------------------------------------
// E5 - potwierdzenie wycofania zgody
// ---------------------------------------------------------------------------

export interface ConsentWithdrawnInput {
  lang: RecruitmentLang;
  firstName: string;
  /** Dane usunięte od razu (okres po zamknięciu procesu już minął). */
  purged: boolean;
  /** Proces wciąż otwarty. */
  processOpen: boolean;
  /** Koniec przechowywania po zamkniętym procesie (gdy jeszcze trwa). */
  retentionUntil: Date | null;
  noticeUrl: string;
}

export function buildConsentWithdrawnEmail(input: ConsentWithdrawnInput): RecruitmentEmail {
  const { lang } = input;
  const retention = input.retentionUntil ? formatRecruitmentDate(input.retentionUntil, lang) : null;
  if (lang === "en") {
    const status = input.purged
      ? "We have deleted your data and CV. We have kept only the record of giving and withdrawing consent, as required by the accountability principle."
      : input.processOpen
        ? "We will not use your data in future recruitment. The data of your current application is processed until that process ends, and then for the retention period described in the information for candidates."
        : `We will not use your data in recruitment any more. We will keep it only until ${retention ?? "the end of the retention period"} in case of claims related to the recruitment, and then delete it.`;
    return render(
      "Your consent to future recruitment has been withdrawn",
      lang,
      [
        greeting(lang, input.firstName),
        "We confirm the withdrawal of your consent to the processing of your data for future recruitment.",
        status,
      ],
      input.noticeUrl,
    );
  }
  const status = input.purged
    ? "Usunęliśmy Twoje dane i CV. Zachowaliśmy wyłącznie zapis wyrażenia i wycofania zgody, którego wymaga od nas zasada rozliczalności."
    : input.processOpen
      ? "Nie będziemy wykorzystywać Twoich danych w przyszłych rekrutacjach. Dane bieżącego zgłoszenia przetwarzamy do zakończenia tego procesu, a następnie przez okres opisany w informacji dla kandydatów."
      : `Nie będziemy już wykorzystywać Twoich danych w rekrutacjach. Przechowamy je wyłącznie do ${retention ?? "końca okresu przechowywania"} na wypadek roszczeń związanych z rekrutacją, a następnie usuniemy.`;
  return render(
    "Potwierdzamy wycofanie zgody na udział w przyszłych rekrutacjach",
    lang,
    [
      greeting(lang, input.firstName),
      "potwierdzamy wycofanie zgody na przetwarzanie danych w celu przyszłych rekrutacji.",
      status,
    ],
    input.noticeUrl,
  );
}

// ---------------------------------------------------------------------------
// EL - informacja dla kandydatów sprzed zmiany formularza (uznanie zgody)
// ---------------------------------------------------------------------------

export interface LegacyConsentNoticeInput {
  lang: RecruitmentLang;
  firstName: string;
  roleLabel: string;
  /** Koniec uznanej zgody (12 miesięcy od zgłoszenia, min. 45 dni od wdrożenia). */
  futureConsentUntil: Date;
  /** Link do strony decyzji (wycofanie albo świadome udzielenie na 12 miesięcy). */
  decisionUrl: string;
  noticeUrl: string;
}

/**
 * Wiadomość EL (decyzja administratora 2026-11-23): kandydat, który wysłał CV
 * przez dawny formularz, dowiaduje się, że jego zgodę „w celu prowadzenia
 * rekrutacji" traktujemy jako obejmującą przyszłe nabory do wskazanej daty -
 * z wycofaniem na stronie decyzji jednym przyciskiem (art. 7 ust. 3, art. 13
 * ust. 3 RODO).
 */
export function buildLegacyConsentNoticeEmail(input: LegacyConsentNoticeInput): RecruitmentEmail {
  const { lang } = input;
  const until = formatRecruitmentDate(input.futureConsentUntil, lang);
  const role = input.roleLabel.trim();
  if (lang === "en") {
    return render(
      "Your application in the Fundacja New European Strategies candidate pool",
      lang,
      [
        greeting(lang, input.firstName),
        `You sent us an application${role ? ` (${role})` : ""}, consenting to the processing of your data for the purposes of recruitment by New European Strategies. In line with that consent we would like to consider you in future recruitment as well, so we are keeping your application and CV in our candidate pool until ${until}.`,
        {
          before:
            "If you do not want us to do so, you can withdraw your consent on the decision page: ",
          href: input.decisionUrl,
          label: "decide",
          after:
            ". One button is enough; on the same page you can also confirm your consent for 12 months. After withdrawal we will not use your data in further recruitment.",
        },
        `Before ${until} we will ask whether you want to stay in the pool; without your answer the consent will expire and we will delete your data.`,
      ],
      input.noticeUrl,
    );
  }
  return render(
    "Twoje zgłoszenie w bazie kandydatów Fundacji New European Strategies",
    lang,
    [
      greeting(lang, input.firstName),
      `przesłałeś(-aś) nam zgłoszenie rekrutacyjne${role ? ` (${role})` : ""}, wyrażając zgodę na przetwarzanie danych w celu prowadzenia rekrutacji przez New European Strategies. Zgodnie z tą zgodą chcemy brać Cię pod uwagę także w kolejnych naborach, dlatego zachowujemy Twoje zgłoszenie i CV w bazie kandydatów do ${until}.`,
      {
        before: "Jeżeli nie chcesz, abyśmy to robili, możesz wycofać zgodę na stronie decyzji: ",
        href: input.decisionUrl,
        label: "podejmij decyzję",
        after:
          ". Wystarczy jeden przycisk; na tej samej stronie możesz też potwierdzić zgodę na 12 miesięcy. Po wycofaniu nie będziemy wykorzystywać Twoich danych w kolejnych rekrutacjach.",
      },
      `Przed ${until} zapytamy, czy chcesz pozostać w bazie; bez Twojej odpowiedzi zgoda wygaśnie, a dane usuniemy.`,
    ],
    input.noticeUrl,
  );
}
