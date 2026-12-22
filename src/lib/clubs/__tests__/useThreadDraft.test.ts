// Autozapis szkicu tematu.
//
// Testujemy KONTRAKT PAMIĘCI, nie renderowanie: co ląduje w localStorage, co
// się z niego czyta i co go czyści. To jest ta część, która decyduje, czy
// osoba, która przypadkiem zamknęła kartę po dwudziestu minutach pisania,
// odzyska tekst - a nie to, jak wygląda pasek wznowienia.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useThreadDraft } from "../useThreadDraft";

const CLUB = "11111111-1111-4111-8111-111111111111";
const USER = "99999999-9999-4999-8999-999999999999";
const LEGACY_KEY = `nes.club.threadDraft.${CLUB}`;
const KEY = `nes.club.threadDraft.${USER}.${CLUB}`;
const DEBOUNCE_MS = 600;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

function stored(): { title?: unknown; body?: unknown; savedAt?: unknown } | null {
  const raw = window.localStorage.getItem(KEY);
  if (raw === null) return null;
  const parsed: unknown = JSON.parse(raw);
  return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
}

describe("zapis", () => {
  it("zapisuje dopiero po ciszy w pisaniu, nie po każdym znaku", () => {
    const { rerender } = renderHook(({ b }) => useThreadDraft(USER, CLUB, "Tytuł tematu", b), {
      initialProps: { b: "pierwsze zdanie" },
    });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS - 50));
    expect(stored(), "przed upływem debounce nie ma czego zapisywać").toBeNull();

    rerender({ b: "pierwsze zdanie i drugie" });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS - 50));
    expect(stored(), "kolejne uderzenie w klawisz resetuje odliczanie").toBeNull();

    act(() => void vi.advanceTimersByTime(100));
    expect(stored()?.body).toBe("pierwsze zdanie i drugie");
  });

  it("kasuje wpis dopiero, gdy formularz jest pusty W CAŁOŚCI", () => {
    const { rerender } = renderHook(({ tt, b }) => useThreadDraft(USER, CLUB, tt, b), {
      initialProps: { tt: "Tytuł tematu", b: "coś tam" },
    });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(stored()).not.toBeNull();

    // Sam tytuł to nadal rozpoczęta praca - kasowanie szkicu po wyczyszczeniu
    // treści zabierałoby ją w połowie ruchu "przepiszę to inaczej".
    rerender({ tt: "Tytuł tematu", b: "   " });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(stored()?.title).toBe("Tytuł tematu");

    rerender({ tt: "", b: "" });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(stored(), "pusty formularz nie jest szkicem do wznowienia").toBeNull();
  });

  it("nie dotyka pamięci, dopóki klub się nie rozwiązał", () => {
    renderHook(() => useThreadDraft(USER, undefined, "Tytuł tematu", "treść"));
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS * 2));
    expect(window.localStorage.length).toBe(0);
  });

  it("trzyma szkice różnych klubów pod różnymi kluczami", () => {
    const other = "22222222-2222-4222-8222-222222222222";
    renderHook(() => useThreadDraft(USER, CLUB, "Pierwszy", "treść A"));
    renderHook(() => useThreadDraft(USER, other, "Drugi", "treść B"));
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(stored()?.body).toBe("treść A");
    expect(
      JSON.parse(window.localStorage.getItem(`nes.club.threadDraft.${USER}.${other}`) ?? "{}").body,
    ).toBe("treść B");
  });
});

describe("odczyt", () => {
  it("wznawia szkic zastany przy wejściu na formularz", () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ title: "Zaczęty temat", body: "Kilka akapitów", savedAt: Date.now() }),
    );
    const { result } = renderHook(() => useThreadDraft(USER, CLUB, "", ""));
    expect(result.current.restored?.title).toBe("Zaczęty temat");
    expect(result.current.restored?.body).toBe("Kilka akapitów");
  });

  it("szkic starszy niż tydzień jest kasowany, a nie podpowiadany", () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        title: "Stary",
        body: "Sprzed miesiąca",
        savedAt: Date.now() - WEEK_MS - 1,
      }),
    );
    const { result } = renderHook(() => useThreadDraft(USER, CLUB, "", ""));
    expect(result.current.restored).toBeNull();
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("uszkodzony wpis nie wywraca formularza", () => {
    window.localStorage.setItem(KEY, "{to nie jest json");
    const { result } = renderHook(() => useThreadDraft(USER, CLUB, "", ""));
    expect(result.current.restored).toBeNull();
  });

  it("wpis bez treści nie jest szkicem", () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ title: "  ", body: "", savedAt: Date.now() }),
    );
    expect(renderHook(() => useThreadDraft(USER, CLUB, "", "")).result.current.restored).toBeNull();
  });
});

