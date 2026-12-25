// Szkice kompozytora: trwałość per użytkownik+rozmowa (localStorage),
// przełączanie kont bez wycieku cudzych szkiców, przycinanie po wieku i
// liczbie oraz powiadamianie subskrybentów (podgląd "Szkic:" na liście).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setActiveUser } from "@/integrations/supabase/activeUser";
import {
  __resetDraftsForTests,
  appendDraft,
  clearDraft,
  clearDrafts,
  draftSnapshot,
  getDraft,
  onOutsideDraft,
  pruneDrafts,
  removeFromDraft,
  setDraft,
  subscribeDrafts,
  type ChatDraft,
} from "../drafts";

describe("chat drafts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    __resetDraftsForTests();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stores and returns a draft per conversation", () => {
    setDraft("u1", "c1", "w trakcie pisania");
    setDraft("u1", "c2", "inny wątek");
    expect(getDraft("u1", "c1")).toBe("w trakcie pisania");
    expect(getDraft("u1", "c2")).toBe("inny wątek");
    expect(getDraft("u1", "c3")).toBe("");
  });

  it("dopisek dokleja się do szkicu raz i zawiadamia tylko o swojej rozmowie", () => {
    const appended: string[] = [];
    const stop = onOutsideDraft((id) => appended.push(id));
    appendDraft("u1", "c1", "odnośnik");
    expect(getDraft("u1", "c1")).toBe("odnośnik");
    setDraft("u1", "c1", "moja myśl");
    appendDraft("u1", "c1", "odnośnik");
    appendDraft("u1", "c1", "odnośnik");
    expect(getDraft("u1", "c1")).toBe("moja myśl\nodnośnik");
    // Zwykłe pisanie nie idzie tym kanałem - pole samo wie, co ma w środku.
    expect(appended).toEqual(["c1", "c1"]);
    stop();
    appendDraft("u1", "c2", "odnośnik");
    expect(appended).toHaveLength(2);
  });

  it("zdjęcie dopisku zostawia własny tekst i zawiadamia otwarte pole", () => {
    const changed: string[] = [];
    appendDraft("u1", "c1", "odnośnik");
    setDraft("u1", "c2", "moja myśl");
    appendDraft("u1", "c2", "odnośnik");
    onOutsideDraft((id) => changed.push(id));
    removeFromDraft("u1", "c1", "odnośnik");
    removeFromDraft("u1", "c2", "odnośnik");
    expect(getDraft("u1", "c1")).toBe("");
    expect(getDraft("u1", "c2")).toBe("moja myśl");
    expect(changed).toEqual(["c1", "c2"]);
    // Dopisek zmieniony przez człowieka jest już jego tekstem.
    setDraft("u1", "c1", "odnośnik i dalej");
    removeFromDraft("u1", "c1", "odnośnik");
    expect(getDraft("u1", "c1")).toBe("odnośnik i dalej");
    expect(changed).toHaveLength(2);
  });

  it("clears a draft (empty text = delete)", () => {
    setDraft("u1", "c1", "abc");
    clearDraft("u1", "c1");
    expect(getDraft("u1", "c1")).toBe("");
    setDraft("u1", "c1", "abc");
    setDraft("u1", "c1", "   ");
    expect(getDraft("u1", "c1")).toBe("");
  });

  it("clearing flushes to storage immediately (sent text must not resurrect)", () => {
    setDraft("u1", "c1", "wysłane zaraz");
    vi.advanceTimersByTime(500);
    clearDraft("u1", "c1");
    // NO timer advance: a reload right after send must not restore the text.
    expect(localStorage.getItem("nes.chat.drafts.u1") ?? "{}").not.toContain("wysłane zaraz");
  });

  it("account switch flushes the previous user's pending edits", () => {
    setDraft("u1", "c1", "niedokończony");
    // Debounce still pending - switching users must flush, not drop it.
    getDraft("u2", "c1");
    expect(localStorage.getItem("nes.chat.drafts.u1")).toContain("niedokończony");
  });

  it("persists to localStorage (debounced) and survives a reset", () => {
    setDraft("u1", "c1", "trwały szkic");
    vi.advanceTimersByTime(500);
    expect(localStorage.getItem("nes.chat.drafts.u1")).toContain("trwały szkic");
    // Symulacja przeładowania karty: stan modułu znika, storage zostaje.
    __resetDraftsForTests();
    expect(getDraft("u1", "c1")).toBe("trwały szkic");
  });

  it("scopes drafts per user (account switch swaps the map)", () => {
    setDraft("u1", "c1", "szkic użytkownika 1");
    vi.advanceTimersByTime(500);
    expect(getDraft("u2", "c1")).toBe("");
    setDraft("u2", "c1", "szkic użytkownika 2");
    vi.advanceTimersByTime(500);
    expect(getDraft("u1", "c1")).toBe("szkic użytkownika 1");
  });

  it("notifies subscribers on change (list preview updates live)", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeDrafts(listener);
    setDraft("u1", "c1", "a");
    expect(listener).toHaveBeenCalled();
    const calls = listener.mock.calls.length;
    unsubscribe();
    setDraft("u1", "c1", "ab");
    expect(listener.mock.calls.length).toBe(calls);
  });

  it("draftSnapshot is safe without a user", () => {
    expect(draftSnapshot(undefined, "c1")).toBe("");
    setDraft("u1", "c1", "abc");
    expect(draftSnapshot("u1", "c1")).toBe("abc");
  });

  it("pruneDrafts drops stale and overflowing entries, newest first", () => {
    const now = 1_000_000_000_000;
    const entries: Array<readonly [string, ChatDraft]> = [
      ["fresh", { text: "a", updatedAt: now - 1000 }],
      ["stale", { text: "b", updatedAt: now - 40 * 24 * 3600 * 1000 }],
      ["empty", { text: "   ", updatedAt: now }],
      ["older", { text: "c", updatedAt: now - 2000 }],
    ];
    const pruned = pruneDrafts(entries, now);
    expect(pruned.map(([id]) => id)).toEqual(["fresh", "older"]);
    const capped = pruneDrafts(entries, now, 1);
    expect(capped.map(([id]) => id)).toEqual(["fresh"]);
  });
});

