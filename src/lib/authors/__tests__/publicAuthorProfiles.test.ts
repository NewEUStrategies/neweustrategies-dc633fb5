// @vitest-environment node
//
// Wspólny cache publicznych profili autorów (`publicAuthorProfiles.ts`):
// najwyżej jeden round-trip na wywołanie, wpis per autor dzielony przez
// kolejne wywołania (widgety, artykuły), zakres hosta, odmowa poza cache.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseFromStub } from "@/test/supabase";

const sb = vi.hoisted(() => ({ from: null as SupabaseFromStub | null, host: "tenant.test" }));

vi.mock("@/lib/http/requestHost", () => ({
  currentTenantHost: () => Promise.resolve(sb.host),
  requestPublicHost: () => sb.host,
}));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabase");
  const fromStub = supabaseFromStub();
  sb.from = fromStub;
  return { supabase: { from: fromStub.from } };
});

import { fail, ok } from "@/test/supabase";
import { clearEdgeTtlCache } from "@/lib/ssrCache";
import {
  PUBLIC_AUTHOR_PROFILE_TTL_MS,
  fetchPublicAuthorOverlay,
  fetchPublicAuthorProfiles,
} from "@/lib/authors/publicAuthorProfiles";

function db(): SupabaseFromStub {
  if (sb.from === null) throw new Error("test: brak atrapy `from`");
  return sb.from;
}

const profile = (id: string) => ({
  id,
  slug: `slug-${id}`,
  display_name: `Autor ${id}`,
  first_name: null,
  last_name: null,
  avatar_url: null,
  bio_pl: null,
  bio_en: null,
});

beforeEach(() => {
  clearEdgeTtlCache();
  sb.host = "tenant.test";
  db().reset();
  db().setResponse("profiles_public", (chain) => {
    const ids = (chain.argsOf("in")?.[1] ?? []) as string[];
    return ok(ids.filter((id) => id !== "ghost").map(profile));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("fetchPublicAuthorProfiles", () => {
  it("one read per call, ids deduplicated and sorted, rows in requested order", async () => {
    const rows = await fetchPublicAuthorProfiles(["u2", "u1", "u2", null, ""]);

    expect(rows.map((r) => r.id)).toEqual(["u2", "u1"]);
    expect(db().chainsFor("profiles_public")).toHaveLength(1);
    expect(db().lastChain("profiles_public")?.argsOf("in")).toEqual(["id", ["u1", "u2"]]);
  });

  it("an author read by one widget is not read again by the next one within the TTL", async () => {
    await fetchPublicAuthorProfiles(["u1"]);
    await fetchPublicAuthorProfiles(["u1"]);
    await fetchPublicAuthorProfiles(["u1"]);

    expect(db().chainsFor("profiles_public")).toHaveLength(1);
  });

  it("concurrent callers asking for the same author share one read", async () => {
    await Promise.all([
      fetchPublicAuthorProfiles(["u1"]),
      fetchPublicAuthorProfiles(["u1"]),
      fetchPublicAuthorProfiles(["u1"]),
    ]);

    expect(db().chainsFor("profiles_public")).toHaveLength(1);
  });

  it("an author without a public profile is remembered as missing", async () => {
    await expect(fetchPublicAuthorProfiles(["ghost", "u1"])).resolves.toHaveLength(1);
    await expect(fetchPublicAuthorProfiles(["ghost"])).resolves.toEqual([]);

    expect(db().chainsFor("profiles_public")).toHaveLength(1);
  });

  it("re-reads after the 60 s TTL", async () => {
    const t0 = Date.now();
    const now = vi.spyOn(Date, "now").mockReturnValue(t0);
    await fetchPublicAuthorProfiles(["u1"]);
    now.mockReturnValue(t0 + PUBLIC_AUTHOR_PROFILE_TTL_MS + 1);
    await fetchPublicAuthorProfiles(["u1"]);

    expect(PUBLIC_AUTHOR_PROFILE_TTL_MS).toBe(60_000);
    expect(db().chainsFor("profiles_public")).toHaveLength(2);
  });

  it("a failed read throws and is not cached", async () => {
    db().setResponse("profiles_public", () => fail("permission denied", "42501"));
    await expect(fetchPublicAuthorProfiles(["u1"])).rejects.toBeTruthy();

    db().setResponse("profiles_public", () => ok([profile("u1")]));
    await expect(fetchPublicAuthorProfiles(["u1"])).resolves.toHaveLength(1);
    expect(db().chainsFor("profiles_public")).toHaveLength(2);
  });

  it("entries never cross tenant hosts", async () => {
    await fetchPublicAuthorProfiles(["u1"]);
    sb.host = "other-tenant.test";
    await fetchPublicAuthorProfiles(["u1"]);

    expect(db().chainsFor("profiles_public")).toHaveLength(2);
  });
});

describe("fetchPublicAuthorOverlay", () => {
  it("reads the overlay once per author within the TTL", async () => {
    db().setResponse("author_profiles_public", () => ok({ job_title: "Analityk" }));

    await fetchPublicAuthorOverlay("u1");
    await expect(fetchPublicAuthorOverlay("u1")).resolves.toEqual({ job_title: "Analityk" });

    expect(db().chainsFor("author_profiles_public")).toHaveLength(1);
    expect(db().lastChain("author_profiles_public")?.argsOf("eq")).toEqual(["user_id", "u1"]);
  });
});
