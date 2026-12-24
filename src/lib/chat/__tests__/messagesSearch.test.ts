import { describe, expect, it } from "vitest";
import { parseMessagesSearch, showsThread } from "@/lib/chat/messagesSearch";

const MESSAGE = "0b6f3c1e-8f5d-4a55-9d0a-1c2b3a4d5e6f";

describe("adres strony wiadomości", () => {
  it("przepuszcza rozmowę, wiadomość i znany widok", () => {
    expect(parseMessagesSearch({ c: "conv", m: MESSAGE, view: "requests" })).toEqual({
      c: "conv",
      m: MESSAGE,
      view: "requests",
    });
  });

  it("odrzuca puste i obce wartości", () => {
    expect(parseMessagesSearch({ c: "", m: MESSAGE, view: "admin" })).toEqual({});
    expect(parseMessagesSearch({ c: "conv", m: "1 or 1=1" })).toEqual({ c: "conv" });
    expect(parseMessagesSearch({ c: 7, view: ["chats"] })).toEqual({});
  });

  it("wątek widać tylko w widoku rozmów i tylko z rozmową w adresie", () => {
    expect(showsThread({ c: "conv" })).toBe(true);
    expect(showsThread({ c: "conv", view: "chats" })).toBe(true);
    expect(showsThread({ c: "conv", view: "notifications" })).toBe(false);
    expect(showsThread({})).toBe(false);
  });
});
