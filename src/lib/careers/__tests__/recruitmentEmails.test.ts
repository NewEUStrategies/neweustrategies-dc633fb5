// Wiadomości ścieżki rekrutacyjnej (D.6): obowiązkowe elementy każdej
// wiadomości, warianty treści i brak danych kandydata u personelu.
import { describe, expect, it } from "vitest";

import { LEGAL_CONTACT_EMAIL } from "@/lib/legal/entity";
import { LEGAL_ENTITY_ADDRESS, LEGAL_ENTITY_KRS } from "@/lib/legal/registration";
import {
  buildApplicationAdminNotice,
  buildApplicationReceivedEmail,
  buildConsentGrantedEmail,
  buildConsentRenewalEmail,
  buildConsentWithdrawnEmail,
  buildProcessClosedEmail,
  formatRecruitmentDate,
  type RecruitmentEmail,
} from "../recruitmentEmails";

const NOTICE = "https://nes.example/polityka-prywatnosci#rekrutacja";
const LINK = "https://nes.example/api/public/careers/consent?token=rX&lang=pl&intent=grant";
const D = (iso: string) => new Date(iso);

function all(): RecruitmentEmail[] {
  return [
    buildApplicationReceivedEmail({
      lang: "pl",
      firstName: "Ola",
      roleLabel: "Analityk",
      futureConsent: true,
      extraDataConsent: true,
      receivedAt: D("2026-11-23T10:00:00Z"),
      noticeUrl: NOTICE,
      withdrawUrl: LINK,
    }),
    buildProcessClosedEmail({
      lang: "en",
      firstName: "Ola",
      roleLabel: "Analyst",
      stage: "rejected",
      retentionUntil: D("2027-11-23T10:00:00Z"),
      futureConsentUntil: null,
      decisionUrl: LINK,
      noticeUrl: NOTICE,
    }),
    buildConsentRenewalEmail({
      lang: "pl",
      firstName: "",
      kind: "renewal",
      futureConsentUntil: D("2027-11-23T10:00:00Z"),
      retentionUntil: null,
      processOpen: false,
      decisionUrl: LINK,
      noticeUrl: NOTICE,
    }),
    buildConsentGrantedEmail({
      lang: "en",
      firstName: "Ola",
      futureConsentUntil: D("2027-11-23T10:00:00Z"),
      withdrawUrl: LINK,
      noticeUrl: NOTICE,
    }),
    buildConsentWithdrawnEmail({
      lang: "pl",
      firstName: "Ola",
      purged: true,
      processOpen: false,
      retentionUntil: null,
      noticeUrl: NOTICE,
    }),
  ];
}

describe("wspólne elementy wiadomości do kandydata", () => {
  it("każda wiadomość wskazuje administratora (pełna nazwa, adres, KRS) i klauzulę", () => {
    for (const mail of all()) {
      expect(mail.html).toContain("Fundacja New European Strategies");
      expect(mail.html).toContain(LEGAL_ENTITY_ADDRESS);
      expect(mail.html).toContain(LEGAL_ENTITY_KRS);
      expect(mail.html).toContain(LEGAL_CONTACT_EMAIL);
      expect(mail.html).toContain(NOTICE);
      expect(mail.text).toContain(NOTICE);
    }
  });

  it("każda deklaruje brak treści marketingowych", () => {
    for (const mail of all()) {
      expect(mail.html).toMatch(/Nie zawiera treści marketingowych|contains no marketing content/);
    }
  });

  it("escapuje dane z formularza (rola, imię)", () => {
    const mail = buildApplicationReceivedEmail({
      lang: "pl",
      firstName: "<b>Ola</b>",
      roleLabel: 'Analityk "<script>"',
      futureConsent: false,
      extraDataConsent: false,
      receivedAt: D("2026-11-23T10:00:00Z"),
      noticeUrl: NOTICE,
    });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<b>Ola</b>");
    expect(mail.html).toContain("&lt;b&gt;Ola&lt;/b&gt;");
  });
});

describe("E0 - potwierdzenie zgłoszenia", () => {
  it("podaje okres przechowywania i - przy zgodzie - jej termin oraz link wycofania", () => {
    const [mail] = all();
    expect(mail.subject).toBe("Otrzymaliśmy Twoje zgłoszenie - Analityk");
    expect(mail.html).toContain("przez 12 miesięcy wyłącznie na wypadek ewentualnych roszczeń");
    expect(mail.html).toContain(formatRecruitmentDate(D("2027-11-23T10:00:00Z"), "pl"));
    expect(mail.html).toContain(`href="${LINK.replace(/&/g, "&amp;")}"`);
    expect(mail.html).toContain("nie wpłynie to na ocenę zgłoszenia");
  });
});

describe("E1 - zakończenie procesu", () => {
  it("bez zgody: jednorazowe zaproszenie do bazy, brak reakcji niczego nie zmienia", () => {
    const mail = all()[1];
    expect(mail.subject).toBe("Recruitment closed - Analyst");
    expect(mail.html).toContain("join the pool of candidates");
    expect(mail.html).toContain("not responding changes nothing");
    expect(mail.html).toContain(formatRecruitmentDate(D("2027-11-23T10:00:00Z"), "en"));
  });

  it("z ważną zgodą: informacja o bazie i link wycofania; wariant wycofanego zgłoszenia", () => {
    const mail = buildProcessClosedEmail({
      lang: "pl",
      firstName: "Ola",
      roleLabel: "Analityk",
      stage: "withdrawn",
      retentionUntil: D("2027-11-23T10:00:00Z"),
      futureConsentUntil: D("2027-06-01T10:00:00Z"),
      decisionUrl: LINK,
      noticeUrl: NOTICE,
    });
    expect(mail.html).toContain("potwierdzamy wycofanie zgłoszenia");
    expect(mail.html).toContain("wycofaj zgodę");
    expect(mail.html).not.toContain("dołącz do bazy kandydatów");
  });
});

