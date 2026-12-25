// Paczka plików w drodze: kolejność, postęp, przerwanie i ponowienie od miejsca,
// w którym wysyłka stanęła. Magazyn i XHR są atrapami.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const h = vi.hoisted(() => ({ rpc: vi.fn(), put: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (...args: unknown[]) => h.rpc(...args) },
}));
vi.mock("../attachments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../attachments")>()),
  putAttachment: h.put,
}));

import {
  cancelOutgoing,
  clearOutbox,
  dropOutgoing,
  hasOutgoing,
  outgoingAttachments,
  outgoingPreviews,
  stashOutgoing,
  uploadOutgoing,
  useOutgoingProgress,
  wasCancelled,
  type OutgoingFile,
} from "../outbox";

const TARGET = { tenantId: "t", conversationId: "c", userId: "u" };
const ID = "wiadomość-1";

const outgoing = (name: string, bytes = 100): OutgoingFile => ({
  id: name,
  name,
  file: new File([new Uint8Array(bytes)], name, {
    type: name.endsWith(".jpg") ? "image/jpeg" : "application/pdf",
  }),
  previewUrl: name.endsWith(".jpg") ? `blob:${name}` : null,
  ...(name.endsWith(".jpg") ? { width: 800, height: 600 } : {}),
});

interface Put {
  readonly path: string;
  readonly progress: (bytes: number) => void;
  readonly done: () => void;
  readonly fail: () => void;
}
let puts: Put[] = [];
const flush = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

beforeEach(() => {
  puts = [];
  h.rpc.mockReset().mockResolvedValue({ error: null });
  h.put.mockReset().mockImplementation(
    (
      path: string,
      _file: File,
      options: { signal: AbortSignal; onProgress: (n: number) => void },
    ) =>
      new Promise<void>((resolve, reject) => {
        options.signal.addEventListener("abort", () =>
          reject(new Error("chat-attachment:aborted")),
        );
        puts.push({
          path,
          progress: options.onProgress,
          done: resolve,
          fail: () => reject(new Error("chat-attachment:network")),
        });
      }),
  );
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
});
afterEach(() => {
  clearOutbox();
  vi.restoreAllMocks();
});

describe("wysyłka paczki", () => {
  it("rezerwuje limit raz na paczkę i oddaje pliki w kolejności wyboru", async () => {
    stashOutgoing(ID, [outgoing("a.jpg"), outgoing("b.pdf")]);
    const result = uploadOutgoing(ID, TARGET);
    await flush();
    expect(h.rpc).toHaveBeenCalledWith("chat_reserve_upload", { p_files: 2, p_bytes: 200 });

    puts[1].done();
    puts[0].done();
    expect((await result).map((file) => [file.name, file.width])).toEqual([
      ["a.jpg", 800],
      ["b.pdf", undefined],
    ]);
    expect(puts[0].path).toMatch(/^t\/c\/u\/.+-a\.jpg$/);
  });

  it("naraz idą najwyżej trzy pliki", async () => {
    stashOutgoing(
      ID,
      ["1.pdf", "2.pdf", "3.pdf", "4.pdf"].map((name) => outgoing(name)),
    );
    void uploadOutgoing(ID, TARGET).catch(() => undefined);
    await flush();
    expect(puts).toHaveLength(3);
    puts[0].done();
    await flush();
    expect(puts).toHaveLength(4);
  });

  it("po błędzie sieci ponowienie wysyła tylko brakujące, bez drugiej rezerwacji", async () => {
    stashOutgoing(ID, [outgoing("a.jpg"), outgoing("b.pdf")]);
    const first = uploadOutgoing(ID, TARGET);
    await flush();
    puts[0].done();
    await flush();
    puts[1].fail();
    await expect(first).rejects.toThrow("network");

    const second = uploadOutgoing(ID, TARGET);
    await flush();
    expect(puts).toHaveLength(3);
    puts[2].done();
    expect(await second).toHaveLength(2);
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });

  it("odmowa limitu nie wysyła ani bajta", async () => {
    h.rpc.mockResolvedValue({ error: { message: "chat: daily upload limit" } });
    stashOutgoing(ID, [outgoing("a.jpg")]);
    await expect(uploadOutgoing(ID, TARGET)).rejects.toMatchObject({
      message: "chat: daily upload limit",
    });
    expect(puts).toEqual([]);
  });

  it("przerwanie zatrzymuje pliki i zostawia ślad, że zrobił to użytkownik", async () => {
    stashOutgoing(ID, [outgoing("a.jpg")]);
    const result = uploadOutgoing(ID, TARGET);
    await flush();
    cancelOutgoing(ID);
    await expect(result).rejects.toThrow("aborted");
    expect(wasCancelled(ID)).toBe(true);
  });

  it("przerwana, zanim ruszyła (brak sieci), zdejmuje dymek od razu i już nie wychodzi", async () => {
    const onCancel = vi.fn();
    stashOutgoing(ID, [outgoing("a.jpg")], { onCancel });
    cancelOutgoing(ID);
    expect(onCancel).toHaveBeenCalledTimes(1);
    await expect(uploadOutgoing(ID, TARGET)).rejects.toThrow("aborted");
    expect(h.rpc).not.toHaveBeenCalled();
    expect(puts).toEqual([]);
  });
});

