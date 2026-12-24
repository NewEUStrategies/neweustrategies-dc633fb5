import { describe, expect, it, beforeEach, vi } from "vitest";

// Fluent supabase stub: from("comments").update({status}).in("id", ids).select("id").
const { calls } = vi.hoisted(() => ({
  calls: {
    from: [] as string[],
    update: [] as Array<Record<string, unknown>>,
    in: [] as Array<[string, readonly string[]]>,
    error: null as { message: string } | null,
    /** Rows the database reports as changed; `null` = every requested id. */
    changed: null as string[] | null,
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      calls.from.push(table);
      return {
        update: (patch: Record<string, unknown>) => {
          calls.update.push(patch);
          return {
            in: (col: string, ids: readonly string[]) => {
              calls.in.push([col, ids]);
              return {
                select: async () => ({
                  data: calls.error ? null : (calls.changed ?? ids).map((id) => ({ id })),
                  error: calls.error,
                }),
              };
            },
          };
        },
      };
    },
  },
}));

import { bulkModerateComments } from "@/lib/comments/api";

beforeEach(() => {
  calls.from = [];
  calls.update = [];
  calls.in = [];
  calls.error = null;
  calls.changed = null;
});

describe("bulkModerateComments", () => {
  it("no-ops on an empty id list (no query, count 0)", async () => {
    expect(await bulkModerateComments([], "approved")).toBe(0);
    expect(calls.from).toEqual([]);
  });

  it("updates the deduped ids in a single .in() call and returns the count", async () => {
    const n = await bulkModerateComments(["a", "b", "a", "c"], "spam");
    expect(n).toBe(3);
    expect(calls.from).toEqual(["comments"]);
    expect(calls.update).toEqual([{ status: "spam" }]);
    expect(calls.in).toEqual([["id", ["a", "b", "c"]]]);
  });

  it("reports how many rows really changed, not how many were requested", async () => {
    calls.changed = ["a"];
    expect(await bulkModerateComments(["a", "b"], "spam")).toBe(1);
  });

  it("treats zero changed rows (RLS filtered them out) as a refusal", async () => {
    calls.changed = [];
    await expect(bulkModerateComments(["a"], "deleted")).rejects.toThrow(/no rows/);
  });

  it("propagates a supabase error", async () => {
    calls.error = { message: "rls denied" };
    await expect(bulkModerateComments(["a"], "deleted")).rejects.toEqual({ message: "rls denied" });
  });
});
