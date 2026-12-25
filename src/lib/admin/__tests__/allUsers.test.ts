// Pełna lista kont ponad limitem 1000 wierszy PostgREST.
import { describe, expect, it, vi } from "vitest";
import type { AdminListedUser } from "../allUsers";
import { readAllAdminUsers } from "../allUsers";

type Client = Parameters<typeof readAllAdminUsers>[0];

function user(n: number, createdAt = "2026-01-15T10:00:00.000Z"): AdminListedUser {
  return { id: `id-${String(n).padStart(5, "0")}`, created_at: createdAt } as AdminListedUser;
}

/** PostgREST: `gt` po kluczu, porządek po kluczu i twardy sufit 1000 wierszy. */
function client(rows: readonly AdminListedUser[], failOnPage?: number) {
  let pages = 0;
  const rpc = vi.fn(() => {
    let after = "";
    let ordered = false;
    const builder = {
      gt: (column: string, value: string) => {
        expect(column).toBe("id");
        after = value;
        return builder;
      },
      order: (column: string) => {
        ordered = column === "id";
        return builder;
      },
      limit: async (count: number) => {
        pages += 1;
        if (pages === failOnPage) return { data: null, error: { message: "timeout" } };
        // Bez porządku baza oddaje wiersze dowolnie - tu od końca.
        const source = ordered ? [...rows].sort((a, b) => (a.id < b.id ? -1 : 1)) : rows;
        const data = source.filter((row) => row.id > after).slice(0, Math.min(count, 1000));
        return { data, error: null };
      },
    };
    return builder;
  });
  return { client: { rpc } as unknown as Client, rpc };
}

describe("readAllAdminUsers", () => {
  it("oddaje wszystkich ponad limitem 1000 wierszy, każdego raz", async () => {
    const rows = Array.from({ length: 1218 }, (_, i) => user(1218 - i));
    const { client: supabase, rpc } = client(rows);
    const all = await readAllAdminUsers(supabase);
    expect(new Set(all.map((row) => row.id)).size).toBe(1218);
    expect(all).toHaveLength(1218);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("porządek jest stały: najnowsze pierwsze, remis rozstrzyga id", async () => {
    const { client: supabase } = client([user(3), user(1), user(2, "2026-02-01T00:00:00+00:00")]);
    const all = await readAllAdminUsers(supabase);
    expect(all.map((row) => row.id)).toEqual(["id-00002", "id-00001", "id-00003"]);
  });

  it("awaria drugiej strony jest wyjątkiem - częściowa lista nie udaje pełnej", async () => {
    const rows = Array.from({ length: 1100 }, (_, i) => user(i + 1));
    await expect(readAllAdminUsers(client(rows, 2).client)).rejects.toThrow("timeout");
  });
});
