// Nakładka panelu giełdy spotkań (`i18n-admin-event-meetings`): gałąź
// `eventMeetings.errors.*` bez czytelnika.
//
// Odmowy giełdy mają DWÓCH czytelników i każdy ma własną gałąź słownika:
//   * front uczestnika - `meetingErrorI18nKey` składa
//     `eventMeetings.errors.<klucz bazy>` wyłącznie z `MEETING_ERROR_KEYS`,
//     czyli ze snake_case (albo jednego słowa: `forbidden`, `unknown`);
//     właścicielem tej gałęzi jest `i18n-event-meetings`;
//   * panel organizatora - `adminMeetingFailure` składa
//     `adminEventMeetings.errors.<camelCase>`.
// Nakładka panelu niosła TRZECIĄ kopię: 36 zdań na język pod
// `eventMeetings.errors.<camelCase>` (`notFound`, `tableBusy`…). Żadna z dwóch
// dróg do niej nie prowadzi, a dosłownego `t("eventMeetings.errors.…")` nie ma
// w kodzie wcale - więc była to martwa, rozjechana kopia zdań uczestnika
// (np. „Nie znaleziono tego wydarzenia." obok żywego „Nie znaleziono tego
// spotkania."), ładowana do magazynu przy każdym wejściu do panelu.
import { describe, expect, it } from "vitest";
import i18n from "@/lib/i18n";
import { adminEventMeetingsEn, adminEventMeetingsPl } from "@/lib/i18n-admin-event-meetings";
import { MEETING_ERROR_KEYS, meetingErrorI18nKey } from "@/lib/events/meetingsErrors";
import { adminMeetingFailure } from "@/lib/events/adminMeetingErrors";

const BUNDLES = { pl: adminEventMeetingsPl, en: adminEventMeetingsEn } as const;

function branch(tree: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        node !== null && typeof node === "object" ? Reflect.get(node, part) : undefined,
      tree,
    );
}

describe("i18n-admin-event-meetings - błędy uczestnika nie mieszkają w nakładce panelu", () => {
  it("klucz błędu uczestnika jest zawsze kluczem bazy (snake_case), nigdy camelCase", () => {
    // Kontrola drogi odczytu: gdyby `meetingErrorI18nKey` umiało oddać
    // camelCase, gałąź niżej miałaby czytelnika.
    for (const key of MEETING_ERROR_KEYS) {
      const i18nKey = meetingErrorI18nKey(new Error(`${key}: komunikat bazy`));
      expect(i18nKey).toBe(`eventMeetings.errors.${key}`);
      expect(key).toMatch(/^[a-z][a-z0-9_]*$/);
    }
    // Odmowa w camelCase nie jest kluczem bazy - spada do komunikatu ogólnego.
    expect(meetingErrorI18nKey(new Error("tableBusy: x"))).toBe("eventMeetings.errors.unknown");
  });

  it("panel organizatora czyta własną gałąź `adminEventMeetings.errors`", () => {
    expect(adminMeetingFailure(new Error("table_busy: x")).key).toBe(
      "adminEventMeetings.errors.tableBusy",
    );
    expect(branch(adminEventMeetingsPl, "adminEventMeetings.errors.tableBusy")).toBeTypeOf(
      "string",
    );
  });

  it.each(["pl", "en"] as const)(
    "%s: nakładka panelu nie wnosi `eventMeetings.errors` - właścicielem jest i18n-event-meetings",
    (lang) => {
      const errors = branch(BUNDLES[lang], "eventMeetings.errors");
      const keys = errors !== null && typeof errors === "object" ? Object.keys(errors) : [];
      // Klucz spoza kontraktu bazy jest nieosiągalny; klucz z kontraktu
      // byłby kolizją z właścicielem (patrz `i18nOverlayIntegrity.gate.test.ts`).
      expect(keys).toEqual([]);
    },
  );
});

