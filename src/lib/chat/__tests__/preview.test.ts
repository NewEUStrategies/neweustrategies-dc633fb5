// Podgląd na liście nie może pokazać treści, której w wątku już nie ma.
import { describe, expect, it } from "vitest";
import { conversationRow, isoOffset } from "@/test/chat/fixtures";
import { attachmentPreview, withVisiblePreview } from "../preview";

const NOW = Date.parse(isoOffset(60));
const conversation = conversationRow({
  last_message_at: isoOffset(0),
  last_message_kind: "text",
  last_message_preview: "Do jutra",
  last_message_sender: "user-peer",
});
const BLANK = {
  last_message_at: isoOffset(0),
  last_message_kind: null,
  last_message_preview: null,
  last_message_sender: null,
};

describe("withVisiblePreview", () => {
  it("zwykła rozmowa zostaje tym samym obiektem", () => {
    expect(withVisiblePreview(conversation, null, NOW)).toBe(conversation);
  });

  it("po wyczyszczeniu historii znika podgląd, a kolejność na liście zostaje", () => {
    expect(withVisiblePreview(conversation, isoOffset(1), NOW)).toMatchObject(BLANK);
  });

  it("wiadomość z chwili czyszczenia i późniejsza nadal jest widoczna", () => {
    for (const cleared of [isoOffset(0), isoOffset(-1)]) {
      expect(withVisiblePreview(conversation, cleared, NOW)).toBe(conversation);
    }
  });

  it("znikająca wiadomość znika też z listy po swoim czasie", () => {
    const vanishing = { ...conversation, message_ttl_seconds: 86400 };
    const sent = Date.parse(isoOffset(0));
    expect(withVisiblePreview(vanishing, null, sent + 86_399_999)).toBe(vanishing);
    expect(withVisiblePreview(vanishing, null, sent + 86_400_000)).toMatchObject(BLANK);
  });

  it("rozmowa bez wiadomości nie ma czego ukrywać", () => {
    const empty = conversationRow({ last_message_at: null });
    expect(withVisiblePreview(empty, isoOffset(1), NOW)).toBe(empty);
  });
});

describe("attachmentPreview", () => {
  it.each([
    ["file", "umowa.pdf +2", "umowa.pdf +2"],
    ["file", null, "Plik"],
    ["image", "Zobacz, jak wyszło", "Zobacz, jak wyszło"],
    ["image", "IMG_2041.HEIC +4", "Plik +4"],
    ["image", "zdjęcie.jpg", "Plik"],
    ["image", "  ", "Plik"],
  ] as const)("%s, podgląd %j -> %j", (kind, preview, expected) => {
    expect(attachmentPreview(kind, preview, "Plik")).toBe(expected);
  });
});
