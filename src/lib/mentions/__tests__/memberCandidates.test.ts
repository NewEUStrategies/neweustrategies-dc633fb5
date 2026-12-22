// Podpowiedzi @wzmianek z zamkniętej listy osób (krąg czatu). Dopasowanie
// i budowanie listy są czyste, więc tabela przypadków stoi tutaj; klawiaturę
// i wstawianie sprawdza `useMentionAutocomplete.test.tsx`.
import { describe, expect, it } from "vitest";
import { memberMentionCandidates, mentionNameMap } from "@/lib/chat/viewMentions";
import { filterMentionCandidates, type MentionCandidate } from "@/lib/mentions/memberCandidates";

interface Profile {
  display_name: string | null;
  slug: string | null;
  avatar_url: string | null;
  job_title: string | null;
}

const profile = (display_name: string | null, slug: string | null, job: string | null = null) =>
  ({ display_name, slug, avatar_url: null, job_title: job }) satisfies Profile;

const PROFILES = new Map<string, Profile>([
  ["u1", profile("Łukasz Przykładowy", "lukasz-przykladowy", "Analityk")],
  ["u2", profile("Anna Testowa-Nowak", "anna-testowa")],
  ["u3", profile("Osoba Bez Sluga", null)],
  ["u4", profile(null, "bez-nazwy")],
]);

const members = (nicknames?: ReadonlyMap<string, string>) =>
  memberMentionCandidates(["u1", "u2", "u3", "u4"], PROFILES, nicknames);

const slugs = (candidates: readonly MentionCandidate[]) => candidates.map((c) => c.slug);

describe("memberMentionCandidates", () => {
  it("pomija osobę bez sluga, bo baza nie rozpozna takiej wzmianki", () => {
    expect(slugs(members())).toEqual(["lukasz-przykladowy", "anna-testowa", "bez-nazwy"]);
  });

  it("pokazuje nazwę i stanowisko, a przy braku nazwy slug", () => {
    expect(members()[0]).toMatchObject({
      kind: "person",
      name: "Łukasz Przykładowy",
      subtitle: "Analityk",
      avatarUrl: null,
    });
    expect(members()[2]?.name).toBe("bez-nazwy");
  });

  it("pseudonim zastępuje nazwę, a prawdziwa nazwa zostaje podpisem", () => {
    const [first] = members(new Map([["u1", "Szef projektu"]]));
    expect(first).toMatchObject({ name: "Szef projektu", subtitle: "Łukasz Przykładowy" });
  });

  it("przed wczytaniem profili lista jest pusta", () => {
    expect(memberMentionCandidates(["u1"], undefined, undefined)).toEqual([]);
  });
});

describe("filterMentionCandidates", () => {
  it.each([
    ["lu", "lukasz-przykladowy", "początek imienia bez znaków diakrytycznych"],
    ["Łu", "lukasz-przykladowy", "ten sam początek ze znakami"],
    ["PRZY", "lukasz-przykladowy", "początek nazwiska, wielkość liter bez znaczenia"],
    ["now", "anna-testowa", "drugi człon nazwiska po łączniku"],
    ["Testowa-N", "anna-testowa", "nazwisko dwuczłonowe pisane dalej za łącznik"],
    ["anna-t", "anna-testowa", "początek sluga"],
  ])("„%s” znajduje %s (%s)", (query, slug) => {
    expect(slugs(filterMentionCandidates(members(), query))).toEqual([slug]);
  });

  it("nie szuka w środku słowa", () => {
    expect(filterMentionCandidates(members(), "kasz")).toEqual([]);
  });

  it("znajduje osobę po pseudonimie i nadal po prawdziwej nazwie", () => {
    const list = members(new Map([["u1", "Szef projektu"]]));
    expect(slugs(filterMentionCandidates(list, "proj"))).toEqual(["lukasz-przykladowy"]);
    expect(slugs(filterMentionCandidates(list, "luk"))).toEqual(["lukasz-przykladowy"]);
  });

  it("sam znak @ pokazuje początek listy, najwyżej 6 osób", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      ...(members()[0] as MentionCandidate),
      slug: `osoba-${i}`,
    }));
    expect(slugs(filterMentionCandidates(many, ""))).toEqual(slugs(many.slice(0, 6)));
    expect(filterMentionCandidates(many, "osoba")).toHaveLength(6);
    expect(filterMentionCandidates(many, "", 2)).toHaveLength(2);
  });
});

describe("mentionNameMap", () => {
  it("kluczem jest slug małymi literami, jak w bazie", () => {
    const list = memberMentionCandidates(
      ["u1"],
      new Map([["u1", profile("Jan Testowy", "Jan-Testowy")]]),
      undefined,
    );
    expect(mentionNameMap(list).get("jan-testowy")).toBe("Jan Testowy");
  });
});
