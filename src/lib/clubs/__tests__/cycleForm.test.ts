// Reguły formularza cyklu. Najdroższy błąd to CICHE wyczyszczenie linku albo
// roli, której prowadzący nie widzi - dlatego zapis niesie same zmiany.
import { describe, expect, it } from "vitest";
import {
  buildClubCycleUpsert,
  buildCycleDocumentUpsert,
  clubCycleDraft,
  clubCycleErrorKey,
  clubCycleFormErrors,
  CYCLE_HIDDEN_PERSON,
  EMPTY_CYCLE_DRAFT,
  firstInvalidCycleField,
  hasCycleChanges,
  isHttpsAddress,
  isLinkPending,
  type ClubCycleDraft,
} from "@/lib/clubs/cycleForm";
import { clubCycleRow } from "@/test/clubs/hubFixtures";

const VALID: ClubCycleDraft = {
  ...EMPTY_CYCLE_DRAFT,
  titlePl: "Zakupy",
  questionPl: "Jak kupować amunicję razem?",
  startsOn: "2026-10-01",
  endsOn: "2026-12-31",
};

describe("clubCycleFormErrors", () => {
  it("poprawny szkic w jednym języku nie ma błędów", () => {
    expect(clubCycleFormErrors(VALID)).toEqual({});
    expect(
      clubCycleFormErrors({
        ...VALID,
        titlePl: "",
        questionPl: "",
        titleEn: "Purchases",
        questionEn: "How to buy it together?",
      }),
    ).toEqual({});
  });

  it("pilnuje długości, kompletu dat i ich kolejności", () => {
    expect(clubCycleFormErrors(EMPTY_CYCLE_DRAFT)).toEqual({
      title: "title",
      question: "question",
      dates: "dates",
    });
    expect(clubCycleFormErrors({ ...VALID, titlePl: "A" }).title).toBe("title");
    expect(clubCycleFormErrors({ ...VALID, titlePl: "x".repeat(201) }).title).toBe("title");
    expect(clubCycleFormErrors({ ...VALID, questionEn: "Too short" }).question).toBe("question");
    expect(clubCycleFormErrors({ ...VALID, questionPl: "x".repeat(401) }).question).toBe(
      "question",
    );
    expect(clubCycleFormErrors({ ...VALID, endsOn: "2026-09-30" }).dates).toBe("range");
    expect(clubCycleFormErrors({ ...VALID, endsOn: VALID.startsOn })).toEqual({});
  });

  it("liczy znaki tak jak baza, a nie jednostki UTF-16", () => {
    expect(clubCycleFormErrors({ ...VALID, titlePl: "🙂".repeat(200) })).toEqual({});
  });
});

describe("firstInvalidCycleField", () => {
  it.each([
    [EMPTY_CYCLE_DRAFT, "titlePl"],
    [{ ...VALID, titleEn: "A" }, "titleEn"],
    [{ ...VALID, questionPl: "Krótko" }, "questionPl"],
    [{ ...VALID, questionEn: "Too short" }, "questionEn"],
    [{ ...VALID, startsOn: "" }, "startsOn"],
    [{ ...VALID, endsOn: "" }, "endsOn"],
    [{ ...VALID, endsOn: "2026-09-30" }, "endsOn"],
    [VALID, null],
  ])("wskazuje pole do poprawki (%#)", (draft, field) => {
    expect(firstInvalidCycleField(draft)).toBe(field);
  });
});

