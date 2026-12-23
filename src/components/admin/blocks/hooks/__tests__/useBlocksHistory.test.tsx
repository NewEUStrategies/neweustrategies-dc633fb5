// Stos cofania kanwy bloków. Czas płynie przez `vi.useFakeTimers()`, bo krok
// pisania zamyka licznik.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { Block, BlocksDoc } from "@/lib/blocks/types";
import { useBlocksHistory } from "../useBlocksHistory";

/** Stala data - `Date.now()` haka musi byc powtarzalne miedzy przebiegami. */
const TERAZ = new Date("2026-03-01T10:00:00.000Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(TERAZ);
});

afterEach(() => {
  vi.useRealTimers();
});

function dokument(tekst: string): BlocksDoc {
  return {
    version: 1,
    blocks: [{ id: "b1", type: "paragraph", data: { html: `<p>${tekst}</p>` } }],
  };
}

/** Tresc pierwszego bloku - krotszy zapis asercji „gdzie stoi historia". */
function tresc(d: BlocksDoc): string {
  return String(d.blocks[0]?.data.html ?? "");
}

function zamontuj(initial: BlocksDoc, opts?: { debounceMs?: number; limit?: number }) {
  return renderHook(() => useBlocksHistory(initial, opts));
}

/** Przesuniecie czasu: rusza JEDNOCZESNIE `Date.now()` i liczniki. */
function przesunCzas(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("useBlocksHistory - odmowy (stos nie ma z czego cofac)", () => {
  it("swiezy stos nie pozwala ani cofnac, ani ponowic", () => {
    const { result } = zamontuj(dokument("start"));
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it("undo na PUSTYM stosie zostawia dokument bez zmian", () => {
    const { result } = zamontuj(dokument("start"));
    const przed = result.current.doc;
    act(() => result.current.undo());
    expect(result.current.doc).toBe(przed);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it("redo bez wcześniejszego cofnięcia zostawia dokument bez zmian", () => {
    const { result } = zamontuj(dokument("start"));
    act(() => result.current.setDoc(dokument("edycja"), true));
    const przed = result.current.doc;
    act(() => result.current.redo());
    expect(result.current.doc).toBe(przed);
    expect(result.current.canRedo).toBe(false);
  });

  it("setDoc TYM SAMYM dokumentem nie tworzy kroku historii", () => {
    // Rodzic potrafi oddac w dół dokładnie ten obiekt, który hak sam wypchnął
    // (echo stanu formularza). Taki „powrót" nie jest edycją redaktora.
    const { result } = zamontuj(dokument("start"));
    const ten = result.current.doc;
    act(() => result.current.setDoc(ten));
    expect(result.current.canUndo).toBe(false);
    expect(result.current.doc).toBe(ten);
  });

  it("cofnięcie do końca zeruje możliwość dalszego cofania", () => {
    const { result } = zamontuj(dokument("start"));
    act(() => result.current.setDoc(dokument("edycja"), true));
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>start</p>");
    expect(result.current.canUndo).toBe(false);
    // Trzecie Ctrl+Z nie ma już czego zdjąć - dokument musi zostać na miejscu.
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>start</p>");
  });
});

describe("useBlocksHistory - limit stosu", () => {
  it("przy przekroczeniu limitu wypada NAJSTARSZY krok, nie najnowszy", () => {
    const { result } = zamontuj(dokument("k0"), { limit: 2 });
    for (const t of ["k1", "k2", "k3"]) {
      act(() => result.current.setDoc(dokument(t), true));
    }
    // Stos trzyma dwa kroki: k1 i k2. Punkt wyjscia (k0) wypadl.
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k2</p>");
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k1</p>");
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k1</p>");
    expect(result.current.canUndo).toBe(false);
  });

  it("odłożony commit też przycina stos do limitu", () => {
    // Commit z okna scalającego dokłada krok POZA obsługą zdarzenia, więc ma
    // własne przycięcie - bez niego stos rósłby bez granicy przy pisaniu.
    const { result } = zamontuj(dokument("k0"), { limit: 1, debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1"), true));
    przesunCzas(100);
    act(() => result.current.setDoc(dokument("k2")));
    przesunCzas(400);
    // Limit 1: po odłożonym commicie zostaje wyłącznie krok „k1".
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k1</p>");
    expect(result.current.canUndo).toBe(false);
  });
});

describe("useBlocksHistory - okno scalajace kolejne edycje", () => {
  it("druga edycja W OKNIE nie tworzy własnego kroku - cofnięcie wraca sprzed okna", () => {
    // ZMIANA 2026-10-18: tu stalo `undo` -> „k0", czyli przypiety defekt
    // „Ctrl+Z w otwartym oknie cofa dwie zmiany naraz" (krok pisania ginal).
    const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1"), true));
    przesunCzas(50);
    act(() => result.current.setDoc(dokument("k2")));
    przesunCzas(50);
    act(() => result.current.setDoc(dokument("k3")));
    // Dokument już widzi „k3", a całe okno (k2, k3) to JEDEN krok.
    expect(tresc(result.current.doc)).toBe("<p>k3</p>");
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k1</p>");
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k0</p>");
  });

  it("trzy edycje w jednym oknie planują JEDEN odłożony commit", () => {
    const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1"), true));
    przesunCzas(50);
    act(() => result.current.setDoc(dokument("k2")));
    przesunCzas(50);
    act(() => result.current.setDoc(dokument("k3")));
    przesunCzas(50);
    act(() => result.current.setDoc(dokument("k4")));
    przesunCzas(400);
    // Po zamknięciu okna stos ma dokładnie dwa kroki: k0 (natychmiastowy)
    // i k1 (odłożony), a nie jeden krok na każdą literę.
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k1</p>");
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k0</p>");
    expect(result.current.canUndo).toBe(false);
  });

  it("krok kończy przerwa w pisaniu, a nie upływ czasu od pierwszej litery", () => {
    const { result } = zamontuj(dokument(""), { debounceMs: 400 });
    // Pierwsza litera była osobnym krokiem, a długie zdanie cięło się co 400 ms.
    for (const tekst of ["d", "dł", "dług", "długie"]) {
      act(() => result.current.setDoc(dokument(tekst)));
      expect(result.current.canUndo).toBe(true);
      przesunCzas(300);
    }
    przesunCzas(100);
    act(() => result.current.setDoc(dokument("długie zdanie")));
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>długie</p>");
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p></p>");
    expect(result.current.canUndo).toBe(false);
  });

  it.each([
    ["na najwyższym poziomie", (blocks: Block[]) => blocks],
    [
      "w jednej kolumnie",
      (blocks: Block[]): Block[] => [
        { id: "k", type: "columns", data: { left: blocks as never, right: [] } },
      ],
    ],
  ])("zmiany w dwóch blokach %s to dwa kroki, choć dzieli je chwila", (_gdzie, uklad) => {
    const akapit = (id: string, tekst: string): Block => ({
      id,
      type: "paragraph",
      data: { html: `<p>${tekst}</p>` },
    });
    const pierwszy = akapit("b1", "raz");
    const drugi = akapit("b2", "dwa");
    const dok = (...blocks: Block[]): BlocksDoc => ({ version: 1, blocks: uklad(blocks) });
    const { result } = zamontuj(dok(pierwszy, drugi), { debounceMs: 400 });

    const zmieniony = akapit("b1", "raz!");
    act(() => result.current.setDoc(dok(akapit("b1", "raz?"), drugi)));
    act(() => result.current.setDoc(dok(zmieniony, drugi)));
    przesunCzas(100);
    act(() => result.current.setDoc(dok(zmieniony, akapit("b2", "dwa!"))));

    act(() => result.current.undo());
    expect(result.current.doc).toEqual(dok(zmieniony, drugi));
    act(() => result.current.undo());
    expect(result.current.doc).toEqual(dok(pierwszy, drugi));
    expect(result.current.canUndo).toBe(false);
  });

  it("zmiana samych danych dokumentu nie zaczyna nowego kroku", () => {
    const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1")));
    act(() => result.current.setDoc((prev) => ({ ...prev, meta: {} }) as BlocksDoc));
    act(() => result.current.setDoc((prev) => ({ ...prev, blocks: dokument("k2").blocks })));
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k0</p>");
    expect(result.current.canUndo).toBe(false);
  });

  it("odłożony commit kasuje przyszłość - po cofnięciu i nowej edycji nie ma czego ponawiać", () => {
    const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1"), true));
    act(() => result.current.undo());
    expect(result.current.canRedo).toBe(true);
    przesunCzas(500);
    act(() => result.current.setDoc(dokument("inna-galaz"), true));
    expect(result.current.canRedo).toBe(false);
  });
});

describe("useBlocksHistory - reset i sprzatanie", () => {
  it("reset czyści OBIE strony stosu", () => {
    const { result } = zamontuj(dokument("k0"));
    act(() => result.current.setDoc(dokument("k1"), true));
    act(() => result.current.undo());
    expect(result.current.canRedo).toBe(true);
    act(() => result.current.reset(dokument("wczytany-z-serwera")));
    expect(tresc(result.current.doc)).toBe("<p>wczytany-z-serwera</p>");
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it("reset otwiera nowe okno - pierwsza edycja po nim commituje się od razu", () => {
    const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1"), true));
    act(() => result.current.reset(dokument("r0")));
    act(() => result.current.setDoc(dokument("r1")));
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>r0</p>");
  });

  it("odmontowanie w trakcie otwartego okna nie zostawia wiszącego licznika", () => {
    // Licznik, który przetrwałby odmontowanie, strzelałby `setState` w
    // martwy hak - w konsoli React, a w kanwie osierocony krok historii.
    const { result, unmount } = zamontuj(dokument("k0"), { debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1"), true));
    przesunCzas(50);
    act(() => result.current.setDoc(dokument("k2")));
    unmount();
    expect(() => przesunCzas(400)).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reset kasuje odłożony commit z otwartego okna", () => {
    const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1"), true));
    przesunCzas(50);
    act(() => result.current.setDoc(dokument("k2")));
    act(() => result.current.reset(dokument("r0")));
    przesunCzas(400);
    // Licznik z poprzedniego dokumentu nie ma prawa dołożyć kroku do
    // ŚWIEŻO wczytanej treści.
    expect(result.current.canUndo).toBe(false);
    expect(tresc(result.current.doc)).toBe("<p>r0</p>");
  });
});

// ── DOMYKANIE OKNA SCALAJACEGO ──────────────────────────────────────────────
// NAPRAWIONE 2026-10-18 (byly dwa `it.fails`). Oba defekty mialy jedno zrodlo:
// stan sprzed pisania zyl w DOMKNIECIU licznika, a `undo`/`redo` i gest
// natychmiastowy umialy licznik wylacznie SKASOWAC. Teraz ten stan czeka
// w `pending` (w stanie haka), a kazde zdarzenie konczace okno przed czasem
// najpierw DOMYKA krok - dopisuje go do stosu - zamiast go porzucic.

// KONTRAKT: gest jawny (przestawienie bloku, duplikat, wklejka - kanwa wola
// wtedy `setDoc(next, true)`) w otwartym oknie pisania najpierw domyka krok
// pisania, a dopiero potem dokłada wlasny. Stos zostaje chronologiczny:
// kolejne Ctrl+Z ida wstecz po czasie (k2, k1, k0), a spozniony licznik nie
// dokłada juz stanu STARSZEGO nad nowszy.
it("natychmiastowy commit w otwartym oknie zachowuje chronologie historii", () => {
  const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
  // Krok jawny: stos dostaje k0, dokument pokazuje k1.
  act(() => result.current.setDoc(dokument("k1"), true));
  // Pisanie w oknie: krok sprzed pisania („k1") czeka na domkniecie.
  przesunCzas(100);
  act(() => result.current.setDoc(dokument("k2")));
  // Gest jawny (np. duplikat bloku) NADAL w oknie pisania.
  act(() => result.current.setDoc(dokument("k3"), true));
  przesunCzas(400);

  act(() => result.current.undo());
  expect(tresc(result.current.doc)).toBe("<p>k2</p>");
  act(() => result.current.undo());
  expect(tresc(result.current.doc)).toBe("<p>k1</p>");
  act(() => result.current.undo());
  expect(tresc(result.current.doc)).toBe("<p>k0</p>");
  expect(result.current.canUndo).toBe(false);
  // Licznik okna zostal skasowany razem z domknieciem - nic nie wisi.
  expect(vi.getTimerCount()).toBe(0);
});

// KONTRAKT: Ctrl+Z w otwartym oknie pisania cofa DOKLADNIE pisanie - wraca do
// tekstu sprzed niego, a `redo` prowadzi z powrotem do tekstu po nim. Zaden
// stan widziany przez redaktora nie jest nieosiagalny.
it("Ctrl+Z w otwartym oknie cofa jedna zmiane, a redo ja przywraca", () => {
  const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
  act(() => result.current.setDoc(dokument("k1"), true));
  przesunCzas(100);
  act(() => result.current.setDoc(dokument("k2")));
  act(() => result.current.undo());

  expect(tresc(result.current.doc)).toBe("<p>k1</p>");
  act(() => result.current.redo());
  expect(tresc(result.current.doc)).toBe("<p>k2</p>");
  act(() => result.current.undo());
  act(() => result.current.undo());
  expect(tresc(result.current.doc)).toBe("<p>k0</p>");
});

describe("useBlocksHistory - okno scalajace a przyszlosc i dostepnosc cofania", () => {
  it("pisanie w oknie po cofnieciu kasuje przyszlosc OD RAZU, nie dopiero po licznikach", () => {
    // Ponowienie po nowej edycji podstawiloby stara galaz NA tekst, ktory
    // redaktor wlasnie wpisal - przycisk musi zgasnac w chwili edycji.
    const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1"), true));
    act(() => result.current.undo());
    expect(result.current.canRedo).toBe(true);

    act(() => result.current.setDoc(dokument("nowa-galaz")));

    expect(result.current.canRedo).toBe(false);
  });

  it("redo w otwartym oknie NIE porzuca wlasnie wpisanego tekstu", () => {
    const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1"), true));
    act(() => result.current.undo());
    act(() => result.current.setDoc(dokument("nowa-galaz")));

    act(() => result.current.redo());

    // Nie ma czego ponawiac, a dokument zostaje tam, gdzie redaktor pisal.
    expect(tresc(result.current.doc)).toBe("<p>nowa-galaz</p>");
    // Krok pisania zostal domkniety - da sie go cofnac do stanu sprzed niego.
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k0</p>");
  });

  it("cofanie jest dostepne od pierwszej litery w oknie, a nie dopiero po licznikach", () => {
    // Po cofnieciu do poczatku stos jest pusty, a pisanie w oknie odklada krok.
    // Przycisk „Cofnij" musi sie wlaczyc od razu - jest co cofac.
    const { result } = zamontuj(dokument("k0"), { debounceMs: 400 });
    act(() => result.current.setDoc(dokument("k1"), true));
    act(() => result.current.undo());
    expect(result.current.canUndo).toBe(false);

    act(() => result.current.setDoc(dokument("k1-bis")));

    expect(result.current.canUndo).toBe(true);
    act(() => result.current.undo());
    expect(tresc(result.current.doc)).toBe("<p>k0</p>");
  });
});

describe("useBlocksHistory - tozsamosc zwracanego obiektu", () => {
  it("render bez zmiany stanu oddaje TEN SAM obiekt historii", () => {
    // `PostBlockEditor` trzyma historie w zaleznosciach efektu skrotow
    // klawiszowych - nowy obiekt na kazdy render rodzica przepinalby sluchacza
    // `keydown` przy kazdym przelaczeniu panelu czy zaznaczenia.
    const { result, rerender } = zamontuj(dokument("k0"));
    const przed = result.current;
    rerender();
    expect(result.current).toBe(przed);

    act(() => result.current.setDoc(dokument("k1"), true));
    expect(result.current).not.toBe(przed);
  });
});

describe("useBlocksHistory - aktualizacja funkcyjna", () => {
  it("liczy zmianę na NAJŚWIEŻSZYM stanie (dwie zmiany w jednym ticku nie nadpisują się)", () => {
    const start: BlocksDoc = { version: 1, blocks: [] };
    const { result } = renderHook(() => useBlocksHistory(start));
    const withBlock: BlocksDoc = {
      version: 1,
      blocks: [{ id: "b1", type: "paragraph", data: { html: "<p>x</p>" } }],
    };
    act(() => {
      // Kanwa oddaje gotowy dokument, rejestr (meta) wchodzi funkcyjnie - na
      // stanie PO zmianie kanwy, więc obie zmiany przeżywają.
      result.current.setDoc(withBlock, true);
      result.current.setDoc((prev) => ({ ...prev, meta: { note: "ok" } }), true);
    });
    expect(result.current.doc.blocks).toHaveLength(1);
    expect(result.current.doc.meta).toEqual({ note: "ok" });
    act(() => result.current.undo());
    expect(result.current.doc).toBe(withBlock);
  });

  it("funkcja zwracająca ten sam dokument nie tworzy kroku historii", () => {
    const start: BlocksDoc = { version: 1, blocks: [] };
    const { result } = renderHook(() => useBlocksHistory(start));
    act(() => result.current.setDoc((prev) => prev, true));
    expect(result.current.canUndo).toBe(false);
  });
});
