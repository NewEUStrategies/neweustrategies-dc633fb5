// @vitest-environment node
//
// Purge dokumentów zabiera ze sobą odczyty treści. Kosz czyścił dokument, ale
// najbliższe żądanie budowało go z ciepłego `public:resolved:*` - wpis był
// publiczny jeszcze przez okno TTL. Środowisko node = brak `window`, więc
// `edgeTtlCache` naprawdę trzyma wpisy (w przeglądarce ten cache nie istnieje).
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ host: "tenant-a.eu" as string | null }));

vi.mock("@/lib/http/requestHost", () => ({
  currentTenantHost: () => Promise.resolve(state.host),
  requestPublicHost: () => state.host,
  trustedPublicHost: () => state.host,
}));

import {
  purgeDocumentCacheForCurrentHost,
  purgeDocumentPathsForCurrentHost,
} from "../documentCache.server";
import { clearEdgeTtlCache, edgeTtlCache } from "@/lib/ssrCache";

const readResolved = (value: string) =>
  edgeTtlCache("public:resolved:post/w-koszu", 60_000, () => Promise.resolve(value));

beforeEach(() => {
  clearEdgeTtlCache();
  state.host = "tenant-a.eu";
});

describe("purge dokumentów a odczyty treści", () => {
  it.each([
    ["pełny", "tenant-a.eu", () => purgeDocumentCacheForCurrentHost()],
    ["selektywny", "tenant-a.eu", () => purgeDocumentPathsForCurrentHost(["/post/w-koszu"])],
    ["bez hosta żądania", null, () => purgeDocumentCacheForCurrentHost()],
  ])("%s: kolejny render czyta bazę", async (_name, host, purge) => {
    state.host = host;
    await readResolved("sprzed kosza");
    await expect(readResolved("z bazy")).resolves.toBe("sprzed kosza");

    await purge();

    await expect(readResolved("z bazy")).resolves.toBe("z bazy");
  });

  it("purge jednego najemcy zostawia ciepłe odczyty drugiego", async () => {
    state.host = "tenant-b.eu";
    await readResolved("wpis B");
    state.host = "tenant-a.eu";
    await purgeDocumentCacheForCurrentHost();
    state.host = "tenant-b.eu";
    await expect(readResolved("z bazy")).resolves.toBe("wpis B");
  });
});