describe("buildClubCycleUpsert", () => {
  it("nowy cykl: brakujący język przejmuje tekst drugiego, puste linki nie idą", () => {
    expect(buildClubCycleUpsert({ ...VALID, moderatorId: "u1" }, null)).toEqual({
      title_pl: "Zakupy",
      title_en: "Zakupy",
      question_pl: "Jak kupować amunicję razem?",
      question_en: "Jak kupować amunicję razem?",
      starts_on: "2026-10-01",
      ends_on: "2026-12-31",
      status: "planned",
      moderator_id: "u1",
    });
  });

  it("edycja bez zmian niesie samo id", () => {
    const cycle = clubCycleRow({
      title_en: "Wspólne zakupy amunicji",
      moderator: { user_id: "u1", name: "Anna", confirmed: true },
      rapporteur: { user_id: null, name: null, confirmed: false },
      thread: { id: "t1", slug: "t", title: "T" },
    });
    const input = buildClubCycleUpsert(clubCycleDraft(cycle), cycle);
    expect(input).toEqual({ id: "cycle-1" });
    expect(hasCycleChanges(input)).toBe(false);
  });

  it("wysyła tylko zmienione pole, a zdjęty link jako null", () => {
    const cycle = clubCycleRow({
      thread: { id: "t1", slug: "t", title: "T" },
      moderator: { user_id: "u1", name: "Anna", confirmed: true },
    });
    const draft = clubCycleDraft(cycle);
    expect(buildClubCycleUpsert({ ...draft, threadId: "" }, cycle)).toEqual({
      id: "cycle-1",
      thread_id: null,
    });
    expect(buildClubCycleUpsert({ ...draft, status: "closed" }, cycle)).toEqual({
      id: "cycle-1",
      status: "closed",
    });
  });

  it("rola osoby ukrytej nie idzie do bazy, dopóki prowadzący jej nie zmieni", () => {
    const cycle = clubCycleRow({ rapporteur: { user_id: null, name: null, confirmed: false } });
    const draft = clubCycleDraft(cycle);
    expect(draft.rapporteurId).toBe(CYCLE_HIDDEN_PERSON);
    expect(buildClubCycleUpsert({ ...draft, titlePl: "Nowy" }, cycle)).not.toHaveProperty(
      "rapporteur_id",
    );
    expect(buildClubCycleUpsert({ ...draft, rapporteurId: "" }, cycle).rapporteur_id).toBeNull();
    expect(buildClubCycleUpsert({ ...draft, rapporteurId: "u2" }, cycle).rapporteur_id).toBe("u2");
  });

  it("link ukryty przed prowadzącym (karta null) zostaje nietknięty", () => {
    const cycle = clubCycleRow({ outcome: null });
    const input = buildClubCycleUpsert({ ...clubCycleDraft(cycle), endsOn: "2099-10-10" }, cycle);
    expect(input).toEqual({ id: "cycle-1", ends_on: "2099-10-10" });
  });

  it("poprawka polskiego tekstu odświeża kopię, a własne tłumaczenie zostawia", () => {
    const copied = clubCycleRow({ title_pl: "Stary", title_en: "Stary" });
    expect(
      buildClubCycleUpsert({ ...clubCycleDraft(copied), titlePl: "Nowy" }, copied),
    ).toMatchObject({ title_pl: "Nowy", title_en: "Nowy" });
    const translated = clubCycleRow({ title_pl: "Stary", title_en: "Old" });
    expect(
      buildClubCycleUpsert({ ...clubCycleDraft(translated), titlePl: "Nowy" }, translated),
    ).toEqual({ id: "cycle-1", title_pl: "Nowy" });
  });
});

describe("clubCycleErrorKey", () => {
  it.each([
    ["clubs: cycle title must have 2 to 200 characters", "title"],
    ["clubs: cycle question must have 10 to 400 characters", "question"],
    ["clubs: cycle dates required", "dates"],
    ["clubs: cycle ends before it starts", "range"],
    ["clubs: another cycle is in progress", "current"],
    ["clubs: not a member", "notMember"],
    ["clubs: user not available", "personUnavailable"],
    ["clubs: document not in this club", "linkGone"],
    ["clubs: thread not in this club", "linkGone"],
    ["clubs: event not in this club", "linkGone"],
    ["clubs: forbidden", "save"],
  ])("%s -> %s", (message, key) => {
    // PostgREST oddaje zwykły obiekt, nie zawsze instancję `Error`.
    expect(clubCycleErrorKey({ code: "22023", message })).toBe(key);
    expect(clubCycleErrorKey(new Error(message))).toBe(key);
  });

  it("brak komunikatu to ogólny błąd zapisu", () => {
    expect(clubCycleErrorKey(undefined)).toBe("save");
    expect(clubCycleErrorKey("Failed to fetch")).toBe("save");
  });
});

describe("link do dokumentu", () => {
  it("przyjmuje tylko pełny adres https", () => {
    expect(isHttpsAddress("https://example.org/a.pdf")).toBe(true);
    for (const address of [
      "http://example.org",
      "javascript:alert(1)",
      "example.org",
      // Dla `URL` poprawne, ale jako odnośnik prowadzi w głąb naszej strony.
      "https:example.org",
      "https://",
      "",
      " ",
    ]) {
      expect(isHttpsAddress(address), address).toBe(false);
    }
  });

  it("rozpoznaje link wpisany, ale niedodany", () => {
    expect(isLinkPending(null)).toBe(false);
    expect(isLinkPending({ title: " ", url: "" })).toBe(false);
    expect(isLinkPending({ title: "", url: "https://e.org" })).toBe(true);
    expect(isLinkPending({ title: "Raport", url: "" })).toBe(true);
  });

  it("buduje wpis biblioteki z poprawnym slugiem i rodzajem zależnym od roli", () => {
    const outcome = buildCycleDocumentUpsert(" Żółty raport ", " https://e.org/a ", "outcome");
    expect(outcome).toMatchObject({
      title_pl: "Żółty raport",
      title_en: "Żółty raport",
      kind: "policy_brief",
      external_url: "https://e.org/a",
      visibility: "club",
      status: "published",
    });
    expect(outcome?.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(buildCycleDocumentUpsert("Materiał", "https://e.org", "briefing")?.kind).toBe("brief");
  });

  it("odmawia przy złym adresie i zbyt krótkim tytule", () => {
    expect(buildCycleDocumentUpsert("Raport", "http://e.org", "outcome")).toBeNull();
    expect(buildCycleDocumentUpsert("R", "https://e.org", "outcome")).toBeNull();
  });
});