describe("zamknięcie karty w trakcie wysyłki", () => {
  /** Czy przeglądarka zapyta przed zamknięciem. */
  const asks = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  const closePage = (persisted = false) =>
    window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted }));

  it("przeglądarka pyta, dopóki jakaś paczka nie wyszła - także nieudana", async () => {
    expect(asks()).toBe(false);
    stashOutgoing(ID, [outgoing("a.jpg")]);
    stashOutgoing("wiadomość-2", [outgoing("b.jpg")]);
    const result = uploadOutgoing(ID, TARGET);
    await flush();
    puts[0].fail();
    await expect(result).rejects.toThrow("network");
    cancelOutgoing("wiadomość-2");
    expect(asks()).toBe(true);
    dropOutgoing(ID);
    expect(asks()).toBe(false);
  });

  it("zamykana karta oddaje podpis niewysłanej paczki, ale nie przerwanej ani odłożonej na „wstecz”", () => {
    const waiting = vi.fn();
    const cancelled = vi.fn();
    stashOutgoing(ID, [outgoing("a.jpg")], { onPageClose: waiting });
    stashOutgoing("wiadomość-2", [outgoing("b.jpg")], { onPageClose: cancelled });
    cancelOutgoing("wiadomość-2");
    closePage(true);
    expect(waiting).not.toHaveBeenCalled();
    closePage();
    expect(waiting).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
  });
});

describe("dymek w trakcie wysyłki", () => {
  it("pokazuje lokalne podglądy, a dokumentom daje samą nazwę", () => {
    stashOutgoing(ID, [outgoing("a.jpg"), outgoing("b.pdf")]);
    expect(outgoingAttachments(ID)).toEqual([
      { path: "blob:a.jpg", name: "a.jpg", mime: "image/jpeg", size: 100, width: 800, height: 600 },
      { path: null, name: "b.pdf", mime: "application/pdf", size: 100 },
    ]);
  });

  it("postęp liczy bajty całej paczki, a nie skończone pliki", async () => {
    stashOutgoing(ID, [outgoing("a.jpg", 300), outgoing("b.pdf", 100)]);
    const { result } = renderHook(() => useOutgoingProgress(ID));
    expect(result.current).toBe(0);
    void uploadOutgoing(ID, TARGET).catch(() => undefined);
    await flush();
    act(() => puts[0].progress(150));
    expect(result.current).toBe(38);
    act(() => dropOutgoing(ID));
    expect(result.current).toBeNull();
  });

  it("po wysłaniu wiąże ścieżkę z podglądem, a podgląd gasi z opóźnieniem", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    stashOutgoing(ID, [outgoing("a.jpg")]);
    const result = uploadOutgoing(ID, TARGET);
    await vi.waitFor(() => expect(puts).toHaveLength(1));
    puts[0].done();
    const [file] = await result;
    expect(outgoingPreviews(ID)).toEqual([[file.path, "blob:a.jpg"]]);

    dropOutgoing(ID, 1000);
    expect(hasOutgoing(ID)).toBe(false);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:a.jpg");
    vi.useRealTimers();
  });
});
