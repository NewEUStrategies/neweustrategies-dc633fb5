// Odmowy przy otwieraniu rozmowy - jedna tabela dla wszystkich wejść do czatu.
//
// Dowodzi dwóch rzeczy, na których poprzednie dopasowania poległy: odmowa jest
// rozpoznana w KAŻDYM kształcie, w jakim przychodzi (klient Supabase oddaje
// zwykły obiekt, nie `Error`), a tekst bramki eksperta jest tym, który baza
// naprawdę wysyła - czytanym z ostatniej migracji, nie z pamięci autora.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  classifyStartConversationError,
  EXPERT_GATE_SENTINELS,
  type StartConversationErrorKind,
} from "../startConversationErrors";

const TABLE: readonly (readonly [string, StartConversationErrorKind])[] = [
  ["chat: expert requires inmail", "expertGate"],
  ["chat: expert requires request", "expertGate"],
  ["chat: tier disabled", "tierDisabled"],
  ["chat: module disabled", "moduleDisabled"],
  ["chat: recipient is not in your network", "notInNetwork"],
  ["chat: blocked", "refused"],
  ["chat: peer not available", "refused"],
  ["chat: recipient unavailable", "refused"],
  ["chat: rate limited", "rateLimited"],
  ["Failed to fetch", "generic"],
  ["", "generic"],
];

describe("classifyStartConversationError", () => {
  it.each(TABLE)("„%s” -> %s, niezależnie od kształtu błędu", (message, kind) => {
    expect(classifyStartConversationError(new Error(message))).toBe(kind);
    expect(classifyStartConversationError(message)).toBe(kind);
    expect(
      classifyStartConversationError({ message, code: "P0001", details: null, hint: null }),
    ).toBe(kind);
  });

  it("wielkość liter i dopisek wokół zdania nie zmieniają rozpoznania", () => {
    expect(classifyStartConversationError("ERROR: Chat: Tier Disabled (P0001)")).toBe(
      "tierDisabled",
    );
  });

  it.each([null, undefined, 42, {}, { message: 7 }])(
    "brak czytelnego tekstu (%s) to generic",
    (e) => {
      expect(classifyStartConversationError(e)).toBe("generic");
    },
  );
});

describe("zgodność z bazą", () => {
  const dir = join(process.cwd(), "supabase/migrations");
  const definition =
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.get_or_create_direct_conversation/i;
  const latest = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => readFileSync(join(dir, name), "utf8"))
    .filter((sql) => definition.test(sql))
    .at(-1);

  it("obowiązujący tekst bramki eksperta jest wśród rozpoznawanych", () => {
    const body = (latest ?? "")
      .slice((latest ?? "").search(definition))
      .split(/\$\$;|\$function\$;/i)[0];
    const texts = [...body.matchAll(/RAISE EXCEPTION '(chat: expert[^']*)'/gi)].map((m) => m[1]);
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) expect(EXPERT_GATE_SENTINELS).toContain(text);
  });
});