describe("szkic czekający na decyzję", () => {
  const OLD = { title: "Zaczęty temat", body: "Kilka akapitów" };

  beforeEach(() => {
    window.localStorage.setItem(KEY, JSON.stringify({ ...OLD, savedAt: Date.now() }));
  });

  it("REGRESJA: samo wejście na pusty formularz nie kasuje szkicu", () => {
    const { result, unmount } = renderHook(() => useThreadDraft(USER, CLUB, "", ""));
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS * 3));
    expect(stored()?.body, "autor jeszcze nie wybrał").toBe(OLD.body);
    expect(result.current.restored?.body).toBe(OLD.body);

    // Wyjście bez decyzji: następne wejście proponuje ten sam tekst.
    unmount();
    expect(
      renderHook(() => useThreadDraft(USER, CLUB, "", "")).result.current.restored?.title,
    ).toBe(OLD.title);
  });

  it("przeżywa także klub, który rozwiązał się po pierwszym renderze", () => {
    const { result, rerender } = renderHook(
      ({ club }: { club: string | undefined }) => useThreadDraft(USER, club, "", ""),
      { initialProps: { club: undefined as string | undefined } },
    );
    rerender({ club: CLUB });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS * 3));
    expect(result.current.restored?.title).toBe(OLD.title);
    expect(stored()?.title).toBe(OLD.title);
  });

  it("REGRESJA: tekst wpisany, zanim klub się rozwiązał, nie nadpisuje szkicu", () => {
    const { result, rerender } = renderHook(
      ({ club, b }: { club: string | undefined; b: string }) => useThreadDraft(USER, club, "", b),
      { initialProps: { club: undefined as string | undefined, b: "Nowy tekst" } },
    );
    rerender({ club: CLUB, b: "Nowy tekst" });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(result.current.restored?.body).toBe(OLD.body);
    expect(stored()).toMatchObject({ body: "Nowy tekst", older: OLD });
  });

  it("REGRESJA: wymazany nowy tekst nie zajmuje miejsca szkicu, o który pyta pasek", () => {
    const savedAt = stored()?.savedAt;
    const { result, rerender } = renderHook(({ b }) => useThreadDraft(USER, CLUB, "", b), {
      initialProps: { b: "" },
    });
    rerender({ b: "tekst, z którego autor rezygnuje" });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(stored()?.body).toBe("tekst, z którego autor rezygnuje");

    rerender({ b: "" });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(result.current.restored?.body, "pasek nadal proponuje stary tekst").toBe(OLD.body);
    // Data zostaje pierwotna: wycofanie się nie przedłuża życia szkicu.
    expect(stored()).toEqual({ ...OLD, savedAt });
    expect(result.current.savedAt, "nic nowego nie jest zapisane").toBeNull();

    act(() => result.current.discard());
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("REGRESJA: autor pomija pasek i pisze - stary szkic czeka obok nowego", () => {
    const first = renderHook(({ b }) => useThreadDraft(USER, CLUB, "", b), {
      initialProps: { b: "" },
    });
    first.rerender({ b: "Nowy tekst" });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(stored()).toMatchObject({ body: "Nowy tekst", older: OLD });
    expect(first.result.current.restored?.body, "pasek nadal pyta o stary").toBe(OLD.body);
    first.unmount();

    // Następne wejście: najpierw nowszy, a po decyzji o nim - stary.
    const { result } = renderHook(() => useThreadDraft(USER, CLUB, "", ""));
    expect(result.current.restored?.body).toBe("Nowy tekst");
    act(() => result.current.discard());
    expect(result.current.restored?.body).toBe(OLD.body);
    expect(stored()?.body).toBe(OLD.body);
    act(() => result.current.discard());
    expect(result.current.restored).toBeNull();
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("wznowienie oddaje szkic, a tekst z pól zajmuje jego miejsce w pasku", () => {
    const { result, rerender } = renderHook(({ tt, b }) => useThreadDraft(USER, CLUB, tt, b), {
      initialProps: { tt: "", b: "Nowy tekst" },
    });
    let found: ReturnType<typeof result.current.resume> = null;
    act(() => {
      found = result.current.resume();
    });
    expect(found).toMatchObject(OLD);
    rerender({ tt: OLD.title, b: OLD.body });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(result.current.restored?.body).toBe("Nowy tekst");
    expect(stored()).toMatchObject({ ...OLD, older: { body: "Nowy tekst" } });
  });

  it("wznowienie z pustego formularza chowa pasek", () => {
    const { result } = renderHook(() => useThreadDraft(USER, CLUB, "", ""));
    act(() => void result.current.resume());
    expect(result.current.restored).toBeNull();
  });

  it("REGRESJA: wysłanie nowego tekstu nie kasuje starego, o który pasek wciąż pyta", () => {
    const { result } = renderHook(() => useThreadDraft(USER, CLUB, "", "Nowy tekst"));
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    act(() => result.current.clear());
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS * 3));
    expect(stored()).toMatchObject(OLD);
    expect(stored()).not.toHaveProperty("older");
  });

  it("po odrzuceniu pusty formularz nie zostawia niczego", () => {
    const { result } = renderHook(() => useThreadDraft(USER, CLUB, "", ""));
    act(() => result.current.discard());
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS * 3));
    expect(result.current.restored).toBeNull();
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });
});

