// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { AiTextRequestSchema, type AiTextRequest } from "@/lib/seo/aiText.functions";
import { answerAiText, inventsNumbers, usableOptions } from "../aiText.server";

const TENANT = "11111111-1111-4111-8111-111111111111";
const POST = "22222222-2222-4222-8222-222222222222";
const TEXT = "Unia wydała w 2025 roku 381 mld euro na obronę, czyli 2,1% PKB.";

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const reply = (options: unknown) =>
  fetchMock.mockResolvedValueOnce(
    Response.json({ choices: [{ message: { content: JSON.stringify(options) } }] }),
  );
const sent = () => {
  const { messages } = JSON.parse(String(fetchMock.mock.calls[0][1].body)) as {
    messages: Array<{ role: string; content: unknown }>;
  };
  return { system: String(messages[0].content), user: messages[1].content };
};

interface Call {
  table: string;
  filters: Record<string, unknown>;
}

/** Baza z jednym wierszem na tabelę; zapisuje filtry, bo to one trzymają granicę najemcy. */
function db(rows: Record<string, unknown>, file: Blob | null = null) {
  const calls: Call[] = [];
  const download = vi.fn(async (_path: string, options?: unknown) =>
    options ? { data: null, error: new Error("transform off") } : { data: file, error: null },
  );
  const from = (table: string) => {
    const call: Call = { table, filters: {} };
    calls.push(call);
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        call.filters[column] = value;
        return query;
      },
      in: (column: string, value: unknown) => {
        call.filters[column] = value;
        return Promise.resolve({ data: rows[table] ? [rows[table]] : [], error: null });
      },
      maybeSingle: async () => ({ data: rows[table] ?? null, error: null }),
    };
    return query;
  };
  const client = { from, storage: { from: () => ({ download }) } };
  return { admin: client as unknown as SupabaseClient<Database>, calls, download };
}

const description = (patch: Partial<Extract<AiTextRequest, { kind: "title" | "description" }>>) =>
  ({ kind: "description", lang: "pl", title: "Budżet obronny", text: TEXT, ...patch }) as const;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("LOVABLE_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("odrzucanie propozycji", () => {
  it("liczba spoza tekstu odpada, inny zapis tej samej zostaje", () => {
    expect(inventsNumbers("Unia wydała 400 mld euro.", TEXT)).toBe(true);
    expect(inventsNumbers("W 2025 r. było to 2.1% PKB.", TEXT)).toBe(false);
    expect(inventsNumbers("Kwota: 1 200 000 euro.", "Kwota 1200000 euro")).toBe(false);
  });

  it("bez cudzysłowu na zewnątrz, powtórzeń, oryginału i za długich", () => {
    expect(
      usableOptions(["„Krótka wersja.”", "Krótka  wersja.", "Oryginał.", "", "x".repeat(50)], {
        source: "",
        original: "Oryginał.",
        maxChars: 40,
      }),
    ).toEqual(["Krótka wersja."]);
  });
});

