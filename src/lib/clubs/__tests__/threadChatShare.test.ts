// Co z wątku klubu wychodzi do czatu. Treść wiadomości i nazwa kręgu trafiają
// do powiadomień i wyszukiwarki poza kontrolą dostępu klubu, więc każdy
// przypadek niżej odpowiada na pytanie „czy tytuł mógł wyciec”.
import { describe, expect, it } from "vitest";
import {
  buildThreadShare,
  effectiveThreadVisibility,
  isThreadShareable,
  type ThreadShareInput,
} from "../threadChatShare";

const ORIGIN = "https://example.com";
const URL_OUT = `${ORIGIN}/club/klub-energetyczny/t/ceny-energii`;
/** Kształt wzmianki z wyzwalacza SQL, który rozsyła powiadomienia. */
const MENTION = /(^|[^a-zA-Z0-9@._-])@([a-zA-Z0-9][a-zA-Z0-9_-]{1,63})/;

function share(overrides: Partial<ThreadShareInput> = {}) {
  return buildThreadShare({
    origin: ORIGIN,
    clubSlug: "klub-energetyczny",
    threadSlug: "ceny-energii",
    title: "Ceny energii",
    visibility: "public",
    ...overrides,
  });
}

describe("buildThreadShare - co wychodzi z klubu", () => {
  it.each(["public", "members"] as const)("miejsce `%s`: tytuł i odnośnik", (visibility) => {
    expect(share({ visibility })).toEqual({
      url: URL_OUT,
      body: `Ceny energii\n${URL_OUT}`,
      circleTitle: "Ceny energii",
      closed: false,
    });
  });

  it.each(["private", "secret", null] as const)(
    "miejsce `%s`: sam odnośnik, bez nazwy kręgu z tytułu",
    (visibility) => {
      expect(share({ visibility })).toEqual({
        url: URL_OUT,
        body: URL_OUT,
        circleTitle: null,
        closed: true,
      });
    },
  );

  it("adres jest pełny, zakodowany i bez parametrów", () => {
    const { url } = share({ clubSlug: "klub/a b", threadSlug: "ż?x=1#y" });
    const parsed = new URL(url);
    expect(parsed.origin).toBe(ORIGIN);
    expect(parsed.search).toBe("");
    expect(parsed.hash).toBe("");
    expect(parsed.pathname.split("/").map(decodeURIComponent)).toEqual([
      "",
      "club",
      "klub/a b",
      "t",
      "ż?x=1#y",
    ]);
  });

  it("tytuł z `@kimś` nie ma już kształtu wzmianki, a czyta się tak samo", () => {
    const { body, circleTitle } = share({ title: "Pytanie do @jan-kowalski i (@anna)" });
    expect("Pytanie do @jan-kowalski").toMatch(MENTION);
    expect(body).not.toMatch(MENTION);
    expect(circleTitle ?? "").not.toMatch(MENTION);
    expect(body.replaceAll("\u2060", "")).toContain("Pytanie do @jan-kowalski i (@anna)");
  });

  it("łamania wierszy w tytule nie dokładają wierszy do wiadomości", () => {
    expect(share({ title: "  Ceny\n\n energii\t2026 " }).body).toBe(
      `Ceny energii 2026\n${URL_OUT}`,
    );
  });

  it("pusty tytuł zostawia sam odnośnik i nazwę neutralną", () => {
    expect(share({ title: "   " })).toMatchObject({ body: URL_OUT, circleTitle: null });
  });

  it("nazwa kręgu mieści się w limicie bazy i nie rozcina emotki", () => {
    const { circleTitle } = share({ title: `${"a".repeat(79)}🙂${"b".repeat(20)}` });
    expect(circleTitle).toBe("a".repeat(79));
    expect(share({ title: "🙂".repeat(90) }).circleTitle).toBe("🙂".repeat(40));
    expect(share({ title: "x" }).circleTitle).toBeNull();
  });

  it("nazwa kręgu nie kończy się w pół słowa", () => {
    const title =
      "Czy wspólne zamówienia amunicji w ramach instrumentu SAFE wystarczą, aby odbudować zdolności?";
    expect(share({ title }).circleTitle).toBe(
      "Czy wspólne zamówienia amunicji w ramach instrumentu SAFE wystarczą, aby",
    );
    // Słowo, które mieści się w całości, zostaje; całość krótsza od limitu też.
    const exact = `${"a".repeat(74)} pełne reszta`;
    expect(share({ title: exact }).circleTitle).toBe(`${"a".repeat(74)} pełne`);
    expect(share({ title: "Rezerwy i gotowość" }).circleTitle).toBe("Rezerwy i gotowość");
  });
});

describe("effectiveThreadVisibility - dział decyduje tylko w klubie otwartym", () => {
  const groups = [
    { id: "g-members", visibility: "members" },
    { id: "g-private", visibility: "private" },
    { id: "g-dziwny", visibility: "cokolwiek" },
  ];

  it.each([
    ["public", null, "public"],
    ["secret", null, "secret"],
    ["public", "g-private", "private"],
    ["members", "g-members", "members"],
    // Dział „dla zalogowanych” w klubie tajnym nie otwiera niczego osobie z zewnątrz.
    ["secret", "g-members", "secret"],
    ["private", "g-members", "private"],
    // Czego nie znamy, to traktujemy jak zamknięte.
    ["public", "g-nieznany", null],
    ["public", "g-dziwny", null],
    ["cokolwiek", null, null],
    [null, "g-members", null],
  ])("klub %s, dział %s -> %s", (club, group, expected) => {
    expect(effectiveThreadVisibility(club, group, groups)).toBe(expected);
  });

  it("działy jeszcze w drodze: klub otwarty z wątkiem w dziale to „nie wiadomo”", () => {
    expect(effectiveThreadVisibility("public", "g-members", undefined)).toBeNull();
    expect(effectiveThreadVisibility("public", null, undefined)).toBe("public");
  });
});

describe("isThreadShareable", () => {
  it.each(["open", "resolved", "dormant", "locked"])("`%s` można wysłać", (status) => {
    expect(isThreadShareable(status)).toBe(true);
  });
  it.each(["pending", "hidden", "deleted", "", null])("`%s` nie", (status) => {
    expect(isThreadShareable(status)).toBe(false);
  });
});