describe("i18n-admin-event-meetings - zasięg katalogu i Chatham House", () => {
  const SETTINGS = "adminEventMeetings.settings";
  const zdanie = (lang: "pl" | "en", key: string, params: Record<string, number> = {}) =>
    i18n.getFixedT(lang)(`${SETTINGS}.${key}`, params);

  it("liczba widocznych ma obie wartości w obu językach", () => {
    const params = { listed: 5, eligible: 30 };
    // O włączonej widoczności, nie o katalogu: tam każdy widzi co innego.
    expect(zdanie("pl", "readinessReach", params)).toBe("Osoby z włączoną widocznością: 5 z 30");
    expect(zdanie("en", "readinessReach", params)).toBe("People with visibility on: 5 of 30");
  });

  it.each([
    ["reachAccountHidden", 1, "1 osoba ma wyłączoną widoczność konta"],
    ["reachAccountHidden", 3, "3 osoby mają wyłączoną widoczność konta"],
    ["reachAccountHidden", 12, "12 osób ma wyłączoną widoczność konta"],
    ["reachAccountHidden", 22, "22 osoby mają wyłączoną widoczność konta"],
    ["reachOptedOut", 1, "1 osoba ukryła się na liście uczestników tego wydarzenia"],
    ["reachOptedOut", 4, "4 osoby ukryły się na liście uczestników tego wydarzenia"],
    ["reachOptedOut", 5, "5 osób ukryło się na liście uczestników tego wydarzenia"],
    // Baza liczy brak POWIĄZANIA: osoba dopisana przez organizatora mogła mieć
    // konto od dawna, także w innym serwisie tej samej platformy.
    ["reachNoAccount", 1, "1 osoba nie ma konta w tym serwisie powiązanego ze zgłoszeniem"],
    ["reachNoAccount", 2, "2 osoby nie mają konta w tym serwisie powiązanego ze zgłoszeniem"],
    ["reachNoAccount", 21, "21 osób nie ma konta w tym serwisie powiązanego ze zgłoszeniem"],
  ])("pl: %s przy liczbie %i odmienia się poprawnie", (key, count, expected) => {
    expect(zdanie("pl", key, { count })).toBe(expected);
  });

  it.each([
    ["reachAccountHidden", 1, "1 person has account visibility turned off"],
    ["reachAccountHidden", 2, "2 people have account visibility turned off"],
    ["reachOptedOut", 1, "1 person chose to hide from this event's attendee list"],
    ["reachOptedOut", 2, "2 people chose to hide from this event's attendee list"],
    ["reachNoAccount", 1, "1 person has no account on this site linked to their registration"],
    ["reachNoAccount", 2, "2 people have no account on this site linked to their registration"],
  ])("en: %s przy liczbie %i ma właściwą formę", (key, count, expected) => {
    expect(zdanie("en", key, { count })).toBe(expected);
  });

  it("ostrzeżenie mówi, co organizator może zrobić zawsze - i nie zgaduje powodu", () => {
    expect(zdanie("pl", "readinessNobodyListed")).toMatch(/nie można znaleźć nikogo.*ręcznie/);
    expect(zdanie("en", "readinessNobodyListed")).toMatch(/Nobody can be found.*manually/);
    // Powód zależy od liczb, więc stoi w osobnym zdaniu.
    expect(zdanie("pl", "readinessNobodyListed")).not.toMatch(/widoczno|domyślnie/i);
    expect(zdanie("en", "readinessNobodyListed")).not.toMatch(/visibility|default/i);
  });

  it("zdanie o widoczności konta mówi, kto ją włącza i co może zrobić organizator", () => {
    expect(zdanie("pl", "readinessVisibilityOff")).toMatch(
      /domyślnie wyłączona.*samodzielnie na stronie wydarzenia.*przypomnieć/,
    );
    expect(zdanie("en", "readinessVisibilityOff")).toMatch(
      /off by default.*themselves on the event page.*remind them/,
    );
  });

  it("zastrzeżenie przy liczbie nazywa regułę tak, jak pole w tym samym panelu", () => {
    for (const lang of ["pl", "en"] as const) {
      const pole = zdanie(lang, "visibilityLabel").toLowerCase();
      expect(zdanie(lang, "directoryNarrowed").toLowerCase()).toContain(pole);
    }
    expect(zdanie("pl", "directoryNarrowed")).toMatch(
      /z włączoną widocznością.*ustawienia jego grupy/,
    );
    expect(zdanie("en", "directoryNarrowed")).toMatch(/visibility on.*their group settings/);
  });

  it("zdanie o Chatham House mówi o katalogu, zaproszeniach i organizatorze", () => {
    expect(zdanie("pl", "chathamNotice")).toMatch(
      /Chatham House.*nie widzą katalogu.*nie mogą zapraszać.*organizator/,
    );
    expect(zdanie("en", "chathamNotice")).toMatch(
      /Chatham House.*do not see the directory.*cannot invite.*organiser/,
    );
  });

  it.each(["pl", "en"] as const)(
    "%s: żadne zdanie o zasięgu nie zdradza, że użytkownicy mogą się blokować",
    (lang) => {
      const settings = branch(BUNDLES[lang], SETTINGS);
      const texts = Object.entries(settings as Record<string, string>)
        .filter(([key]) =>
          /^(reach|directoryNarrowed|readiness(Reach|NobodyListed|VisibilityOff)|chathamNotice)/.test(
            key,
          ),
        )
        .map(([, text]) => text);
      expect(texts.length).toBeGreaterThan(5);
      expect(texts.join(" ")).not.toMatch(/blok|block/i);
    },
  );
});