describe("czyszczenie", () => {
  it("`discard` kasuje pamięć i chowa pasek wznowienia", () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ title: "Zaczęty", body: "treść", savedAt: Date.now() }),
    );
    const { result } = renderHook(() => useThreadDraft(USER, CLUB, "", ""));
    act(() => result.current.discard());
    expect(result.current.restored).toBeNull();
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  // Publikacja przechodzi, a chwilę potem nawigacja odmontowuje formularz.
  // Gdyby `clear()` nie zablokowało dalszych zapisów, wiszący timer zapisałby
  // szkic z pól, które właśnie trafiły do bazy - i przy następnym wejściu
  // formularz proponowałby wznowienie tekstu, który jest już opublikowany.
  it("`clear` blokuje zapis szkicu po udanej publikacji", () => {
    const { result, rerender } = renderHook(
      ({ b }) => useThreadDraft(USER, CLUB, "Tytuł tematu", b),
      {
        initialProps: { b: "opublikowana treść" },
      },
    );
    act(() => result.current.clear());
    rerender({ b: "opublikowana treść" });
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS * 3));
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });
});

describe("wspólny komputer", () => {
  const DRAFT = JSON.stringify({ title: "Zaczęty", body: "Tekst Anny", savedAt: Date.now() });

  it("REGRESJA: kolejna osoba nie dostaje cudzego szkicu ani go nie kasuje", () => {
    window.localStorage.setItem(KEY, DRAFT);
    const { result } = renderHook(() => useThreadDraft("inna-osoba", CLUB, "", "Mój tekst"));
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(result.current.restored).toBeNull();
    expect(window.localStorage.getItem(KEY)).toBe(DRAFT);
  });

  it("szkic spod dawnego klucza, bez osoby, jest kasowany, a nie podpowiadany", () => {
    window.localStorage.setItem(LEGACY_KEY, DRAFT);
    const { result } = renderHook(() => useThreadDraft(USER, CLUB, "", ""));
    expect(result.current.restored).toBeNull();
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it("dopóki nie wiadomo, kto pisze, pamięć zostaje nietknięta", () => {
    const { result, rerender } = renderHook(
      ({ user }: { user: string | undefined }) => useThreadDraft(user, CLUB, "", ""),
      { initialProps: { user: undefined as string | undefined } },
    );
    window.localStorage.setItem(KEY, DRAFT);
    act(() => void vi.advanceTimersByTime(DEBOUNCE_MS * 2));
    expect(window.localStorage.getItem(KEY)).toBe(DRAFT);
    rerender({ user: USER });
    expect(result.current.restored?.body).toBe("Tekst Anny");
  });
});
