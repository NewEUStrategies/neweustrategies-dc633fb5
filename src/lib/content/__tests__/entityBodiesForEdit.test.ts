// Treść wpisów i stron dla narzędzi redakcji (`get_entity_bodies_for_edit`).
//
// PRZEDMIOT DOWODU:
//   1. KONTRAKT WYWOŁANIA: literalna nazwa funkcji i nazwy argumentów
//      (`_entity_type`, `_entity_ids`) - literówka przechodzi przez `tsc`
//      tylko wtedy, gdy obiekt argumentów jest luźny, a w bazie kończy się
//      PGRST202 dopiero na produkcji.
//   2. PARTIE PO 1000 i BEZ POWTÓRZEŃ: baza odrzuca więcej niż 1000 id (22023),
//      więc audyt z 1500 wierszami musi pytać dwa razy, a powtórzone id nie
//      może zjadać miejsca w partii.
//   3. BŁĄD LECI WYJĄTKIEM: odmowa (42501) nie może wyglądać jak „wiersze bez
//      treści" - audyt pokazałby fałszywie zielony wynik.
//   4. PUSTA LISTA nie woła bazy, a mapa niesie `null` zamiast brakujących
//      kolumn (strona nie ma `blocks_data`).
import { beforeEach, describe, expect, it } from "vitest";
import { supabaseRpcStub, type RecordedRpc } from "@/test/supabase/rpc";
import {
  ENTITY_BODIES_FOR_EDIT_MAX_IDS,
  fetchEntityBodiesForEdit,
} from "@/lib/content/entityBodiesForEdit";
import type { SupabaseResult } from "@/test/supabase/chain";

const RPC = "get_entity_bodies_for_edit";
const rpc = supabaseRpcStub();
// Atrapa nie zna typów `Database` - funkcja przyjmuje każdy klient z `rpc`.
const client = { rpc: rpc.rpc } as unknown as Parameters<typeof fetchEntityBodiesForEdit>[0];

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Odpowiedź bazy: jeden wiersz na każde żądane id (jak dla wierszy najemcy). */
function echoBodies(call: RecordedRpc): SupabaseResult {
  const ids = call.arg("_entity_ids") as string[];
  return {
    data: ids.map((id) => ({
      entity_id: id,
      content_pl: `PL ${id}`,
      content_en: null,
      builder_data: { version: 1, sections: [] },
      blocks_data: null,
    })),
    error: null,
  };
}

beforeEach(() => {
  rpc.reset();
});

describe("fetchEntityBodiesForEdit", () => {
  it("woła funkcję literalną nazwą, z rodzajem i listą id, i oddaje mapę po id", async () => {
    rpc.setResponse(RPC, echoBodies);

    const bodies = await fetchEntityBodiesForEdit(client, "page", [uuid(1), uuid(2)]);

    expect(rpc.names()).toEqual([RPC]);
    const call = rpc.lastCall(RPC)!;
    expect(call.keys().sort()).toEqual(["_entity_ids", "_entity_type"]);
    expect(call.arg("_entity_type")).toBe("page");
    expect(call.arg("_entity_ids")).toEqual([uuid(1), uuid(2)]);
    expect([...bodies.keys()]).toEqual([uuid(1), uuid(2)]);
    expect(bodies.get(uuid(1))).toEqual({
      content_pl: `PL ${uuid(1)}`,
      content_en: null,
      builder_data: { version: 1, sections: [] },
      blocks_data: null,
    });
  });

  it("pusta lista nie woła bazy i oddaje pustą mapę", async () => {
    const bodies = await fetchEntityBodiesForEdit(client, "post", []);
    expect(bodies.size).toBe(0);
    expect(rpc.calls).toHaveLength(0);
  });

  it("powtórzone id idą do bazy raz", async () => {
    rpc.setResponse(RPC, echoBodies);
    await fetchEntityBodiesForEdit(client, "post", [uuid(1), uuid(2), uuid(1), uuid(2)]);
    expect(rpc.lastCall(RPC)?.arg("_entity_ids")).toEqual([uuid(1), uuid(2)]);
  });

  it("więcej niż 1000 id dzieli na partie po 1000 i scala wynik", async () => {
    rpc.setResponse(RPC, echoBodies);
    const ids = Array.from({ length: 2 * ENTITY_BODIES_FOR_EDIT_MAX_IDS + 1 }, (_, i) => uuid(i));

    const bodies = await fetchEntityBodiesForEdit(client, "post", ids);

    const batches = rpc.callsFor(RPC).map((c) => c.arg("_entity_ids") as string[]);
    expect(batches.map((b) => b.length)).toEqual([1000, 1000, 1]);
    expect(batches.flat()).toEqual(ids);
    expect(rpc.callsFor(RPC).every((c) => c.arg("_entity_type") === "post")).toBe(true);
    expect(bodies.size).toBe(ids.length);
  });

  it("id, którego baza nie oddała (inny najemca, brak wiersza), nie trafia do mapy", async () => {
    rpc.setData(RPC, [
      { entity_id: uuid(1), content_pl: null, content_en: null, builder_data: null },
    ]);
    const bodies = await fetchEntityBodiesForEdit(client, "page", [uuid(1), uuid(2)]);
    expect(bodies.has(uuid(2))).toBe(false);
    // Kolumna, której wiersz nie niesie (strona bez `blocks_data`), to `null`.
    expect(bodies.get(uuid(1))).toEqual({
      content_pl: null,
      content_en: null,
      builder_data: null,
      blocks_data: null,
    });
  });

  it("`data: null` bez błędu to pusta mapa, nie wyjątek", async () => {
    rpc.setData(RPC, null);
    await expect(fetchEntityBodiesForEdit(client, "post", [uuid(1)])).resolves.toEqual(new Map());
  });

  it("odmowa bazy leci wyjątkiem z kodem, a nie pustą mapą", async () => {
    rpc.setError(RPC, "content: forbidden", "42501");
    await expect(fetchEntityBodiesForEdit(client, "post", [uuid(1)])).rejects.toMatchObject({
      message: "content: forbidden",
      code: "42501",
    });
  });

  it("błąd w DRUGIEJ partii też leci wyjątkiem - bez połowicznej mapy", async () => {
    let calls = 0;
    rpc.setResponse(RPC, (call) => {
      calls += 1;
      return calls === 1
        ? echoBodies(call)
        : { data: null, error: Object.assign(new Error("fetch failed"), { code: "" }) };
    });
    const ids = Array.from({ length: ENTITY_BODIES_FOR_EDIT_MAX_IDS + 5 }, (_, i) => uuid(i));
    await expect(fetchEntityBodiesForEdit(client, "post", ids)).rejects.toThrow("fetch failed");
    expect(calls).toBe(2);
  });
});
