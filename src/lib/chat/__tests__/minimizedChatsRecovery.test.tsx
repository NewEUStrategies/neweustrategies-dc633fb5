import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const KEY = "nes.chat.minimized.user-a";

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

/** Świeży moduł, jak po odświeżeniu karty, z zalogowaną osobą. */
async function openTab(uid: string | null = "user-a") {
  const { setActiveUser } = await import("@/integrations/supabase/activeUser");
  setActiveUser(uid);
  const { minimizedChatsStore, useMinimizedChats } = await import("../minimizedChats");
  return { store: minimizedChatsStore, useMinimizedChats, setActiveUser };
}

describe("minimized chat persistence", () => {
  it("restores valid entries while rejecting malformed session data", async () => {
    sessionStorage.setItem(
      KEY,
      JSON.stringify([
        null,
        1,
        {},
        { id: 2, name: "Invalid" },
        { id: "bad", name: 2 },
        { id: "bad-avatar", name: "Invalid", avatarUrl: 4 },
        { id: "a", name: "A" },
        { id: "b", name: "B", avatarUrl: null },
        { id: "c", name: "C", avatarUrl: "https://example.org/avatar.png" },
      ]),
    );
    const { store } = await openTab();
    expect(store.getSnapshot().minimized.map((c) => c.id)).toEqual(["a", "b", "c"]);
  });
  it.each(["broken JSON", "{}", "[]", ""])("ignores unusable storage (%s)", async (raw) => {
    sessionStorage.setItem(KEY, raw);
    const { store } = await openTab();
    expect(store.getSnapshot()).toEqual({ minimized: [], requested: null });
  });
  it("notifies subscribers, deduplicates entries and clears restore requests", async () => {
    const { store } = await openTab();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.minimize({ id: "a", name: "Old" });
    store.minimize({ id: "b", name: "B" });
    store.minimize({ id: "a", name: "New" });
    expect(store.getSnapshot().minimized).toEqual([
      { id: "a", name: "New" },
      { id: "b", name: "B" },
    ]);
    store.restore("a");
    expect(store.getSnapshot().requested).toBe("a");
    store.clearRequest();
    store.clearRequest();
    store.remove("b");
    expect(store.getSnapshot()).toEqual({ minimized: [], requested: null });
    expect(listener).toHaveBeenCalledTimes(6);
    stop();
    store.reset();
    expect(listener).toHaveBeenCalledTimes(6);
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
  it("keeps the hook usable when storage writes fail", async () => {
    const { store, useMinimizedChats } = await openTab();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const { result } = renderHook(() => useMinimizedChats());
    act(() => store.minimize({ id: "a", name: "A" }));
    expect(result.current.minimized[0].name).toBe("A");
    expect(store.getServerSnapshot()).toEqual({ minimized: [], requested: null });
  });

  it("każde konto widzi wyłącznie swój pasek, także bez odświeżenia karty", async () => {
    const { store, useMinimizedChats, setActiveUser } = await openTab("user-a");
    const { result } = renderHook(() => useMinimizedChats());
    act(() => store.minimize({ id: "a", name: "Rozmowa A" }));

    act(() => setActiveUser("user-b"));
    expect(result.current.minimized).toEqual([]);
    act(() => store.minimize({ id: "b", name: "Rozmowa B" }));

    act(() => setActiveUser("user-a"));
    expect(result.current.minimized.map((chat) => chat.id)).toEqual(["a"]);
  });

  it("po końcu sesji nic nie widać i nic nie trafia do pamięci karty", async () => {
    const { store, setActiveUser } = await openTab("user-a");
    store.minimize({ id: "a", name: "Rozmowa A" });
    setActiveUser(null);
    expect(store.getSnapshot().minimized).toEqual([]);
    store.minimize({ id: "b", name: "Rozmowa B" });
    expect(Object.keys(sessionStorage)).toEqual([KEY]);
  });
});
