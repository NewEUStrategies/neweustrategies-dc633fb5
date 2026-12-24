// Co zostaje w przeglądarce po świadomym wylogowaniu: nic z rozmów tego konta.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ order: [] as string[] }));

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/chat/outbox", () => ({ clearOutbox: () => h.order.push("outbox") }));
vi.mock("@/lib/notifications/push", () => ({
  disablePushForThisBrowser: async () => void h.order.push("push"),
}));

import { chatMessage } from "@/test/chat/fixtures";
import { setActiveUser } from "@/integrations/supabase/activeUser";
import { __resetDraftsForTests, getDraft, setDraft } from "@/lib/chat/drafts";
import { minimizedChatsStore } from "@/lib/chat/minimizedChats";
import { stagedFilesFor } from "@/lib/chat/stagedFiles";
import { storedUnsent, storeUnsent } from "@/lib/chat/unsentStore";
import { cleanUpBeforeSignOut } from "../signOutCleanup";

const message = (uid: string) =>
  chatMessage({ id: `m-${uid}`, sender_id: uid, created_at: new Date().toISOString() });
const unsent = (uid: string) => storedUnsent(uid, message(uid).conversation_id).length;

beforeEach(() => {
  h.order.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  __resetDraftsForTests();
  setActiveUser("u1");
});

describe("cleanUpBeforeSignOut", () => {
  it("usuwa szkice, niewysłane i zminimalizowane rozmowy oraz wypisuje z powiadomień", async () => {
    setDraft("u1", "c1", "poufne");
    storeUnsent("u1", message("u1"));
    minimizedChatsStore.minimize({ id: "c1", name: "Anna" });
    stagedFilesFor("u1", "c1").add([new File(["x"], "umowa.pdf", { type: "application/pdf" })]);

    await cleanUpBeforeSignOut("u1");

    expect(getDraft("u1", "c1")).toBe("");
    expect(unsent("u1")).toBe(0);
    expect(stagedFilesFor("u1", "c1").getSnapshot().items).toEqual([]);
    expect(minimizedChatsStore.getSnapshot().minimized).toEqual([]);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/poufne|Anna/);
    expect(Object.keys(sessionStorage)).toEqual([]);
    expect(h.order).toEqual(["outbox", "push"]);
  });

  it("nie rusza treści drugiego konta z tej samej przeglądarki", async () => {
    storeUnsent("u2", message("u2"));
    await cleanUpBeforeSignOut("u1");
    expect(unsent("u2")).toBe(1);
  });
});
