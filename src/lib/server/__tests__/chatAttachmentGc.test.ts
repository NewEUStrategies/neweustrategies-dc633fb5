// Usuwanie plików czatu z magazynu (`runChatAttachmentGc`). Dowody idą przez
// SKUTEK na granicy modułu: które RPC, z jakimi argumentami, i które ścieżki
// dostał magazyn. Co trafia do kolejki, decyduje baza
// (`supabase/tests/chat_attachments_batch_and_retention_test.sql`).
import { beforeEach, describe, expect, it } from "vitest";
import type { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isChatAttachmentPath, runChatAttachmentGc } from "@/lib/server/chatAttachmentGc.server";

const TENANT = "00000000-0000-4000-8000-000000000001";
const CONVERSATION = "00000000-0000-4000-8000-000000000002";
const SENDER = "00000000-0000-4000-8000-000000000003";
const path = (file: string) => `${TENANT}/${CONVERSATION}/${SENDER}/${file}`;

interface Settled {
  paths: string[];
  error: string | undefined;
}

let batches: string[][];
let removed: { bucket: string; paths: string[] }[];
let settled: Settled[];
let rpcOrder: string[];
let storageError: { message: string } | null;
let rpcErrors: Map<string, string>;
let orphans: number;

const admin = {
  rpc: async (name: string, args: Record<string, unknown>) => {
    rpcOrder.push(name);
    const failure = rpcErrors.get(name);
    if (failure) return { data: null, error: { message: failure } };
    if (name === "chat_attachment_gc_claim") {
      expect(args).toEqual({ p_limit: 100 });
      return { data: batches.shift() ?? [], error: null };
    }
    if (name === "chat_attachment_gc_settle") {
      settled.push({ paths: args.p_paths as string[], error: args.p_error as string | undefined });
      return { data: 0, error: null };
    }
    return { data: orphans, error: null };
  },
  storage: {
    from: (bucket: string) => ({
      remove: async (paths: string[]) => {
        removed.push({ bucket, paths });
        return { data: [], error: storageError };
      },
    }),
  },
} as unknown as typeof supabaseAdmin;

const run = (deadlineAt = Date.now() + 5_000) => runChatAttachmentGc(admin, { deadlineAt });

beforeEach(() => {
  batches = [];
  removed = [];
  settled = [];
  rpcOrder = [];
  storageError = null;
  rpcErrors = new Map();
  orphans = 0;
});

describe("isChatAttachmentPath", () => {
  it.each([
    ["plik wiadomości", path("7f-raport.pdf"), true],
    ["nazwa ze spacją i kropkami", path("raport v1.2 (1).pdf"), true],
    ["trzy człony", `${TENANT}/${CONVERSATION}/plik.pdf`, false],
    ["pięć członów", path("a/plik.pdf"), false],
    ["pusta nazwa", path(""), false],
    ["człon, który nie jest uuid", `cv/${CONVERSATION}/${SENDER}/plik.pdf`, false],
    ["wyjście z folderu", path(".."), false],
    ["ukośnik na początku", `/${path("plik.pdf")}`, false],
    ["pusty napis", "", false],
  ])("%s", (_label, value, expected) => {
    expect(isChatAttachmentPath(value)).toBe(expected);
  });
});

describe("runChatAttachmentGc", () => {
  it("usuwa partię z bucketa czatu, rozlicza ją, a potem szuka porzuconych plików", async () => {
    batches = [[path("a.pdf"), path("b.png")]];
    orphans = 4;

    await expect(run()).resolves.toEqual({
      claimed: 2,
      deleted: 2,
      failed: 0,
      rejected: 0,
      orphansQueued: 4,
    });
    expect(removed).toEqual([
      { bucket: "chat-attachments", paths: [path("a.pdf"), path("b.png")] },
    ]);
    // Magazyn nie znał żadnego z plików (`data: []`), a pozycje i tak schodzą.
    expect(settled).toEqual([{ paths: [path("a.pdf"), path("b.png")], error: undefined }]);
    expect(rpcOrder).toEqual([
      "chat_attachment_gc_claim",
      "chat_attachment_gc_settle",
      "chat_attachment_gc_scan",
    ]);
  });

  it("pusta kolejka nie dotyka magazynu, ale szukanie porzuconych plików idzie", async () => {
    await run();
    expect(removed).toEqual([]);
    expect(rpcOrder).toEqual(["chat_attachment_gc_claim", "chat_attachment_gc_scan"]);
  });

  it("obca ścieżka nie trafia do magazynu i wraca do kolejki z powodem", async () => {
    batches = [["cv/kandydat/dokument.pdf", path("a.pdf")]];
    await expect(run()).resolves.toMatchObject({ claimed: 2, deleted: 1, rejected: 1 });
    expect(removed.flatMap((call) => call.paths)).toEqual([path("a.pdf")]);
    expect(settled).toContainEqual({
      paths: ["cv/kandydat/dokument.pdf"],
      error: "path is not a chat attachment",
    });
  });

  it("pełna partia pociąga następną, niepełna kończy przebieg", async () => {
    const full = Array.from({ length: 100 }, (_, i) => path(`${i}.pdf`));
    batches = [full, [path("ostatni.pdf")], [path("nigdy.pdf")]];
    await expect(run()).resolves.toMatchObject({ claimed: 101, deleted: 101 });
    expect(batches).toEqual([[path("nigdy.pdf")]]);
  });

  it("po terminie nie bierze kolejnej partii", async () => {
    batches = [[path("a.pdf")]];
    await expect(run(Date.now() - 1)).resolves.toMatchObject({ claimed: 0 });
    expect(removed).toEqual([]);
  });

  it("awaria magazynu oddaje partię z treścią błędu i nie zużywa prób następnych", async () => {
    storageError = { message: "storage unavailable" };
    const full = Array.from({ length: 100 }, (_, i) => path(`${i}.pdf`));
    batches = [full, [path("czeka.pdf")]];
    await expect(run()).resolves.toMatchObject({ claimed: 100, deleted: 0, failed: 100 });
    expect(settled).toEqual([{ paths: full, error: "storage unavailable" }]);
    expect(batches).toHaveLength(1);
  });

  it("błąd magazynu bez treści nie wygląda jak powodzenie", async () => {
    storageError = { message: "" };
    batches = [[path("a.pdf")]];
    await run();
    expect(settled).toEqual([{ paths: [path("a.pdf")], error: "storage error" }]);
  });

  it.each(["chat_attachment_gc_claim", "chat_attachment_gc_settle", "chat_attachment_gc_scan"])(
    "awaria %s przerywa przebieg z nazwą funkcji",
    async (name) => {
      batches = [[path("a.pdf")]];
      rpcErrors.set(name, "permission denied");
      await expect(run()).rejects.toThrow(`${name}: permission denied`);
    },
  );
});