describe("opis i tytuł", () => {
  it("wysyła tekst i zapisaną frazę, a zwraca tylko wersje bez zmyślonych liczb", async () => {
    const { admin, calls } = db({ content_seo_targets: { keyphrase_pl: "budżet obronny UE" } });
    reply(["Unia wydała 381 mld euro.", "Unia wydała 500 mld euro."]);
    const answer = await answerAiText(
      admin,
      TENANT,
      description({ entity: { kind: "post", id: POST } }),
    );
    expect(answer).toEqual({ ok: true, options: ["Unia wydała 381 mld euro."] });
    expect(JSON.parse(String(sent().user))).toEqual({
      title: "Budżet obronny",
      keyphrase: "budżet obronny UE",
      text: TEXT,
    });
    expect(sent().system).toContain("Polish");
    expect(calls[0].filters).toMatchObject({ tenant_id: TENANT, entity_id: POST });
  });

  it("w edycji zbiorczej czyta zapisaną treść, zawsze z filtrem najemcy", async () => {
    const { admin, calls } = db({
      posts: { editor: "richtext", content_pl: `<p>${TEXT}</p>`, content_en: null },
    });
    reply(["Opis."]);
    await answerAiText(
      admin,
      TENANT,
      description({ text: undefined, entity: { kind: "post", id: POST } }),
    );
    expect(String(sent().user)).toContain("381 mld euro");
    const read = calls.find(({ table }) => table === "posts");
    expect(read?.filters).toEqual({ tenant_id: TENANT, id: [POST] });
  });

  it("wersja, którą Google utnie, stoi na końcu", async () => {
    const long = `Budżet obronny ${"Unii Europejskiej ".repeat(6)}`.trim();
    reply([long, "Budżet obronny Unii"]);
    const answer = await answerAiText(db({}).admin, TENANT, description({ kind: "title" }));
    expect(answer).toEqual({ ok: true, options: ["Budżet obronny Unii", long] });
  });

  it("bez tytułu i treści nie pyta modelu", async () => {
    expect(await answerAiText(db({}).admin, TENANT, description({ title: "", text: "" }))).toEqual({
      ok: false,
      reason: "empty",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("poprawka zdania", () => {
  it("liczby wolno brać z otoczenia, a oryginał nie jest propozycją", async () => {
    const fragment = "Wydatki zostały zwiększone.";
    reply([fragment, "Unia zwiększyła wydatki do 381 mld euro.", "Unia dodała 90 mld euro."]);
    const answer = await answerAiText(db({}).admin, TENANT, {
      kind: "rewrite",
      lang: "pl",
      title: "Budżet",
      check: "passiveVoice",
      fragment,
      context: `${TEXT} ${fragment}`,
    });
    expect(answer).toEqual({ ok: true, options: ["Unia zwiększyła wydatki do 381 mld euro."] });
    expect(sent().system).toContain("active voice");
  });
});

describe("opis obrazu", () => {
  const src = `https://neweuropeanstrategies.com/media/${TENANT}/mapa.jpg`;
  const alt = { kind: "alt", lang: "pl", src } as const;

  it("wysyła plik z biblioteki, a nie adres", async () => {
    const { admin, calls, download } = db(
      { media: { storage_path: `${TENANT}/mapa.jpg` } },
      new Blob(["abc"], { type: "image/jpeg" }),
    );
    reply(["Mapa Europy z zaznaczonymi 27 państwami."]);
    expect(await answerAiText(admin, TENANT, alt)).toEqual({
      ok: true,
      options: ["Mapa Europy z zaznaczonymi 27 państwami."],
    });
    expect(calls[0]).toEqual({
      table: "media",
      filters: { tenant_id: TENANT, storage_path: `${TENANT}/mapa.jpg` },
    });
    expect(sent().user).toEqual([
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,YWJj" } },
    ]);
    // Bez skalowania w projekcie wystarcza oryginał.
    expect(download).toHaveBeenCalledTimes(2);
  });

  it("nie pobiera obrazu spoza biblioteki ani cudzego", async () => {
    const { admin, download } = db({});
    for (const url of ["https://example.com/a.jpg", "http://169.254.169.254/x.png", src]) {
      expect(await answerAiText(admin, TENANT, { ...alt, src: url })).toEqual({
        ok: false,
        reason: "foreign",
      });
    }
    expect(download).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("pliku, którego model nie przeczyta, nie wysyła", async () => {
    const { admin } = db({ media: { storage_path: "x" } }, new Blob(["x"], { type: "image/avif" }));
    expect(await answerAiText(admin, TENANT, alt)).toEqual({ ok: false, reason: "format" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("awarie", () => {
  it("brak klucza i błąd bramki to dwa różne komunikaty", async () => {
    fetchMock.mockResolvedValueOnce(new Response("limit", { status: 429 }));
    expect(await answerAiText(db({}).admin, TENANT, description({}))).toEqual({
      ok: false,
      reason: "failed",
    });
    vi.stubEnv("LOVABLE_API_KEY", "");
    expect(await answerAiText(db({}).admin, TENANT, description({}))).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("kontrakt wejścia", () => {
  it("przepisujemy tylko to, co da się naprawić jednym zdaniem", () => {
    const base = { kind: "rewrite", lang: "pl", title: "T", fragment: "Z.", context: "" };
    expect(AiTextRequestSchema.safeParse({ ...base, check: "sentenceLength" }).success).toBe(true);
    // Cytat bez autora wymaga źródła, nie nowych słów.
    expect(AiTextRequestSchema.safeParse({ ...base, check: "quotes" }).success).toBe(false);
  });
});