describe("szkice a wylogowanie", () => {
  const stored = () => localStorage.getItem("nes.chat.drafts.u1");

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    __resetDraftsForTests();
    setActiveUser("u1");
  });
  afterEach(() => {
    setActiveUser(null);
    vi.useRealTimers();
  });

  it("znikają od razu, także ten, który czekał na zapis", () => {
    setDraft("u1", "c1", "poufne");
    vi.advanceTimersByTime(500);
    setDraft("u1", "c2", "jeszcze niezapisane");
    clearDrafts("u1");
    vi.advanceTimersByTime(1000);
    expect(stored()).toBeNull();
    expect(getDraft("u1", "c1")).toBe("");
  });

  it("zamykane po końcu sesji pole rozmowy nie zapisuje tekstu z powrotem", () => {
    clearDrafts("u1");
    setActiveUser(null);
    setDraft("u1", "c1", "tekst z odmontowanego pola");
    window.dispatchEvent(new Event("pagehide"));
    expect(stored()).toBeNull();
  });

  it("po ponownym zalogowaniu szkice działają jak dawniej", () => {
    clearDrafts("u1");
    setActiveUser(null);
    setActiveUser("u1");
    setDraft("u1", "c1", "nowy");
    vi.advanceTimersByTime(500);
    expect(stored()).toContain("nowy");
  });

  it("wylogowanie w innej karcie czyści też pamięć tej karty", () => {
    setDraft("u1", "c1", "poufne");
    vi.advanceTimersByTime(500);
    localStorage.removeItem("nes.chat.drafts.u1");
    window.dispatchEvent(
      new StorageEvent("storage", { key: "nes.chat.drafts.u1", newValue: null }),
    );
    window.dispatchEvent(new Event("pagehide"));
    expect(stored()).toBeNull();
  });

  it("wygasła sesja niczego nie kasuje", () => {
    setDraft("u1", "c1", "dokończę później");
    vi.advanceTimersByTime(500);
    setActiveUser(null);
    setActiveUser("u1");
    expect(getDraft("u1", "c1")).toBe("dokończę później");
  });
});
