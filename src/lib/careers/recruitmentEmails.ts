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
  RECRUITMENT_FUTURE_MONTHS,
  RECRUITMENT_RETENTION_AFTER_CLOSE_MONTHS,
  type RecruitmentLang,
} from "./recruitmentConsent";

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

/** Data w strefie administratora - kandydat czyta dzień, nie znacznik czasu. */
export function formatRecruitmentDate(date: Date, lang: RecruitmentLang): string {
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "pl-PL", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Warsaw",
  }).format(date);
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
  const until = new Date(input.receivedAt.getTime());
  until.setUTCMonth(until.getUTCMonth() + RECRUITMENT_FUTURE_MONTHS);
  const untilLabel = formatRecruitmentDate(until, lang);
  const months = RECRUITMENT_RETENTION_AFTER_CLOSE_MONTHS;

  if (lang === "en") {
    const body: Paragraph[] = [
      greeting(lang, input.firstName),
      `Thank you for applying for: ${input.roleLabel}. We confirm that your application has reached us. A person reads every application; we will get back to you once the initial review is complete.`,
      `${LEGAL_ENTITY_FULL} processes your data to run this recruitment. After it ends we keep the data for ${months} months solely in case of claims related to the recruitment, and then delete it together with your CV.`,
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
    `Twoje dane przetwarza ${LEGAL_ENTITY_FULL} w celu przeprowadzenia tej rekrutacji. Po jej zakończeniu przechowujemy je przez ${months} miesięcy wyłącznie na wypadek ewentualnych roszczeń związanych z rekrutacją, a następnie usuwamy razem z CV.`,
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