describe("E2 / E3 - przedłużenie zgody", () => {
  it("E2: termin, link decyzji, skutek braku odpowiedzi (wygaśnięcie)", () => {
    const mail = all()[2];
    expect(mail.subject).toBe(
      "Czy chcesz pozostać w bazie kandydatów Fundacji New European Strategies?",
    );
    expect(mail.html).toContain("Jeżeli nie podejmiesz decyzji, zgoda wygaśnie");
    expect(mail.html).toContain("usuniemy Twoje dane.");
  });

  it("E3: ostatnia wiadomość; otwarty proces i dłuższa retencja mają własne zdania", () => {
    const open = buildConsentRenewalEmail({
      lang: "pl",
      firstName: "Ola",
      kind: "reminder",
      futureConsentUntil: D("2027-11-23T10:00:00Z"),
      retentionUntil: null,
      processOpen: true,
      decisionUrl: LINK,
      noticeUrl: NOTICE,
    });
    expect(open.subject).toBe("Za 7 dni wygasa Twoja zgoda na udział w przyszłych rekrutacjach");
    expect(open.html).toContain("To ostatnia wiadomość w tej sprawie");
    expect(open.html).toContain("dane bieżącego zgłoszenia zostają do zakończenia tego procesu");
    const retained = buildConsentRenewalEmail({
      lang: "en",
      firstName: "Ola",
      kind: "renewal",
      futureConsentUntil: D("2027-11-23T10:00:00Z"),
      retentionUntil: D("2028-01-10T10:00:00Z"),
      processOpen: false,
      decisionUrl: LINK,
      noticeUrl: NOTICE,
    });
    expect(retained.html).toContain(formatRecruitmentDate(D("2028-01-10T10:00:00Z"), "en"));
  });
});

describe("E4 / E5 - potwierdzenia decyzji", () => {
  it("E4 podaje nowy termin i link wycofania", () => {
    const mail = all()[3];
    expect(mail.subject).toContain(formatRecruitmentDate(D("2027-11-23T10:00:00Z"), "en"));
    expect(mail.html).toContain("withdraw consent");
  });

  it("E5 rozróżnia usunięcie od razu, otwarty proces i trwający okres przechowywania", () => {
    expect(all()[4].html).toContain("Usunęliśmy Twoje dane i CV");
    const open = buildConsentWithdrawnEmail({
      lang: "pl",
      firstName: "",
      purged: false,
      processOpen: true,
      retentionUntil: null,
      noticeUrl: NOTICE,
    });
    expect(open.html).toContain("do zakończenia tego procesu");
    const kept = buildConsentWithdrawnEmail({
      lang: "en",
      firstName: "",
      purged: false,
      processOpen: false,
      retentionUntil: D("2027-02-01T10:00:00Z"),
      noticeUrl: NOTICE,
    });
    expect(kept.html).toContain(formatRecruitmentDate(D("2027-02-01T10:00:00Z"), "en"));
  });
});

describe("powiadomienie personelu", () => {
  it("niesie rolę, dział i link do panelu - bez danych osobowych", () => {
    const notice = buildApplicationAdminNotice({
      roleLabel: "Analityk",
      department: "analysis",
      lang: "pl",
      futureConsent: true,
      panelUrl: "https://nes.example/admin/careers",
    });
    expect(notice.subject).toBe("[Rekrutacja] Nowe zgłoszenie: Analityk");
    expect(notice.html).toContain("https://nes.example/admin/careers");
    expect(notice.html).toContain("Zgoda na przyszłe rekrutacje");
    expect(notice.html).not.toMatch(/@|Telefon|E-mail/);
  });
});

describe("E0 - okres przechowywania i termin zgody z bazy", () => {
  it("okres przechowywania z ustawienia najemcy, termin zgody z bazy (nie z zegara aplikacji)", () => {
    const mail = buildApplicationReceivedEmail({
      lang: "pl",
      firstName: "Ola",
      roleLabel: "Analityk",
      futureConsent: true,
      extraDataConsent: false,
      // 29 lutego: JS przeskoczyłby na 1 marca, baza obcina do 28 lutego.
      receivedAt: D("2028-02-29T10:00:00Z"),
      futureConsentUntil: D("2029-02-28T10:00:00Z"),
      retentionDays: 1095,
      noticeUrl: NOTICE,
    });
    expect(mail.html).toContain("przez 36 miesięcy");
    expect(mail.html).toContain("28 lutego 2029");
    expect(mail.html).not.toContain("1 marca 2029");
  });

  it("bez odczytu ustawień: wartość opublikowana w klauzuli (12 miesięcy)", () => {
    const mail = buildApplicationReceivedEmail({
      lang: "en",
      firstName: "",
      roleLabel: "Analyst",
      futureConsent: false,
      extraDataConsent: false,
      receivedAt: D("2026-11-23T10:00:00Z"),
      noticeUrl: NOTICE,
    });
    expect(mail.html).toContain("for 12 months");
  });

  it("E5: temat potwierdza decyzję kandydata, nie przypisuje jej administratorowi", () => {
    const mail = buildConsentWithdrawnEmail({
      lang: "pl",
      firstName: "",
      purged: false,
      processOpen: true,
      retentionUntil: null,
      noticeUrl: NOTICE,
    });
    expect(mail.subject).toBe("Potwierdzamy wycofanie zgody na udział w przyszłych rekrutacjach");
  });
});
