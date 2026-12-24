// Odmowa bazy ma trafić do nadawcy jako zdanie, które coś mu mówi. Teksty są
// sprawdzane w obowiązujących funkcjach SQL: inne słowo po tamtej stronie zamieniłoby
// powód w ogólny błąd i nikt by tego nie zauważył.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sendErrorKey, type SendErrorKey } from "../sendErrors";

const REFUSALS: readonly (readonly [fn: string, message: string, key: SendErrorKey])[] = [
  ["chat_reserve_upload", "chat: daily upload limit", "chat.uploadDailyLimit"],
  ["chat_reserve_upload", "chat: upload rate limited", "chat.uploadRateLimited"],
  ["chat_reserve_upload", "chat: attachments too large", "chat.batchTooLarge"],
  ["chat_reserve_upload", "chat: invalid attachments", "chat.attachmentRefused"],
  ["messages_before_insert", "chat: attachments too large", "chat.batchTooLarge"],
  ["messages_before_insert", "chat: invalid attachments", "chat.attachmentRefused"],
  ["tg_messages_guard", "chat: rate limited", "chat.rateLimited"],
  ["tg_messages_guard", "chat: module disabled", "chat.moduleDisabled"],
  ["tg_messages_guard", "chat: blocked", "chat.recipientUnavailable"],
  ["tg_messages_guard", "chat: recipient unavailable", "chat.recipientUnavailable"],
];

const dir = join(process.cwd(), "supabase/migrations");
const migrations = readdirSync(dir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(join(dir, name), "utf8"));

/** Treść funkcji z ostatniej migracji, która ją definiuje. */
function currentBody(fn: string): string {
  const header = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(`, "i");
  const sql = migrations.filter((text) => header.test(text)).at(-1) ?? "";
  return sql.slice(sql.search(header)).split("$function$;")[0];
}

describe("sendErrorKey", () => {
  it.each(REFUSALS)("%s: „%s” -> %s", (fn, message, key) => {
    expect(currentBody(fn)).toContain(`RAISE EXCEPTION '${message}'`);
    // PostgREST oddaje zwykły obiekt, a wysyłka plików bywa owinięta w `Error`.
    expect(sendErrorKey({ message, code: "P0001", details: null, hint: null })).toBe(key);
    expect(sendErrorKey(new Error(message))).toBe(key);
  });

  it.each([new Error("Failed to fetch"), new Error("chat-attachment:aborted"), null, {}])(
    "%s nie ma własnego komunikatu - mówi o nim dymek",
    (error) => expect(sendErrorKey(error)).toBeNull(),
  );
});
